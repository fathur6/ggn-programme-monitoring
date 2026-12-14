/**
 * Email notification templates (DAF-105).
 *
 * The review emails are no longer sent automatically on page load, and their
 * copy is editable per language from the admin console.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

function makeApp(options) {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);

  const rows = (options.rows || [['Lang', 'Field', 'Value']]).map(function (row) { return row.slice(); });
  const sheet = {
    getLastRow: function () { return rows.length; },
    getDataRange: function () { return { getValues: function () { return rows.map(function (r) { return r.slice(); }); } }; },
    getRange: function (row, column, numRows) {
      return {
        setValues: function (values) {
          if (numRows) {
            const start = Math.max(row - 1, rows.length);
            values.forEach(function (valuesRow, index) { rows[start + index] = valuesRow.slice(); });
          }
        },
        setValue: function () {},
        setFontWeight: function () { return this; }
      };
    },
    deleteRow: function (rowIndex) { rows.splice(rowIndex - 1, 1); },
    setFrozenRows: function () {}
  };
  const ss = {
    getSheetByName: function (name) { return name === 'EmailTemplates' ? sheet : null; },
    insertSheet: function () { return sheet; }
  };
  context.programmeSpreadsheet_ = function () { return ss; };
  context.SpreadsheetApp = { flush: function () {} };
  context.requirePpsEditor_ = function (session) { return session; };
  context.requireLogin_ = function () { return options.session || { email: 'pps@unisza.edu.my' }; };
  context.reviewRolesFor_ = function () { return ['PPA']; };
  return { app: context, rows: rows };
}

// 1. The automatic page-load reminder is gone.
{
  assert.ok(!/maybeSendReviewReminder_/.test(source), 'the lazy auto reminder is removed');
  assert.ok(!/maybeSendReviewReminder_\(/.test(source), 'no call site remains');
}

// 2. Defaults are used when the sheet is empty.
{
  const { app } = makeApp({});
  const copy = app.emailTemplateCopy_('en');
  assert.ok(/Review reminder/.test(copy.subjectReminder));
  assert.ok(copy.greeting.indexOf('{name}') > -1);
}

// 3. A saved override changes only that field and language.
{
  const { app } = makeApp({});
  const saved = app.saveEmailTemplateApi({
    lang: 'ms',
    values: { subjectReminder: 'Peringatan khas {date}', closing: '' }
  }, 'tok');
  assert.strictEqual(saved.langs.ms.values.subjectReminder, 'Peringatan khas {date}');
  assert.strictEqual(saved.langs.ms.values.subjectOpen, app.REVIEW_EMAIL_COPY_.ms.subjectOpen, 'other fields unchanged');
  assert.strictEqual(saved.langs.en.values.subjectReminder, app.REVIEW_EMAIL_COPY_.en.subjectReminder, 'other language untouched');
}

// 4. Reset restores the built-in copy.
{
  const { app } = makeApp({});
  app.saveEmailTemplateApi({ lang: 'en', values: { closing: 'Custom closing' } }, 'tok');
  assert.strictEqual(app.emailTemplateCopy_('en').closing, 'Custom closing');
  app.resetEmailTemplateApi({ lang: 'en' }, 'tok');
  assert.strictEqual(app.emailTemplateCopy_('en').closing, app.REVIEW_EMAIL_COPY_.en.closing);
}

// 5. An invalid language is refused.
{
  const { app } = makeApp({});
  assert.throws(function () {
    app.saveEmailTemplateApi({ lang: 'fr', values: {} }, 'tok');
  }, /Bahasa templat tidak sah/);
}

// 6. The sender reads the template, and the admin console exposes the editor.
{
  assert.ok(/var copy = emailTemplateCopy_\(lang\);/.test(source), 'the sender uses the template copy');
  const page = fs.readFileSync('gas/PageReviewAdmin.html', 'utf8');
  const js = fs.readFileSync('gas/AdminJs.html', 'utf8');
  assert.ok(/Email notification templates/.test(page), 'the editor section exists');
  assert.ok(/saveEmailTemplateApi/.test(js), 'the client saves the template');
  assert.ok(/resetEmailTemplateApi/.test(js), 'the client can reset the template');
  assert.ok(/tidak dihantar\s+secara automatik/i.test(page), 'the page states the automatic send is off');
  assert.ok(!/Peringatan automatik dihantar/.test(page), 'the old automatic-reminder description is gone');
}

console.log('email template contract: OK');
