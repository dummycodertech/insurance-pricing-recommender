# Decisions Log

Every judgement call in this repository is recorded here with three fields: **choice**, **alternative**, and **reason**.

---

## D-001: Standalone repository location outside OneDrive
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Host the repository at `C:\Users\kyaba\dev\insurance-pricing`.
- **Alternative:** Nest inside `C:\Users\kyaba\OneDrive\Desktop\portfoliio` alongside the existing Next.js portfolio.
- **Reason:** OneDrive sync can lock `.venv` and local SQLite `mlflow.db` files and would upload gitignored raw datasets to cloud storage. Keeping it standalone isolates git history, Python environments, and CI.

## D-002: Package manager and lockfile
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Use `uv` targeting Python 3.12 with exact `==` pins in `ml/pyproject.toml` and commit `ml/uv.lock`.
- **Alternative:** Unpinned or range-only `requirements.txt`, or Poetry/conda.
- **Reason:** `uv` is already available with Python 3.12.13 installed; exact pins plus a committed lockfile guarantee deterministic transitive dependency resolution across local and CI runs.

## D-003: Strict package separation for pricing and recommender
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Place the freMTPL2 pricing module under `ml/src/pricing/` and reserve `ml/src/recommender/` (added in Phase 5) for CoIL 2000, enforcing zero cross-imports via automated test.
- **Alternative:** Single flat package with shared utilities and data loaders.
- **Reason:** Pricing and recommender use different customers, countries, and products; physical package boundaries prevent accidental joins, shared customer identifiers, or showing premiums beside recommended products.

## D-004: Dependency boundary between `ml/` and `web/`
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Declare all training/evaluation libraries solely in `ml/pyproject.toml` (including `pyarrow` for Parquet I/O and `huggingface-hub` for the pinned fallback mirror). Keep `web/requirements.txt` strictly limited to pinned `fastapi` and `numpy`. No root `requirements.txt` or `pyproject.toml`.
- **Alternative:** Shared root dependency manifest.
- **Reason:** Vercel deploys from `web/` and its Python runtime lacks `libgomp` required by LightGBM; isolating training dependencies prevents build failures and bloated serverless images.

## D-005: Separate `reports/` directory for intermediate aggregate artifacts
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Store committed Phase 1-5 aggregate audit JSONs (zero policy rows, zero `IDpol` values) in `reports/`. Keep `web/artifacts/` strictly for Phase 6 exported serving assets and final results JSONs.
- **Alternative:** Write intermediate Phase 1-5 outputs directly into `web/artifacts/`.
- **Reason:** Prevents audit artifacts that the API does not serve from bloating the Vercel deployment bundle while keeping every cited number traceable to a committed artifact.

## D-006: Single claim definition and `IDpol <= 25000` handling
- **Date:** 2026-12-29
- **Phase:** 1 (pre-registered)
- **Choice:** Define a claim as a matched row in `freMTPL2sev` linked by `IDpol`. Save `claims.parquet` with one row per matched claim so Phase 2 can cap individual claim amounts before aggregating. Apply the cap of 4 solely to the frequency training target; severity and market outcomes use every matched claim row. Remove `claim_nb_sensitivity` (published `ClaimNb`) and the missing-at-random check. For sensitivity analysis, drop the `IDpol <= 25000` block (9,413 policies where published `ClaimNb` is broken; 9,094 of the 9,116 policies with `ClaimNb > 0` and no amount fall in this block). Audit reports `IDpol <= 25000` versus the rest.
- **Alternative:** Use published `ClaimNb` zeroed on missing amounts as primary, run published `ClaimNb` as sensitivity, and check missing-at-random rates across rating factors.
- **Reason:** Published `ClaimNb` is corrupted for the `IDpol <= 25000` block rather than missing at random, and capping claims after summing per policy makes individual-claim 99.5th-percentile capping impossible. Counting matched claim rows preserves one consistent definition across training, calibration, and market outcomes; the frequency target cap of 4 prevents extreme multi-claim outliers from skewing the Poisson fit without censoring real losses in severity or market accounting.

## D-007: Exact decimal summation and content-based hashing
- **Date:** 2026-12-29
- **Phase:** 1 (pre-registered)
- **Choice:** Aggregate `ClaimAmount` per policy in DuckDB as `DECIMAL(18,2)` with `ORDER BY IDpol`. Verify reproducibility using canonical data content hashes rather than raw Parquet file bytes.
- **Alternative:** Float64 summation and byte-for-byte Parquet comparison.
- **Reason:** Floating-point reduction order can produce tiny nondeterministic drift, and Parquet writers embed metadata/version headers that change file bytes even when table contents are identical.

## D-008: Windows-compatible OpenML retry and pinned Hugging Face fallback
- **Date:** 2026-12-29
- **Phase:** 1 (pre-registered)
- **Choice:** Do not use POSIX `signal`-based timeouts. Use `fetch_openml` with `n_retries`, fall back to `mabilton/fremtpl2` on Hugging Face at a pinned revision commit SHA if OpenML fails, and execute identical raw assertions on whichever source succeeds.
- **Alternative:** `signal.SIGALRM` timeout wrapper and unpinned Hugging Face `main` branch.
- **Reason:** `signal.SIGALRM` does not exist on Windows, and an unpinned mirror revision could silently change upstream data bytes between runs.

## D-009: Unstratified seeded group permutation and twin-leakage diagnostic
- **Date:** 2026-12-29
- **Phase:** 1 (pre-registered)
- **Choice:** Split unique sorted `group_id` values with a fixed-seed permutation (no stratification): 10% discovery slice, 5 folds over the remaining 90%. Measure exact-twin leakage using a random 5-fold row split over the CV pool (expected approximately 32%).
- **Alternative:** Claim- or exposure-stratified group folds, or a single 80/20 random split for the twin diagnostic.
- **Reason:** Unstratified permutation of sorted `group_id`s is fully deterministic, minimal, and free of target-dependent splitting decisions; a 5-fold random row split over the CV pool directly matches the CV evaluation geometry.

## D-010: Exact assertion counts for missing-amount policies
- **Date:** 2026-12-29
- **Phase:** 1 (pre-registered)
- **Choice:** Assert exactly 9,116 policies with `ClaimNb > 0` and no matching claim row, with exactly 9,094 of them having `IDpol <= 25000`.
- **Alternative:** Treat 9,116 as an approximate count and record whatever number arrives.
- **Reason:** Strict exact assertions catch upstream mirror drift, schema bugs, or join/type-cast errors immediately.

## D-011: Pinned Hugging Face mirror revision and DuckDB Arrow decimal extraction
- **Date:** 2026-12-29
- **Phase:** 1
- **Choice:** Pin `mabilton/fremtpl2` to commit SHA `b645a3d34da6edf421785c83ddd39637b6553a10` (`freMTPL2freq.csv`, `freMTPL2sev.csv`). Extract DuckDB query results via `con.sql(...).to_arrow_table().to_pandas()` instead of `.df()`.
- **Alternative:** Use unpinned Hugging Face revision and DuckDB `.df()`.
- **Reason:** Pinning the exact Hub SHA guarantees mirror reproducibility. Verified against installed DuckDB 2.0.1: `.df()` silently downcasts `DECIMAL(18,2)` to `float64`, whereas `to_arrow_table().to_pandas()` preserves exact `decimal128(18, 2)` / `decimal.Decimal` values with zero warnings and zero extra copy.

## D-012: Measured gap between matched claim rows and capped frequency target
- **Date:** 2026-12-29
- **Phase:** 1
- **Choice:** Record the measured reconciliation gap from `reports/phase1_data_audit.json` rather than hiding it: `26,444` matched claim rows (`309` in `IDpol <= 25000`, `26,135` in `IDpol > 25000`) versus `26,405` summed `claim_count_freq_target` (`309` in `IDpol <= 25000`, `26,096` in `IDpol > 25000`). The gap is `39` claim rows across `8` policies with `claim_count > 4`, all in `IDpol > 25000`. Total matched loss is `59,909,216.50` (`650,995.24` in `IDpol <= 25000`, `59,258,221.26` in `IDpol > 25000`), with `0.0` float-vs-decimal rounding difference.
- **Alternative:** Cap claim counts globally at 4 before severity and market accounting.
- **Reason:** Per D-006, capping at 4 applies solely to the frequency training target so Phase 2 severity and Phase 4 market accounting reflect every matched claim row and exact total loss.

