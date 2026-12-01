# Programme-tab data integrity — December 2026

Snapshot: `Programme` tab of the programme workbook, read 1 December 2026 (74 data rows,
12 columns A–L). The export was taken with **File → Download → CSV**; nothing was written
back to the workbook by this work.

`scripts/test-programme-integrity.js` encodes the checks below so they can be re-run on any
future export:

```
node scripts/test-programme-integrity.js <programme.csv>          # real export
node scripts/test-programme-integrity.js scripts/fixtures/programme-sample.csv         # passes (exit 0)
node scripts/test-programme-integrity.js scripts/fixtures/programme-sample-broken.csv  # fails (exit 1)
```

Exit code 1 means at least one ERROR; warnings alone exit 0.

## Why these columns matter

| Column | Meaning | What depends on it |
|---|---|---|
| C `MQA REFERENCE CODE` | accreditation reference | tab `MQA/FAxxxx__FACULTY`, `ReviewSubmissions`, `PDF_Log` |
| E `PROGRAM CODE` | internal programme code | change requests, deletion approval, level/mode lookups |
| L `Mode` | Research / Coursework / Mixed-mode | directory grouping and PDF headers |

A programme code written into column C, a duplicate reference under one faculty, or one
programme code claimed by two faculties silently breaks those links rather than failing loudly.

## Findings on the 1 December 2026 export

ERRORS (must be resolved before any bulk key change):

1. `PR5004` is used by **FBIM** (row 39) and **FPV** (row 70) with the same reference
   `MQA/FA5594`. In the PPS register `PR5004` belongs to FSBIM only. Ownership is a PPS
   decision, not a code decision.
2. `PE5002` is used by **ESERI** (row 61) and **FBIM** (row 67).
3. `PE6002` is used by **ESERI** (row 63) and **FBIM** (row 66).

Sharing one `MQA/FA` reference across two faculties is legitimate (owner/partner pattern,
tab suffix `<MQA code>__<FACULTY>`). Sharing the same **programme code** is not: the code is
the key used for change requests and approvals.

WARNINGS:

- Row 20 (`Sarjana Undang-undang Komersil`) has no programme code and uses the label
  `Mixed Mode` instead of `MIXED-MODE`.
- Rows 68 and 69 are provisional (`MQA/PA18611`, `MQA/PA18612`) and have no programme code yet.

## What this change does NOT do

It does not add, remove or rewrite any programme row, and it does not create content.

Two references have **no PEO/PLO tab** yet: `MQA/FA5015` (MBA) and `MQA/PA6148`
(Master of Comparative Laws). Filling those tabs needs the PEO/PLO statements and MQF
domain/taxonomy mapping approved by the owning faculty — content that cannot be generated
from the workbook or from code. Creating placeholder tabs would publish unapproved academic
text into an accreditation-facing record, so it is deliberately left to PPS.

## Suggested order of work

1. PPS confirms ownership for `PR5004`, `PE5002`, `PE6002` (one programme code = one faculty).
2. Faculty supplies PEO/PLO content for `MQA/FA5015` and `MQA/PA6148`; tabs are created from
   that approved text.
3. Only then consider re-keying programme codes (old `P…` → current `G…`), because tabs,
   review history and PDF log are all keyed on columns C/E.

Until step 3 is authorised in writing, this script is the guard that keeps the two key
columns honest.
