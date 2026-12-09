/**
 * Client contract for the PLO/PEO edit dialog (gas/AppJs.html).
 *
 * Guards the "Saving..." that never finishes: the save handler used to call
 * `this.buildDraft()`, which was never defined, so the request was never sent
 * and no success/failure handler could clear the button. These checks fail if a
 * called method is missing, or if the payload/handler wiring regresses.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs
  .readFileSync('gas/AppJs.html', 'utf8')
  .replace(/^\s*<script>/, '')
  .replace(/<\/script>\s*$/, '');

let options = null;
const context = {
  console: console,
  window: { BOOT: { page: 'detail', token: 'test-token', user: null, baseUrl: '' } },
  document: { addEventListener: function () {}, getElementById: function () { return null; } },
  localStorage: { getItem: function () { return null; }, setItem: function () {} },
  Vue: function (opts) { options = opts; },
  google: {}
};
vm.createContext(context);
vm.runInContext(source, context);
context.initApp();

assert.ok(options && options.methods, 'the app registers a methods block');

// 1. Static guard: every this.x(...) / self.x(...) call has a definition.
const defined = new Set(Object.keys(options.methods).concat(Object.keys(options.computed || {})));
// Vue instance APIs are provided by the framework, not by the options object.
['$set', '$delete', '$nextTick', '$emit', '$watch', '$forceUpdate'].forEach(function (name) {
  defined.add(name);
});
const calls = new Set();
const callPattern = /\b(?:this|self)\.([A-Za-z_$][\w$]*)\s*\(/g;
let match;
while ((match = callPattern.exec(source)) !== null) calls.add(match[1]);
const missing = Array.from(calls).filter(function (name) { return !defined.has(name); });
assert.deepStrictEqual(missing, [], 'client calls undefined methods: ' + missing.join(', '));

// 2. Dynamic guard: saveEdit sends the editor draft, then clears the button.
function makeRun(onCall) {
  const run = {
    withSuccessHandler: function (fn) { run.success = fn; return run; },
    withFailureHandler: function (fn) { run.failure = fn; return run; },
    saveProgrammeRecordApi: function () {
      const args = Array.prototype.slice.call(arguments);
      onCall(args, run);
      return run;
    }
  };
  return run;
}

function makeCtx() {
  return {
    saving: false,
    editError: null,
    notice: '',
    sessionToken: 'test-token',
    // Vue exposes every method on `this`; mirror that for the handler under test.
    editPayload: options.methods.editPayload,
    openPdfPrompt: options.methods.openPdfPrompt,
    editor: {
      open: true,
      type: 'plo',
      draft: {
        code: 'PLO2',
        statement: 'Analyze critical issues in Islamic finance.',
        parentPEO: 'PEO1',
        mqfDomain: 'MQF2',
        taxonomy: 'C4',
        sdg: '',
        sc: 'SC3',
        tf: 'TF2'
      },
      originalSc: 'SC1,SC3'
    },
    detail: { mqaCode: 'MQA/FA4672', faculty: 'FPP' },
    applied: false,
    closed: false,
    applyDetail: function () { this.applied = true; },
    closeEdit: function () { this.closed = true; }
  };
}

let received = null;
context.google.script = { run: makeRun(function (args, run) {
  received = args;
  run.success({ peos: [], plos: [] });
}) };

const ctx = makeCtx();
options.methods.saveEdit.call(ctx);

assert.ok(received, 'saveProgrammeRecordApi is called');
assert.strictEqual(received[0], 'MQA/FA4672', 'programme code is sent');
assert.strictEqual(received[1], 'plo', 'record type is sent');
assert.strictEqual(received[2].code, 'PLO2', 'record code is sent');
assert.strictEqual(received[2].statement, 'Analyze critical issues in Islamic finance.');
assert.strictEqual(received[2].parentPEO, 'PEO1');
assert.strictEqual(received[2].sc, 'SC3');
assert.strictEqual(received[2].tf, 'TF2');
assert.strictEqual(received[3], 'test-token', 'session token is sent');
assert.strictEqual(received[4], 'FPP', 'faculty is sent');
assert.strictEqual(ctx.saving, false, 'button leaves the saving state on success');
assert.strictEqual(ctx.applied, true, 'detail is refreshed on success');
assert.strictEqual(ctx.closed, true, 'dialog closes on success');
assert.ok(ctx.pdfPrompt && ctx.pdfPrompt.open, 'a PLO save opens the "Update programme" prompt');
assert.strictEqual(ctx.pdfStale, true, 'the stale-PDF banner stays on until a new PDF is generated');

// 2a. A PEO save leaves the prompt closed: only PLO changes trigger it.
{
  const peoCtx = makeCtx();
  peoCtx.editor = { open: true, type: 'peo', draft: { code: 'PEO1', statement: 'Lead research in Arabic studies' } };
  // Payload only reads the draft fields it needs, so a minimal PEO draft is enough.
  peoCtx.editPayload = function () { return { code: 'PEO1', statement: 'Lead research in Arabic studies' }; };
  options.methods.saveEdit.call(peoCtx);
  assert.ok(!peoCtx.pdfPrompt || !peoCtx.pdfPrompt.open, 'a PEO save does not nag about the PDF');
}

// 2b. "No competency" is sent as a blank SC and shown as NONE when reopening.
{
  const noneCtx = makeCtx();
  noneCtx.editor = {
    open: true,
    type: 'plo',
    draft: {
      code: 'PLO3', statement: 'Display skills in management', parentPEO: 'PEO2',
      mqfDomain: 'MQF 3a', taxonomy: 'C3', sdg: '', sc: 'NONE', tf: 'TF2'
    },
    originalSc: ''
  };
  let nonePayload = null;
  context.google.script = { run: makeRun(function (args, run) {
    nonePayload = args;
    run.success({ peos: [], plos: [] });
  }) };
  options.methods.saveEdit.call(noneCtx);
  assert.ok(nonePayload, 'the save is still sent for a PLO without a competency');
  assert.strictEqual(nonePayload[2].sc, '', 'NONE must be sent as a blank SC');

  const openCtx = {
    normalizeMQFDomain: function (value) { return value; },
    firstScCode: options.methods.firstScCode
  };
  options.methods.openEdit.call(openCtx, 'plo', {
    code: 'PLO3', statement: 'Display skills in management', parentPEO: 'PEO2',
    mqfDomain: 'MQF 3a', taxonomy: 'C3', sdg: '', sc: '', tf: 'TF2'
  });
  assert.strictEqual(openCtx.editor.draft.sc, 'NONE', 'an empty SC opens as "No competency"');
}

// 3. Server failure clears the button and reports the message.
context.google.script = { run: makeRun(function (args, run) {
  run.failure({ message: 'Select a valid Teras FlexS value' });
}) };
const failCtx = makeCtx();
options.methods.saveEdit.call(failCtx);
assert.strictEqual(failCtx.saving, false, 'button leaves the saving state on failure');
assert.strictEqual(failCtx.editError, 'Select a valid Teras FlexS value');
assert.strictEqual(failCtx.closed, false, 'dialog stays open on failure');

// 4. A client-side error before the call still clears the button.
const brokenCtx = makeCtx();
brokenCtx.editor = null;
let called = false;
context.google.script = { run: makeRun(function () { called = true; }) };
options.methods.saveEdit.call(brokenCtx);
assert.strictEqual(called, false, 'no request is sent when the payload cannot be built');
assert.strictEqual(brokenCtx.saving, false, 'a client-side error must not leave the dialog saving');
assert.ok(brokenCtx.editError, 'a client-side error is reported to the user');

console.log('programme edit save contract: OK');
