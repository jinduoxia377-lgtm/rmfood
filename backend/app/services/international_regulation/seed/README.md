# International regulation seed snapshots

This directory contains the bundled, read-only fallback data for the
international regulatory reference module. It is **reference material only**:
nothing here may be imported by formula compliance code or used to determine
whether a formula is compliant.

## Provenance policy

- Every record must come from an official publication of the named authority
  (U.S. FDA, EFSA, or the Japan Food Safety Commission).
- Every record carries a `source_url`, a `retrieved_at` timestamp, and a
  `license_note`. The adapter sets
  `provenance.method = "bundled_snapshot"` for all seeded records.
- **Never invent, infer, or paraphrase a regulatory decision into a record.**
  If a value is not present in the official source, leave the optional field
  null rather than guessing.
- An empty `records` array is an acceptable and honest state. `fda_gras.json`
  and `efsa.json` are intentionally empty because the live sources were not
  reachable or did not return a parseable JSON list in the build environment.
- Each file has this shape:

```json
{
  "retrieved_at": "2026-12-22T00:00:00+08:00",
  "source_url": "https://official.example/page",
  "license_note": "short reuse note",
  "note": "optional provenance note",
  "records": []
}
```

## Current snapshots

| File | Contents |
|:-----|:---------|
| `jfsa.json` | 10 real food-additive risk assessment rows fetched from the official JFSA English page on 2026-12-22. |
| `fda_gras.json` | Empty. The FDA GRAS inventory is HTML and no live JSON list was available. |
| `efsa.json` | Empty. No live JSON list was available. |

## How to refresh

The adapters try the live source first. They accept only a top-level JSON list
for FDA and EFSA; the JFSA adapter parses the official HTML table with the
Python standard library. When the live source is unavailable or yields no
complete records, the adapter falls back to the matching JSON file here.

To refresh a snapshot:

1. Open the official source URL in a browser and confirm the publication is
   real and current.
2. Record the exact retrieval time (timezone-aware ISO 8601), the canonical
   page URL, and the applicable reuse/license note.
3. Copy only fields that appear in the official source. Keep the original
   wording for conclusions and dates.
4. Update the matching JSON file and run the module tests:

```powershell
cd D:\RMFOODFP\backend
.\venv\Scripts\python.exe -m pytest tests/services/international_regulation tests/api/test_international_regulations_router.py -q
```

`backend\venv` is the full backend environment used by `backend/README.md` and CI.
The `backend\.venv` environment only carries the lightweight test tooling and
cannot import FastAPI, so it cannot collect the API router tests.

5. If a source has no verified records, leave `records` empty and keep the
   explanatory `note`. Do not fill the gap with sample data.

## Environment overrides

The live endpoints can be overridden without changing code:

- `RMFOOD_FDA_GRAS_URL`
- `RMFOOD_EFSA_URL`
- `RMFOOD_JFSA_URL`

The overrides are intended for tests and approved JSON endpoints. The default
JFSA URL is the official English table page.
