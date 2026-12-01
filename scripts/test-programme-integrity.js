/**
 * Data-integrity checks for the `Programme` tab of the programme workbook.
 *
 * The web app keys everything off two columns of `Programme`:
 *
 *   C = MQA reference code   (tab MQA/FAxxxx__FACULTY, ReviewSubmissions, PDF_Log)
 *   E = programme code       (MI/PR_* service lookups, change requests)
 *
 * A row that carries a programme code in column C, a non-standard reference, a
 * code shared by two faculties, or a non-canonical mode label quietly breaks
 * those links. This script reads a CSV export of the tab (File > Download >
 * CSV in Google Sheets, so it needs no credentials and no deployment) and
 * reports every violation.
 *
 *   node scripts/test-programme-integrity.js <programme.csv>
 *
 * Exit code 1 when there is at least one ERROR; warnings alone exit 0.
 */

const fs = require('fs');

const MQA_RE = /^MQA\/(FA|PA)\d+$/i;
const CODE_RE = /^[GP][A-Z]\d{4}$/;
const CANONICAL_MODES = ['', 'Research', 'COURSEWORK', 'MIXED-MODE'];

// Minimal CSV reader: handles quoted fields with embedded commas.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    if (ch === '\r') continue;
    field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
}

function columnIndex(header, name) {
  for (let i = 0; i < header.length; i++) {
    if (String(header[i]).trim().toUpperCase() === name.toUpperCase()) return i;
  }
  return -1;
}

function check(rows) {
  const header = rows[0];
  const cols = {
    mqa: columnIndex(header, 'MQA REFERENCE CODE'),
    code: columnIndex(header, 'PROGRAM CODE'),
    faculty: columnIndex(header, 'ABBREV.'),
    facultyLong: columnIndex(header, 'FACULTY'),
    mode: columnIndex(header, 'MODE'),
    name: 0
  };
  const missing = Object.keys(cols).filter(function (k) { return k !== 'name' && cols[k] < 0; });
  if (missing.length) {
    throw new Error('Header is missing required column(s): ' + missing.join(', '));
  }

  const errors = [];
  const warnings = [];
  const byMqa = {};
  const byCode = {};

  rows.slice(1).forEach(function (r, i) {
    const rowNo = i + 2;
    const mqa = String(r[cols.mqa] || '').trim();
    const code = String(r[cols.code] || '').trim();
    const fac = String(r[cols.faculty] || '').trim();
    const mode = String(r[cols.mode] || '').trim();
    const name = String(r[cols.name] || '').trim();

    if (!MQA_RE.test(mqa)) {
      errors.push('row ' + rowNo + ' (' + name + '): column C is not an MQA reference: "' + mqa + '"');
    }
    if (code && !CODE_RE.test(code)) {
      errors.push('row ' + rowNo + ' (' + name + '): column E is not a programme code: "' + code + '"');
    }
    if (!code) {
      warnings.push('row ' + rowNo + ' (' + name + '): no programme code in column E');
    }
    if (CANONICAL_MODES.indexOf(mode) === -1) {
      warnings.push('row ' + rowNo + ' (' + name + '): non-canonical mode label "' + mode + '"');
    }

    if (mqa) { (byMqa[mqa] = byMqa[mqa] || []).push({ row: rowNo, fac: fac, name: name }); }
    if (code) { (byCode[code] = byCode[code] || []).push({ row: rowNo, fac: fac, name: name }); }
  });

  // A shared MQA code is legitimate only across different faculties (owner/partner).
  Object.keys(byMqa).forEach(function (mqa) {
    const hits = byMqa[mqa];
    if (hits.length < 2) return;
    const facs = {};
    hits.forEach(function (h) { facs[h.fac] = (facs[h.fac] || 0) + 1; });
    const repeated = Object.keys(facs).filter(function (f) { return facs[f] > 1; });
    if (repeated.length) {
      errors.push('MQA ' + mqa + ' appears twice under the same faculty (' + repeated.join(', ') + ') at rows ' +
        hits.map(function (h) { return h.row; }).join(', '));
    }
  });

  // A programme code must belong to one faculty only.
  Object.keys(byCode).forEach(function (code) {
    const hits = byCode[code];
    const facs = hits.map(function (h) { return h.fac; }).filter(function (v, idx, a) { return a.indexOf(v) === idx; });
    if (facs.length > 1) {
      errors.push('programme code ' + code + ' is used by more than one faculty (' + facs.join(', ') +
        ') at rows ' + hits.map(function (h) { return h.row; }).join(', '));
    }
  });

  return { rows: rows.length - 1, errors: errors, warnings: warnings };
}

if (require.main === module) {
  const path = process.argv[2];
  if (!path) {
    console.error('usage: node scripts/test-programme-integrity.js <programme.csv>');
    process.exit(2);
  }
  const result = check(parseCsv(fs.readFileSync(path, 'utf8')));
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.errors.length ? 1 : 0);
}

module.exports = { check: check, parseCsv: parseCsv };
