/**
 * Single-workbook guard for the programme monitoring web app (gas/Code.js).
 *
 * The app was consolidated onto one spreadsheet: programme records, the USER /
 * ADMIN login directory and the PDF destination all belong to the same
 * workbook. This test fails if a second spreadsheet ID is reintroduced, if the
 * directory readers bypass programmeSpreadsheet_(), or if the PDF folder
 * constant drifts.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const WORKBOOK_ID = '1w5xrwoLJ7HpSZ_emgwqoGr-YcRVb7Zuq3KuDSmhUf6o';
const GRADUATE_SCHOOL_DIRECTORY_ID = '1CZyEFe7VqEWp8V4UYnQ-6fQMATDF0X0JUN09XbWmfrQ';
const PDF_FOLDER_ID = '1W6FeqkIyIj_rTi8IzrbM7DLb1qprAX57';
const REVIEW_SHEET_ID = '13mDnI1bHixSzyhmxIRKLNvRFSwhQTWFdHRML0FzITHA';

const source = fs.readFileSync('gas/Code.js', 'utf8');

function makeSheet(values) {
  return {
    getDataRange: function() {
      return { getValues: function() { return values; } };
    }
  };
}

let activeEmail = '';

function loadApp(sheets, openedIds) {
  const spreadsheet = {
    getSheetByName: function(name) { return sheets[name] || null; }
  };
  const cache = {};
  const context = {
    console: console,
    SpreadsheetApp: {
      openById: function(id) {
        openedIds.push(id);
        if (id !== WORKBOOK_ID) throw new Error('Unexpected workbook: ' + id);
        return spreadsheet;
      }
    },
    CacheService: {
      getScriptCache: function() {
        return {
          get: function(key) { return cache[key] || null; },
          put: function(key, value) { cache[key] = value; }
        };
      }
    },
    Utilities: {
      getUuid: function() {
        return '00000000-0000-4000-8000-' + String(Math.random()).slice(2, 14);
      }
    },
    Session: {
      getActiveUser: function() {
        return { getEmail: function() { return activeEmail; } };
      }
    }
  };
  vm.runInNewContext(source, context);
  return context;
}

const userRows = [
  ['Faculty', 'Graduate Coordinator', 'Graduate Coordinator Email', 'Position'],
  ['  FBK  ', '  DR. COORDINATOR  ', '  coordinator@unisza.edu.my  ', 'Graduate Coordinator'],
  ['FBK', 'FACULTY PIC', 'pic@unisza.edu.my', 'Faculty PIC']
];
const adminRows = [
  ['Name', 'Email', 'Position'],
  ['DR. DEAN', 'dean@unisza.edu.my', 'Dean'],
  ['DR. NO EMAIL', '', 'Deputy Dean (Academic)']
];

// 1. Exactly one spreadsheet ID literal, and it is the agreed workbook.
const idLiterals = [...source.matchAll(/'(\d{1,3}[\w-]{20,})'/g)]
  .map(function(match) { return match[1]; })
  .filter(function(value) { return /^[A-Za-z0-9_-]{30,}$/.test(value); });
const uniqueIds = Array.from(new Set(idLiterals));
assert.deepStrictEqual(
  uniqueIds.sort(),
  [WORKBOOK_ID, PDF_FOLDER_ID, REVIEW_SHEET_ID].sort(),
  'gas/Code.js must reference the workbook, the PDF folder and the review register only'
);
assert(
  source.indexOf(GRADUATE_SCHOOL_DIRECTORY_ID) === -1,
  'The retired Graduate School directory spreadsheet must not be referenced'
);
assert(
  source.indexOf("var PROGRAMME_SPREADSHEET_ID_ = '" + WORKBOOK_ID + "'") !== -1,
  'PROGRAMME_SPREADSHEET_ID_ must point at the app workbook'
);
assert(
  source.indexOf("var PDF_FOLDER_ID_ = '" + PDF_FOLDER_ID + "'") !== -1,
  'PDF_FOLDER_ID_ must stay unchanged'
);

// 2. Directory readers must go through the shared workbook accessor.
const directoryOpeners = source.match(/SpreadsheetApp\.openById\(([^)]*)\)/g) || [];
assert.deepStrictEqual(
  directoryOpeners,
  ['SpreadsheetApp.openById(REVIEW_SHEET_TARGET_ID_)', 'SpreadsheetApp.openById(PROGRAMME_SPREADSHEET_ID_)', 'SpreadsheetApp.openById(REVIEW_SHEET_TARGET_ID_)'],
  'Only the app workbook and the review register may be opened directly'
);
assert(
  /function userDirectoryEntries_\(\) \{\s*var sheet = programmeSpreadsheet_\(\)/.test(source),
  'userDirectoryEntries_ must read the shared workbook'
);
assert(
  /function adminDirectoryEntries_\(\) \{\s*var sheet = programmeSpreadsheet_\(\)/.test(source),
  'adminDirectoryEntries_ must read the shared workbook'
);

// 3. PDF generation must still resolve the configured destination folder.
assert(
  /function getPdfFolder_\(\) \{\s*var folder = DriveApp\.getFolderById\(PDF_FOLDER_ID_\)/.test(source),
  'getPdfFolder_ must use PDF_FOLDER_ID_'
);

// 4. Runtime behaviour against a stubbed workbook.
const openedIds = [];
const app = loadApp({ USER: makeSheet(userRows), ADMIN: makeSheet(adminRows) }, openedIds);

const users = app.userDirectoryEntries_();
assert.strictEqual(users.length, 2, 'Both USER rows should be readable');
assert.strictEqual(users[0].faculty, 'FBK');
assert.strictEqual(users[0].username, 'coordinator');
assert.strictEqual(users[0].position, 'Graduate Coordinator');

const admins = app.adminDirectoryEntries_();
assert.strictEqual(admins.length, 1, 'ADMIN rows without an email are not login accounts');
assert.strictEqual(admins[0].username, 'dean');

activeEmail = 'dean@unisza.edu.my';
const adminWithEmail = app.getGoogleSessionApi();
assert.strictEqual(adminWithEmail.ok, true, 'An ADMIN email must sign in');
assert.strictEqual(adminWithEmail.user.isAdmin, true);
assert.strictEqual(app.requireLogin_(adminWithEmail.token).email, 'dean@unisza.edu.my');

activeEmail = 'COORDINATOR@UNISZA.EDU.MY';
const userSession = app.getGoogleSessionApi();
assert.strictEqual(userSession.ok, true, 'Directory lookup must be case-insensitive');
assert.strictEqual(userSession.user.isAdmin, false);
assert.strictEqual(userSession.user.faculty, 'FBK');

activeEmail = 'outsider@gmail.com';
const wrongDomain = app.getGoogleSessionApi();
assert.strictEqual(wrongDomain.ok, false);
assert.strictEqual(wrongDomain.reason, 'wrong_domain');

activeEmail = 'unlisted@unisza.edu.my';
const notRegistered = app.getGoogleSessionApi();
assert.strictEqual(notRegistered.ok, false);
assert.strictEqual(notRegistered.reason, 'not_registered');

activeEmail = '';
const noSession = app.getGoogleSessionApi();
assert.strictEqual(noSession.ok, false);
assert.strictEqual(noSession.reason, 'no_google_session');

// Passwords and dropdown logins must be gone for good.
assert(source.indexOf('function loginApi') === -1, 'Username/password login must not exist');
assert(source.indexOf('getLoginDirectoryApi') === -1, 'Directory dropdown endpoint must not exist');

// 5. Directory and programme data share ONE workbook open.
assert.deepStrictEqual(
  Array.from(new Set(openedIds)),
  [WORKBOOK_ID],
  'USER and ADMIN must be read from the same workbook as the programme data'
);

// 6. Multi-page routing: real URLs, server-resolved session, no SPA view switch.
assert(
  /if \(page === 'detail'\)/.test(source) && /renderProgrammeDetailPage_/.test(source),
  'doGet must route the detail page'
);
assert(
  /if \(!session\.ok\) \{[\s\S]*?return renderAccessPage_\(session\);/.test(source),
  'doGet must render the access page before any data work'
);

// Domain-only deployment (Aman, 2026-12-10). Outside accounts are stopped by
// Google before doGet runs, so the in-app prompt below only applies if the
// deployment is ever reopened to any Google account.
const manifest = JSON.parse(fs.readFileSync('gas/appsscript.json', 'utf8'));
assert.strictEqual(manifest.webapp.access, 'DOMAIN', 'Deployment must stay inside the UniSZA domain');
assert.strictEqual(manifest.webapp.executeAs, 'USER_DEPLOYING');
assert(/accounts\.google\.com\/AccountChooser\?continue=/.test(source), 'Access page must offer an account chooser');
const accessPage = fs.readFileSync('gas/AccessDenied.html', 'utf8');
assert(accessPage.indexOf('Pilih akaun Google UniSZA') !== -1, 'Access page must show the UniSZA sign-in button');
assert(accessPage.indexOf('signInUrl') !== -1, 'Access page must use the injected sign-in URL');
assert(
  source.indexOf('function renderAccessPage_') !== -1,
  'AccessDenied page renderer must exist'
);

const templates = ['Index.html', 'Styles.html', 'AppJs.html', 'PageProgrammes.html', 'PageProgrammeDetail.html', 'AccessDenied.html'];
templates.forEach(function(file) {
  assert(fs.existsSync('gas/' + file), 'missing template gas/' + file);
});

const index = fs.readFileSync('gas/Index.html', 'utf8');
assert(index.indexOf("include(pageFile)") !== -1, 'Index.html must include the routed page');
assert(index.indexOf('<?!= bootstrap ?>') !== -1, 'Index.html must inject the bootstrap payload');
assert(index.indexOf("include('Styles')") !== -1, 'Index.html must include Styles.html');
assert(index.indexOf('include(appJsFile)') !== -1, 'Index.html must include the page client script');
assert(/template\.appJsFile = bootstrap && bootstrap\.appJs \? bootstrap\.appJs : 'AppJs';/.test(source),
  'Server must default the client script to AppJs');

const appJs = fs.readFileSync('gas/AppJs.html', 'utf8');
assert(appJs.indexOf('currentView') === -1, 'Client must not switch views in memory');
assert(appJs.indexOf('loginApi') === -1, 'Client must not call the removed login');
assert(appJs.indexOf('?page=detail') !== -1, 'Client must link to the detail page URL');
assert(appJs.indexOf('?page=programmes') !== -1, 'Client must link back to the list URL');

const programmesPage = fs.readFileSync('gas/PageProgrammes.html', 'utf8');
assert(programmesPage.indexOf(':href="detailUrl(p)"') !== -1, 'Programme rows must be real links');
const detailPage = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
assert(detailPage.indexOf(':href="listUrl"') !== -1, 'Detail page must link back to the list');

// 7. Injected JSON must not be able to break out of the script tag.
const breakout = app.jsonForScript_({ name: '</script><script>alert(1)</script>' });
assert(breakout.indexOf('</script') === -1, 'jsonForScript_ must escape closing script tags');
assert(breakout.indexOf('\\u003c') !== -1, 'jsonForScript_ must emit unicode escapes');

// 8. Shared MQA codes: owner keeps the code tab, partners get their own tab.
const sharedRows = [
  { mqaCode: 'MQA/FA5589', faculty: 'FBIM', roleRaw: '', ownerFacultyRaw: '' },
  { mqaCode: 'MQA/FA5589', faculty: 'ESERI', roleRaw: '', ownerFacultyRaw: '' },
  { mqaCode: 'MQA/FA1000', faculty: 'FSSG', roleRaw: '', ownerFacultyRaw: '' }
];
app.annotateSharedProgrammes_(sharedRows);
assert.strictEqual(sharedRows[0].role, 'Pemilik', 'First row of a shared code owns the content');
assert.strictEqual(sharedRows[0].isSharedCode, true);
assert.strictEqual(sharedRows[1].role, 'Berkongsi');
assert.strictEqual(sharedRows[1].ownerFaculty, 'FBIM');
assert.strictEqual(sharedRows[2].isSharedCode, false);
assert.strictEqual(sharedRows[2].role, 'Pemilik');

assert.strictEqual(app.programmeTabName_(sharedRows[0]), 'MQA/FA5589');
assert.strictEqual(app.programmeTabName_(sharedRows[1]), 'MQA/FA5589__ESERI', 'Partner gets its own tab');
assert.strictEqual(app.programmeTabName_(sharedRows[2]), 'MQA/FA1000');

// An explicit "Pemilik" in the sheet overrides the first-row default.
const overridden = [
  { mqaCode: 'MQA/FA9', faculty: 'AAA', roleRaw: 'Berkongsi', ownerFacultyRaw: 'BBB' },
  { mqaCode: 'MQA/FA9', faculty: 'BBB', roleRaw: 'Pemilik', ownerFacultyRaw: '' }
];
app.annotateSharedProgrammes_(overridden);
assert.strictEqual(overridden[0].role, 'Berkongsi');
assert.strictEqual(overridden[1].role, 'Pemilik');
assert.strictEqual(overridden[0].ownerFaculty, 'BBB');

// Content comparison drives the "Berbeza dengan fakulti pemilik" badge.
const left = { peos: [{ code: 'PEO1', statement: 'Same text', mqfDomain: 'MQF 1' }], plos: [] };
const sameText = { peos: [{ code: 'PEO1', statement: '  same   TEXT ', mqfDomain: 'mqf 1' }], plos: [] };
const different = { peos: [{ code: 'PEO1', statement: 'Different', mqfDomain: 'MQF 1' }], plos: [] };
assert.strictEqual(app.sameProgrammeContent_(left, sameText), true, 'Whitespace/case must not count as a difference');
assert.strictEqual(app.sameProgrammeContent_(left, different), false);

// Partner content is copied automatically on first access.
assert(source.indexOf('function ensurePartnerCopy_') !== -1, 'Auto-copy helper must exist');
assert(/LockService\.getScriptLock\(\)/.test(source), 'Auto-copy must be serialised with a script lock');
assert(/ownerSheet\.copyTo\(ss\)\.setName\(programme\.tabName\)/.test(source), 'Auto-copy must clone the owner tab');
assert(/function getProgrammeDetailFor_\(programme\) \{\s*ensurePartnerCopy_\(programme\);/.test(source),
  'Reading a detail must ensure the partner copy first');
assert(/function requireOwnProgrammeTab_\(programme\) \{\s*ensurePartnerCopy_\(programme\);/.test(source),
  'Writing must ensure the partner copy first');
assert(source.indexOf('function setupSharedProgrammeRoleColumn') !== -1, 'Role column setup must exist');

const detailMarkup = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
assert(detailMarkup.indexOf('Salin daripada fakulti pemilik') === -1, 'Manual copy button must be gone');
assert(detailMarkup.indexOf("t('role_differs')") !== -1, 'Difference badge must be present');
assert(detailMarkup.indexOf("t('role_same')") !== -1, 'Match badge must be present');

assert(appJs.indexOf('copyFromOwner') === -1, 'Client must not offer a manual copy action');
assert(appJs.indexOf('this.detail.faculty)') !== -1, 'Client must pass the faculty to write APIs');

// 9. PDF register: listed on the dashboard, view-only, no delete path.
assert(source.indexOf("var PDF_LOG_SHEET_NAME_ = 'PDF_Log'") !== -1, 'PDF log sheet must be defined');
assert(/recordPdfInLog_\(file, programme, session, 'generate'\)/.test(source), 'Generation must write a log row');
assert(source.indexOf('setSharing(') === -1, 'Sharing must be managed on the Drive folder, not per file');
assert(/function listPdfLog_\(session(, mqaCode)?\)/.test(source), 'Log reader must exist');
assert(/if \(!session\.isAdmin && String\(record\.Faculty \|\| ''\)\.trim\(\) !== session\.faculty\) return false;/.test(source),
  'Faculty must only see their own PDF rows');
assert(source.indexOf('function backfillPdfLog_') !== -1, 'Historical backfill must exist');
assert(/TDA \(tidak direkod\)/.test(source), 'Historical rows must fall back to the faculty TDA');

// No deletion path may exist for PDFs. The only trashed object is the temporary
// spreadsheet used while building the PDF blob.
assert(source.indexOf('deletePdf') === -1 && source.indexOf('removePdf') === -1, 'No PDF delete API may exist');
const remainder = source
  .replace(/getFileById\((?:tempSs|temp)\.getId\(\)\)\.setTrashed\(true\)/g, '')
  .replace(/stale\.next\(\)\.setTrashed\(true\)/g, '')
  .replace(/existing\.next\(\)\.setTrashed\(true\)/g, '');
assert(remainder.indexOf('.setTrashed(true)') === -1,
  'Only temporary workbooks and the previous mirror may be trashed');

// 12. Excel mirror + email reminders.
assert(source.indexOf('function syncReviewBackup_') !== -1, 'Excel mirror must exist');
assert(source.indexOf('function buildXlsxBlob_') !== -1, 'Mirror must be built as a real .xlsx');
assert(/Utilities\.zip\(\[/.test(source), 'xlsx must be zipped from its XML parts');
assert(source.indexOf('UrlFetchApp') === -1, 'Export must not depend on network access or extra scopes');
assert(/while \(existing\.hasNext\(\)\) existing\.next\(\)\.setTrashed\(true\);/.test(source),
  'The previous mirror must be replaced by a fresh binary file');
assert(/if \(next === REVIEW_STATE_CLOSED_\) \{[\s\S]*?syncReviewBackup_\(\)/.test(source),
  'Closing a cycle must refresh the mirror');
assert(source.indexOf('function sendReviewEmails_') !== -1, 'Email sender must exist');
assert(/GmailApp\.sendEmail\(to, subject/.test(source), 'Emails must go through GmailApp');
// DAF-105: reminders are no longer fired automatically on page load; PPS sends
// them from the Maintenance buttons using the editable template copy.
assert(source.indexOf('maybeSendReviewReminder_') === -1,
  'the automatic page-load reminder must stay removed');
assert(/sendReviewEmailsAllApi/.test(source), 'the manual send-all action must remain');

// 13. Detail sections are accordions, open by default.
const detailMarkup2 = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
['sections.peo', 'sections.plo', 'sections.pdf'].forEach(function (key) {
  assert(detailMarkup2.indexOf('@click="' + key + ' = !' + key + '"') !== -1, key + ' must toggle');
});
assert((detailMarkup2.match(/v-show="sections\./g) || []).length === 3, 'Each section body must be collapsible');
assert(/sections: \{ peo: true, plo: true, pdf: true \}/.test(appJs), 'Sections must start expanded');
assert(/open: true, active: null/.test(appJs), 'Review accordion must start expanded');
assert(/section-toggle/.test(fs.readFileSync('gas/Styles.html', 'utf8')), 'Accordion styling must exist');

// 14. Every template variable used by the admin page must exist in AdminJs.
const adminJs = fs.readFileSync('gas/AdminJs.html', 'utf8');
const adminPage = fs.readFileSync('gas/PageReviewAdmin.html', 'utf8');
['baseUrl', 'sessionToken', 'review', 'directory', 'admins', 'showAdmins', 'adminForm', 'busy', 'error', 'notice'].forEach(function (key) {
  assert(adminJs.indexOf(key + ':') !== -1 || adminJs.indexOf(key + ' =') !== -1, 'AdminJs must define ' + key);
});
assert(adminJs.indexOf('baseUrl: ADMIN_BOOT.baseUrl') !== -1, 'AdminJs must expose baseUrl for the back link');

// 15. Review status belongs to the owner faculty; partners only read it.
assert(/if \(programme\.role === PROGRAMME_ROLE_PARTNER_\) \{/.test(source),
  'Partner programmes must reject submissions');
assert(/canSubmit: !!active && !!session && !isPartner && \(session\.isAdmin \|\| isOwnerFaculty\)/.test(source),
  'Only the owner faculty (or an admin on an owned programme) may submit');
assert(/inheritedFrom: isPartner \? programme\.ownerFaculty : ''/.test(source),
  'Partner payload must report the owner faculty');

console.log('single-workbook guard: OK');
