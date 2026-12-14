/**
 * Admin intake pickers (gas/AdminJs.html + gas/Code.js).
 *
 * DAF-99: the sharing form picks a faculty from the directory (code auto-filled)
 * and the MQA field searches programme codes with names as suggestions.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

// 1. Server exposes the picker data on the admin bootstrap.
{
  const server = fs.readFileSync('gas/Code.js', 'utf8');
  assert.ok(/facultyOptions: facultyOptions_\(\)/.test(server), 'faculty options are sent to the console');
  assert.ok(/programmeOptions: programmeOptions_\(\)/.test(server), 'programme options are sent to the console');

  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(server, context);
  context.getProgrammes_ = function () {
    return [
      { mqaCode: 'MQA/FA5572', name: 'Master of Arabic Language Studies', faculty: 'FBK' },
      { mqaCode: 'MQA/FA5572', name: 'Master of Arabic Language Studies', faculty: 'FPI' },
      { mqaCode: 'MQA/FA10523', name: 'Doctor of Philosophy', faculty: 'FSSG' }
    ];
  };
  const options = context.programmeOptions_();
  assert.strictEqual(options.length, 2, 'one entry per MQA code');
  const target = options.filter(function (row) { return row.code === 'MQA/FA5572'; })[0];
  assert.strictEqual(target.name, 'Master of Arabic Language Studies');
  assert.strictEqual(JSON.stringify(target.faculties), JSON.stringify(['FBK', 'FPI']),
    'every offering faculty is listed once');
}

// 2. The console resolves a typed code and filters suggestions by code or name.
{
  const source = fs
    .readFileSync('gas/AdminJs.html', 'utf8')
    .replace(/^\s*<script>/, '')
    .replace(/<\/script>\s*$/, '');

  let options = null;
  const context = {
    console: console,
    window: {
      BOOT: {
        page: 'review', token: 'tok', user: null, baseUrl: '',
        facultyOptions: [
          { code: 'FBK', full: 'FACULTY OF LANGUAGES AND COMMUNICATION (FBK)' },
          { code: 'FPI', full: 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)' }
        ],
        programmeOptions: [
          { code: 'MQA/FA5572', name: 'Master of Arabic Language Studies', faculties: ['FBK', 'FPI'] },
          { code: 'MQA/FA10523', name: 'Doctor of Philosophy', faculties: ['FSSG'] },
          { code: 'MQA/FA5588', name: 'Master of Science', faculties: ['FBIM'] }
        ]
      }
    },
    document: { addEventListener: function () {}, getElementById: function () { return null; } },
    localStorage: { getItem: function () { return null; }, setItem: function () {} },
    Vue: function (opts) { options = opts; },
    google: {}
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.initAdminApp();

  const ctx = {
    shareForm: { mqaCode: 'mqa/fa5572', faculty: 'FPI', facultyFull: '' },
    facultyOptions: options.data.facultyOptions,
    programmeOptions: options.data.programmeOptions,
    shareProgrammeMatch: options.computed.shareProgrammeMatch,
    shareMqaSuggestions: options.computed.shareMqaSuggestions,
    onShareFacultyChange: options.methods.onShareFacultyChange
  };

  assert.strictEqual(options.computed.shareProgrammeMatch.call(ctx).code, 'MQA/FA5572');
  assert.strictEqual(options.computed.shareProgrammeMatch.call(ctx).name, 'Master of Arabic Language Studies');

  ctx.shareForm.mqaCode = 'FA5588';
  const byCode = options.computed.shareMqaSuggestions.call(ctx);
  assert.strictEqual(byCode.length, 1, 'a partial code filters the list');
  assert.strictEqual(byCode[0].code, 'MQA/FA5588');

  ctx.shareForm.mqaCode = 'doctor';
  const byName = options.computed.shareMqaSuggestions.call(ctx);
  assert.strictEqual(byName.length, 1, 'a name filters the list');
  assert.strictEqual(byName[0].code, 'MQA/FA10523');

  ctx.shareForm.mqaCode = 'MQA/NOPE';
  assert.strictEqual(options.computed.shareProgrammeMatch.call(ctx), null, 'an unknown code has no match');

  const label = options.methods.facultyOptionLabel;
  assert.strictEqual(label({ code: 'FUHA', full: 'FACULTY OF LAW AND INTERNATIONAL RELATIONS (FUHA)' }),
    'FACULTY OF LAW AND INTERNATIONAL RELATIONS (FUHA)', 'no duplicated code suffix');
  assert.strictEqual(label({ code: 'FPI', full: 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES' }),
    'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)', 'the code is appended when missing');

  options.methods.onShareFacultyChange.call(ctx);
  assert.strictEqual(ctx.shareForm.facultyFull, 'FACULTY OF ISLAMIC CONTEMPORARY STUDIES (FPI)',
    'choosing the faculty fills its name');
}

// 3. The page uses a faculty select and an MQA datalist.
{
  const page = fs.readFileSync('gas/PageReviewAdmin.html', 'utf8');
  assert.ok(/<select id="sp-faculty" v-model="shareForm\.faculty"/.test(page), 'faculty is a select');
  assert.ok(/onShareFacultyChange/.test(page), 'the change handler is wired');
  assert.ok(/<input id="sp-faculty-full" :value="shareForm\.faculty" readonly disabled>/.test(page),
    'the faculty code is read-only and derived');
  assert.ok(/list="sp-mqa-options"/.test(page), 'the MQA field offers suggestions');
  assert.ok(/pickShareProgramme\(row\)/.test(page), 'a suggestion can be picked');
  assert.ok(/!shareMqaSuggestions\.length/.test(page),
    'the "no match" hint only shows when nothing matches');
  assert.ok(/<select id="rm-faculty"/.test(page), 'the repair row also picks from the list');
}

console.log('admin pickers contract: OK');
