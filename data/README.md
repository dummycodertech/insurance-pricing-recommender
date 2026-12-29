# Data Sources and Download Instructions

Never commit raw data, real policy rows, Parquet caches, CSV/ARFF/TSV/ZIP files, or derived customer-level tables to this repository. Both datasets live strictly under gitignored `data/raw/` and `data/processed/`.

Pricing and recommender datasets represent different customers, countries, and products. Never join them.

## 1. Pricing module: freMTPL2 (French motor third-party liability)

- **Primary source (OpenML):**
  - Frequency table: OpenML dataset id `41214` (`freMTPL2freq`)
  - Severity table: OpenML dataset id `41215` (`freMTPL2sev`)
  - Loaded via `sklearn.datasets.fetch_openml` with `n_retries` (no POSIX `signal` timeout).
- **Fallback mirror (Hugging Face):** `mabilton/fremtpl2` (pinned to a specific commit revision SHA in Phase 1).
- **Local cache paths (gitignored):**
  - `data/raw/fremtpl2/` (raw cached Parquet files)
  - `data/processed/fremtpl2/` (`policies.parquet`, `claims.parquet`, `splits.parquet`)
- **Attribution and licence:** Verify and record the exact OpenML / CASdatasets licence text when fetching in Phase 1. Original dataset by Arthur Charpentier (CASdatasets, `freMTPL2`).
- **Known data invariants checked on load:**
  - 678,013 policy rows; 26,639 claim rows; `ClaimNb` sum 36,102.
  - 9,116 policies with `ClaimNb > 0` and no matching claim row (9,094 with `IDpol <= 25000`).
  - 195 claim rows with no matching policy in `freMTPL2freq`.
  - 1,224 policies with `Exposure > 1`.

## 2. Recommender module (Phase 5): CoIL 2000 (Insurance Company Benchmark)

- **Source:** UCI Machine Learning Repository, dataset id `125` (Insurance Company Benchmark / CoIL 2000).
- **Files combined (9,822 customers total):** `TICDATA2000`, `TICEVAL2000`, and `TICTGTS2000`.
- **Local cache paths (gitignored):**
  - `data/raw/coil2000/`
  - `data/processed/coil2000/`
- **Attribution and licence:** Credit the UCI Machine Learning Repository and Sentient Machine Research (P. van der Putten and M. van Someren). Non-commercial use only; do not redistribute or commit raw rows.
- **Leakage rule:** Never use attributes 44-64 (contribution amounts) as features; they reveal the hidden held product.
