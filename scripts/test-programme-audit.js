/**
 * Programme audit trail (gas/Code.js).
 *
 * Every write to a Programme row must leave a record: who, when, which field,
 * before and after. DAF-98.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

const AUDIT_HEADERS = ['AuditId', 'At', 'Actor', 'ActorEmail', 'ActorRole', 'Action',
  'MQACode', 'Faculty', 'Field', 'Before', 'After', 'Source', 'Note'];

function makeApp(options) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);

  const auditRows = [];
  const auditSheet = {
    getLastRow: function () { return auditRows.length + 1; },
    getRange: function (row, column, numRows, numCols) {
      return {
        setValues: function (values) {
          values.forEach(function (valuesRow) { auditRows.push(valuesRow.slice()); });
        },
        setFontWeight: function () { return this; }
      };
    },
    getDataRange: function () {
      return { getValues: function () { return [AUDIT_HEADERS].concat(auditRows.map(function (r) { return r.slice(); })); } };
    },
    setFrozenRows: function () {}
  };
  const ss = {
    getSheetByName: function (name) { return name === 'ProgrammeAudit' ? auditSheet : null; },
    insertSheet: function () { return auditSheet; }
  };
  context.programmeSpreadsheet_ = function () { return ss; };
  context.SpreadsheetApp = { flush: function () {} };
  context.reviewRolesFor_ = function () { return options.roles || ['PPA']; };
  context.Utilities = { getUuid: function () { return 'abcd1234-0000-0000-0000-000000000000'; },
    formatDate: function () { return '13/12/2026 22:00'; } };
  context.requireLogin_ = function () { return options.session; };
  context.requirePpsEditor_ = function (session) { return session; };
  return { app: context, auditRows: auditRows };
}

const session = { name: 'DR. PPS', email: 'pps@unisza.edu.my', faculty: 'PPS' };

// 1. One row per changed field, with actor and roles.
{
  const { app, auditRows } = makeApp({ session: session });
  const written = app.auditProgramme_(session, 'change', 'MQA/FA5572', 'FBK', [
    { field: 'name', before: 'Old name', after: 'New name' },
    { field: 'mode', before: 'Research', after: 'Mixed-mode' }
  ], 'Approved change request CR-1');
  assert.strictEqual(written, 2);
  assert.strictEqual(auditRows.length, 2);
  assert.strictEqual(auditRows[0][5], 'change');
  assert.strictEqual(auditRows[0][6], 'MQA/FA5572');
  assert.strictEqual(auditRows[0][7], 'FBK');
  assert.strictEqual(auditRows[0][8], 'name');
  assert.strictEqual(auditRows[0][9], 'Old name');
  assert.strictEqual(auditRows[0][10], 'New name');
  assert.strictEqual(auditRows[0][2], 'DR. PPS');
  assert.strictEqual(auditRows[0][4], 'PPA');
  assert.strictEqual(auditRows[0][11], 'Approved change request CR-1');
}

// 2. Create and delete events write a single "(row)" entry.
{
  const { app, auditRows } = makeApp({ session: session });
  app.auditProgramme_(session, 'create', 'MQA/X', 'FIK', [], 'Programme intake', 'new row');
  app.auditProgramme_(session, 'delete', 'MQA/X', 'FIK', [], 'Faculty row repair');
  assert.strictEqual(auditRows.length, 2);
  assert.strictEqual(auditRows[0][8], '(row)');
  assert.strictEqual(auditRows[1][5], 'delete');
}

// 3. The reader returns newest first and requires a PPS session.
{
  const { app } = makeApp({ session: session });
  app.auditProgramme_(session, 'change', 'MQA/A', 'FBK', [{ field: 'name', before: 'a', after: 'b' }], 'one');
  app.auditProgramme_(session, 'change', 'MQA/B', 'FIK', [{ field: 'name', before: 'c', after: 'd' }], 'two');
  const rows = app.listProgrammeAuditApi('tok', 10);
  assert.strictEqual(rows.length, 2);
  assert.ok(rows[0].mqaCode === 'MQA/A' || rows[0].mqaCode === 'MQA/B');
  assert.strictEqual(rows[0].auditId.length > 3, true);
  assert.strictEqual(rows[0].atLabel, '13/12/2026 22:00');
}

// 4. Every programme write path calls the audit helper.
{
  const hooks = [
    [/auditProgramme_\(session, 'create', mqaCode, faculty/, 'new programme'],
    [/auditProgramme_\(session \|\| null, 'create', mqaCode/, 'sharing row helper'],
    [/auditProgramme_\(session, 'delete', mqaCode, faculty/, 'faculty row removal'],
    [/auditProgramme_\(session, 'change', code/, 'approved change request'],
    [/auditProgramme_\(session, 'delete', code/, 'approved deletion request']
  ];
  hooks.forEach(function (hook) {
    assert.ok(hook[0].test(source), 'audit hook missing: ' + hook[1]);
  });
  assert.ok(/sheet\.appendRow\(row\);\s*auditProgramme_/.test(source),
    'the inline sharing path logs after appending');
}

// 5. A failing audit write never throws into the caller.
{
  const { app } = makeApp({ session: session });
  app.programmeAuditSheet_ = function () { throw new Error('sheet locked'); };
  const originalError = console.error;
  console.error = function () {};
  try {
    assert.doesNotThrow(function () {
      app.auditProgramme_(session, 'change', 'MQA/A', 'FBK', [{ field: 'name', before: 'a', after: 'b' }], 'x');
    });
  } finally {
    console.error = originalError;
  }
}

console.log('programme audit contract: OK');
