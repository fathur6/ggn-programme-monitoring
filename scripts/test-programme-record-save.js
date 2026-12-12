/**
 * Programme record save contract (gas/Code.js saveProgrammeRecordApi).
 *
 * The sheet, session and programme lookup are stubbed so the test proves the
 * validation and the exact cells written, including the "No competency" choice
 * that must store a blank SC cell.
 */

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('gas/Code.js', 'utf8');

function makeApp() {
  const context = { console: console };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

function makeSheet(rows) {
  const writes = [];
  const sheet = {
    getDataRange: function () {
      return {
        getValues: function () {
          return rows.map(function (row) { return row.slice(); });
        }
      };
    },
    getRange: function (row, column, numRows, numCols) {
      const height = numRows || 1;
      const width = numCols || 1;
      return {
        setValue: function (value) {
          writes.push({ row: row, column: column, height: height, width: width, values: [[value]] });
        },
        setValues: function (values) {
          writes.push({ row: row, column: column, height: height, width: width, values: values });
        }
      };
    }
  };
  return { sheet: sheet, writes: writes };
}

const ROWS = [
  ['PEO'],
  ['PEO1', 'Demonstrate mastery of Islamic finance', 'MQF1', '', '', '', '', ''],
  ['PEO2', 'Display leadership in organisations', 'MQF3', '', '', '', '', ''],
  ['PLO'],
  ['PLO1', 'Analyse Islamic finance contracts', 'MQF2', 'PEO1', 'C4', '', 'SC3', 'TF2'],
  ['PLO2', 'Display skills in management', 'MQF3A', 'PEO2', 'C3', '', '', '']
];

function stub(app, rows) {
  const harness = makeSheet(rows || ROWS);
  app.requireLogin_ = function () {
    return { name: 'DR. TEST', email: 'test@unisza.edu.my', faculty: 'FPP', isAdmin: false };
  };
  app.requireProgrammeFacultyAccess_ = function () {
    return {
      mqaCode: 'MQA/FA4672',
      faculty: 'FPP',
      tabName: 'MQA/FA4672',
      role: 'Pemilik',
      isSharedCode: false,
      ownerFaculty: 'FPP'
    };
  };
  app.requireOwnProgrammeTab_ = function () { return harness.sheet; };
  app.getProgrammeDetailFor_ = function () { return { mqaCode: 'MQA/FA4672', peos: [], plos: [] }; };
  app.SpreadsheetApp = { flush: function () {} };
  return harness;
}

function recordWrite(harness, row) {
  return harness.writes.filter(function (write) { return write.row === row && write.column === 2; })[0];
}

const PLO_FIELDS = { code: 'PLO2', parentPEO: 'PEO2', mqfDomain: 'MQF3A', taxonomy: 'C3', sdg: '', tf: 'TF2' };

// 1. A chosen competency is stored as-is.
{
  const app = makeApp();
  const harness = stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: 'SC5' });
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  const write = recordWrite(harness, 6);
  assert.ok(write, 'the PLO row is written');
  // Arrays come from the vm realm, so compare their JSON shape rather than identity.
  assert.strictEqual(
    JSON.stringify(write.values[0]),
    JSON.stringify(['Display skills in management', 'MQF 3a', 'PEO2', 'C3', '', 'SC5', 'TF2'])
  );
}

// 2. "No competency" stores a blank SC cell.
{
  const app = makeApp();
  const harness = stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: 'NONE' });
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  const write = recordWrite(harness, 6);
  assert.ok(write, 'the PLO row is written');
  assert.strictEqual(write.values[0][5], '', 'SC cell must be blank for "No competency"');
}

// 3. A blank SC is also accepted (same meaning as "No competency").
{
  const app = makeApp();
  const harness = stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: '' });
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  const write = recordWrite(harness, 6);
  assert.ok(write, 'the PLO row is written');
  assert.strictEqual(write.values[0][5], '', 'blank SC stays blank');
}

// 4. A legacy multi-code value keeps the first code.
{
  const app = makeApp();
  const harness = stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: 'SC1,SC3' });
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  assert.strictEqual(recordWrite(harness, 6).values[0][5], 'SC1', 'legacy rows keep the first SC');
}

// 5. An unknown competency is still rejected.
{
  const app = makeApp();
  stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: 'SC9' });
  assert.throws(function () {
    app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  }, /Select a valid sustainability competency/);
}

// 6. A PEO only writes the statement cell.
{
  const app = makeApp();
  const harness = stub(app);
  app.saveProgrammeRecordApi('MQA/FA4672', 'peo', { code: 'PEO2', statement: 'Updated PEO statement' }, 'tok', 'FPP');
  const write = harness.writes.filter(function (item) { return item.row === 3 && item.column === 2; })[0];
  assert.ok(write, 'the PEO statement is written');
  assert.strictEqual(JSON.stringify(write.values), JSON.stringify([['Updated PEO statement']]));
}

// 7. A blank statement is rejected before any write.
{
  const app = makeApp();
  const harness = stub(app);
  assert.throws(function () {
    app.saveProgrammeRecordApi('MQA/FA4672', 'plo', Object.assign({}, PLO_FIELDS, { statement: '  ', sc: 'SC5' }), 'tok', 'FPP');
  }, /Statement is required/);
  assert.strictEqual(harness.writes.length, 0, 'nothing is written for an invalid payload');
}

// 8. Any PLO may gain an SDG (DAF-94: the old eligible-PLO list is gone).
{
  const app = makeApp();
  const harness = stub(app);
  const payload = Object.assign({}, PLO_FIELDS, { statement: 'Display skills in management', sc: 'SC5', sdg: 'SDG4' });
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo', payload, 'tok', 'FPP');
  const write = recordWrite(harness, 6);
  assert.ok(write, 'the PLO row is written');
  assert.strictEqual(write.values[0][4], 'SDG4', 'SDG is stored on a PLO outside the old list');
}

// 9. A fourth PLO is accepted; a fifth is refused with guidance.
{
  const rows = [
    ['PEO'],
    ['PEO1', 'Demonstrate mastery', 'MQF1', '', '', '', '', ''],
    ['PLO'],
    ['PLO1', 'Analyse contracts', 'MQF2', 'PEO1', 'C4', 'SDG4', 'SC3', 'TF2'],
    ['PLO2', 'Display skills', 'MQF3A', 'PEO1', 'C3', 'SDG8', '', ''],
    ['PLO3', 'Communicate findings', 'MQF3C', 'PEO1', 'A5', 'SDG16', '', ''],
    ['PLO4', 'Apply digital tools', 'MQF3D', 'PEO1', 'A5', '', '', ''],
    ['PLO5', 'Lead a research team', 'MQF3F', 'PEO1', 'A5', '', '', '']
  ];
  const app = makeApp();
  const harness = stub(app, rows);
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo',
    Object.assign({}, PLO_FIELDS, { code: 'PLO4', parentPEO: 'PEO1', statement: 'Apply digital tools', sc: '', sdg: 'SDG9' }), 'tok', 'FPP');
  assert.ok(recordWrite(harness, 7), 'the fourth mapping is stored');

  const capRows = rows.map(function (row) { return row.slice(); });
  capRows[6][5] = 'SDG9';
  const capApp = makeApp();
  const capHarness = stub(capApp, capRows);
  assert.throws(function () {
    capApp.saveProgrammeRecordApi('MQA/FA4672', 'plo',
      Object.assign({}, PLO_FIELDS, { code: 'PLO5', parentPEO: 'PEO1', statement: 'Lead a research team', sc: '', sdg: 'SDG3' }), 'tok', 'FPP');
  }, /already mapped on PLO1, PLO2, PLO3, PLO4[\s\S]*at most 4 PLOs[\s\S]*remove the SDG/);
  assert.strictEqual(capHarness.writes.length, 0, 'nothing is written when the SDG cap is reached');
}

// 10. A mapped PLO can still change or clear its own SDG at the cap.
{
  const rows = [
    ['PEO'],
    ['PEO1', 'Demonstrate mastery', 'MQF1', '', '', '', '', ''],
    ['PLO'],
    ['PLO1', 'Analyse contracts', 'MQF2', 'PEO1', 'C4', 'SDG4', 'SC3', 'TF2'],
    ['PLO2', 'Display skills', 'MQF3A', 'PEO1', 'C3', 'SDG8', '', ''],
    ['PLO3', 'Communicate findings', 'MQF3C', 'PEO1', 'A5', 'SDG16', '', '']
  ];
  const app = makeApp();
  const harness = stub(app, rows);
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo',
    Object.assign({}, PLO_FIELDS, { code: 'PLO2', parentPEO: 'PEO1', statement: 'Display skills', sc: '', sdg: 'SDG9' }), 'tok', 'FPP');
  const write = recordWrite(harness, 5);
  assert.ok(write, 'the already-mapped PLO can change its SDG');
  assert.strictEqual(write.values[0][4], 'SDG9', 'the new SDG is stored');

  const clearApp = makeApp();
  const clearHarness = stub(clearApp, rows);
  clearApp.saveProgrammeRecordApi('MQA/FA4672', 'plo',
    Object.assign({}, PLO_FIELDS, { code: 'PLO2', parentPEO: 'PEO1', statement: 'Display skills', sc: '', sdg: '' }), 'tok', 'FPP');
  assert.strictEqual(recordWrite(clearHarness, 5).values[0][4], '', 'the SDG can be cleared');
}

// 11. Legacy data above the cap can still be saved unchanged.
{
  const rows = [
    ['PEO'],
    ['PEO1', 'Demonstrate mastery', 'MQF1', '', '', '', '', ''],
    ['PLO'],
    ['PLO1', 'Analyse contracts', 'MQF2', 'PEO1', 'C4', 'SDG4', 'SC3', 'TF2'],
    ['PLO2', 'Display skills', 'MQF3A', 'PEO1', 'C3', 'SDG8', '', ''],
    ['PLO3', 'Communicate findings', 'MQF3C', 'PEO1', 'A5', 'SDG16', '', ''],
    ['PLO4', 'Apply digital tools', 'MQF3D', 'PEO1', 'A5', 'SDG9', '', '']
  ];
  const app = makeApp();
  const harness = stub(app, rows);
  app.saveProgrammeRecordApi('MQA/FA4672', 'plo',
    Object.assign({}, PLO_FIELDS, { code: 'PLO1', parentPEO: 'PEO1', statement: 'Analyse contracts', sc: 'SC3', sdg: 'SDG4' }), 'tok', 'FPP');
  assert.ok(recordWrite(harness, 4), 'an unchanged legacy mapping is not blocked');
}

// 12. An unknown SDG code is still rejected.
{
  const app = makeApp();
  stub(app);
  assert.throws(function () {
    app.saveProgrammeRecordApi('MQA/FA4672', 'plo',
      Object.assign({}, PLO_FIELDS, { statement: 'Display skills', sc: '', sdg: 'SDG99' }), 'tok', 'FPP');
  }, /Select a valid SDG/);
}

console.log('programme record save contract: OK');
