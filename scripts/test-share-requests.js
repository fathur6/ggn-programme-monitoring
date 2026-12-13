/**
 * Programme sharing requests (gas/Code.js).
 *
 * A faculty asks PPS to share an MQA code it does not own. The request is stored
 * and only applied when a PPS approver accepts it.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

const HEADERS = ['RequestId', 'MQACode', 'Faculty', 'FacultyFull', 'OwnerFaculty', 'Note',
  'RequesterName', 'RequesterEmail', 'RequesterScope', 'Status', 'DecidedBy', 'DecidedAt',
  'DecisionNote', 'RegisterCode', 'CreatedAt'];

const PROGRAMME_ROWS = [
  ['Nama BM', 'Name EN', 'MQA Code', 'NEC', 'Kod Program', 'Akreditasi', 'Fakulti Penuh', 'Fakulti', 'Kongsi', 'Peranan', 'Fakulti Pemilik', 'Mod'],
  ['Sarjana', 'Master', 'MQA/FA5572', '0231', 'GB5005', '5 Jun 2013', 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)', 'FBK', '', 'Pemilik', '', 'Research'],
  ['Sarjana Islam', 'Master of Islamic Studies', 'MQA/FA7001', '0224', 'GI5001', '1 Jan 2020', 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)', 'FPI', '', 'Pemilik', '', 'Research'],
  ['Sarjana Komputer', 'Master of Computing', 'MQA/FA7002', '0611', 'GK5001', '1 Jan 2020', 'FACULTY OF INFORMATICS AND COMPUTING (FIK)', 'FIK', '', 'Pemilik', '', 'Research']
];

function makeHarness(options) {
  const programmes = (options.programmes || PROGRAMME_ROWS).map(function (row) { return row.slice(); });
  const requests = (options.requests || [HEADERS]).map(function (row) { return row.slice(); });
  const register = [['KOD DAFTAR', 'JENIS KOD', 'KOD PASANGAN', 'NAMA PROGRAM BM', 'NAMA PROGRAM BI', 'FAKULTI', 'KAEDAH', 'KOD NEC', 'STATUS DAFTAR', 'ADA DALAM APP', 'MQA CODE (APP)', 'TINDAKAN']];

  const programmeSheet = {
    appendRow: function (row) { programmes.push(row.slice()); },
    getDataRange: function () { return { getValues: function () { return programmes.map(function (r) { return r.slice(); }); } }; }
  };
  const requestSheet = {
    appendRow: function (row) { requests.push(row.slice()); },
    getDataRange: function () { return { getValues: function () { return requests.map(function (r) { return r.slice(); }); } }; },
    getRange: function (row, column) {
      return {
        setValue: function (value) {
          if (requests[row - 1]) requests[row - 1][column - 1] = value;
        }
      };
    }
  };
  const registerSheet = {
    appendRow: function () {},
    getDataRange: function () { return { getValues: function () { return register.map(function (r) { return r.slice(); }); } }; }
  };
  const ss = {
    getSheetByName: function (name) {
      if (name === 'Programme') return programmeSheet;
      if (name === 'ShareRequests') return requestSheet;
      if (name === 'ProgrammeRegister_Map') return registerSheet;
      return null;
    },
    insertSheet: function (name) {
      if (name === 'ShareRequests') return requestSheet;
      return { getRange: function () { return { setValues: function () { return { setFontWeight: function () {} }; }, setValue: function () {} }; }, setFrozenRows: function () {} };
    }
  };
  return { programmes: programmes, requests: requests, ss: ss };
}

function makeApp(harness, options) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);
  const session = options.session;
  context.requireLogin_ = function () { return session; };
  context.ppsEditorRoles_ = function () { return options.pps ? ['PPA'] : []; };
  context.programmeSpreadsheet_ = function () { return harness.ss; };
  context.getProgrammes_ = function () {
    return harness.programmes.slice(1).map(function (row) {
      return { mqaCode: row[2], nameMy: row[0], name: row[1], faculty: row[7], role: row[9] || 'Pemilik', ownerFaculty: row[10] || row[7], facultyFull: row[6] };
    });
  };
  context.SpreadsheetApp = { flush: function () {} };
  context.CacheService = { getScriptCache: function () { return { remove: function () {} }; } };
  context.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  context.GmailApp = { sendEmail: function () {} };
  context.Utilities = {
    getUuid: function () { return 'abcd1234-0000-0000-0000-000000000000'; },
    formatDate: function () { return '13/12/2026 10:00'; }
  };
  return context;
}

const facultySession = { name: 'DR. FPI', email: 'fpi@unisza.edu.my', faculty: 'FPI' };
const ppsSession = { name: 'PPS APPROVER', email: 'pps@unisza.edu.my', faculty: 'PPS' };

// 1. A faculty user requests sharing for its own faculty.
{
  const harness = makeHarness({});
  const app = makeApp(harness, { session: facultySession });
  const result = app.submitShareRequestApi('MQA/FA5572', { note: 'Ditawarkan mulai 2026/2027' }, 'tok');
  assert.strictEqual(result.status, 'Pending');
  const row = harness.requests[1];
  assert.strictEqual(row[1], 'MQA/FA5572');
  assert.strictEqual(row[2], 'FPI');
  assert.strictEqual(row[4], 'FBK', 'the owner faculty is recorded');
  assert.strictEqual(row[8], 'Fakulti', 'the requester scope is recorded');
  assert.strictEqual(row[9], 'Pending');
  assert.ok(/\(FPI\)$/.test(row[3]), 'the faculty label carries its code');
}

// 2. A faculty user cannot request for another faculty.
{
  const harness = makeHarness({});
  const app = makeApp(harness, { session: facultySession });
  assert.throws(function () {
    app.submitShareRequestApi('MQA/FA5572', { faculty: 'FIK' }, 'tok');
  }, /hanya boleh memohon untuk fakulti anda sendiri/);
  assert.strictEqual(harness.requests.length, 1, 'nothing is stored');
}

// 3. PPS may file the request for any faculty.
{
  const harness = makeHarness({});
  const app = makeApp(harness, { session: ppsSession, pps: true });
  app.submitShareRequestApi('MQA/FA5572', { faculty: 'FIK', facultyFull: 'FACULTY OF INFORMATICS AND COMPUTING' }, 'tok');
  assert.strictEqual(harness.requests[1][2], 'FIK');
  assert.strictEqual(harness.requests[1][8], 'PPS');
}

// 3b. An unknown or administrative scope is not a faculty.
{
  const harness = makeHarness({});
  const app = makeApp(harness, { session: ppsSession, pps: true });
  assert.throws(function () {
    app.submitShareRequestApi('MQA/FA5572', { faculty: 'ADMIN' }, 'tok');
  }, /tidak dikenali/);
  assert.throws(function () {
    app.submitShareRequestApi('MQA/FA5572', { faculty: 'ZZZ' }, 'tok');
  }, /tidak dikenali/);
  assert.strictEqual(harness.requests.length, 1, 'nothing is stored');
}

// 4. A faculty that already holds the code cannot request it.
{
  const harness = makeHarness({});
  const app = makeApp(harness, { session: { name: 'FBK', email: 'fbk@unisza.edu.my', faculty: 'FBK' } });
  assert.throws(function () {
    app.submitShareRequestApi('MQA/FA5572', {}, 'tok');
  }, /sudah mempunyai program ini/);
}

// 5. A duplicate pending request is refused.
{
  const pending = ['SR-1', 'MQA/FA5572', 'FPI', 'FACULTY (FPI)', 'FBK', '', 'DR', 'fpi@unisza.edu.my', 'Fakulti', 'Pending', '', '', '', '', new Date()];
  const harness = makeHarness({ requests: [HEADERS, pending] });
  const app = makeApp(harness, { session: facultySession });
  assert.throws(function () {
    app.submitShareRequestApi('MQA/FA5572', {}, 'tok');
  }, /masih menunggu kelulusan/);
}

// 6. Only PPS may decide; approval creates the partner row.
{
  const requests = [HEADERS, ['SR-2', 'MQA/FA5572', 'FPI', 'FACULTY (FPI)', 'FBK', 'sebab', 'DR', 'fpi@unisza.edu.my', 'Fakulti', 'Pending', '', '', '', '', new Date()]];
  const harness = makeHarness({ requests: requests });

  const notPps = makeApp(harness, { session: facultySession });
  assert.throws(function () {
    notPps.decideShareRequestApi('SR-2', true, {}, 'tok');
  }, /Hanya peranan PPS/);

  const app = makeApp(harness, { session: ppsSession, pps: true });
  const result = app.decideShareRequestApi('SR-2', true, { registerCode: 'GB5010' }, 'tok');
  assert.strictEqual(result.status, 'Approved');
  assert.strictEqual(harness.programmes.length, 5, 'the partner row is created');
  const partner = harness.programmes[harness.programmes.length - 1];
  assert.strictEqual(partner[7], 'FPI');
  assert.strictEqual(partner[9], 'Berkongsi');
  assert.strictEqual(partner[10], 'FBK', 'the owner is recorded');
  assert.strictEqual(harness.requests[1][9], 'Approved');
  assert.strictEqual(harness.requests[1][13], 'GB5010');
}

// 7. Rejection stores the decision and the note without touching programmes.
{
  const requests = [HEADERS, ['SR-3', 'MQA/FA5572', 'FPI', 'FACULTY (FPI)', 'FBK', '', 'DR', 'fpi@unisza.edu.my', 'Fakulti', 'Pending', '', '', '', '', new Date()]];
  const harness = makeHarness({ requests: requests });
  const app = makeApp(harness, { session: ppsSession, pps: true });
  const result = app.decideShareRequestApi('SR-3', false, { note: 'Belum ditawarkan' }, 'tok');
  assert.strictEqual(result.status, 'Rejected');
  assert.strictEqual(harness.requests[1][9], 'Rejected');
  assert.strictEqual(harness.requests[1][12], 'Belum ditawarkan');
  assert.strictEqual(harness.programmes.length, 4, 'no programme row is added');
}

// 8. A decided request cannot be decided twice.
{
  const requests = [HEADERS, ['SR-4', 'MQA/FA5572', 'FPI', 'FACULTY (FPI)', 'FBK', '', 'DR', 'fpi@unisza.edu.my', 'Fakulti', 'Approved', '', '', '', '', new Date()]];
  const harness = makeHarness({ requests: requests });
  const app = makeApp(harness, { session: ppsSession, pps: true });
  assert.throws(function () {
    app.decideShareRequestApi('SR-4', true, {}, 'tok');
  }, /sudah diputuskan/);
}

// 9. Faculty users only see their own faculty's requests for a code.
{
  const requests = [
    HEADERS,
    ['SR-5', 'MQA/FA5572', 'FPI', 'FACULTY (FPI)', 'FBK', '', 'A', 'a@unisza.edu.my', 'Fakulti', 'Pending', '', '', '', '', new Date()],
    ['SR-6', 'MQA/FA5572', 'FIK', 'FACULTY (FIK)', 'FBK', '', 'B', 'b@unisza.edu.my', 'Fakulti', 'Pending', '', '', '', '', new Date()]
  ];
  const harness = makeHarness({ requests: requests });
  const facultyApp = makeApp(harness, { session: facultySession });
  const own = facultyApp.getShareRequestsApi('MQA/FA5572', 'tok');
  assert.strictEqual(own.length, 1);
  assert.strictEqual(own[0].faculty, 'FPI');

  const ppsApp = makeApp(harness, { session: ppsSession, pps: true });
  const all = ppsApp.getShareRequestsApi('MQA/FA5572', 'tok');
  assert.strictEqual(all.length, 2, 'PPS sees every request');
}

console.log('share request contract: OK');
