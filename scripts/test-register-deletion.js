/**
 * Register code deletion (DAF-102).
 *
 * "Not in app" codes must be removable by PPS so they can be registered again
 * from zero. A code still mapped to a Programme row must be refused.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

const REG_HEADER = ['KOD DAFTAR', 'JENIS KOD', 'KOD PASANGAN', 'NAMA PROGRAM BM', 'NAMA PROGRAM BI',
  'FAKULTI', 'KAEDAH', 'KOD NEC', 'STATUS DAFTAR', 'ADA DALAM APP', 'MQA CODE (APP)', 'TINDAKAN'];
const PROG_HEADER = ['Nama BM', 'Name EN', 'MQA Code', 'NEC', 'Kod Program', 'Akreditasi', 'Fakulti Penuh', 'Fakulti', 'Kongsi', 'Peranan', 'Fakulti Pemilik', 'Mod'];

function makeApp(options) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);

  const register = (options.register || [REG_HEADER]).map(function (row) { return row.slice(); });
  const programmes = (options.programmes || [PROG_HEADER]).map(function (row) { return row.slice(); });

  const registerSheet = {
    deleteRow: function (rowIndex) { register.splice(rowIndex - 1, 1); },
    getRange: function (row, column) {
      return { setValue: function (value) { if (register[row - 1]) register[row - 1][column - 1] = value; } };
    },
    getDataRange: function () { return { getValues: function () { return register.map(function (r) { return r.slice(); }); } }; }
  };
  const programmeSheet = {
    getDataRange: function () { return { getValues: function () { return programmes.map(function (r) { return r.slice(); }); } }; }
  };
  const ss = {
    getSheetByName: function (name) {
      if (name === 'ProgrammeRegister_Map') return registerSheet;
      if (name === 'Programme') return programmeSheet;
      if (name === 'ProgrammeAudit') return null;
      return null;
    },
    insertSheet: function () { return { getRange: function () { return { setValues: function () { return { setFontWeight: function () {} }; }, setValue: function () {} }; }, setLastRow: function () { return 2; }, getLastRow: function () { return 1; }, setFrozenRows: function () {} }; }
  };

  context.programmeSpreadsheet_ = function () { return ss; };
  context.SpreadsheetApp = { flush: function () {} };
  context.CacheService = { getScriptCache: function () { return { remove: function () {} }; } };
  context.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  context.Utilities = { getUuid: function () { return 'abcd1234-0000-0000-0000-000000000000'; }, formatDate: function () { return 'x'; } };
  context.reviewRolesFor_ = function () { return ['PPA']; };
  context.requireLogin_ = function () { return options.session; };
  context.requirePpsEditor_ = function (session) { return session; };
  context.getProgrammes_ = function () {
    return programmes.slice(1).map(function (row) {
      return { mqaCode: row[2], name: row[1], nameMy: row[0], faculty: row[7], facultyFull: row[6], progCode: row[4] };
    });
  };
  context.registerCodeForProgramme_ = function (programme) {
    // The app programme uses the code recorded for its faculty.
    return programme.mqaCode === 'MQA/FA1001' ? 'GA1001' : '';
  };
  return { app: context, register: register, programmes: programmes };
}

const session = { name: 'PPS', email: 'pps@unisza.edu.my', faculty: 'PPS' };

const REGISTER = [
  REG_HEADER,
  ['GA6001', 'BARU', '', 'Doktor Falsafah', 'Doctor of Philosophy', 'FACULTY OF VETERINARY MEDICINE (FPV)', 'RESEARCH', '0500', 'AKTIF', 'TIDAK', '', ''],
  ['GA6002', 'BARU', '', 'Doktor Falsafah', 'Doctor of Philosophy', 'FACULTY OF VETERINARY MEDICINE (FPV)', 'RESEARCH', '0510', 'AKTIF', 'TIDAK', '', ''],
  ['GA6004', 'BARU', '', 'Doktor Falsafah', 'Doctor of Philosophy', 'FACULTY OF VETERINARY MEDICINE (FPV)', 'RESEARCH', '0800', 'AKTIF', 'TIDAK', '', ''],
  ['GA1001', 'BARU', '', 'Sarjana', 'Master', 'FACULTY OF VETERINARY MEDICINE (FPV)', 'RESEARCH', '0500', 'AKTIF', 'YA', 'MQA/FA1001', '']
];
const PROGRAMMES = [
  PROG_HEADER,
  ['Sarjana', 'Master', 'MQA/FA1001', '0500', 'GA1001', '', 'FACULTY OF VETERINARY MEDICINE (FPV)', 'FPV', '', 'Pemilik', '', 'Research']
];

// 1. Unused codes are deleted.
{
  const h = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  const result = h.app.removeRegisterCodeApi({ codes: 'ga6001, GA6002 ga6004' }, 'tok');
  assert.strictEqual(JSON.stringify(result.removed), JSON.stringify(['GA6001', 'GA6002', 'GA6004']));
  assert.strictEqual(h.register.length, 2, 'only the in-app code remains');
  assert.strictEqual(h.register[1][0], 'GA1001');
}

// 2. A code still used by an app programme is refused.
{
  const h = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  assert.throws(function () {
    h.app.removeRegisterCodeApi({ codes: 'GA1001' }, 'tok');
  }, /masih digunakan oleh program MQA\/FA1001/);
  assert.strictEqual(h.register.length, 5, 'nothing is deleted');
}

// 3. An unknown code is reported, and known ones still go.
{
  const h = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  const result = h.app.removeRegisterCodeApi({ codes: 'GA6001,GA9999' }, 'tok');
  assert.strictEqual(JSON.stringify(result.removed), JSON.stringify(['GA6001']));
  assert.ok(/GA9999 tidak ditemui/.test(result.skipped.join(' ')));
}

// 4. An empty payload is refused.
{
  const h = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  assert.throws(function () {
    h.app.removeRegisterCodeApi({ codes: '   ' }, 'tok');
  }, /sekurang-kurangnya satu/);
}

// 5. The console wires the action.
{
  const page = fs.readFileSync('gas/PageReviewAdmin.html', 'utf8');
  const js = fs.readFileSync('gas/AdminJs.html', 'utf8');
  assert.ok(/removeRegisterCodeApi/.test(js), 'the client calls the API');
  assert.ok(/Buang kod daftar/.test(page), 'the button exists');
  assert.ok(/Not in app/.test(page) || /belum ada dalam app/.test(page), 'the helper text explains the scope');
}

// 6. A register NEC can be corrected, and the change is validated.
{
  const h = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  const result = h.app.updateRegisterCodeApi({ code: 'ga6001', nec: '0800' }, 'tok');
  assert.strictEqual(result.code, 'GA6001');
  assert.strictEqual(h.register[1][7], '0800', 'KOD NEC is updated');
  assert.strictEqual(JSON.stringify(result.changed[0].before), JSON.stringify('0500'));

  const h2 = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  assert.throws(function () {
    h2.app.updateRegisterCodeApi({ code: 'GA6001', nec: '800' }, 'tok');
  }, /NEC mesti 4 digit/);

  const h3 = makeApp({ register: REGISTER, programmes: PROGRAMMES, session: session });
  assert.throws(function () {
    h3.app.updateRegisterCodeApi({ code: 'GA6001', nec: '0500' }, 'tok');
  }, /Tiada perubahan/);
}

console.log('register deletion contract: OK');
