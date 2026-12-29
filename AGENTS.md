# AGENTS.md

Rules and invariants for the insurance pricing market and product recommender repository.

## Mission
1. Pricing module (`ml/src/pricing/`): predict motor claim cost on freMTPL2 (real claims) and test whether a LightGBM insurer wins better business than a GLM insurer in a simulated two-insurer price market. Customer price behaviour is invented: label it "simulated" everywhere it appears.
2. Recommender module (`ml/src/recommender/`, Phase 5): recommend insurance types from held policies and stated needs using CoIL 2000 (UCI id 125).
3. Out of scope: dynamic pricing, Thompson sampling, Streamlit, and all frontend code until Phase 7.

## Role and quality bar
Correct, reproducible, defensible results matter more than speed or model score. A null result, honestly measured, is a success. Every number in any document must come from a committed artifact under `reports/` or `web/artifacts/`.

## Working rules
1. Plan first. No code until the user approves the plan.
2. Create one file at a time. Each module gets its tests in the same phase.
3. Stop at the end of every phase and print a gate table: check, expected, actual, pass/fail. Wait for "go".
4. If a gate fails or the data disagrees with the spec, stop and report. Never loosen a threshold, drop rows, or change a split to get a pass.
5. Fix existing code with exact line numbers and only the changed lines. No rewrites.
6. No emojis. Use section dividers in comments: `# >>> NAME`.
7. Log every judgement call in `docs/DECISIONS.md`: choice, alternative, reason.
8. Never commit raw data, real policy rows, or secrets.
9. Check library behaviour against docs for the installed version, not memory.

## Invariants (each requires a test)
1. **No leakage from Exposure or IDpol:** `Exposure` is a weight or multiplier, never a feature. `IDpol` is never a feature.
2. **Group-safe splits:** policies with identical rating factors (`VehPower`, `VehAge`, `DrivAge`, `BonusMalus`, `VehBrand`, `VehGas`, `Area`, `Density`, `Region`) share a deterministic `group_id`. A group never spans two splits or folds.
3. **Train-only fitting:** fitted preprocessing, caps, loadings, and category maps come from training data only.
4. **One claim definition:** a claim is a matched row in `freMTPL2sev` linked by `IDpol`. The cap of 4 applies only to the frequency training target. Severity and market outcomes use every matched claim row. Individual claims are kept in `claims.parquet` so Phase 2 can cap per-claim amounts before summing. Sensitivity analysis drops the `IDpol <= 25000` block (9,413 policies where published `ClaimNb` is broken).
5. **Reproducibility:** fixed seeds; the same command reproduces identical data content hashes, splits, and artifacts. Compare data content hashes rather than raw Parquet file bytes.
6. **Module isolation:** pricing and recommender use different customers, countries, and products. Never join them, cross-import between `ml/src/pricing/` and `ml/src/recommender/`, or show a premium beside a recommended product.

## Repository layout and dependency boundary
- `ml/`: training and evaluation package (`pyproject.toml`, `uv.lock`), Python 3.12, CPU only, pinned versions (`duckdb`, `pyarrow`, `pandas`, `numpy`, `statsmodels`, `scikit-learn`, `lightgbm`, `shap`, `mlflow`, `huggingface-hub`, `pytest`, `ruff`).
- `web/`: future Vercel root directory. `web/requirements.txt` contains pinned `fastapi` and `numpy` only. Never declare training dependencies anywhere Vercel would install them, and never import `lightgbm`, `pandas`, `scikit-learn`, or `scipy` inside `web/`.
- `web/api/`: FastAPI entrypoint (`api/index.py`, `api/_scorer.py`, Phase 6).
- `web/artifacts/`: exported models, recommender matrix, rules table, schema, manifest, and final results JSON (committed).
- `reports/`: committed aggregate-only JSON audits and intermediate tables (no policy rows or `IDpol` values).
- `data/`: `README.md` with download steps and licences only; `data/raw/` and `data/processed/` are gitignored.
- `docs/`: `DECISIONS.md` and project notes.
- `.github/workflows/ci.yml`: CI checks `ml/` (ruff, pytest excluding `integration`) and `web/requirements.txt` isolation.

## Phase 1 locked specifications
- Raw assertions (both OpenML 41214/41215 and pinned Hugging Face mirror `mabilton/fremtpl2`): 678,013 policies; 26,639 claim rows; `ClaimNb` sum 36,102; exactly 9,116 policies with `ClaimNb > 0` and no amount (9,094 with `IDpol <= 25000`); 195 claim rows with no matching policy; 1,224 policies with `Exposure > 1`.
- No `signal`-based timeout (Windows). Use `fetch_openml` `n_retries` and fall back to pinned Hugging Face revision on failure.
- Sum `ClaimAmount` as `DECIMAL(18,2)` with `ORDER BY IDpol`.
- Split: seeded permutation of sorted unique `group_id`s with no stratification (10% discovery slice, 5 folds over the remaining 90%). Random-split exact-twin diagnostic uses a random 5-fold row split over the CV pool.
- Recommender (Phase 5) never uses attributes 44-64 (contribution amounts).
