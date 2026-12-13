/**
 * Programme intake contract (gas/Code.js).
 *
 * DAF-96 adds two PPS-only actions:
 *  1. createProgrammeApi — a new Programme row plus an empty PEO/PLO tab;
 *  2. shareProgrammeFacultyApi — a Berkongsi row for an existing MQA code.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

function makeApp(overrides) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);
  Object.keys(overrides || {}).forEach(function (key) { context[key] = overrides[key]; });
  return context;
}

const PROGRAMME_ROWS = [
  ['Nama BM', 'Name EN', 'MQA Code', 'NEC', 'Kod Program', 'Akreditasi', 'Fakulti Penuh', 'Fakulti', 'Kongsi', 'Peranan', 'Fakulti Pemilik', 'Mod'],
  ['Sarjana Pengajian Bahasa Arab', 'Master of Arabic Language Studies', 'MQA/FA5572', '0231', 'GB5005', '5 Jun 2013', 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)', 'FBK', '', 'Pemilik', '', 'Research']
];

const REGISTER_HEADER = ['KOD DAFTAR', 'JENIS KOD', 'KOD PASANGAN', 'NAMA PROGRAM BM', 'NAMA PROGRAM BI', 'FAKULTI', 'KAEDAH', 'KOD NEC', 'STATUS DAFTAR', 'ADA DALAM APP', 'MQA CODE (APP)', 'TINDAKAN'];

function makeHarness(options) {
  const rows = (options.rows || PROGRAMME_ROWS).map(function (row) { return row.slice(); });
  const register = (options.register || [REGISTER_HEADER]).map(function (row) { return row.slice(); });
  const appended = [];
  const registerAppended = [];
  const inserted = [];
  const seeded = [];
  const sheet = {
    deleteRow: function (rowIndex) {
      rows.splice(rowIndex - 1, 1);
    },
    appendRow: function (row) {
      appended.push(row);
      rows.push(row.slice());
    },
    getDataRange: function () { return { getValues: function () { return rows.map(function (r) { return r.slice(); }); } }; }
  };
  const registerSheet = {
    deleteRow: function (rowIndex) {
      register.splice(rowIndex - 1, 1);
    },
    appendRow: function (row) {
      registerAppended.push(row);
      register.push(row.slice());
    },
    getDataRange: function () { return { getValues: function () { return register.map(function (r) { return r.slice(); }); } }; }
  };
  const ss = {
    getSheetByName: function (name) {
      if (name === 'Programme') return sheet;
      if (name === 'ProgrammeRegister_Map') return registerSheet;
      return options.extraTabs && options.extraTabs[name] ? {} : null;
    },
    insertSheet: function (name) {
      inserted.push(name);
      return { __tab: name };
    }
  };
  return {
    rows: rows, appended: appended, registerAppended: registerAppended,
    inserted: inserted, seeded: seeded, ss: ss
  };
}

function baseOverrides(harness, roles) {
  return {
    requireLogin_: function () { return { email: 'pps@unisza.edu.my', name: 'PPS', faculty: 'PPS' }; },
    ppsEditorRoles_: function () { return roles === undefined ? ['PPA'] : roles; },
    programmeSpreadsheet_: function () { return harness.ss; },
    seedProgrammeTab_: function (tab) { harness.seeded.push(tab.__tab); },
    SpreadsheetApp: { flush: function () {} },
    CacheService: { getScriptCache: function () { return { remove: function () {} }; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } },
    getProgrammes_: function () {
      return harness.rows.slice(1).map(function (row) {
        return {
          mqaCode: row[2], nameMy: row[0], name: row[1], progCode: row[4],
          faculty: row[7], facultyFull: row[6],
          role: row[9] || 'Pemilik', ownerFaculty: row[10] || row[7]
        };
      });
    }
  };
}

// 1. Only PPS roles may add programmes.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness, []));
  assert.throws(function () {
    app.createProgrammeApi({ nameMy: 'A', name: 'B', mqaCode: 'MQA/X1', faculty: 'FBK', facultyFull: 'F' }, 'tok');
  }, /Hanya peranan PPS/);
  assert.strictEqual(harness.appended.length, 0, 'nothing is written without the role');
}

// 2. Required fields are validated before any write.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.createProgrammeApi({ nameMy: 'A', name: 'B', mqaCode: '', faculty: 'FBK', facultyFull: 'F' }, 'tok');
  }, /Nama BM, nama EN dan MQA code wajib/);
  assert.strictEqual(harness.appended.length, 0);
}

// 3. A duplicate MQA code is refused, pointing at the sharing action instead.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.createProgrammeApi({ nameMy: 'A', name: 'B', mqaCode: 'mqa/fa5572', faculty: 'FPI', facultyFull: 'F' }, 'tok');
  }, /sudah wujud[\s\S]*Tambah fakulti berkongsi/);
  assert.strictEqual(harness.appended.length, 0);
}

// 4. A new programme writes the documented row layout and seeds its tab.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  const result = app.createProgrammeApi({
    nameMy: 'Sarjana Sains Data', name: 'Master of Data Science', mqaCode: 'MQA/FA9001',
    progCode: 'GT9001', registerCode: 'gt9001', nec: '0611', accreditation: '1 Jan 2026', mode: 'Coursework',
    faculty: 'fik', facultyFull: 'FACULTY OF INFORMATICS AND COMPUTING'
  }, 'tok');

  assert.strictEqual(harness.appended.length, 1);
  const row = harness.appended[0];
  assert.strictEqual(row[0], 'Sarjana Sains Data');
  assert.strictEqual(row[1], 'Master of Data Science');
  assert.strictEqual(row[2], 'MQA/FA9001');
  assert.strictEqual(row[4], 'GT9001');
  assert.strictEqual(row[6], 'FACULTY OF INFORMATICS AND COMPUTING (FIK)', 'the faculty code is appended');
  assert.strictEqual(row[7], 'FIK', 'the faculty code is normalised to upper case');
  assert.strictEqual(row[9], 'Pemilik', 'a new programme is the owner row');
  assert.strictEqual(row[11], 'Coursework');
  assert.deepStrictEqual(harness.inserted, ['MQA/FA9001'], 'tab name follows the existing MQA code convention');
  assert.deepStrictEqual(harness.seeded, ['MQA/FA9001'], 'the tab gets the PEO/PLO headers');
  assert.strictEqual(result.mqaCode, 'MQA/FA9001');
  assert.strictEqual(result.registerCode, 'GT9001', 'the register code is normalised to upper case');

  assert.strictEqual(harness.registerAppended.length, 1, 'the register row is written');
  const reg = harness.registerAppended[0];
  assert.strictEqual(reg[0], 'GT9001', 'KOD DAFTAR is the supplied code');
  assert.strictEqual(reg[1], 'BARU');
  assert.strictEqual(reg[3], 'Sarjana Sains Data');
  assert.strictEqual(reg[4], 'Master of Data Science');
  assert.strictEqual(reg[5], 'FACULTY OF INFORMATICS AND COMPUTING (FIK)');
  assert.strictEqual(reg[6], 'Coursework');
  assert.strictEqual(reg[7], '0611');
  assert.strictEqual(reg[8], 'AKTIF');
  assert.strictEqual(reg[9], 'YA');
  assert.strictEqual(reg[10], 'MQA/FA9001');
}

// 4a. A register row that already matches this programme and faculty is reused.
{
  const register = [REGISTER_HEADER, ['GB5005', 'BARU', '', 'Sarjana', 'Master', 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)', 'Research', '0231', 'AKTIF', 'YA', 'MQA/FA5572', '']];
  const harness = makeHarness({ register: register });
  const app = makeApp(baseOverrides(harness));
  const result = app.shareProgrammeFacultyApi({
    mqaCode: 'MQA/FA5572', faculty: 'FPI', registerCode: 'GB5005',
    facultyFull: 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES'
  }, 'tok');
  assert.strictEqual(result.registerCode, 'GB5005');
  assert.strictEqual(harness.registerAppended.length, 0, 'the existing register row is not duplicated');
}

// 4b. A Kod Daftar that belongs to another programme is refused.
{
  const register = [REGISTER_HEADER, ['GB5005', 'BARU', '', 'Sarjana', 'Master', 'FACULTY X', 'Research', '0231', 'AKTIF', 'YA', 'MQA/FA5572', '']];
  const harness = makeHarness({ register: register });
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.createProgrammeApi({
      nameMy: 'Sarjana Baharu', name: 'New Master', mqaCode: 'MQA/FA9100', registerCode: 'gb5005',
      faculty: 'FBK', facultyFull: 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)'
    }, 'tok');
  }, /Kod Daftar GB5005 sudah wujud dalam daftar untuk MQA MQA\/FA5572/);
  assert.strictEqual(harness.registerAppended.length, 0);
}

// 4c. Leaving Kod Daftar blank creates the programme without a register row.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  const result = app.createProgrammeApi({
    nameMy: 'Sarjana Tanpa Kod', name: 'Master Without Code', mqaCode: 'MQA/FA9200',
    faculty: 'FBK', facultyFull: 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)'
  }, 'tok');
  assert.strictEqual(result.registerCode, '');
  assert.strictEqual(harness.appended.length, 1);
  assert.strictEqual(harness.registerAppended.length, 0, 'no register row without a code');
}

// 5. An existing tab blocks creation (no orphan row).
{
  const harness = makeHarness({ extraTabs: { 'MQA/FA9002': true } });
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.createProgrammeApi({ nameMy: 'A', name: 'B', mqaCode: 'MQA/FA9002', faculty: 'FBK', facultyFull: 'F' }, 'tok');
  }, /sudah wujud dalam workbook/);
  assert.strictEqual(harness.appended.length, 0);
}

// 6. Sharing requires an existing MQA code.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.shareProgrammeFacultyApi({ mqaCode: 'MQA/NOPE', faculty: 'FPI', facultyFull: 'F' }, 'tok');
  }, /tidak ditemui dalam senarai program/);
  assert.strictEqual(harness.appended.length, 0);
}

// 7. A faculty that already has the code cannot be added twice.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.shareProgrammeFacultyApi({ mqaCode: 'MQA/FA5572', faculty: 'fbk', facultyFull: 'F' }, 'tok');
  }, /sudah mempunyai program/);
  assert.strictEqual(harness.appended.length, 0);
}

// 8. Sharing copies the owner metadata and records the partner role.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  const result = app.shareProgrammeFacultyApi({
    mqaCode: 'MQA/FA5572', faculty: 'fpi', registerCode: 'gb5010',
    facultyFull: 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES'
  }, 'tok');

  assert.strictEqual(harness.appended.length, 1);
  const row = harness.appended[0];
  assert.strictEqual(row[1], 'Master of Arabic Language Studies', 'the programme name is copied from the owner');
  assert.strictEqual(row[7], 'FPI');
  assert.strictEqual(row[8], 'Ya', 'sharing flag set');
  assert.strictEqual(row[9], 'Berkongsi');
  assert.strictEqual(row[10], 'FBK', 'the owning faculty is recorded');
  assert.strictEqual(result.ownerFaculty, 'FBK');
  assert.strictEqual(result.registerCode, 'GB5010');
  assert.strictEqual(harness.registerAppended.length, 1, 'the sharing faculty gets its own register row');
  const reg = harness.registerAppended[0];
  assert.strictEqual(reg[0], 'GB5010');
  assert.strictEqual(reg[5], 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)');
  assert.strictEqual(reg[10], 'MQA/FA5572');
  assert.deepStrictEqual(harness.inserted, [], 'the partner tab is created lazily on first access');
}

// 9. A duplicate Kod Daftar is refused before ANY row is written.
{
  const register = [REGISTER_HEADER, ['GB5005', 'BARU', '', 'Sarjana', 'Master', 'FACULTY X', 'Research', '0231', 'AKTIF', 'YA', 'MQA/FA5572', '']];
  const harness = makeHarness({ register: register });
  const app = makeApp(baseOverrides(harness));
  assert.throws(function () {
    app.shareProgrammeFacultyApi({
      mqaCode: 'MQA/FA5572', faculty: 'FPI', registerCode: 'GB5005',
      facultyFull: 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES'
    }, 'tok');
  }, /Kod Daftar GB5005 sudah wujud/);
  assert.strictEqual(harness.appended.length, 0, 'no programme row is left behind');
  assert.strictEqual(harness.registerAppended.length, 0, 'no register row is written');
}

// 10. The faculty label always carries its code in brackets.
{
  const harness = makeHarness({});
  const app = makeApp(baseOverrides(harness));
  app.shareProgrammeFacultyApi({
    mqaCode: 'MQA/FA5572', faculty: 'FPI', facultyFull: 'faculty of islamic contemporary studies'
  }, 'tok');
  assert.strictEqual(harness.appended[0][6], 'faculty of islamic contemporary studies (FPI)',
    'the code suffix is appended for consistent grouping');
}

// 11. Removing a faculty row is precise and refuses the last row.
{
  const rows = PROGRAMME_ROWS.concat([
    ['Sarjana Pengajian Bahasa Arab', 'Master of Arabic Language Studies', 'MQA/FA5572', '0231', 'GB5006', '5 Jun 2013', 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)', 'FPI', 'Ya', 'Berkongsi', 'FBK', 'Research']
  ]);
  const harness = makeHarness({ rows: rows });
  const app = makeApp(baseOverrides(harness));
  const result = app.removeProgrammeFacultyApi({ mqaCode: 'mqa/fa5572', faculty: 'fpi' }, 'tok');
  assert.strictEqual(result.faculty, 'FPI');
  assert.strictEqual(harness.rows.length, 2, 'only the partner row is removed');

  const single = makeHarness({});
  const singleApp = makeApp(baseOverrides(single));
  assert.throws(function () {
    singleApp.removeProgrammeFacultyApi({ mqaCode: 'MQA/FA5572', faculty: 'FBK' }, 'tok');
  }, /satu-satunya baris/);
  assert.strictEqual(single.rows.length, 2, 'the last row is kept');
}

console.log('programme intake contract: OK');
