/**
 * Register programme links (DAF-101).
 *
 * One MQA code can be offered by several faculties. The "Open" button used to
 * drop the faculty from the URL, so a code under FPV opened the owner's
 * programme (a different code). These checks pin the faculty into the link.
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
  window: { BOOT: { page: 'register', token: 'tok', user: null, baseUrl: 'https://example.test/exec' } },
  document: { addEventListener: function () {}, getElementById: function () { return null; } },
  localStorage: { getItem: function () { return null; }, setItem: function () {} },
  Vue: function (opts) { options = opts; },
  google: {}
};
vm.createContext(context);
vm.runInContext(source, context);
context.initApp();

const ctx = {
  baseUrl: 'https://example.test/exec',
  listUrl: 'https://example.test/exec?page=programmes',
  programme: null,
  regDetailUrl: options.methods.regDetailUrl
};

// 1. The faculty travels with the code.
{
  const url = options.methods.regDetailUrl.call(ctx, { mqa: 'MQA/FA5594', facultyCode: 'FPV', faculty: 'FACULTY OF VETERINARY MEDICINE (FPV)' });
  assert.ok(url.indexOf('page=detail') > -1);
  assert.ok(url.indexOf('mqaCode=MQA%2FFA5594') > -1, 'the MQA code is encoded');
  assert.ok(url.indexOf('faculty=FPV') > -1, 'the faculty is included: ' + url);
}

// 1b. The requested register code travels with the link.
{
  const url = options.methods.regDetailUrl.call(ctx, { mqa: 'MQA/FA5594', facultyCode: 'FPV', kod: 'GA5002' });
  assert.ok(url.indexOf('code=GA5002') > -1, 'the code is included: ' + url);
}

// 2. A row without a faculty code falls back to its faculty name.
{
  const url = options.methods.regDetailUrl.call(ctx, { mqa: 'MQA/FA5594', faculty: 'FPV' });
  assert.ok(url.indexOf('faculty=FPV') > -1, 'the faculty name is used when no code exists');
}

// 3. No MQA code keeps the old list behaviour.
{
  assert.strictEqual(options.methods.regDetailUrl.call(ctx, {}), ctx.listUrl);
}

// 4. The detail page explains a missing faculty row instead of silently swapping.
{
  const page = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
  assert.ok(/detail\.facultyFallback/.test(page), 'the fallback banner exists');
  assert.ok(/Tambahkan|Tambah fakulti berkongsi/.test(page), 'the banner points at the intake action');
  const server = fs.readFileSync('gas/Code.js', 'utf8');
  assert.ok(/var facultyFallback = requestedFaculty/.test(server), 'the server computes the fallback');
  assert.ok(/facultyFallback: facultyFallback/.test(server), 'the flag reaches the page');
}

console.log('register detail link contract: OK');
