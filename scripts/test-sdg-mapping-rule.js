/**
 * SDG mapping rule (DAF-94).
 *
 * Any PLO may carry an SDG. A programme (each faculty copy) maps at most three
 * PLOs at a time; the save path enforces the cap and the client explains it.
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
  window: { BOOT: { page: 'detail', token: 'tok', user: null, baseUrl: '' } },
  document: { addEventListener: function () {}, getElementById: function () { return null; } },
  localStorage: { getItem: function () { return null; }, setItem: function () {} },
  Vue: function (opts) { options = opts; },
  google: {}
};
vm.createContext(context);
vm.runInContext(source, context);
context.initApp();

function makeCtx(plos, limit) {
  return {
    detail: { plos: plos, peos: [], sdgLimit: limit === undefined ? 3 : limit },
    // Vue exposes every method/computed on `this`.
    sdgLimit: options.methods.sdgLimit,
    sdgMappedCodes: options.methods.sdgMappedCodes,
    canMapSdg: options.methods.canMapSdg
  };
}

const plos = [
  { code: 'PLO1', statement: 'a', parentPEO: 'PEO1', mqfDomain: 'MQF1', taxonomy: 'C2', sdg: 'SDG4', sc: 'SC1', tf: 'TF1' },
  { code: 'PLO2', statement: 'b', parentPEO: 'PEO1', mqfDomain: 'MQF2', taxonomy: 'C4', sdg: 'SDG8', sc: 'SC3', tf: 'TF2' },
  { code: 'PLO3', statement: 'c', parentPEO: 'PEO1', mqfDomain: 'MQF3a', taxonomy: 'C3', sdg: '', sc: 'SC5', tf: 'TF3' },
  { code: 'PLO4', statement: 'd', parentPEO: 'PEO1', mqfDomain: 'MQF3c', taxonomy: 'A4', sdg: '', sc: 'SC7', tf: 'TF3' }
];

// 1. Under the cap, an unmapped PLO can receive an SDG.
{
  const ctx = makeCtx(plos);
  assert.strictEqual(options.methods.sdgMappedCodes.call(ctx).length, 2);
  assert.strictEqual(options.methods.canMapSdg.call(ctx, 'PLO3'), true, 'a third PLO may be mapped');
}

// 2. At the cap, another PLO is blocked but mapped ones stay editable.
{
  const mapped3 = JSON.parse(JSON.stringify(plos));
  mapped3[2].sdg = 'SDG16';
  const ctx = makeCtx(mapped3);
  assert.strictEqual(options.methods.sdgMappedCodes.call(ctx).length, 3);
  assert.strictEqual(options.methods.canMapSdg.call(ctx, 'PLO4'), false, 'a fourth PLO is blocked');
  assert.strictEqual(options.methods.canMapSdg.call(ctx, 'PLO1'), true, 'a mapped PLO can still change its SDG');
}

// 3. The summary counts mapped PLOs and gates on three of three.
{
  const ctx = makeCtx(plos);
  ctx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const summary = options.computed.mappingSummary.call(ctx);
  assert.strictEqual(summary.sdgMapped, 2);
  assert.strictEqual(summary.sdgLimit, 3);
  assert.strictEqual(summary.sdgOk, false, 'two mapped PLOs is not complete');

  const full = JSON.parse(JSON.stringify(plos));
  full[2].sdg = 'SDG16';
  const fullCtx = makeCtx(full);
  fullCtx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const fullSummary = options.computed.mappingSummary.call(fullCtx);
  assert.strictEqual(fullSummary.sdgMapped, 3);
  assert.strictEqual(fullSummary.sdgOk, true, 'three mapped PLOs completes the gate');
}

// 4. The templates no longer hide the SDG column or the SDG field.
{
  const detail = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
  assert.ok(!/isSDGEligiblePLO/.test(detail), 'the eligible-PLO gate is gone from the page');
  assert.ok(/plo\.sdg \|\| '—'/.test(detail), 'the SDG column prints every PLO value');
  assert.ok(/canMapSdg\(editor\.draft\.code\)/.test(detail), 'the editor respects the cap');
  assert.ok(/No SDG mapped on this PLO/.test(detail), 'a PLO can be left without an SDG');
  const server = fs.readFileSync('gas/Code.js', 'utf8');
  assert.ok(/SDG_MAPPED_PLO_LIMIT_ = 3/.test(server), 'the server owns the limit');
  assert.ok(!/isSDGEligiblePLO_/.test(server), 'the fixed eligible list is gone from the server');
}

console.log('SDG mapping rule contract: OK');
