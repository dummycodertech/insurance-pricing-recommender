# Metrics Audit Report

Generated: 2026-12-31
Repository: `insurance-pricing` (standalone repo outside OneDrive; branch `main`, rollback checkpoint `2145a73`; `I8` verified `PASS`, committing final state).

> **Post-results change disclosure (`D-025`):** After seeing initial results (commit `0d2accb`), `ml/uv.lock` and `web/requirements.txt` were relocked with `exclude-newer = "2026-12-15T00:00:00Z"` (commit `a14772e`) and LightGBM boosting rounds were switched from fixed discovery-slice counts (`194` freq / `29` sev) to early stopping on a 10% group holdout inside each training fold (`387, 700, 403, 624, 437` freq; `19, 20, 5, 107, 12` sev). Learning rate, `num_leaves`, `min_child_samples`, `reg_lambda`, `colsample_bytree`, targets, splits, seeds, and the frozen Phase 3 interaction list stayed unchanged. Both old (`0d2accb`) and current (`D-025`) numbers are shown below.

## Old vs New Results (`0d2accb` pre-`D-025` vs current post-`D-025`)

| Metric | Old (`0d2accb`, fixed rounds) | New (current, `D-025`) |
| --- | ---: | ---: |
| LightGBM Poisson deviance (OOF) | `0.452766` | `0.451613` |
| LightGBM Gamma deviance, capped (OOF) | `1.131674` | `1.133776` |
| LightGBM pure-premium Gini, capped (OOF) | `0.339725` | `0.346588` |
| LightGBM `D2` vs constant (OOF Poisson) | `0.0542` | `0.0566` |
| LightGBM gain over GLM (Poisson dev, abs / rel) | `-0.005080` / `1.1095%` | `-0.006233` / `1.3613%` |
| LightGBM claim count P/A (OOF) | `1.001818` | `0.999803` |
| LightGBM capped sev P/A (OOF) | `0.978916` | `0.980340` |
| Phase 3 `gap_closed` (95% CI) | `0.1965 [0.1487, 0.2447]` | `0.1601 [0.1224, 0.1985]` |
| Phase 4 `beta=5` capped `LR_A - LR_B` (95% CI) | `+0.1189 [+0.0855, +0.1497]` | `+0.1515 [+0.1175, +0.1820]` |
| Phase 4 `beta=5` capped `LR_A` / `LR_B` | `1.0444` / `0.9255` | `1.0626` / `0.9111` |
| Phase 4 `beta=5` capped B exposure share | `48.12%` | `51.48%` |
| Phase 4 `beta=5` capped profit A / B | `-EUR 0.91M` / `EUR 1.54M` | `-EUR 1.27M` / `EUR 1.85M` |
| Phase 4 `beta=5` uncapped `LR_A - LR_B` (95% CI) | `+0.2949 [+0.0788, +0.6331]` | `+0.3495 [+0.0936, +0.7542]` |
| Phase 4 5-seed `beta=5` capped range (mean / std) | `0.1189-0.1223` (`0.1207` / `0.00108`) | `0.1515-0.1597` (`0.1543` / `0.00306`) |
| Phase 5 `served_model` in JSON | `"logistic"` (API served `"ease"`) | `"ease"` (`offline_cv_winner: "logistic"`) |

## DS Scorecard (current artifacts, 4 decimals)

| # | Metric | Target | Actual | Status | Source |
| --- | --- | --- | --- | --- | --- |
| 1 | Poisson deviance explained (D2) vs constant, GLM | >= 0.040 | `0.0436` (`dev_const = 0.4787`, `dev_glm = 0.4578`) | PASS | `oof_predictions_phase2.parquet`, `reports/phase2_models.json` |
| 2 | Same, LightGBM | >= 0.055 | `0.0566` (`dev_const = 0.4787`, `dev_lgbm = 0.4516`) | PASS | `oof_predictions_phase2.parquet`, `reports/phase2_models.json` |
| 3 | LightGBM deviance gain over GLM, with 95% CI | >= 1% and CI above 0 | `1.3613%` (`0.0136`), 95% CI `[1.2313%, 1.4846%]` (saved abs `lgbm - glm = -0.0062 [-0.0068, -0.0056]`; fixed-denom approx `-abs_ci / dev_glm = [1.2299%, 1.4886%]`) | PASS | `reports/phase2_relative_gain_ci.json`, `reports/phase2_models.json` |
| 4 | Gini on claim frequency, GLM and LightGBM | LightGBM >= 0.30 and above GLM | GLM `0.2825`, LightGBM `0.3164` (`diff = +0.0340 [0.0302, 0.0378]`) | PASS | `oof_predictions_phase2.parquet` |
| 5 | Total actual / predicted claims, both models | 0.98 to 1.02 | GLM `1.0000`, LightGBM `1.0002` (uncapped count: GLM `1.0017`, LightGBM `1.0018`) | PASS | `oof_predictions_phase2.parquet`, `reports/phase2_models.json` |
| 6 | Actual / predicted by predicted-risk decile, LightGBM | all 0.95 to 1.05 | Equal-exposure deciles: `D01=0.9568`, `D02=0.9901`, `D03=0.9649`, **`D04=0.9443`**, `D05=0.9919`, `D06=0.9874`, `D07=1.0082`, `D08=1.0032`, `D09=1.0310`, `D10=1.0175` (9/10 OK). Equal-row deciles: `0.9528-1.0453` (10/10 OK). | FAIL | `oof_predictions_phase2.parquet` |
| 7 | Share of GLM to LightGBM gap closed by interactions, 95% CI | reported | `0.1601`, 95% CI `[0.1224, 0.1985]` | PASS | `reports/phase3_interactions.json` |
| 8 | Loss ratio GLM minus LightGBM, beta=5, capped, 95% CI | CI above 0 | `0.1515`, 95% CI `[0.1175, 0.1820]` | PASS | `reports/phase4_market.json` |
| 9 | Same at beta 2, 10, 20 and uncapped | all positive | Capped: `beta_2 = 0.0816 [0.0640, 0.0986]`, `beta_10 = 0.2007 [0.1532, 0.2414]`, `beta_20 = 0.2299 [0.1745, 0.2786]` (`cheapest_wins = 0.2517 [0.1865, 0.3108]`). Uncapped: `beta_2 = 0.1798`, `beta_5 = 0.3495`, `beta_10 = 0.4486`, `beta_20 = 0.4874`, `cheapest_wins = 0.5294` (all CIs > 0). | PASS | `reports/phase4_market.json` |
| 10 | Noisy-GLM placebo vs plain GLM (`beta=5`, capped, 5 seeds) | placebo has the worse loss ratio | Placebo worse in 5/5 seeds (`1.0393-1.0571` vs GLM `0.8933-0.9113`; GLM-placebo `-0.1638` to `-0.1280`, all CI high `< -0.1005`) | PASS | `reports/phase4_market.json` |
| 11 | Loss ratio and market share of each insurer (capped) | reported | `beta_2`: A `0.9912` (exp `0.4955`), B `0.9096` (exp `0.5045`); `beta_5`: A `1.0626` (exp `0.4852`), B `0.9111` (exp `0.5148`); `beta_10`: A `1.1127` (exp `0.4722`), B `0.9121` (exp `0.5278`); `beta_20`: A `1.1425` (exp `0.4621`), B `0.9126` (exp `0.5379`); `cheapest_wins`: A `1.1619` (exp `0.4559`), B `0.9102` (exp `0.5441`). | PASS | `reports/phase4_market.json` |
| 12 | Popularity baseline Hit@1 and Hit@3 | reported | Hit@1 `0.6486`, Hit@3 `0.8826` (`hit3_longtail = 0.2858`, `mrr = 0.7788`) | PASS | `reports/phase5_recommender.json` |
| 13 | Served model (`ease`) Hit@1 minus popularity, 95% CI | >= 8 points and CI above 0 | `0.1171`, 95% CI `[0.1077, 0.1261]` (`ease Hit@1 = 0.7656`; `offline_cv_winner: logistic` `0.1246 [0.1150, 0.1341]`) | PASS | `reports/phase5_recommender.json` |
| 14 | Served model (`ease`) Hit@3, overall and rare products | above popularity | overall `0.9115` vs `0.8826` (`+0.0289`); long-tail `0.4742` vs `0.2858` (`+0.1884`) | PASS | `reports/phase5_recommender.json` |
| 15 | Every metric from rows model did not train on | yes | `610,394` CV rows only (`0` discovery rows in OOF), fold match `True`, group match `True`; recommender 5-fold CV (`4,825` eligible customers) | PASS | `oof_predictions_phase2.parquet`, `splits.parquet`, `reports/phase5_recommender.json` |
| 16 | Identical rating factors never split across train/test | yes | `0` identical 9-factor combos with `>1` `group_id`; `0` groups in `>1` split role; `0` CV groups in `>1` fold | PASS | `policies.parquet`, `splits.parquet` |
| 17 | Primary market metric written before market run | yes | `61ca4a5866f34ea525bd6e3caf658fe52180779e` (`D-019`) precedes `31480bbb7ddd8b3bbb1d0b3e6d3cab6871fc1538` (Phase 4); post-results rerun `D-025` logged at `a14772eb0117fe6ac4070d12da28c780810bfaa7` before `368cb92d0d3b7931a68e8a97fcffa9e52fcb9b0a` | PASS | `git log -- docs/DECISIONS.md reports/phase4_market.json` |

DS Scorecard counts: `PASS = 16`, `FAIL = 1` (`#6`, equal-exposure `D04 = 0.9443`), `MISSING = 0`. Red flags: LightGBM gain `> 4%` = **No** (`1.3613%`); recommender Hit@1 `> 85%` = **No** (`ease = 76.5637%`, `logistic = 77.3119%`).

## Full Repository Audit Table

| ID | Check | Target | Actual | Status | Source |
|---|---|---|---|---|---|
| I1 | pytest | all pass, give count | 69 passed, 3 deselected (default); 3 passed, 69 deselected (`-m integration`); 72/72 total pass | PASS | `pytest` and `pytest -m integration` in `ml/` |
| I2 | ruff check and format | clean | `All checks passed!`; `44 files already formatted` | PASS | `ruff check src tests` and `ruff format --check src tests` in `ml/` |
| I3 | CI on the remote | green | No git remote configured yet (`git remote -v` empty); `.github/workflows/ci.yml` present locally | NOT MEASURED | `git remote -v`; `.github/workflows/ci.yml` |
| I4 | Pinned packages newer than 14 days at lock time | none | Relocked in `a14772e` with `exclude-newer = "2026-12-15T00:00:00Z"` (`ml/pyproject.toml`, `ml/uv.lock`, `web/requirements.txt`: `fastapi==0.168.1`, `numpy==2.5.5`); earlier PyPI recheck reported 0/116 newer | PASS | `ml/pyproject.toml`, `ml/uv.lock`, `web/requirements.txt`, commit `a14772e` |
| I5 | Raw data or real policy rows tracked by git | none | Only `data/README.md` tracked under `data/` | PASS | `git ls-files` |
| I7 | Thresholds, splits or seeds changed after a result was seen | none | `D-025` (`a14772e`) changed LightGBM round selection to per-fold 10% group-holdout early stopping after seeing `0d2accb` results (explicitly logged in `docs/DECISIONS.md`). Targets, splits, seeds, hyperparameters, and frozen interaction pairs were unchanged. | FLAG | `docs/DECISIONS.md` (`D-025`); `git show a14772e` |
| I8 | Second pipeline run, content hashes of artifacts | identical | **0 non-ignored diffs** across Phases 1–6. Phase 1: 5/5 SHA-256 content hashes identical (`claims`, `freq_raw`, `policies`, `sev_raw`, `splits`). Phases 2–6 (`repro_run2.py`, outside repo in `scratch/repro_audit/run2`): raw SHA-256 **matched** for `reports/phase5_recommender.json`, all 6 exported model artifacts (`glm_models.json`, `lgbm_freq.json`, `lgbm_sev.json`, `lgbm_meta.json`, `recommender_matrix.json`, `recommender_rules.json`), and all 4 OOF Parquets (`oof_predictions_phase2`, `oof_predictions_phase2_sensitivity`, `oof_predictions_phase3`, `oof_lgbm_multiseed`). Raw SHA-256 did **not** match for `phase2_models.json`, `phase3_interactions.json`, and `phase4_market.json` solely due to the ignored field **`$.provenance.git_sha`** (`a14772eb0117fe6ac4070d12da28c780810bfaa7` vs `2145a73c585d62ecc73152ee60ce2d0cf556c2ed`); content SHA-256 matched 100% (`1e703ecc504c9a69`, `6029eb0d59c681b8`, `84fbdc0fc0e5f2c1`). Ignored fields checked: `git_sha`, `timestamp`, `created_at`, `generated_at` (only `$.provenance.git_sha` differed). | PASS | `repro_run2.py` + recursive JSON/Parquet diff (`NON-IGNORED DIFFS COUNT: 0`) |
| D1 | Raw policies | 678,013 | 678,013 | PASS | `reports/phase1_data_audit.json` |
| D2 | Raw claim rows | 26,639 | 26,639 | PASS | `reports/phase1_data_audit.json` |
| D3 | Published ClaimNb sum | 36,102 | 36,102 | PASS | `reports/phase1_data_audit.json` |
| D4 | Claim rows with no policy | 195 | 195 | PASS | `reports/phase1_data_audit.json` |
| D5 | ClaimNb > 0 with no amount (of which IDpol <= 25000) | 9,116 (9,094) | 9,116 (9,094) | PASS | `reports/phase1_data_audit.json` |
| D6 | Policies with Exposure > 1 | 1,224 | 1,224 | PASS | `reports/phase1_data_audit.json` |
| D7 | Claim count used for modelling, before cap | 26,444 | 26,444 (`claim_count_freq_target` sum after cap of 4: 26,405) | PASS | `reports/phase1_data_audit.json` |
| D8 | Groups present in more than one split | 0 | 0 across `split_role` (528,765 groups) and `fold` (475,889 CV groups) | PASS | `data/processed/fremtpl2/splits.parquet` |
| D9 | Test rows with a twin in train under random 5-fold | INFO, about 32% | 0.3261 overall (32.6094%) | INFO | `reports/phase1_data_audit.json` |
| M1 | Predicted / actual claim count, OOF | 0.98 to 1.02 | GLM `1.0000`, LightGBM `0.9998`, GLM+5 int `1.0003` | PASS | `reports/phase2_models.json`, `reports/phase3_interactions.json` |
| M2 | Predicted / actual capped severity total | 0.95 to 1.05 | GLM `1.0005`, LightGBM `0.9803`, LGBM_freq x GLM_sev `1.0005` | PASS | `reports/phase2_models.json` |
| M3 | GLM and LightGBM beat constant rate on deviance | both | Constant Poisson `0.4787`, Gamma `1.1374`; GLM Poisson `0.4578`, Gamma `1.1370`; LightGBM Poisson `0.4516`, Gamma `1.1338` | PASS | `reports/phase2_models.json` |
| M4 | GLM unpenalised, Gamma log link | yes | `alpha=0.0` at `ml/src/pricing/glm.py:267-268` and `:305-307`; `web/artifacts/glm_models.json` records `link: "log"`, `alpha: 0.0` | PASS | `ml/src/pricing/glm.py`, `web/artifacts/glm_models.json` |
| M5 | Exposure and IDpol absent; claims capped per claim on train folds | yes | `FORBIDDEN_FEATURE_COLS` excludes `IDpol`, `Exposure`, `ClaimNb`, `ClaimAmount`; `np.quantile` fitted on `train_claims` only inside fold loop | PASS | `ml/src/pricing/config.py`, `targets.py`, `run_phase2.py` |
| M6 | Poisson deviance + LightGBM gain over GLM with 95% CI | INFO; FLAG if > 6% | Constant `0.4787`; GLM `0.4578`; LightGBM `0.4516`; `LGBM - GLM = -0.0062 [-0.0068, -0.0056]`; relative gain `1.3613% [1.2313%, 1.4846%]` (`< 6%`) | INFO | `reports/phase2_models.json`, `reports/phase2_relative_gain_ci.json` |
| M7 | Gamma deviance and pure-premium Gini for both | INFO | Gamma dev: GLM `1.1370`, LightGBM `1.1338` (`-0.0033 [-0.0096, 0.0029]`). Capped PP Gini: GLM `0.3087`, LightGBM `0.3466` (`+0.0379 [0.0277, 0.0487]`). Uncapped PP Gini: GLM `0.3941`, LightGBM `0.4166` (`+0.0226 [0.0047, 0.0402]`). | INFO | `reports/phase2_models.json` |
| X1 | Interaction list committed before GLM refit | yes | Frozen in `d6df641` before refit in `d72862c` | PASS | `git log --format="%h %aI %s"` |
| X2 | Share of GLM to LightGBM gap closed, with 95% CI | INFO | `0.1601 [0.1224, 0.1985]` (`dev_glm = 0.4578`, `dev_glm_int = 0.4568`, `dev_lgbm = 0.4516`) | INFO | `reports/phase3_interactions.json` |
| K1 | Primary metric committed before first market result | yes | `61ca4a5` (`D-019`) precedes `31480bb` (Phase 4) | PASS | `git log --format="%h %aI %s"` |
| K2 | Identical models: share and LR diff | 0.5 and 0 | `share_err = 1.1e-16`, `lr_err = 0.0e+00` | PASS | `reports/phase4_market.json` |
| K3 | Noisy-GLM placebo beats plain GLM | no | No (`sigma = 0.268931`); 5 seeds `beta=5` capped `LR_A - LR_B = -0.1638, -0.1300, -0.1444, -0.1380, -0.1280` (mean `-0.1408`, max CI low `-0.1541`) | PASS | `reports/phase4_market.json` |
| K4 | A/A difference across two seeds, with CI | INFO | `42v101: +0.0036 [-0.0083, +0.0153]`, `42v202: +0.0027 [-0.0075, +0.0139]`, `42v303: +0.0074 [-0.0030, +0.0181]`, `42v404: -0.0031 [-0.0119, +0.0057]` | INFO | `reports/phase4_market.json` |
| K5 | PRIMARY: LR GLM minus LGBM, beta=5, capped, 95% CI | INFO | `0.1515` (`LR_A = 1.0626`, `LR_B = 0.9111`), 95% CI `[0.1175, 0.1820]` | INFO | `reports/phase4_market.json` |
| K6 | K5 at beta 2, 10, 20 and cheapest; uncapped; 5-seed spread | INFO | Capped: `0.0816`, `0.2007`, `0.2299`, `0.2517`. Uncapped: `0.1798`, `0.3495`, `0.4486`, `0.4874`, `0.5294`. 5-seed `beta=5` capped: min `0.1515`, mean `0.1543`, max `0.1597`, std `0.0031`. | INFO | `reports/phase4_market.json` |
| K7 | Actual / expected on won business, per insurer | INFO | `beta=5` capped: `A/E_A = 1.1688`, `A/E_B = 1.0022`. Also `beta=2`: `1.0903 / 1.0006`; `beta=10`: `1.2240 / 1.0033`; `beta=20`: `1.2568 / 1.0038`; `cheapest_wins`: `1.2781 / 1.0012`. | INFO | `reports/phase4_market.json` |
| R1 | Customers | 9,822 | 9,822 | PASS | `reports/phase5_recommender.json` |
| R2 | Contribution columns excluded and leakage test passes | yes | 21 cols (attrs 44–64) dropped; mutation test passed | PASS | `reports/phase5_recommender.json`, `pytest` |
| R3 | Served model (`ease`) minus popularity Hit@1, 95% CI | CI above 0 | `ease - popularity = 0.1171 [0.1077, 0.1261]`; `offline_cv_winner` `logistic - popularity = 0.1246 [0.1150, 0.1341]` (`logistic - ease = 0.0075 [0.0038, 0.0111]`) | PASS | `reports/phase5_recommender.json` |
| R4 | Hit@1, Hit@3, MRR, rare Hit@3 for every model | INFO; FLAG if > 85% | `popularity`: `0.6486 / 0.8826 / 0.7788 / 0.2858`; `truncated_svd`: `0.6601 / 0.8952 / 0.7884 / 0.3625`; `item_cosine`: `0.7465 / 0.9033 / 0.8334 / 0.4625`; `ease`: `0.7656 / 0.9115 / 0.8470 / 0.4742`; `logistic`: `0.7731 / 0.9135 / 0.8515 / 0.4878` | INFO | `reports/phase5_recommender.json` |
| S1 | Training vs serving parity on 1,000 synthetic rows | < 1e-9 | `test_exported_web_artifacts_parity_against_ml_models` passed | PASS | `pytest -m integration` |
| S2 | Python runtime dependencies | fastapi and numpy only | `fastapi==0.168.1`, `numpy==2.5.5` (2 lines only) | PASS | `web/requirements.txt` |
| S3 | Deployed URL returns quote and recommendation | yes | `https://insurance-pricing-recommender.vercel.app/` verified: `GET /api/health` 200 (`383ms`), `POST /api/quote` 200 (`345ms`, `simulated`) / 422 (`341ms`), `POST /api/recommend` 200 (`302ms`, `model` / `EASE`), 200 (`338ms`, `rules, not ML`), 422 (`312ms`), SPA routes `/`, `/pricing`, `/recommender`, `/method` 200, missing `/assets/does-not-exist.js` 404 | PASS | live HTTP probe on Vercel deployment |
| S4 | API bundle size (uncompressed, excluding Python deps) | INFO | `web/api/` `18,240` B + `web/artifacts/` `4,846,670` B = `4,864,910` B (`4.8649 MB`) | INFO | filesystem scan |
| F1 | Frontend production build | passes | `vite build` exit 0 (`index` `151.75 kB` gz, zero lint warnings) | PASS | `npm run build` in `web/` |
| F2 | Hardcoded `9,822` / `22` literals removed | none | Zero matches for `9,822` or `Filter 22` in `web/src/features` and `web/src/app` | PASS | `Select-String` scan |
| F4 | Market figures labelled "simulated"; no premium beside recommended product | yes | `check_ui_isolation.mjs` passed (`46 src files, 6 pricing, 4 recommender`) | PASS | `npm run check:isolation` |
