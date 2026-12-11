/**
 * Review progress per faculty (gas/Code.js).
 *
 * The review is tracked on the MQA code, so a code shared by several faculties
 * is one line for the owning faculty only. These checks reproduce the reported
 * "FBK 5 of 4 = 125%" defect: partner copies inflated the denominator and the
 * append-only submission history counted the same code more than once.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

function makeApp(programmes, submissions, periods) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.getProgrammes_ = function () { return programmes; };
  context.reviewSubmissions_ = function () { return submissions; };
  context.reviewPeriods_ = function () { return periods; };
  context.activeReviewPeriod_ = function () {
    return periods.filter(function (p) { return p.State === 'Open'; })[0] || null;
  };
  return context;
}

function programme(code, faculty, extra) {
  return Object.assign({ mqaCode: code, faculty: faculty, ownerFaculty: faculty, role: 'Pemilik' }, extra || {});
}

const period = { PeriodId: 'P2026-12-15', Title: 'Review status as at 15/12/2026', CutoffLabel: '15/12/2026', State: 'Open' };
const closed = { PeriodId: 'P2026-08-15', Title: 'Review status as at 15/08/2026', CutoffLabel: '15/08/2026', State: 'Closed' };

// FBK owns 3 codes; FA5572 is shared, so FPI holds a partner copy of the same code.
const programmes = [
  programme('MQA/FA5571', 'FBK'),
  programme('MQA/FA5572', 'FBK'),
  programme('MQA/FA5573', 'FBK'),
  programme('MQA/FA1001', 'FPI'),
  programme('MQA/FA5572', 'FPI', { ownerFaculty: 'FBK', role: 'Berkongsi' })
];

// FBK submits FA5571 twice (a correction) and FA5572 once; the partner copy of
// FA5572 must not add a second line for FPI.
const submissions = [
  { PeriodId: 'P2026-12-15', MQACode: 'MQA/FA5571', StatusText: 'v1' },
  { PeriodId: 'P2026-12-15', MQACode: 'MQA/FA5571', StatusText: 'v2' },
  { PeriodId: 'P2026-12-15', MQACode: 'MQA/FA5572', StatusText: 'done' },
  { PeriodId: 'P2026-08-15', MQACode: 'MQA/FA5573', StatusText: 'old cycle' }
];

// 1. Landing summary: one row per owner faculty, never above 100%.
{
  const app = makeApp(programmes, submissions, [period, closed]);
  const payload = app.reviewSummaryPayload_();
  const byFaculty = {};
  payload.faculties.forEach(function (row) { byFaculty[row.faculty] = row; });

  assert.deepStrictEqual(Object.keys(byFaculty).sort(), ['FBK', 'FPI'],
    'only faculties that own a code appear');
  assert.strictEqual(byFaculty.FBK.total, 3, 'FBK total counts its three owned codes once');
  assert.strictEqual(byFaculty.FBK.updated, 2, 'two distinct codes updated, repeats ignored');
  assert.strictEqual(byFaculty.FBK.percent, 67, 'percent is 2/3');
  assert.strictEqual(byFaculty.FPI.total, 1, 'FPI keeps the code it owns');
  assert.strictEqual(byFaculty.FPI.updated, 0, 'a partner copy never credits the sharing faculty');

  payload.faculties.forEach(function (row) {
    assert.ok(row.percent <= 100, row.faculty + ' percent must not exceed 100');
    assert.ok(row.updated <= row.total, row.faculty + ' updated must not exceed total');
    assert.strictEqual(row.missing, row.total - row.updated, row.faculty + ' missing complement');
  });

  assert.strictEqual(payload.totalProgrammes, 4, 'four distinct MQA codes');
  assert.strictEqual(payload.updatedTotal, 2, 'distinct codes updated in the open cycle');

  const open = payload.sessions.filter(function (s) { return s.periodId === 'P2026-12-15'; })[0];
  assert.strictEqual(open.total, 4, 'session denominator is distinct codes');
  assert.strictEqual(open.updated, 2, 'session numerator counts a repeated code once');
}

// 2. Admin page payload shares the same accounting.
{
  const app = makeApp(programmes, submissions, [period, closed]);
  app.canManageReview_ = function () { return true; };
  app.reviewRolesFor_ = function () { return []; };
  const payload = app.reviewAdminPayload_({ email: 'coordinator@unisza.edu.my', isAdmin: true });
  const fbk = payload.faculties.filter(function (row) { return row.faculty === 'FBK'; })[0];

  assert.strictEqual(payload.programmesTotal, 4, 'admin total is distinct codes');
  assert.strictEqual(fbk.total, 3, 'admin FBK total is owned codes');
  assert.strictEqual(fbk.updated, 2);
  assert.strictEqual(fbk.percent, 67);
  payload.faculties.forEach(function (row) {
    assert.ok(row.percent <= 100, row.faculty + ' percent must not exceed 100');
  });
  assert.deepStrictEqual(payload.unregistered, [], 'no submission is treated as unregistered');
}

// 3. A submission for a code that no longer exists is reported, not counted.
{
  const app = makeApp(programmes, submissions.concat([{ PeriodId: 'P2026-12-15', MQACode: 'MQA/FA9999', StatusText: 'x' }]), [period, closed]);
  app.canManageReview_ = function () { return true; };
  app.reviewRolesFor_ = function () { return []; };
  const payload = app.reviewAdminPayload_({ email: 'coordinator@unisza.edu.my', isAdmin: true });
  assert.strictEqual(payload.unregistered.length, 1, 'the orphan code is listed');
  assert.strictEqual(payload.programmesTotal, 4, 'the orphan code adds no faculty row');
}

// 4. A partner row that appears before the owner row still credits the owner.
{
  const reordered = [
    programme('MQA/FA5572', 'FPI', { ownerFaculty: 'FBK', role: 'Berkongsi' }),
    programme('MQA/FA5572', 'FBK'),
    programme('MQA/FA1001', 'FPI')
  ];
  const app = makeApp(reordered, submissions, [period]);
  const payload = app.reviewSummaryPayload_();
  const fbk = payload.faculties.filter(function (row) { return row.faculty === 'FBK'; })[0];
  const fpi = payload.faculties.filter(function (row) { return row.faculty === 'FPI'; })[0];
  assert.strictEqual(fbk.updated, 1, 'the owner is credited even when its row is second');
  assert.strictEqual(fpi.updated, 0, 'the sharing faculty is never credited');
  assert.strictEqual(payload.totalProgrammes, 2, 'two distinct codes');
}

console.log('review faculty progress contract: OK');
