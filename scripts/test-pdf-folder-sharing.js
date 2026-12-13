/**
 * PDF folder sharing contract (gas/Code.js).
 *
 * Aman asked for Drive viewer access on the PDF folder for every registered
 * account (2026-12-13). The action must be idempotent, domain-only, and must
 * never open the programme workbook.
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

function fakeFolder(existing) {
  const viewers = (existing || []).map(function (email) {
    return { getEmail: function () { return email; } };
  });
  const granted = [];
  return {
    granted: granted,
    getViewers: function () { return viewers; },
    addViewer: function (email) {
      if (email.indexOf('blocked@') === 0) throw new Error('Cannot share with ' + email);
      granted.push(email);
    }
  };
}

// 1. Every registered domain account gets viewer access once.
{
  const folder = fakeFolder([]);
  const app = makeApp({
    requireReviewManager_: function () { return {}; },
    requireLogin_: function () { return { email: 'admin@unisza.edu.my' }; },
    getPdfFolder_: function () { return folder; },
    userDirectoryEntries_: function () {
      return [
        { email: 'a@unisza.edu.my' },
        { email: 'A@UNISZA.EDU.MY' },
        { email: 'outside@gmail.com' },
        { email: '' }
      ];
    },
    adminDirectoryEntries_: function () {
      return [{ email: 'penyelaras@unisza.edu.my' }, { email: 'a@unisza.edu.my' }];
    },
    SpreadsheetApp: { flush: function () {} }
  });

  const result = app.sharePdfFolderWithDirectoryApi('tok');
  assert.deepStrictEqual(folder.granted.sort(), ['a@unisza.edu.my', 'penyelaras@unisza.edu.my'],
    'domain accounts only, duplicates removed');
  assert.strictEqual(result.registered, 2);
  assert.strictEqual(result.added, 2);
  assert.strictEqual(result.already, 0);
  assert.strictEqual(result.ok, true);
}

// 2. Re-running only adds accounts that are still missing.
{
  const folder = fakeFolder(['a@unisza.edu.my']);
  const app = makeApp({
    requireReviewManager_: function () { return {}; },
    requireLogin_: function () { return { email: 'admin@unisza.edu.my' }; },
    getPdfFolder_: function () { return folder; },
    userDirectoryEntries_: function () { return [{ email: 'a@unisza.edu.my' }, { email: 'b@unisza.edu.my' }]; },
    adminDirectoryEntries_: function () { return []; },
    SpreadsheetApp: { flush: function () {} }
  });

  const result = app.sharePdfFolderWithDirectoryApi('tok');
  assert.deepStrictEqual(folder.granted, ['b@unisza.edu.my'], 'the existing viewer is not added twice');
  assert.strictEqual(result.already, 1);
  assert.strictEqual(result.added, 1);
}

// 3. A failure for one address is reported, not fatal.
{
  const folder = fakeFolder([]);
  const app = makeApp({
    requireReviewManager_: function () { return {}; },
    requireLogin_: function () { return { email: 'admin@unisza.edu.my' }; },
    getPdfFolder_: function () { return folder; },
    userDirectoryEntries_: function () { return [{ email: 'blocked@unisza.edu.my' }, { email: 'ok@unisza.edu.my' }]; },
    adminDirectoryEntries_: function () { return []; },
    SpreadsheetApp: { flush: function () {} }
  });

  const result = app.sharePdfFolderWithDirectoryApi('tok');
  assert.deepStrictEqual(folder.granted, ['ok@unisza.edu.my']);
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.ok, false, 'the error is surfaced');
  assert.ok(/blocked@unisza\.edu\.my/.test(result.errors[0]), 'the failing address is named');
}

// 4. The workbook is never shared by this action.
{
  const server = source;
  const share = server.slice(server.indexOf('function sharePdfFolderWithDirectoryApi'));
  assert.ok(/getPdfFolder_\(\)/.test(share), 'the PDF folder is the target');
  assert.ok(!/PROGRAMME_SPREADSHEET_ID_/.test(share.slice(0, 900)), 'the workbook is not touched');
  assert.ok(/requireReviewManager_/.test(share), 'only review managers may run it');
}

console.log('PDF folder sharing contract: OK');
