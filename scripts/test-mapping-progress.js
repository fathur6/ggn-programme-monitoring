const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync('gas/Code.js', 'utf8'), ctx);
const programmes = [
  { mqaCode: 'MQA/A', faculty: 'FBK', registerCode: 'G1' },
  { mqaCode: 'MQA/A', faculty: 'ESERI', registerCode: 'G1' },
  { mqaCode: 'MQA/B', faculty: 'FBK', progCode: 'G2' }
];
const directory = [
  { faculty: 'FBK', email: 'staff@unisza.edu.my', name: 'Staff FBK' },
  { faculty: 'ESERI', email: 'other@unisza.edu.my', name: 'Staff ESERI' }
];
const logs = [
  { MQACode: 'MQA/A', Faculty: 'FBK', Source: 'generate', GeneratedByEmail: 'staff@unisza.edu.my', GeneratedAt: '2026-11-24T00:00:00+08:00' },
  { MQACode: 'MQA/A', Faculty: 'FBK', Source: 'generate', GeneratedByEmail: 'staff@unisza.edu.my', GeneratedAt: '2026-11-25T00:00:00+08:00' },
  { MQACode: 'MQA/A', Faculty: 'ESERI', Source: 'generate', GeneratedByEmail: 'staff@unisza.edu.my', GeneratedAt: '2026-11-25T00:00:00+08:00' },
  { MQACode: 'MQA/B', Faculty: 'FBK', Source: 'backfill', GeneratedByEmail: 'staff@unisza.edu.my', GeneratedAt: '2026-11-25T00:00:00+08:00' },
  { MQACode: 'MQA/B', Faculty: 'FBK', Source: 'generate', GeneratedByEmail: 'staff@unisza.edu.my', GeneratedAt: '2026-11-23T23:59:59+08:00' }
];
const result = ctx.calculateMappingProgress_(programmes, logs, directory);
assert.strictEqual(result.total, 3);
assert.strictEqual(result.updated, 1);
const fbk = result.faculties.find(row => row.faculty === 'FBK');
const eseri = result.faculties.find(row => row.faculty === 'ESERI');
assert.strictEqual(fbk.total, 2);
assert.strictEqual(fbk.updated, 1);
assert.strictEqual(fbk.staff.join(','), 'Staff FBK');
assert.strictEqual(eseri.updated, 0);
assert.strictEqual(eseri.staff.length, 0);
console.log('mapping progress contract: OK');
