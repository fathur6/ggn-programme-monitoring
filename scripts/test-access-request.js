/**
 * Access request contract (gas/Code.js).
 *
 * The workbook, mail and identity helpers are stubbed so the test proves that a
 * request is appended to AccessRequests, that PPS is notified, and that the
 * obvious abuse cases (wrong domain, unknown faculty, duplicate, empty reason)
 * are refused before anything is written.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

const USER_ROWS = [
  ['Faculty', 'Graduate Coordinator', 'Graduate Coordinator Email', 'Position'],
  ['FBK', 'DR. MOHD HAZLI BIN YAH @ ALIAS', 'mohdhazli@unisza.edu.my', 'Graduate Coordinator'],
  ['FPP', 'PROF. MADYA DR. MAZURI BINTI ABD. GHANI', 'mazuri@unisza.edu.my', 'Faculty Administrator']
];

const ADMIN_ROWS = [
  ['Name', 'Email', 'Position'],
  ['DR. FATHURRAHMAN BIN LANANAN', 'fathurrahman@unisza.edu.my', 'Deputy Dean (Academic)']
];

const REQUEST_HEADER = ['RequestId', 'RequesterEmail', 'RequesterFaculty', 'TargetFaculty', 'MQACode',
  'Reason', 'Scope', 'RequestedAt', 'Status', 'ApproverEmail', 'ApprovedAt', 'ExpiresAt', 'RevokedAt', 'DecisionNote'];

function sheet(values) {
  return {
    values: values,
    getDataRange: function () { return { getValues: function () { return values; } }; },
    appendRow: function (row) { values.push(row); }
  };
}

function build(email) {
  const sent = [];
  const sheets = {
    USER: sheet(USER_ROWS.map(function (row) { return row.slice(); })),
    ADMIN: sheet(ADMIN_ROWS.map(function (row) { return row.slice(); })),
    AccessRequests: sheet([REQUEST_HEADER.slice()])
  };
  const sandbox = {
    console: console,
    JSON: JSON,
    Object: Object,
    Array: Array,
    String: String,
    Date: Date,
    RegExp: RegExp,
    Error: Error,
    isNaN: isNaN,
    Session: { getActiveUser: function () { return { getEmail: function () { return email; } }; } },
    Utilities: {
      getUuid: function () { return '12345678-90ab-cdef-1234-567890abcdef'; },
      formatDate: function () { return '2026-12-09 12:00:00'; }
    },
    SpreadsheetApp: { flush: function () {} },
    GmailApp: {
      sendEmail: function (to, subject, body, options) {
        sent.push({ to: to, subject: subject, body: body, options: options });
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'gas/Code.js' });
  sandbox.programmeSpreadsheet_ = function () {
    return { getSheetByName: function (name) { return sheets[name] || null; } };
  };
  return { app: sandbox, sheets: sheets, sent: sent };
}

// 1. A valid request is appended and PPS is notified.
{
  const ctx = build('newstaff@unisza.edu.my');
  const result = ctx.app.submitAccessRequestApi({
    name: 'NUR AINA BINTI ALI',
    faculty: 'FPP',
    reason: 'Saya koordinator program sarjana dan perlu mengemas kini pemetaan MQF.'
  });
  assert.strictEqual(result.ok, true, result.error);
  assert.strictEqual(result.requestId.length, 11);
  assert.strictEqual(result.notified, 1, 'one administrator is notified');

  const rows = ctx.sheets.AccessRequests.values;
  assert.strictEqual(rows.length, 2, 'header + one request');
  const byHeader = {};
  REQUEST_HEADER.forEach(function (header, index) { byHeader[header] = rows[1][index]; });
  assert.strictEqual(byHeader.RequesterEmail, 'newstaff@unisza.edu.my');
  assert.strictEqual(byHeader.RequesterFaculty, 'FPP');
  assert.strictEqual(byHeader.Scope, 'USER_DIRECTORY');
  assert.strictEqual(byHeader.Status, 'Pending');
  assert.ok(/NUR AINA/.test(byHeader.Reason), 'the name is kept with the reason');

  assert.strictEqual(ctx.sent.length, 1);
  assert.strictEqual(ctx.sent[0].to, 'fathurrahman@unisza.edu.my');
  assert.ok(/FPP/.test(ctx.sent[0].subject));
}

// 2. A duplicate pending request is refused.
{
  const ctx = build('newstaff@unisza.edu.my');
  ctx.sheets.AccessRequests.values.push(['AR-OLD', 'newstaff@unisza.edu.my', 'FPP', 'FPP', '', 'x', 'USER_DIRECTORY',
    '2026-12-01 09:00:00', 'Pending', '', '', '', '', '']);
  const duplicate = ctx.app.submitAccessRequestApi({ name: 'NUR AINA', faculty: 'FPP', reason: 'Permohonan kedua untuk ujian.' });
  assert.strictEqual(duplicate.ok, false);
  assert.ok(/masih menunggu kelulusan/.test(duplicate.error), duplicate.error);
  assert.strictEqual(ctx.sheets.AccessRequests.values.length, 2, 'nothing was appended');
  assert.strictEqual(ctx.sent.length, 0, 'no duplicate e-mail');
}

// 3. Only UniSZA accounts may request.
{
  const ctx = build('someone@gmail.com');
  const outsider = ctx.app.submitAccessRequestApi({ name: 'OUTSIDER', faculty: 'FPP', reason: 'Saya ingin mencuba sistem ini.' });
  assert.strictEqual(outsider.ok, false);
  assert.ok(/@unisza\.edu\.my/.test(outsider.error), outsider.error);
  assert.strictEqual(ctx.sheets.AccessRequests.values.length, 1);
}

// 4. Unknown faculties and thin reasons are refused before any write.
{
  const ctx = build('newstaff@unisza.edu.my');
  const badFaculty = ctx.app.submitAccessRequestApi({ name: 'NUR AINA', faculty: 'ZZZ', reason: 'Sebab yang cukup panjang untuk lulus.' });
  assert.strictEqual(badFaculty.ok, false);
  assert.ok(/fakulti yang sah/.test(badFaculty.error), badFaculty.error);

  const thinReason = ctx.app.submitAccessRequestApi({ name: 'NUR AINA', faculty: 'FPP', reason: 'pendek' });
  assert.strictEqual(thinReason.ok, false);
  assert.ok(/sekurang-kurangnya 10/.test(thinReason.error), thinReason.error);
  assert.strictEqual(ctx.sheets.AccessRequests.values.length, 1);
  assert.strictEqual(ctx.sent.length, 0);
}

console.log('access request contract: OK');
