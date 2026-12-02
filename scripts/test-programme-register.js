/**
 * Programme register contract (gas/Code.js).
 *
 * The workbook, cache and session helpers are stubbed so the test proves the
 * migration rules (old P codes hidden once their G partner exists), the facet
 * counts, the sheet deep links and the permission levels without touching the
 * production workbook.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

const REGISTER_HEADER = ['BIL', 'KOD DAFTAR', 'JENIS KOD', 'KOD PASANGAN', 'NAMA PROGRAM BM',
  'NAMA PROGRAM BI', 'FAKULTI', 'KAEDAH', 'KOD NEC', 'STATUS DAFTAR', 'ADA DALAM APP',
  'MQA CODE (APP)', 'KOD DALAM APP', 'PADANAN', 'TINDAKAN', 'NOTA'];

// [BIL, KOD, JENIS, PASANGAN, BM, BI, FAKULTI, KAEDAH, NEC, STATUS, ADA, MQA, KODAPP, PADANAN, TINDAKAN]
const REGISTER_ROWS = [
  ['1', 'GB5004', 'Semasa (G)', 'PB5004', 'SARJANA PENGAJIAN BAHASA INGGERIS', 'MASTER OF ENGLISH LANGUAGE STUDIES',
    'FAKULTI BAHASA DAN KOMUNIKASI', 'RESEARCH', '0231', 'AKTIF', 'Ya', 'MQA/FA5571', 'GB5004', 'Kod pasangan', 'Tukar kod app: PB5004 → GB5004'],
  ['2', 'PB5004', 'Lama (P)', 'GB5004', 'SARJANA PENGAJIAN BAHASA INGGERIS', 'MASTER OF ENGLISH LANGUAGE STUDIES',
    'FAKULTI BAHASA DAN KOMUNIKASI', 'RESEARCH', '0231', 'TIDAK AKTIF', 'Tidak', '', '', 'Kod pasangan', 'Semak manual / tiada padanan'],
  ['3', 'GB5005', 'Semasa (G)', 'PB5005', 'SARJANA PENGAJIAN BAHASA ARAB', 'MASTER OF ARABIC LANGUAGE STUDIES',
    'FAKULTI BAHASA DAN KOMUNIKASI', 'RESEARCH', '0231', 'AKTIF', 'Ya', 'MQA/FA5572', 'GB5005', 'Kod pasangan', 'App sudah guna kod semasa'],
  ['4', 'PT5012', 'Lama (P)', '', 'SARJANA SAINS STATISTIK', 'MASTER OF SCIENCE IN STATISTICS',
    'FAKULTI INFORMATIK & KOMPUTERAN', 'RESEARCH', '0462', 'TIDAK AKTIF', 'Tidak', '', '', 'Tiada', 'Semak manual / tiada padanan']
];

const PROGRAMME_HEADER = ['NAMA BM', 'NAMA BI', 'MQA', 'NEC', 'KOD', 'AKREDITASI', 'FAKULTI PENUH', 'SINGKATAN', '', 'PERANAN', 'PEMILIK', 'MOD'];
const PROGRAMME_ROWS = [
  ['Sarjana Pengajian Bahasa Inggeris', 'Master of English', 'MQA/FA5571', '0231', 'GB5004', '', 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)', 'FBK', '', 'Pemilik', 'FBK', 'Research'],
  ['Sarjana Pengajian Bahasa Inggeris', 'Master of English', 'MQA/FA5571', '0231', 'GB5004', '', 'FACULTY OF BUSINESS AND MANAGEMENT (FPP)', 'FPP', '', 'Berkongsi', 'FBK', 'Research']
];

const VERIFY_HEADER = ['BIL', 'FAKULTI', 'PTj', 'KOD DAFTAR', 'NAMA', 'KAEDAH', 'NEC', 'STATUS', 'ISU'];
const VERIFY_ROWS = [
  ['1', 'FAKULTI INFORMATIK & KOMPUTERAN', 'FIK', 'PT5012', 'SARJANA SAINS STATISTIK', 'RESEARCH', '0462', 'TIDAK AKTIF', 'Tiada padanan kod']
];

function sheet(values, id) {
  return {
    values: values,
    getDataRange: function () { return { getValues: function () { return values; } }; },
    getSheetId: function () { return id; },
    appendRow: function (row) { values.push(row); },
    getLastRow: function () { return values.length; }
  };
}

function makeApp(overrides) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);
  const sheets = {
    ProgrammeRegister_Map: sheet([REGISTER_HEADER].concat(REGISTER_ROWS), 1323998467),
    Programme: sheet([PROGRAMME_HEADER].concat(PROGRAMME_ROWS), 2128268081),
    ProgrammeRegister_Verify: sheet([VERIFY_HEADER].concat(VERIFY_ROWS), 891276063)
  };
  const cache = {};
  context.CacheService = {
    getScriptCache: function () {
      return {
        get: function (key) { return cache[key] === undefined ? null : cache[key]; },
        put: function (key, value) { cache[key] = value; },
        remove: function (key) { delete cache[key]; }
      };
    }
  };
  context.programmeSpreadsheet_ = function () {
    return {
      getSheetByName: function (name) { return sheets[name] || null; },
      insertSheet: function (name) { sheets[name] = sheet([], 9001); return sheets[name]; }
    };
  };
  context.Utilities = {
    formatDate: function () { return '2 Dis 2026, 11:00'; }
  };
  context.getProgrammes_ = function () {
    return PROGRAMME_ROWS.map(function (row) {
      return { mqaCode: row[2], progCode: row[4], facultyFull: row[6], faculty: row[7], role: row[9] };
    });
  };
  Object.assign(context, overrides || {});
  return context;
}

// 1. Default payload hides the superseded P code and counts one code per programme.
{
  const app = makeApp();
  const payload = app.programmeRegisterPayload_(false);
  assert.strictEqual(payload.rows.length, 3, 'GB5004, GB5005 and the unpaired PT5012 remain');
  // Values come from the vm realm: compare their JSON shape, not identity.
  assert.strictEqual(JSON.stringify(payload.totals),
    JSON.stringify({ programmes: 3, active: 2, inactive: 1, noApp: 1, action: 2 }));
  const gb = payload.rows.filter(function (row) { return row.kod === 'GB5004'; })[0];
  assert.strictEqual(gb.oldCode, 'PB5004', 'the superseded code is kept as a caption');
  assert.strictEqual(gb.aktif, true);
  assert.strictEqual(gb.facultyCode, 'FBK', 'faculty code comes from the app table');
}

// 2. A PPS editor can still ask for the old rows.
{
  const app = makeApp();
  const payload = app.programmeRegisterPayload_(true);
  assert.strictEqual(payload.rows.length, 4, 'the old P row comes back for PPS');
  assert.strictEqual(payload.rows.filter(function (r) { return r.isOldCode; }).length, 2);
}

// 3. Unpaired old codes are never hidden.
{
  const app = makeApp();
  const payload = app.programmeRegisterPayload_(false);
  assert.ok(payload.rows.some(function (row) { return row.kod === 'PT5012'; }), 'PT5012 has no pair and stays');
}

// 3b. Malay register names map to the app's faculty codes.
{
  const app = makeApp();
  assert.strictEqual(app.registerFacultyCode_('FAKULTI BAHASA DAN KOMUNIKASI'), 'FBK');
  assert.strictEqual(app.registerFacultyCode_('FAKULTI REKA BENTUK INOVATIF DAN TEKNOLOGI'), 'FRIT');
  assert.strictEqual(app.registerFacultyCode_('FAKULTI BARU TANPA KOD'), 'FBTK');
}

// 4. Sheet links point at the exact row that needs the fix.
{
  const app = makeApp();
  const payload = app.programmeRegisterPayload_(false);
  assert.strictEqual(payload.links.programmeGid, 2128268081);
  assert.strictEqual(payload.links.verifyGid, 891276063);
  assert.strictEqual(payload.links.mapGid, 1323998467);
  assert.strictEqual(payload.links.appRows['MQA/FA5571'], 2, 'Programme row for the MQA');
  assert.strictEqual(payload.links.verifyRows['PT5012'], 2, 'Verify row for the register code');
}

// 5. TINDAKAN decides whether work is still needed.
{
  const app = makeApp();
  assert.strictEqual(app.registerNeedsAction_('Tukar kod app: PB5004 → GB5004'), true);
  assert.strictEqual(app.registerNeedsAction_('Semak manual / tiada padanan'), true);
  assert.strictEqual(app.registerNeedsAction_('App sudah guna kod semasa'), false);
  assert.strictEqual(app.registerNeedsAction_(''), false);
}

// 6. Permission levels: PPS > owner > sharing > read only.
{
  const app = makeApp();
  app.ppsEditorRoles_ = function (session) { return session.pps ? ['PJK'] : []; };
  const owner = { faculty: 'FBK' };
  const appRows = [{ faculty: 'FBK' }, { faculty: 'FPP' }];
  assert.strictEqual(app.registerPermission_({ email: 'a@x', faculty: 'FPP', pps: true }, owner, appRows).level, 'pps');
  assert.strictEqual(app.registerPermission_({ email: 'b@x', faculty: 'FBK' }, owner, appRows).level, 'owner');
  assert.strictEqual(app.registerPermission_({ email: 'c@x', faculty: 'FPP' }, owner, appRows).level, 'partner');
  assert.strictEqual(app.registerPermission_({ email: 'd@x', faculty: 'FKI' }, owner, appRows).level, 'other');
  assert.strictEqual(app.registerPermission_({ email: 'd@x', faculty: 'FKI' }, owner, appRows).canEdit, false);
}

// 7. The programme page groups register codes with the owner/sharing faculties.
{
  const app = makeApp();
  app.requireLogin_ = function () { return { email: 'a@x', faculty: 'FBK' }; };
  app.ppsEditorRoles_ = function () { return []; };
  app.getProgrammeRegisterApi = function () { return null; };
  const programme = app.getRegisterProgrammeApi('tok', 'MQA/FA5571');
  assert.strictEqual(programme.mqaCode, 'MQA/FA5571');
  assert.strictEqual(programme.rows.length, 1, 'only the G code is listed');
  assert.strictEqual(programme.owner.faculty, 'FBK');
  assert.strictEqual(JSON.stringify(programme.sharing.map(function (f) { return f.faculty; })), '["FPP"]');
  assert.strictEqual(programme.permission.level, 'owner');
}

// 8. Superuser detection uses the user object, not the {user, token} wrapper.
{
  const app = makeApp();
  app.ppsEditorRoles_ = function (session) {
    return session && session.email === 'sup@unisza.edu.my' ? ['TDA_PPS'] : [];
  };
  const superuser = { email: 'sup@unisza.edu.my', faculty: 'ADMIN', isAdmin: true };
  const normal = { email: 'lecturer@unisza.edu.my', faculty: 'FBK', isAdmin: false };
  const wrapper = { user: superuser, token: 'tok' };

  assert.strictEqual(app.registerIsSuperuser_(superuser), true, 'PPS role holder is a superuser');
  assert.strictEqual(app.registerIsSuperuser_(normal), false, 'a faculty user is not a superuser');
  assert.strictEqual(app.registerIsSuperuser_(null), false, 'no user means no superuser');
  assert.strictEqual(JSON.stringify(app.ppsEditorRoles_(wrapper)), '[]',
    'the {user, token} wrapper has no email — this was the original bug');
  assert.strictEqual(app.registerIsSuperuser_(wrapper.user), true,
    'the wrapper user is still detected when passed directly');
}

// 9. A superuser can confirm a mapping; the sheet TINDAKAN is not rewritten.
{
  const app = makeApp();
  app.requireLogin_ = function () { return { email: 'sup@unisza.edu.my', name: 'DR SUP', faculty: 'ADMIN', isAdmin: true }; };
  app.ppsEditorRoles_ = function () { return ['TDA_PPS']; };
  app.SpreadsheetApp = { flush: function () {} };
  const before = app.programmeRegisterPayload_(false);
  assert.strictEqual(before.totals.action, 2, 'two rows need action before the decision');

  const after = app.saveRegisterDecisionApi({ kod: 'GB5004', decision: 'confirmed' }, 'tok');
  const row = after.rows.filter(function (r) { return r.kod === 'GB5004'; })[0];
  assert.strictEqual(row.confirmed, true, 'the row is confirmed');
  assert.strictEqual(row.needsAction, false, 'a confirmed row no longer needs action');
  assert.strictEqual(row.confirmedBy, 'DR SUP');
  assert.strictEqual(after.totals.action, 1, 'the action count drops');

  const decisions = app.programmeSpreadsheet_().getSheetByName('ProgrammeRegister_Decisions').values;
  assert.strictEqual(decisions.length, 2, 'header + one decision row');
  assert.strictEqual(decisions[1][1], 'GB5004');
  assert.strictEqual(decisions[1][2], 'confirmed');
  assert.strictEqual(decisions[1][8], 'Tukar kod app: PB5004 → GB5004', 'the original TINDAKAN is kept for audit');
}

// 10. Only superusers may confirm.
{
  const app = makeApp();
  app.requireLogin_ = function () { return { email: 'lecturer@unisza.edu.my', name: 'LECTURER', faculty: 'FBK' }; };
  app.ppsEditorRoles_ = function () { return []; };
  assert.throws(function () {
    app.saveRegisterDecisionApi({ kod: 'GB5004' }, 'tok');
  }, /superusers/);
}

// 11. The directory shows the register (G) code, matched by MQA + faculty.
{
  const app = makeApp();
  const programmes = [
    { mqaCode: 'MQA/FA5571', faculty: 'FBK', progCode: 'PB5004' },
    { mqaCode: 'MQA/FA5572', faculty: 'FPP', progCode: 'PB5005' },
    { mqaCode: 'MQA/FA9999', faculty: 'FKI', progCode: 'PX9999' }
  ];
  const mapped = app.attachRegisterCodes_(programmes);
  assert.strictEqual(mapped[0].registerCode, 'GB5004', 'same faculty: exact match');
  assert.strictEqual(mapped[1].registerCode, 'GB5005', 'other faculty: falls back to the MQA code');
  assert.strictEqual(mapped[2].registerCode, '', 'no register row leaves the stored code alone');
  assert.strictEqual(mapped[0].progCode, 'PB5004', 'the stored programme code is never rewritten');
}

console.log('programme register contract: OK');
