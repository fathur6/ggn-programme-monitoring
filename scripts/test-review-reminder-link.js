/**
 * Review reminder contract (gas/Code.js).
 *
 * Guards two production defects from 2026-12-12:
 *  1. the reminder linked to the editor /dev URL, which staff cannot open;
 *  2. the reminder could not reach faculties that were already complete, nor a
 *     directory contact with no programme (TDA).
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

// 1. The email link is the published /exec URL, never /dev.
{
  const app = makeApp({
    ScriptApp: { getService: function () { return { getUrl: function () { return 'https://script.google.com/a/unisza.edu.my/macros/s/TESTID/dev'; } }; } }
  });
  const link = app.reviewLinks_();
  assert.ok(link.indexOf('/exec?page=programmes') > -1, 'the reminder link uses /exec: ' + link);
  assert.strictEqual(link.indexOf('/dev'), -1, 'no /dev link reaches staff');
  assert.ok(link.indexOf('AKfycbxHyytzCoaXRdWQzmmDk9pv9wUJ5UIygPtLxG-Wtcj_dPgz4_sjZAwrmaO9dmqJvjq8') > -1,
    'the link points at the official deployment');
}

// 2. Without the constant the URL is still normalised to /exec.
{
  const app = makeApp({
    ScriptApp: { getService: function () { return { getUrl: function () { return 'https://script.google.com/a/unisza.edu.my/macros/s/TESTID/dev'; } }; } }
  });
  app.OFFICIAL_WEBAPP_URL_ = '';
  assert.strictEqual(app.publicAppUrl_(), 'https://script.google.com/a/unisza.edu.my/macros/s/TESTID/exec');
}

// 3. "All recipients" reaches a complete faculty and a contact with no programme.
{
  const period = { PeriodId: 'P2026-12-15', CutoffLabel: '15/12/2026', State: 'Open' };
  const sent = [];
  const contacts = [
    { faculty: 'FBK', name: 'FBK COORDINATOR', email: 'fbk@unisza.edu.my' },
    { faculty: 'TDA', name: 'TIMBALAN DEKAN AKADEMIK', email: 'tda@unisza.edu.my' }
  ];
  const programmes = [
    { mqaCode: 'MQA/FA1', faculty: 'FBK', ownerFaculty: 'FBK', role: 'Pemilik' },
    { mqaCode: 'MQA/FA2', faculty: 'FBK', ownerFaculty: 'FBK', role: 'Pemilik' }
  ];
  const submissions = [{ PeriodId: 'P2026-12-15', MQACode: 'MQA/FA1' }];

  function run(includeComplete) {
    const app = makeApp({
      activeReviewPeriod_: function () { return period; },
      reviewPeriods_: function () { return [period]; },
      getProgrammes_: function () { return programmes; },
      reviewSubmissions_: function () { return submissions; },
      reviewRecipients_: function () { return contacts; },
      deploymentUrl_: function () { return 'https://example.test/exec'; },
      userLanguageFor_: function () { return 'en'; },
      normaliseLang_: function (value) { return value === 'ms' ? 'ms' : 'en'; },
      GmailApp: { sendEmail: function (to, subject, body) { sent.push(to); } },
      ensureReviewPeriodColumns_: function () { return { getDataRange: function () { return { getValues: function () { return [['', ''], ['P2026-12-15', '']]; } }; }, getRange: function () { return { setValue: function () {} }; } }; },
      REVIEW_EMAIL_COPY_: { en: { greeting: 'Hi {name}', reminderLine: 'Closes {date}', faculty: 'Faculty', updated: 'Updated', outstanding: 'Outstanding', link: 'Update at', closing: 'Thank you', signature: 'GS', subjectReminder: 'Reminder', subjectOpen: 'Open' } }
    });
    sent.length = 0;
    const result = app.sendReviewEmails_('reminder', false, { email: 'admin@unisza.edu.my', name: 'ADMIN' }, null, includeComplete);
    return { result: result, sent: sent.slice() };
  }

  const normal = run(false);
  assert.deepStrictEqual(normal.sent, ['fbk@unisza.edu.my'], 'the default reminder reaches the faculty with work left and skips TDA');

  const all = run(true);
  assert.deepStrictEqual(all.sent.sort(), ['fbk@unisza.edu.my', 'tda@unisza.edu.my'], 'all recipients includes both');
  assert.strictEqual(all.result.sent, 2, 'the count reports both messages');
}

console.log('review reminder contract: OK');
