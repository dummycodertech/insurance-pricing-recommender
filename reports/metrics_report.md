# Metrics Audit Report

Generated: 2026-12-30  
Repository: `C:\Users\kyaba\dev\insurance-pricing` (`main` at `5d58143`, uncommitted edits present in `web/src/` only; `ml/`, `reports/`, `web/api/`, `web/artifacts/` untouched).

| ID | Check | Target | Actual | Status | Source |
|---|---|---|---|---|---|
| I1 | pytest | all pass, give count | 69 passed, 3 deselected (default); 3 passed, 69 deselected (`-m integration`); 72/72 total pass | PASS | `pytest -v` and `pytest -m integration -v` in `ml/` |
| I2 | ruff check and format | clean | `All checks passed!`; `45 files already formatted` | PASS | `ruff check .` and `ruff format --check .` in `ml/` |
| I3 | CI on the remote | green | No git remote configured (`git remote -v` empty); `.github/workflows/ci.yml` present locally but never executed on a remote | NOT MEASURED | `git remote -v`; `.github/workflows/ci.yml` |
| I4 | Pinned packages newer than 14 days at lock time (query PyPI) | none | 28 of 113 PyPI packages in `ml/uv.lock` uploaded after `2026-12-15T11:27:41Z` (lock commit `fc1cad4` at `2026-12-29T11:27:41Z`), e.g. `fastapi==0.170.2` (0.02 d), `numpy==2.6.0` (0.68 d), `mlflow==3.19.0` (8.25 d), `ruff==0.17.8` (11.76 d), `huggingface-hub==2.8.0` (12.00 d) | FAIL | PyPI JSON API `/pypi/{name}/{ver}/json` vs `ml/uv.lock` (`fc1cad4`) |
| I5 | Raw data or real policy rows tracked by git | none | Only `data/README.md` matched under `data/|parquet|csv|arff|xlsx|mlflow|\.db$|\.env|sqlite` | PASS | `git ls-files` |
| I6 | Commands that exited non-zero during the build, and what changed after | INFO | 21 non-zero command exits logged in conversation transcript (lines 6, 39, 43, 71, 84, 124, 196, 217, 224, 240, 330, 388, 454, 507, 578, 895, 1459, 1648, 1683, 1783, 1794): sandbox network/access blocks (`L39`, `L71`, `L578`, `L1648`), PowerShell syntax/quoting (`L43`, `L84`, `L224`, `L895`, `L1683`), ruff E501 / format (`L330` fixed before Phase 4 commit), npm peer resolution (`L507`), `check:isolation` exit 2 (`L1459` fixed before Phase 5 commit), audit inspection scripts (`L1783`, `L1794`), and truncated/system lines (`L6`, `L124`, `L196`, `L217`, `L240`, `L388`, `L454`) | INFO | `transcript.jsonl` scan for `Command exited with code != 0` |
| I7 | Thresholds, splits or seeds changed after a result was seen (check git log) | none | Only `ml/src/pricing/config.py` appears twice in `git log` for `ml/src`: commit `29cbc4c` filled the empty `HF_PINNED_REVISION` SHA (`b645a3d3...`) plus filenames; zero changes to `SEED`, caps, splits, thresholds, or evaluation rules after results | PASS | `git log -p -- ml/src/pricing/config.py`; `git log --name-only -- ml/src`; `docs/DECISIONS.md` |
| I8 | Second pipeline run, content hashes of artifacts | identical | Phase 1 re-run outside repo (`scratch/repro_audit/p1`): 5/5 SHA-256 content hashes identical (`claims`, `freq_raw`, `policies`, `sev_raw`, `splits`). Phases 2–5 were not re-run end-to-end in this audit | NOT MEASURED | `pricing.run_phase1.run_phase1()` vs `reports/phase1_data_audit.json` (`provenance.content_hashes`) |
| D1 | Raw policies | 678,013 | 678,013 | PASS | `reports/phase1_data_audit.json` (`raw_counts.n_policies`) |
| D2 | Raw claim rows | 26,639 | 26,639 | PASS | `reports/phase1_data_audit.json` (`raw_counts.n_claim_rows`) |
| D3 | Published ClaimNb sum | 36,102 | 36,102 | PASS | `reports/phase1_data_audit.json` (`raw_counts.claim_nb_sum`) |
| D4 | Claim rows with no policy | 195 | 195 | PASS | `reports/phase1_data_audit.json` (`raw_counts.n_orphan_claim_rows`) |
| D5 | ClaimNb > 0 with no amount (of which IDpol <= 25000) | 9,116 (9,094) | 9,116 (9,094) | PASS | `reports/phase1_data_audit.json` (`raw_counts.n_policies_claimnb_pos_no_amount`, `_low_id`) |
| D6 | Policies with Exposure > 1 | 1,224 | 1,224 | PASS | `reports/phase1_data_audit.json` (`raw_counts.n_policies_exposure_gt_1`) |
| D7 | Claim count used for modelling, before the cap: claim rows, not published ClaimNb | 26,444 | 26,444 (`claim_count_freq_target` sum after cap of 4 is 26,405; gap 39 rows across 8 policies) | PASS | `reports/phase1_data_audit.json` (`claim_anomalies.n_matched_claims`); `data/processed/fremtpl2/policies.parquet` |
| D8 | Groups present in more than one split | 0 | 0 across `split_role` (528,765 total groups) and 0 across `fold` (475,889 CV groups) | PASS | `data/processed/fremtpl2/splits.parquet` |
| D9 | Test rows with a twin in train under random 5-fold | INFO, about 32% | 0.3261 overall (32.6094%; folds: 0.3283, 0.3252, 0.3258, 0.3248, 0.3265) | INFO | `reports/phase1_data_audit.json` (`random_twin_leakage`) |
| M1 | Predicted / actual claim count, out of fold | 0.98 to 1.02 | GLM 1.0000 (`0.999960`); LightGBM 1.0018 (`1.001818`); GLM+5 int 1.0003 (`1.000285`) | PASS | `reports/phase2_models.json` (`primary.evaluation.models.*.claim_count_p_over_a_freq_target`); `reports/phase3_interactions.json` |
| M2 | Predicted / actual capped severity total | 0.95 to 1.05 | GLM 1.0005; LightGBM 0.9789; LGBM_freq x GLM_sev 1.0005 | PASS | `reports/phase2_models.json` (`primary.evaluation.models.*.capped_sev_p_over_a`) |
| M3 | GLM and LightGBM beat a constant rate on deviance | both | Constant Poisson 0.4787, Gamma 1.1374; GLM Poisson 0.4578, Gamma 1.1370; LightGBM Poisson 0.4528, Gamma 1.1317 | PASS | `reports/phase2_models.json` (`primary.evaluation.models.*.{poisson_deviance,gamma_deviance_capped}`) |
| M4 | GLM unpenalised, Gamma log link (cite file and line) | yes | `alpha=0.0` at `ml/src/pricing/glm.py:267-268` (`PoissonRegressor`) and `:305-307` (`GammaRegressor`, sklearn log link); `web/artifacts/glm_models.json` records `link: "log"`, `alpha: 0.0` for both | PASS | `ml/src/pricing/glm.py:267-268,305-307`; `web/artifacts/glm_models.json` |
| M5 | Exposure and IDpol absent from features; claims capped per claim on training folds only | yes | `FORBIDDEN_FEATURE_COLS` excludes `IDpol`, `Exposure`, `ClaimNb`, `ClaimAmount`; `select_model_features` asserts zero overlap; `np.quantile(amounts, cap_quantile)` fitted on `train_claims` only inside fold loop | PASS | `ml/src/pricing/config.py:66-67`; `ml/src/pricing/claims.py:196-213`; `ml/src/pricing/targets.py:50-68`; `ml/src/pricing/run_phase2.py:82-85` |
| M6 | Poisson deviance: constant, GLM, LightGBM; LightGBM gain over GLM with 95% CI | INFO; FLAG if gain > 6% | Constant 0.4787; GLM 0.4578; LightGBM 0.4528; `LGBM - GLM = -0.0051 [-0.0056, -0.0045]`; relative gain over GLM `1.1095% [0.9914%, 1.2303%]` (`< 6%`) | INFO | `reports/phase2_models.json` (`primary.evaluation.models`, `pairwise_cluster_bootstrap_cis.lgbm_minus_glm.poisson_deviance`) |
| M7 | Gamma deviance and pure-premium Gini for both | INFO | Gamma dev: GLM 1.1370, LightGBM 1.1317 (`diff -0.0054 [-0.0109, 0.0003]`). Capped PP Gini: GLM 0.3087, LightGBM 0.3397 (`diff 0.0310 [0.0209, 0.0414]`). Uncapped PP Gini: GLM 0.3941, LightGBM 0.4138 (`diff 0.0197 [0.0023, 0.0389]`) | INFO | `reports/phase2_models.json` (`primary.evaluation.models`, `pairwise_cluster_bootstrap_cis.lgbm_minus_glm`) |
| X1 | Interaction list committed before the GLM refit (commit hashes) | yes | Frozen in `d6df641` (`2026-12-29T17:46:11+05:30`, `docs/DECISIONS.md` D-018) before refit in `d72862c` (`2026-12-29T17:54:53+05:30`) | PASS | `git log --format="%h %aI %s"`; `git show d6df641` |
| X2 | Share of GLM to LightGBM gap closed, with 95% CI | INFO | 0.1965 (19.6485%), 95% CI `[0.1487, 0.2447]` (`dev_glm=0.4578`, `dev_glm_int=0.4568`, `dev_lgbm=0.4528`) | INFO | `reports/phase3_interactions.json` (`gap_closed_poisson_deviance.gap_closed`) |
| K1 | Primary metric committed before the first market result (hashes and times) | yes | Pre-registered in `61ca4a5` (`2026-12-29T17:57:36+05:30`, `docs/DECISIONS.md` D-019) before Phase 4 commit `31480bb` (`2026-12-29T18:09:55+05:30`) | PASS | `git log --format="%h %aI %s"`; `git show 61ca4a5` |
| K2 | Identical models: share and loss-ratio difference | 0.5 and 0 | `share_A = 0.5000`, `share_B = 0.5000` (`share_err = 1.1e-16`), `lr_a_minus_lr_b = 0.0000` (`0.0e+00`) | PASS | `reports/phase4_market.json` (`controls.identical_glm_vs_glm.regimes.beta_5.capped`, `gates`) |
| K3 | Noisy-GLM placebo beats the plain GLM | no | No (`sigma = 0.2689`): 5 placebo seeds at `beta=5` capped gave `LR_A - LR_B = -0.1638, -0.1300, -0.1444, -0.1381, -0.1280` (mean `-0.1409`; max CI low `-0.1541 <= 0`) | PASS | `reports/phase4_market.json` (`controls.noise_placebo_runs`, `noise_placebo_summary`) |
| K4 | A/A difference across two seeds, with CI | INFO | `beta=5` capped, seed 42 vs 101: `0.0027 [-0.0018, 0.0076]`; vs 202: `0.0021 [-0.0022, 0.0063]`; vs 303: `0.0018 [-0.0023, 0.0060]`; vs 404: `0.0035 [-0.0004, 0.0073]` (`max |diff| = 0.0035`) | INFO | `reports/phase4_market.json` (`controls.aa_lgbm_seed_pairs`) |
| K5 | PRIMARY: loss ratio GLM minus LightGBM, beta=5, capped claims, 95% cluster-bootstrap CI | INFO | 0.1189 (`LR_A = 1.0444`, `LR_B = 0.9255`), 95% CI `[0.0855, 0.1497]` | INFO | `reports/phase4_market.json` (`primary_market_glm_vs_lgbm.regimes.beta_5.capped`) |
| K6 | K5 at beta 2, 10, 20 and cheapest-wins; uncapped; 5-seed spread | INFO | Capped: `beta=2` `0.0655 [0.0486, 0.0811]`, `beta=10` `0.1544 [0.1076, 0.1969]`, `beta=20` `0.1764 [0.1219, 0.2273]`, `cheapest_wins` `0.1902 [0.1282, 0.2493]`. Uncapped same prices (no CI stored): `beta=2` `0.1463`, `beta=5` `0.2949`, `beta=10` `0.4047`, `beta=20` `0.4538`, `cheapest_wins` `0.4440`. 5-seed `beta=5` capped spread: min `0.1189`, mean `0.1207`, max `0.1223`, std `0.0011` | INFO | `reports/phase4_market.json` (`primary_market_glm_vs_lgbm.regimes`, `model_training_noise_5_seeds`) |
| K7 | Actual / expected on won business, per insurer | INFO | `beta=5` capped: `A/E_A = 1.1489`, `A/E_B = 1.0181`. Also `beta=2`: `1.0802 / 1.0082`; `beta=10`: `1.1957 / 1.0259`; `beta=20`: `1.2237 / 1.0297`; `cheapest_wins`: `1.2396 / 1.0304` | INFO | `reports/phase4_market.json` (`primary_market_glm_vs_lgbm.regimes.*.capped.insurer_{a,b}.actual_over_expected`) |
| R1 | Customers | 9,822 | 9,822 | PASS | `reports/phase5_recommender.json` (`dataset.n_total_customers`) |
| R2 | Contribution columns excluded and leakage test passes | yes | 21 contribution cols (attrs 44–64) dropped; `test_mutating_contribution_columns_leaves_features_identical` passed | PASS | `reports/phase5_recommender.json` (`dataset.n_forbidden_contribution_cols_dropped`); `pytest` |
| R3 | Served model minus popularity on Hit@1, with 95% CI | CI above 0 | API-served `ease - popularity`: `0.1171 [0.1077, 0.1261]`. Pre-registered CV winner `logistic - popularity`: `0.1246 [0.1150, 0.1341]` (`logistic - ease`: `0.0075 [0.0038, 0.0111]`; API exports `ease` per D-022) | PASS | `reports/phase5_recommender.json` (`full_coil2000_9822.evaluation.paired_bootstrap_vs_popularity`, `serving_decision`); `web/artifacts/manifest.json` |
| R4 | Hit@1, Hit@3, MRR, rare-product Hit@3 for every model | INFO; FLAG if Hit@1 > 85% | `popularity`: `0.6486 / 0.8826 / 0.7788 / 0.2858`; `truncated_svd`: `0.6601 / 0.8952 / 0.7884 / 0.3625`; `item_cosine`: `0.7465 / 0.9033 / 0.8334 / 0.4625`; `ease`: `0.7656 / 0.9115 / 0.8470 / 0.4742`; `logistic`: `0.7731 / 0.9135 / 0.8515 / 0.4878` (max Hit@1 `0.7731 <= 0.8500`) | INFO | `reports/phase5_recommender.json` (`full_coil2000_9822.evaluation.models`) |
| S1 | Parity between training and serving predictions on 1,000 synthetic rows, max absolute difference | < 1e-9 | `GLM_FREQ = 3.331e-16`, `GLM_SEV = 1.592e-12`, `LGBM_FREQ = 0.000e+00`, `LGBM_SEV = 0.000e+00`, `EASE = 0.000e+00`; `test_exported_web_artifacts_parity_against_ml_models` also passed | PASS | `scratch/s1_i6.py` (mirroring `ml/tests/test_phase6_parity.py`); `pytest -m integration` |
| S2 | Python runtime dependencies | fastapi and numpy only | `fastapi==0.170.2`, `numpy==2.6.0` (only 2 lines) | PASS | `web/requirements.txt` |
| S3 | Deployed URL returns a quote and a recommendation | yes | No deployed URL found in `README.md`, `docs/*.md`, `web/vercel.json`, or `git remote -v` | NOT MEASURED | Repo search for `vercel.app|https?://` |
| S4 | API latency p50 and p95 over 50 requests; function bundle size | INFO | Local `127.0.0.1:8000` (n=50 after 1 warmup): `/api/quote` p50 `15.4400 ms`, p95 `27.7200 ms` (min `2.0900 ms`, max `30.1900 ms`); `/api/recommend` p50 `15.2700 ms`, p95 `27.5500 ms` (min `1.6100 ms`, max `27.9000 ms`). Uncompressed `web/api/` `18,240` B + `web/artifacts/` `2,886,806` B = `2,905,046` B (`2.9050 MB`, excluding Python deps) | INFO | Python `urllib.request` benchmark vs live `uvicorn`; filesystem size scan |
| F1 | Frontend production build | passes | `vite build` exited 0 (`index` `148.70 kB` gz, zero warnings) | PASS | `npm run build` in `web/` |
| F2 | Every metric on screen traces to web/artifacts or an API response (list screen, value, source) | all | Overview (`CrocusSplitDeck.tsx`): `+11.89 pp`, `-EUR 0.91M / EUR 1.54M` -> `results.json` `phase4_market`; `678,013` -> `manifest.pricing_n_policies`; `19.65%` -> `results.json` `phase3_interactions`; `9,822` -> `manifest.recommender_n_customers`; `0.3397 vs 0.3887` -> `results.json` `phase2_models`; double-lift -> `results.json` `phase3_interactions`. Overview (`HeroStageConsole.tsx`): chart/KPIs/table -> `results.json`, **except** `L303` hardcodes `9,822` string literal. Pricing (`QuoteWorkbench.tsx`, `SimulatedMarketLab.tsx`, `DiagnosticsPanel.tsx`) -> `POST /api/quote` & `results.json`. Recommender (`RecommenderStudio.tsx`, `BenchmarkDisclosure.tsx`) -> `POST /api/recommend` & `results.json`, **except** `L164` hardcodes `22` in placeholder. Method (`MethodPage.tsx`) -> `results.json` & `manifest.json` | FAIL | Static inspection + regex scan across `web/src/features/` |
| F3 | Hardcoded or mock numbers in frontend source (show the search and hits) | none | Regex scan across `web/src/features/` and `web/src/app/` returned: `HeroStageConsole.tsx:303` (`CoIL 2000 offline CV (9,822 customers, 5-fold × 10 hide seeds)`), `RecommenderStudio.tsx:164` (`placeholder="Filter 22 policy types..."`), plus domain filter labels `IDpol <= 25000` / `IDpol > 25000` (`MethodPage.tsx:141,211,232,247,272`; `SimulatedMarketLab.tsx:39`). Zero mock datasets found | FAIL | PowerShell `Select-String` + Python regex scan on `web/src/` |
| F4 | Market figures labelled "simulated"; no premium beside a recommended product | yes | `"Simulated"` labels and `"Price elasticity is assumed, not observed"` present on `/pricing`, `HeroStageConsole`, `CrocusSplitDeck`, `Footer`; `Recommender` scan for `EUR|€|$|premium|loss ratio|claim|price|quote` returned JS `${}` template syntax only; `check_ui_isolation.mjs` passed | PASS | `Select-String` scan + `npm run check:isolation` |

## 1. Status Counts
- `PASS`: 28
- `FAIL`: 3 (`I4`, `F2`, `F3`)
- `INFO`: 11 (`I6`, `D9`, `M6`, `M7`, `X2`, `K4`, `K5`, `K6`, `K7`, `R4`, `S4`)
- `FLAG`: 0
- `NOT BUILT`: 0
- `NOT MEASURED`: 3 (`I3`, `I8`, `S3`)
- Total checks: 45

## 2. Resume Numbers (from sections with no FAIL)
*(Note: Integrity has `I4 = FAIL` and Serving/Frontend have `F2 = FAIL`, `F3 = FAIL`. Data, Models, Market, and Recommender each have zero FAILs.)*
- **Policies modelled (Data, no FAIL):** `678,013` policies (`26,444` matched claim rows; `528,765` unique rating-factor groups; `610,394` CV policies across 5 folds).
- **Gap closed with 95% CI (Models, no FAIL):** `0.1965` (`19.6485%`), 95% paired cluster-bootstrap CI `[0.1487, 0.2447]` (Poisson deviance: GLM `0.4578`, GLM+5 interactions `0.4568`, LightGBM `0.4528`).
- **K5 with 95% CI (Market, no FAIL; simulated demand):** `0.1189` (`11.89 pp` loss ratio GLM minus LightGBM at `beta = 5`, capped claims: `1.0444` vs `0.9255`), 95% paired cluster-bootstrap CI `[0.0855, 0.1497]`.
- **Recommender Hit@1 against popularity (Recommender, no FAIL):** API-served `EASE`: `0.7656` vs `0.6486` (`+0.1171`, 95% CI `[0.1077, 0.1261]`); pre-registered CV rule winner `logistic`: `0.7731` vs `0.6486` (`+0.1246`, 95% CI `[0.1150, 0.1341]`).

## 3. Raw Outputs

### pytest (`ml/`, default suite)
```text
============================= test session starts =============================
platform win32 -- Python 3.12.13, pytest-9.2.0, pluggy-1.7.0 -- C:\Users\kyaba\dev\insurance-pricing\ml\.venv\Scripts\python.exe
cachedir: .pytest_cache
rootdir: C:\Users\kyaba\dev\insurance-pricing\ml
configfile: pyproject.toml
testpaths: tests
plugins: anyio-4.16.0, huggingface_hub-2.8.0
collecting ... collected 72 items / 3 deselected / 69 selected
...
====================== 69 passed, 3 deselected in 14.95s ======================
PYTEST_EXIT=0
```

### pytest (`ml/`, `-m integration`)
```text
============================= test session starts =============================
platform win32 -- Python 3.12.13, pytest-9.2.0, pluggy-1.7.0 -- C:\Users\kyaba\dev\insurance-pricing\ml\.venv\Scripts\python.exe
cachedir: .pytest_cache
rootdir: C:\Users\kyaba\dev\insurance-pricing\ml
configfile: pyproject.toml
testpaths: tests
plugins: anyio-4.16.0, huggingface_hub-2.8.0
collecting ... collected 72 items / 69 deselected / 3 selected

tests/test_data_load.py::test_cached_real_fremtpl2_passes_raw_assertions PASSED [ 33%]
tests/test_phase6_parity.py::test_exported_web_artifacts_parity_against_ml_models PASSED [ 66%]
tests/test_recommender_data_load.py::test_real_coil2000_raw_shapes PASSED [100%]

====================== 3 passed, 69 deselected in 6.92s =======================
INT_EXIT=0
```

### ruff (`ml/`)
```text
=== RUFF CHECK ===
All checks passed!
RUFF_CHECK_EXIT=0
=== RUFF FORMAT CHECK ===
45 files already formatted
RUFF_FORMAT_EXIT=0
```

### Frontend build and isolation check (`web/`)
```text
> insurance-pricing-web@0.1.0 build
> vite build

vite v6.4.6 building for production...
transforming...
✓ 3326 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                            1.84 kB │ gzip:   0.84 kB
dist/assets/index-CqEJWXqD.css            43.61 kB │ gzip:   8.94 kB
dist/assets/refresh-cw-CTE5eeUV.js         0.54 kB │ gzip:   0.32 kB
dist/assets/PipelinePlanes-Ceyw3Ke7.js     9.88 kB │ gzip:   4.47 kB
dist/assets/HoloCar-bdQH_JtM.js           10.17 kB │ gzip:   4.25 kB
dist/assets/MethodPage-kGlBOqUk.js        17.42 kB │ gzip:   4.71 kB
dist/assets/HeroScene-DJqQhnGK.js         18.16 kB │ gzip:   6.68 kB
dist/assets/DoubleLiftChart-6_bawq4n.js   23.78 kB │ gzip:   7.66 kB
dist/assets/ScrollTrigger-CcPJIpJ9.js     43.58 kB │ gzip:  18.12 kB
dist/assets/RecommenderPage-Dh0NRWxU.js   48.91 kB │ gzip:  15.88 kB
dist/assets/PricingPage-BErF8-CB.js       53.36 kB │ gzip:  13.48 kB
dist/assets/gsap-Dj4XqqbB.js              70.36 kB │ gzip:  27.83 kB
dist/assets/results-CinPMDUM.js          165.43 kB │ gzip:  31.44 kB
dist/assets/ChartTheme-CJAm5C0R.js       432.15 kB │ gzip: 125.11 kB
dist/assets/index-DSGvOgMh.js            469.48 kB │ gzip: 148.70 kB
✓ built in 5.92s
BUILD_EXIT=0

> insurance-pricing-web@0.1.0 check:isolation
> node scripts/check_ui_isolation.mjs

UI isolation check PASSED (44 src files, 6 pricing, 4 recommender).
ISO_EXIT=0
```

### git log lines used
```text
5d58143 2026-12-30T15:05:08+05:30 feat(ui): Phase 7 hardening, CLS fixes, pulses, shared ribbons, full CIs, mobile polish
7e1c422 2026-12-30T14:47:15+05:30 feat(ui): Phase 6 E5 PipelinePlanes, E4 AsciiPreloader, RouteWipe
3ab4f1a 2026-12-30T14:34:18+05:30 feat(ui): Phase 5 Recommender E3 magnetic, E7 bidirectional spotlight, FLIP rows
bbddd16 2026-12-30T14:27:33+05:30 feat(ui): Phase 4 HoloCar GLB E2, MagneticButton E3, Pricing chart & KPI polish
4c0a81d 2026-12-30T14:15:38+05:30 feat(ui): Phase 3 E9 domain-warp cards, E8 letter parallax, E7 spotlight, fixed canvas fix
ec7bf63 2026-12-30T14:01:10+05:30 feat(ui): Phase 2 HeroScene E1/E6, rendererManager, GSAP scrub, fps overlay
c450914 2026-12-30T13:50:55+05:30 feat: Phase 1 tokens, type, nav, footer, chart theme, copy, and traceability
6c3b763 2026-12-29T19:51:33+05:30 fix: eliminate undefined GLSL pow(negative/zero) NaN culling in VolumetricWaves
60fef11 2026-12-29T19:50:11+05:30 fix: correct VolumetricWaves pinhole projection, aspect, and additive blending
c01d116 2026-12-29T19:46:26+05:30 feat: Phase 7 Pass 4 Crocus x TokenEra x VolumetricWaves overhaul
1f161a2 2026-12-29T19:36:03+05:30 feat: Phase 7 Pass 3 Principal Engineer visual overhaul and WaveField
853e4bf 2026-12-29T19:24:11+05:30 feat: Phase 7 Pass 2 visual, WebGL2 shader, motion, and correctness upgrade
0f34a8b 2026-12-29T19:05:47+05:30 feat: add Vite React obsidian frontend and UI isolation guardrails (Phase 7)
79bd417 2026-12-29T18:41:16+05:30 docs: add Phase 7 design brief and log D-023
0d2accb 2026-12-29T18:21:59+05:30 feat: export serving artifacts, pure-NumPy API, parity tests, and README (Phase 6)
871445b 2026-12-29T18:15:33+05:30 feat: add CoIL 2000 product recommender, rules table, and CV results (Phase 5)
31480bb 2026-12-29T18:09:55+05:30 feat: add simulated two-insurer market, 5-seed noise, and controls (Phase 4)
61ca4a5 2026-12-29T17:57:36+05:30 chore: pre-register Phase 4 primary market metric and controls (D-019)
d72862c 2026-12-29T17:54:53+05:30 feat: refit GLM with frozen interactions, gap closed CI, and OOF charts (Phase 3)
d6df641 2026-12-29T17:46:11+05:30 chore: freeze top-5 discovery SHAP interaction pairs before GLM refit (Phase 3)
92f102e 2026-12-29T17:41:33+05:30 feat: add GLM, LightGBM, metrics, cluster bootstrap, and Phase 2 results (Phase 2)
29cbc4c 2026-12-29T17:06:03+05:30 feat: add freMTPL2 ingestion, DECIMAL(18,2) claims, group splits, and audit (Phase 1)
fc1cad4 2026-12-29T16:57:41+05:30 chore: scaffold repository, lockfiles, guardrails, and CI (Phase 0)
```
