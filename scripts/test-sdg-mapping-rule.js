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

function makeCtx(plos, min, max) {
  return {
    detail: {
      plos: plos,
      peos: [],
      sdgMin: min === undefined ? 3 : min,
      sdgMax: max === undefined ? 4 : max
    },
    // Vue exposes every method/computed on `this`.
    sdgMin: options.methods.sdgMin,
    sdgMax: options.methods.sdgMax,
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

// 2. Three mappings still allow one more; a fifth PLO is blocked.
{
  const mapped3 = JSON.parse(JSON.stringify(plos));
  mapped3[2].sdg = 'SDG16';
  const ctx = makeCtx(mapped3);
  assert.strictEqual(options.methods.sdgMappedCodes.call(ctx).length, 3);
  assert.strictEqual(options.methods.canMapSdg.call(ctx, 'PLO4'), true, 'a fourth PLO is still allowed');

  const mapped4 = JSON.parse(JSON.stringify(mapped3));
  mapped4[3].sdg = 'SDG9';
  const capCtx = makeCtx(mapped4);
  assert.strictEqual(options.methods.sdgMappedCodes.call(capCtx).length, 4);
  assert.strictEqual(options.methods.canMapSdg.call(capCtx, 'PLO5'), false, 'a fifth PLO is blocked');
  assert.strictEqual(options.methods.canMapSdg.call(capCtx, 'PLO1'), true, 'a mapped PLO can still change its SDG');
}

// 3. The summary accepts three or four mappings and rejects two or five.
{
  const ctx = makeCtx(plos);
  ctx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const summary = options.computed.mappingSummary.call(ctx);
  assert.strictEqual(summary.sdgMapped, 2);
  assert.strictEqual(summary.sdgMin, 3);
  assert.strictEqual(summary.sdgMax, 4);
  assert.strictEqual(summary.sdgOk, false, 'two mapped PLOs is below the minimum');

  const three = JSON.parse(JSON.stringify(plos));
  three[2].sdg = 'SDG16';
  const threeCtx = makeCtx(three);
  threeCtx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const threeSummary = options.computed.mappingSummary.call(threeCtx);
  assert.strictEqual(threeSummary.sdgOk, true, 'three mapped PLOs satisfies the minimum');

  const four = JSON.parse(JSON.stringify(three));
  four[3].sdg = 'SDG9';
  const fourCtx = makeCtx(four);
  fourCtx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const fourSummary = options.computed.mappingSummary.call(fourCtx);
  assert.strictEqual(fourSummary.sdgOk, true, 'four mapped PLOs is still within the cap');

  const five = JSON.parse(JSON.stringify(four));
  five.push({ code: 'PLO5', statement: 'e', parentPEO: 'PEO1', mqfDomain: 'MQF4a', taxonomy: 'A4', sdg: 'SDG3', sc: 'SC7', tf: 'TF1' });
  const fiveCtx = makeCtx(five);
  fiveCtx.detail.peos = [{ code: 'PEO1', statement: 'x' }];
  const fiveSummary = options.computed.mappingSummary.call(fiveCtx);
  assert.strictEqual(fiveSummary.sdgOk, false, 'five mapped PLOs is above the cap');
}

// 4. The templates no longer hide the SDG column or the SDG field.
{
  const detail = fs.readFileSync('gas/PageProgrammeDetail.html', 'utf8');
  assert.ok(!/isSDGEligiblePLO/.test(detail), 'the eligible-PLO gate is gone from the page');
  assert.ok(/plo\.sdg \|\| '—'/.test(detail), 'the SDG column prints every PLO value');
  assert.ok(/canMapSdg\(editor\.draft\.code\)/.test(detail), 'the editor respects the cap');
  assert.ok(/No SDG mapped on this PLO/.test(detail), 'a PLO can be left without an SDG');
  const server = fs.readFileSync('gas/Code.js', 'utf8');

  assert.ok(!/isSDGEligiblePLO_/.test(server), 'the fixed eligible list is gone from the server');
}

console.log('SDG mapping rule contract: OK');
