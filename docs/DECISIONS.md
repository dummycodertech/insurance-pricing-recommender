# Decisions Log

Every judgement call in this repository is recorded here with three fields: **choice**, **alternative**, and **reason**.

---

## D-001: Standalone repository location outside OneDrive
- **Date:** 2026-12-29
- **Phase:** 0
- **Choice:** Host the repository as a standalone directory outside OneDrive (`insurance-pricing`).
- **Alternative:** Nest inside the OneDrive-synced portfolio folder alongside the existing Next.js portfolio.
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

## D-013: GLM preprocessing specification and unpenalised solver
- **Date:** 2026-12-29
- **Phase:** 2 (pre-registered)
- **Choice:** Use an explicit train-only `GlmPreprocessor` with binned `VehPower` (`4..9`, `10+`), binned `VehAge` (`0`, `1`, `2-4`, `5-9`, `10-14`, `15-19`, `20+`), binned `DrivAge` (`18-20`, `21-23`, `24-26`, `27-30`, `31-35`, `36-40`, `41-50`, `51-60`, `61-70`, `71-80`, `81+`), `BonusMalus` capped at `150` (linear), `log(max(Density, 1))`, and one-hot `VehBrand`, `VehGas`, `Area`, `Region` (`drop_first=True`, sorted train-only categories). Fit unpenalised `sklearn.linear_model.PoissonRegressor(alpha=0.0, solver="lbfgs", max_iter=2000, tol=1e-12)` and `GammaRegressor(alpha=0.0, solver="lbfgs", max_iter=2000, tol=1e-12)` (explicit log link verified in installed docs/tests), standardizing continuous columns strictly on training data before optimization and folding scale/mean back into raw-space coefficients.
- **Alternative:** `statsmodels` IRLS directly, linear `DrivAge`/`VehAge`, or sklearn default `alpha=1.0`.
- **Reason:** Default `alpha=1.0` cripples the baseline. Standardizing continuous columns plus tight L-BFGS tolerance converges reliably even under near-collinearity between `Area`, `Region`, and `log(Density)` while remaining trivial to export to JSON for pure-NumPy scoring in Phase 6. Parity with `statsmodels` log-link GLM is verified in `test_glm.py`.

## D-014: Additive excess loading for 99.5th-percentile claim capping
- **Date:** 2026-12-29
- **Phase:** 2 (pre-registered)
- **Choice:** On each training fold's individual claims (`claims.parquet`), cap claims at the training 99.5th percentile `cap_k` and add back the training mean excess `excess_per_claim = mean(max(amt - cap_k, 0))` as an additive loading on predicted capped severity when reporting uncapped totals. Also record the multiplicative factor `sum(amt) / sum(min(amt, cap_k))` for transparency.
- **Alternative:** Multiplicative excess loading only, or capping after summing claims per policy.
- **Reason:** Capping per individual claim matches D-006; additive loading literally adds back the excess per claim without amplifying high-frequency/high-base-severity bodily-injury variance, and is exact in linear export.

## D-015: Discovery-only LightGBM tuning with inner group split
- **Date:** 2026-12-29
- **Phase:** 2 (pre-registered)
- **Choice:** Tune LightGBM Poisson and Gamma models exclusively on the 10% discovery slice using a deterministic 80/20 inner split grouped by `group_id`, with `monotone_constraints` set to `+1` on `BonusMalus` and `0` elsewhere, `deterministic=True`, and `force_col_wise=True`. Freeze the winning hyperparameters and `best_iteration` (as `n_estimators`) before running 5-fold CV on the remaining 90%. Never include the discovery slice in CV training or scoring.
- **Alternative:** Tune on CV folds with nested CV or early-stop each CV fold on its own validation fold.
- **Reason:** Early stopping on CV validation folds leaks validation signal into `n_estimators`, and using discovery rows in CV breaks the strict discovery/evaluation separation.

## D-016: Paired cluster bootstrap and CV pool definition
- **Date:** 2026-12-29
- **Phase:** 2 (pre-registered)
- **Choice:** Compute paired cluster-bootstrap 95% percentile CIs (`cluster = group_id`, `n_boot = 1,000`, `seed = 42`) for every model difference on exposure-weighted Poisson deviance, claim-count-weighted Gamma deviance, and exposure-weighted pure-premium Gini (tie-averaged Lorenz curve). Fit and evaluate each CV fold strictly on the other 4 CV folds.
- **Alternative:** Row-level bootstrap (ignores exact rating-factor twins) or unadjusted normal-approximation SEs.
- **Reason:** Policies sharing a `group_id` are dependent clusters; row-level bootstrap understates uncertainty. Pre-aggregating group contributions and sorting once makes 1,000 exact cluster resamples fast and reproducible.

## D-017: Phase 2 frozen LightGBM hyperparameters and honest empirical notes
- **Date:** 2026-12-29
- **Phase:** 2
- **Choice:** Freeze the discovery-tuned hyperparameters from `reports/phase2_models.json` for Phase 3/4 reference: frequency (`num_leaves=15`, `min_child_samples=50`, `learning_rate=0.03`, `reg_lambda=0.0`, `colsample_bytree=1.0`, `n_estimators=194`, inner-val deviance `0.458829`); severity (`num_leaves=31`, `min_child_samples=300`, `learning_rate=0.03`, `reg_lambda=10.0`, `colsample_bytree=0.8`, `n_estimators=29`, inner-val deviance `1.126506`). Leave `Exposure` strictly as a weight/multiplier despite strong observed short-exposure under-prediction (`freq_poa` from `0.619`/`0.628` on `(0, 0.25]` to `1.216`/`1.202` on `== 1.00`). Record that `constant` out-of-fold Gini is `-0.017495` (not `0.0`) because per-fold training means vary slightly across the 5 folds.
- **Alternative:** Add `Exposure` as a feature or re-tune hyperparameters on CV folds to flatten `lgbm` `DrivAge`/`Area` calibration.
- **Reason:** Adding `Exposure` violates Invariant 1 (and reflects mid-term cancellation/censoring artefacts rather than prospective policy risk), and re-tuning on CV folds violates Invariant 3 / D-015. All reported results come unchanged from the committed `reports/phase2_models.json`.

## D-018: One-hot SHAP interaction probe and frozen top-5 interaction pairs (pre-refit)
- **Date:** 2026-12-29
- **Phase:** 3 (pre-refit freeze)
- **Choice:** Use a discovery-only one-hot LightGBM Poisson probe (frozen Phase 2 params, `onehot_discovery_deviance=0.433377` vs native categorical `0.430813`) for `shap.TreeExplainer.shap_interaction_values` on a deterministic 5,000-row sample of the discovery slice, aggregating signed interactions back to the 9 base features before taking `mean(|Phi_ij|)` (`max_reconstruction_error=8.88e-15`, `max_grouped_additivity_error=8.44e-15`). Freeze the exact top 5 pairs before refitting `glm_int` on the frequency GLM only (keeping base GLM severity unchanged):
  1. `("BonusMalus", "DrivAge")` (`mean_abs_interaction=0.032465`)
  2. `("BonusMalus", "VehBrand")` (`mean_abs_interaction=0.030515`)
  3. `("BonusMalus", "Density")` (`mean_abs_interaction=0.020088`)
  4. `("BonusMalus", "VehAge")` (`mean_abs_interaction=0.010138`)
  5. `("BonusMalus", "Region")` (`mean_abs_interaction=0.009606`)
- **Alternative:** Run `shap_interaction_values` on native LightGBM categorical `"=="` splits, or pick interaction pairs after checking CV fold scores, or add interactions to severity GLM.
- **Reason:** Verified against installed `shap 0.54.1` and `lightgbm 4.7.0`: native multi-category `"=="` splits cause a `0.241` reconstruction error in `shap_interaction_values` (while one-hot splits match to `8.88e-15`). Taking the exact top 5 pairs from discovery and committing them before any refit prevents CV leakage. Severity stays at base GLM because Phase 2 `lgbm - glm` Gamma deviance CI included zero (`[-0.010864, +0.000283]`).

## D-019: Pre-registered Phase 4 simulated market design and primary metric
- **Date:** 2026-12-29
- **Phase:** 4 (pre-registered before running)
- **Choice:** Label all customer price behaviour `"simulated"`. Compare Insurer A (`glm`, out-of-fold) against Insurer B (`lgbm`, out-of-fold) over the `610,394` CV policies (`475,889` groups). Scale B's predicted annual capped cost by a single global scalar so `sum(exposure * cost_B_scaled) == sum(exposure * cost_A)`. Set `margin = 0.10`, `premium = expected_annual_cost * 1.10 * exposure`, and expected choice probability `P(choose B) = 1 / (1 + (price_B / price_A)^beta)` for `beta in {2, 5, 10, 20}` plus `cheapest_wins` (exact ties split `0.5 / 0.5`).
  - **Primary metric:** `loss_ratio_A - loss_ratio_B` at `beta = 5` on **capped claims** (fold-specific training 99.5th-percentile cap from Phase 2), with a 95% paired cluster-bootstrap CI (`cluster = group_id`, `n_boot = 1,000`, `seed = 42`). Positive values favor Insurer B (lower loss ratio). A CI containing zero is a valid, honest result.
  - **Secondary metrics:** same `loss_ratio_A - loss_ratio_B` across `beta in {2, 10, 20}` and `cheapest_wins`; **uncapped realized claims** evaluated under the identical capped-pricing choices (plus loaded-pricing uncapped view as an informational check); `glm` vs `lgbm_freq_glm_sev` and `glm_int` vs `lgbm`; sensitivity run dropping `IDpol <= 25000`.
  - **Model-training noise:** refit LightGBM out-of-fold using 5 seeds `(42, 101, 202, 303, 404)` with frozen Phase 2 hyperparameters and report the spread across seeds separately (explicitly noting if `colsample_bytree = 1.0` and `subsample = 1.0` make frequency invariant to seed).
  - **Controls:** (1) identical models (`glm` vs `glm`) must yield `50%` share and `0.0` difference everywhere; (2) A/A (`lgbm` seed `42` vs seeds `101, 202, 303, 404`) measures the seed noise floor; (3) noise placebo multiplies GLM prices by `exp(Normal(0, sigma^2))` where `sigma = std(log(cost_B_scaled / cost_A))`, rescales total expected cost to match A, and must not beat plain GLM (report across 5 placebo seeds `(42, 101, 202, 303, 404)`).
- **Alternative:** Random customer draws instead of expected values, unequal margins, or selecting `beta` after inspecting loss-ratio differences.
- **Reason:** Pre-registering `beta = 5` and capped claims before running eliminates specification shopping. Expected values eliminate unnecessary Monte Carlo noise from the simulated choice step while keeping cluster-bootstrap uncertainty purely about the real claims data.

## D-020: Phase 5 CoIL 2000 recommender design, leakage rule, and serving decision rule
- **Date:** 2026-12-29
- **Phase:** 5 (pre-registered)
- **Choice:** Place the product recommender under `ml/src/recommender/` with zero imports from `pricing/`. Load all `9,822` customers from UCI Insurance Company Benchmark (CoIL 2000, id `125`: `ticdata2000.txt`, `ticeval2000.txt`, `tictgts2000.txt`), crediting UCI and Sentient Machine Research (non-commercial use, no raw rows committed). Immediately drop attributes 44-64 (21 contribution columns) before any feature construction; verify invariance by mutating them to random values. Binarise attributes 65-86 (22 policy-count columns, `> 0 -> 1`). Evaluate with 5-fold customer CV (`seed = 42`) and 10 hide seeds (`100..109`) on customers holding `>= 2` products, tuning `truncated_svd` rank, `ease` L2 `lambda`, and `logistic` `C` strictly on an 80/20 inner split of each training fold. Average each customer's hit/reciprocal-rank across the 10 hide seeds before paired customer bootstrap (`n_boot = 1,000`) against `popularity` and for `logistic - ease`. Serve EASE (a 22x22 matrix) unless `logistic` beats EASE on `Hit@1` with a 95% CI excluding zero. Cold-start users (0 policies) use a hand-written needs rules table ordered by training prevalence and tagged `"rules, not ML"`.
- **Alternative:** Bootstrap individual `(customer, hide_seed)` trials (overstates precision by 10x), tune hyperparameters on the outer fold, or include attributes 44-64.
- **Reason:** Attributes 44-64 reveal held products directly. Averaging per customer across hide seeds ensures valid customer-level confidence intervals. Serving EASE avoids shipping sociodemographic preprocessing/22 logistic models unless logistic provides a statistically clear improvement.

## D-021: Phase 5 empirical outcome (`logistic` beats `EASE` on Hit@1; Phase 6 input tradeoff flagged)
- **Date:** 2026-12-29
- **Phase:** 5
- **Choice:** Follow the pre-registered Phase 5 rule verbatim in `reports/phase5_recommender.json` (`served_model = "logistic"` because `logistic - ease` Hit@1 is `+0.007482 [+0.003813, +0.011109]`, excluding zero on `9,822` customers / `4,825` eligible; note `Hit@3` `+0.001969 [-0.001699, +0.005409]` and `Hit@3_longtail` `+0.013621 [-0.006093, +0.032588]` include zero). Flag the Phase 6 API input tradeoff for user decision before exporting: `POST /api/recommend` specifies only `holdings` and `needs` (no 43 Dutch sociodemographic attributes), so Phase 6 must either export the `22x22` EASE matrix (`+0.1171 [+0.1077, +0.1261]` Hit@1 vs popularity) or expand `POST /api/recommend` to accept sociodemographics for logistic.
- **Alternative:** Silently export EASE without recording that logistic satisfied the pre-registered Hit@1 CI rule.
- **Reason:** Honest reporting requires applying the pre-registered rule strictly and escalating genuine schema conflicts before implementing Phase 6.

## D-022: Phase 6 serving export choices and Vercel `web/` layout
- **Date:** 2026-12-29 (reason clarified 2026-12-30)
- **Phase:** 6
- **Choice:** Refit serving models on all policies (`678,013` freMTPL2 policies / `26,444` matched claim rows for pricing, with frozen Phase 2 hyperparameters and `GlmPreprocessor`) and all `9,822` CoIL 2000 customers (recommender). Keep `EASE` (`22x22` matrix, `reg_lambda=100.0`, the exact median of the 5 Phase 5 CV folds `[30, 100, 100, 300, 1000]`) for `POST /api/recommend` in `web/artifacts/recommender_matrix.json`.
- **Alternative:** Export `logistic` (all 43 CoIL 2000 sociodemographic columns plus 22 holdings).
- **Reason:** Logistic regression needs demographic inputs a visitor cannot supply. Explicitly record that offline with all 43 sociodemographics, `logistic` beat `EASE` on full `9,822`-customer CV by `+0.007482 [+0.003813, +0.011109]` on `Hit@1` (`Hit@3` and long-tail `Hit@3` CIs included zero). Include `web/.python-version` (`3.12`) and use `web/api/index.py` with top-level `app = FastAPI(...)` and underscore-prefixed `web/api/_scorer.py` per current Vercel Python runtime docs.
- **Alternative:** Expand `POST /api/recommend` to collect 43 CoIL 2000 sociodemographic fields for live `logistic` inference.
- **Reason:** Collecting 43 neighbourhood demographic percentages is unusable in a product API; `EASE` achieves `76.56%` `Hit@1` (`+11.71% [+10.77%, +12.61%]` vs popularity) from holdings alone as a single `22x22` NumPy matrix, while the README honestly records the offline `logistic` margin.

## D-023: Phase 7 frontend stack and dual-lighting visual isolation
- **Date:** 2026-12-29
- **Phase:** 7 (design brief saved)
- **Choice:** Build the Phase 7 frontend inside `web/` (co-located with `web/api/index.py` and `web/artifacts/` under Vercel root `web/`) using Vite 6 + React 19 + TypeScript (strict) + Tailwind CSS v4 + Recharts + Framer Motion + Lucide React, documented in `docs/DESIGN_BRIEF.md`. Use an obsidian monochrome shell (`#070808` / `#0E0F11`) with dual atmospheric themes — Ember/Copper (`#E86A2C`) on `/pricing` and Chartreuse/Olive (`#C5DA42`) on `/recommender` — enforced by `web/scripts/check_ui_isolation.mjs` in CI (zero cross-imports, zero pricing/currency terms in `recommender/`, and frontend JSON imports restricted strictly to `manifest.json`, `results.json`, and `schema.json`).
- **Alternative:** Next.js inside `web/` or a single-theme shared dashboard layout.
- **Reason:** Vite builds a lean static SPA under `dist/` cleanly alongside Vercel's Python serverless `/api/index.py` without adding a Node server layer. Dual route themes physically reinforce Invariant 6 (separate customers, countries, and products), while server-only weight JSONs keep the JS bundle compact and strictly decoupled from inference.

## D-024: Phase 7 Vercel packaging, React 19 pins, and tightened UI isolation
- **Date:** 2026-12-29
- **Phase:** 7
- **Choice:** Configure `web/vercel.json` with extension/asset-safe SPA rewrite `"/((?!api/|assets/|.*\\..*).*)" -> "/index.html"` and `functions["api/index.py"]` (`includeFiles: "artifacts/**"`, `excludeFiles: "{src,dist,scripts}/**"`). Pin React 19–compatible packages (`recharts@^3`, `framer-motion@^12`, `@tailwindcss/vite` with CSS-first Tailwind v4), commit `web/package-lock.json`, and run `npm ci` in CI. Keep `formatEur` strictly inside `src/features/pricing/format.ts`; block `fetchQuote`, `formatEur`, `/api/quote`, pricing terms, and static/dynamic references to the 6 server-only weight JSONs via `web/scripts/check_ui_isolation.mjs`. Lazy-load `results.json` (`34 KB` gzipped) via dynamic `import()`. Label the footer SHA `bundle sha` (preferring live `/api/health`, falling back to `manifest.json`). Compute live `P(choose B)` strictly from market-scaled API premiums labeled `"Simulated Choice Probability"`.
- **Alternative:** Naive `"/((?!api/).*)"` SPA catch-all, `recharts@2.x`, shared `formatEur` helper, or eager static import of `results.json`.
- **Reason:** Prevents missing assets returning `200 text/html`, protects Vercel Python Lambda bundling from `node_modules/`/`src/` bloat, avoids React 19 peer dependency conflicts, closes lexical/transitive isolation loopholes, and keeps initial JS load minimal.

## D-025: Per-fold 10% group-holdout early stopping for LightGBM rounds and 14-day package relock (change made after seeing results)
- **Date:** 2026-12-30
- **Phase:** 2 / 4 / 6 rerun (change made after seeing results)
- **Choice:** Keep discovery-tuned `learning_rate`, `num_leaves`, `min_child_samples`, `reg_lambda`, and `colsample_bytree` frozen, and keep all targets and the frozen 5 SHAP interaction pairs unchanged. Replace discovery-slice `n_estimators` (`194` frequency, `29` severity) with boosting rounds chosen inside each training fold by early stopping (`max_estimators=2000`, `early_stopping_rounds=50`) on a deterministic 10% group holdout (`splits.build_group_splits(..., discovery_fraction=0.10, n_folds=2, seed=seed)`), then refit on 100% of that training fold using `n_estimators = best_iteration`. Apply the same rule to Phase 4 extra-seed refits and the Phase 6 full-data serving refit. Also relock `ml/uv.lock` (`[tool.uv] exclude-newer = "2026-12-15T00:00:00Z"`) and `web/requirements.txt` (`fastapi==0.168.1`, `numpy==2.5.5`) so zero pinned packages are newer than 14 days at the original lock date (`2026-12-29`).
- **Alternative:** Keep rounds frozen at `194` / `29` from the 54,147-row / 1,925-policy discovery inner split, or lower the DS scorecard targets.
- **Reason:** DS scorecard audit showed LightGBM `D² = 0.0542` (vs target `>= 0.055`) and LightGBM frequency decile calibration outside `[0.95, 1.05]`; `n_estimators` had been frozen from the small 10% discovery slice rather than scaled to the ~488k-row CV training folds. Early stopping on an internal 10% group holdout keeps validation folds strictly untouched while selecting appropriate rounds per fold. Logged explicitly as a post-result change and committed before rerunning Phases 2–6.

