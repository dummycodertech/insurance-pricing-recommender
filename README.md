# Insurance Pricing Market and Product Recommender

**Live demo:** [insurance-pricing-recommender.vercel.app](https://insurance-pricing-recommender.vercel.app/)

Two isolated machine learning modules packaged with a pure-NumPy FastAPI inference layer (`web/`):

1. **Motor insurance pricing engine and simulated two-insurer market (`ml/src/pricing/`)** trained on real French motor third-party liability data (**freMTPL2**). Claims data is real; customer price behaviour is invented and labeled **"simulated"** everywhere it appears.
2. **Insurance product recommender (`ml/src/recommender/`)** trained on **CoIL 2000** (UCI id `125`, Netherlands). Pricing and recommender use different customers, countries, and products; they are never joined and premiums are never shown beside recommended products.

## Screenshots (live deployment)

### Overview — Hero & market framing
![Overview page showing hero wave and motor pricing intro](docs/screenshots/overview.png)

### Motor pricing — Live dual-insurer quote workbench (freMTPL2, simulated competition)
![Motor pricing live quote workbench comparing GLM and LightGBM](docs/screenshots/pricing.png)

### Product recommender — Holdings studio (CoIL 2000, EASE / cold-start rules)
![Dutch product recommender holdings studio with live EASE rankings](docs/screenshots/recommender.png)

## Problem

- Does a LightGBM insurer win better underwriting business than a strong unpenalised GLM insurer when both price at equal total expected cost and equal 10% margin in a simulated price-elastic market?
- Given the insurance types a customer already holds (and zero access to policy contribution columns), which unheld products should be recommended — and how do cold-start users with no held policies receive transparent needs-based suggestions?

## Data sources and licences

Raw data is never committed to this repository. Download steps live in `data/README.md`.

- **freMTPL2 (OpenML `41214` / `41215`; fallback Hugging Face `mabilton/fremtpl2` pinned at commit `b645a3d34da6edf421785c83ddd39637b6553a10`):**
  - `678,013` policies, `26,639` claim rows, published `ClaimNb` sum `36,102`, `195` orphan claim rows, `1,224` policies with `Exposure > 1`.
  - `9,116` policies have `ClaimNb > 0` and no matching claim row; `9,094` fall inside the corrupted `IDpol <= 25000` block (`9,413` policies where published frequency is `2.06342` per exposure versus `0.064119` matched claims per exposure).
  - Source attribution: Arthur Charpentier (CASdatasets / OpenML).
- **CoIL 2000 — Insurance Company Benchmark (UCI id `125`):**
  - Combined `TICDATA2000` (`5,822`), `TICEVAL2000` (`4,000`), and `TICTGTS2000` (`4,000`) = `9,822` customers across 86 attributes.
  - Credit: **UCI Machine Learning Repository** and **Sentient Machine Research** (P. van der Putten and M. van Someren). **Non-commercial use only.**

## Method

### Pricing and simulated market
- **Claim definition:** one matched row in `freMTPL2sev` linked by `IDpol` (`26,444` matched rows, exact `DECIMAL(18,2)` loss total `59,909,216.50`). Individual claims are stored in `claims.parquet` so per-claim `99.5`th-percentile capping is computed strictly on training folds (`34,248.67`–`35,909.47` across folds), with excess added back as a training mean additive loading (`451.93`–`688.31` per claim). Only the frequency training target caps policy claim count at `4` (`26,405` vs `26,444`, gap of `39` rows across `8` policies).
- **Group-safe splits:** deterministic SHA-256 `group_id` across all 9 rating factors (`528,765` unique groups). Unstratified seeded permutation: `10%` discovery slice (`67,619` rows, tuning and interaction search only, never scored) and `5` CV folds over the remaining `90%` (`610,394` rows, `475,889` groups). Under a random 5-fold row split on the CV pool, `32.61%` (`0.326094`) of test rows would have an exact rating-factor twin in train.
- **Invariants:** `Exposure` is a weight/multiplier, never a feature; `IDpol` is never a feature; all preprocessing, caps, loadings, and category maps are fitted on training data only; fixed seeds reproduce content hashes and committed JSON reports.
- **Models:** unpenalised log-link Poisson and Gamma GLMs (`alpha=0.0`, binned `VehPower`, `VehAge`, `DrivAge`, `BonusMalus` capped at `150`, `log(Density)`, one-hot categoricals) vs deterministic LightGBM (Poisson and Gamma, monotone non-decreasing in `BonusMalus`, tuned strictly on an inner group split of discovery) and hybrid LightGBM frequency x GLM severity.
- **Interactions:** exact TreeSHAP interactions on a `5,000`-row discovery sample using a one-hot LightGBM probe (workaround for a `shap 0.54.1` bug on native multi-category `"=="` splits; reconstruction error `8.88e-15`). Top 5 pairs (`BonusMalus` x `DrivAge`, `VehBrand`, `Density`, `VehAge`, `Region`) were frozen in commit `d6df641` before refitting `glm_int`.
- **Simulated two-insurer market:** Insurer A (`GLM`) vs Insurer B (`LightGBM`), out-of-fold predictions only. B is scaled to match A's total expected cost; both charge a `10%` margin. Expected choice probability (no random draws): `P(choose B) = 1 / (1 + (price_B / price_A)^beta)` for `beta in {2, 5, 10, 20}` plus `cheapest_wins`. Primary metric pre-registered in commit `61ca4a5` (`D-019`): `loss_ratio_A - loss_ratio_B` at `beta = 5` on capped claims with a `1,000`-resample paired cluster-bootstrap 95% CI (`cluster = group_id`).

### Product recommender
- Attributes `44–64` (21 contribution amount columns) are dropped unconditionally on load; mutating them leaves all features and predictions bit-for-bit identical.
- Attributes `65–86` (22 policy-count columns) are binarised. Evaluation uses `5`-fold customer CV x `10` hide seeds on eligible customers (`>= 2` held products; `4,825` customers on full `9,822`), tuning hyperparameters strictly on an 80/20 inner split of each training fold. Customer metrics are averaged over the 10 hide seeds before paired customer bootstrap (`1,000` resamples).
- Cold-start users (`0` policies held) are routed to a hand-written needs rules table ordered by training prevalence and tagged `"rules, not ML"`.

## Results (from committed artifacts)

> **Change made after seeing results (`D-025`):** After inspecting the initial results (commit `0d2accb`), `ml/uv.lock` and `web/requirements.txt` were relocked with `exclude-newer = "2026-12-15T00:00:00Z"` and LightGBM boosting rounds were switched from fixed discovery-slice rounds (`194` freq / `29` sev) to early stopping on a 10% group holdout inside each training fold (`387, 700, 403, 624, 437` freq; `19, 20, 5, 107, 12` sev). Learning rate, `num_leaves`, `min_child_samples`, `reg_lambda`, `colsample_bytree`, targets, splits, seeds, and the frozen Phase 3 interaction list stayed unchanged. Both old (`0d2accb`) and current (`D-025`) numbers are shown below.

### Old vs New Summary (`0d2accb` pre-`D-025` vs current post-`D-025`)

| Metric | Old (`0d2accb`, fixed rounds) | New (current, `D-025` fold early stopping) |
| --- | ---: | ---: |
| LightGBM Poisson deviance (OOF) | `0.452766` | `0.451613` |
| LightGBM Gamma deviance, capped (OOF) | `1.131674` | `1.133776` |
| LightGBM pure-premium Gini, capped (OOF) | `0.339725` | `0.346588` |
| LightGBM `D²` vs constant (OOF Poisson) | `0.0542` (from `0.452766` vs `0.478724`) | `0.0566` (`0.451613` vs `0.478724`) |
| LightGBM gain over GLM (Poisson dev, abs / rel) | `-0.005080` / `1.1095%` | `-0.006233` / `1.3613%` |
| Phase 3 `gap_closed` (95% CI) | `0.1965 [0.1487, 0.2447]` | `0.1601 [0.1224, 0.1985]` |
| Phase 4 `beta=5` capped `LR_A - LR_B` (95% CI) | `+0.1189 [+0.0855, +0.1497]` | `+0.1515 [+0.1175, +0.1820]` |
| Phase 4 `beta=5` capped `LR_A` / `LR_B` | `1.0444` / `0.9255` | `1.0626` / `0.9111` |
| Phase 4 `beta=5` capped B exposure share | `48.12%` | `51.48%` |
| Phase 4 `beta=5` capped profit A / B | `-EUR 0.91M` / `EUR 1.54M` | `-EUR 1.27M` / `EUR 1.85M` |
| Phase 4 `beta=5` uncapped `LR_A - LR_B` (95% CI) | `+0.2949 [+0.0788, +0.6331]` | `+0.3495 [+0.0936, +0.7542]` |
| Phase 4 5-seed `beta=5` capped range (mean / std) | `0.1189–0.1223` (`0.1207` / `0.00108`) | `0.1515–0.1597` (`0.1543` / `0.00306`) |

### Phase 2 — Out-of-fold pricing models (`reports/phase2_models.json`, `610,394` policies, current post-`D-025`)

| Model | Poisson deviance | Gamma deviance (capped) | Gini (capped) | Gini (uncapped) | Claim count P/A | Capped sev P/A | Uncapped PP P/A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `constant` | `0.478724` | `1.137353` | `-0.017495` | `-0.078675` | `1.000002` | `1.000167` | `0.998303` |
| `glm` | `0.457845` | `1.137045` | `0.308728` | `0.394088` | `0.999960` | `1.000498` | `0.998629` |
| `lgbm` | `0.451613` | `1.133776` | `0.346588` | `0.416644` | `0.999803` | `0.980340` | `0.983274` |
| `lgbm_freq_glm_sev` | `0.451613` | `1.137045` | `0.344082` | `0.417910` | `0.999803` | `1.000498` | `0.997258` |

- `lgbm - glm`: Poisson deviance `-0.006233 [-0.006816, -0.005631]` (relative gain `1.3613% [1.2313%, 1.4846%]`, stored in `reports/phase2_relative_gain_ci.json`); Gamma deviance `-0.003269 [-0.009592, +0.002940]` (includes zero); capped pure-premium Gini `+0.037860 [+0.027693, +0.048728]`; uncapped pure-premium Gini `+0.022556 [+0.004717, +0.040151]`.
- `glm - constant`: Gamma deviance `-0.000308 [-0.008111, +0.007324]` (includes zero).
- Frequency Gini (`metrics.weighted_gini`, OOF): GLM `0.2825`, LightGBM `0.3164` (`+0.0340 [+0.0302, +0.0378]`).
- LightGBM predicted-risk decile calibration (actual / predicted, target `0.95` to `1.05`): equal-exposure deciles **FAIL** (`D04 = 0.9443`, 9/10 inside `[0.95, 1.05]`); equal-row deciles `0.9528–1.0453` (10/10 inside `[0.95, 1.05]`).
- Sensitivity (drop `IDpol <= 25000`, `601,939` policies): `lgbm - glm` Poisson deviance `-0.006145 [-0.006733, -0.005547]`, Gamma deviance `-0.004746 [-0.010713, +0.001337]`, capped Gini `+0.037606 [+0.027996, +0.047570]`.

### Phase 3 — Interactions and gap closed (`reports/phase3_interactions.json`, current post-`D-025`)
- `dev_GLM = 0.457845`, `dev_GLM_int = 0.456847`, `dev_LGBM = 0.451613`.
- **`gap_closed = 0.1601 [0.1224, 0.1985]`** (old `0d2accb`: `0.1965 [0.1487, 0.2447]`).
- Double-lift decile 1 (lowest `LGBM / GLM` ratio): actual capped PP `124.91`, GLM `193.61`, LightGBM `115.82`. Decile 10 (highest ratio): actual capped PP `216.11`, GLM `123.74`, LightGBM `207.91`.

### Phase 4 — Simulated two-insurer market (`reports/phase4_market.json`, current post-`D-025`)
All customer choice behaviour below is **simulated**.

| Regime (simulated) | Insurer B exp share | `LR_A` (GLM) | `LR_B` (LightGBM) | `LR_A - LR_B` (95% cluster CI) | Uncapped `LR_A - LR_B` (95% CI) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `beta=2` | `50.45%` | `0.9912` | `0.9096` | `+0.0816 [+0.0640, +0.0986]` | `+0.1798 [+0.0545, +0.3775]` |
| **`beta=5` (primary)** | **`51.48%`** | **`1.0626`** | **`0.9111`** | **`+0.1515 [+0.1175, +0.1820]`** | **`+0.3495 [+0.0936, +0.7542]`** |
| `beta=10` | `52.78%` | `1.1127` | `0.9121` | `+0.2007 [+0.1532, +0.2414]` | `+0.4486 [+0.0990, +0.9704]` |
| `beta=20` | `53.79%` | `1.1425` | `0.9126` | `+0.2299 [+0.1745, +0.2786]` | `+0.4874 [+0.0995, +1.0424]` |
| `cheapest_wins` | `54.41%` | `1.1619` | `0.9102` | `+0.2517 [+0.1865, +0.3108]` | `+0.5294 [+0.1201, +1.0964]` |

- Secondary: `GLM` vs `lgbm_freq_glm_sev` at `beta=5` yields `+0.1562 [+0.1253, +0.1851]`; `GLM + 5 int` vs `LightGBM` yields `+0.1235 [+0.0928, +0.1513]`; sensitivity (drop `IDpol <= 25000`) yields `+0.1529 [+0.1234, +0.1823]`.
- 5-seed LightGBM training noise (`42, 101, 202, 303, 404`): `beta=5` capped `LR_A - LR_B` ranges `0.1515–0.1597` (mean `0.1543`, std `0.00306`).
- Controls: identical `glm` vs `glm` (`share_err = 1.1e-16`, `lr_err = 0.0`); A/A across 4 LightGBM seed pairs (`+0.0036 [-0.0083, +0.0153]`, `+0.0027 [-0.0075, +0.0139]`, `+0.0074 [-0.0030, +0.0181]`, `-0.0031 [-0.0119, +0.0057]`, all 4 CIs contain zero); 5-seed noise placebo matching LightGBM's log-price-ratio spread (`sigma = 0.268931`, `beta=5` mean `-0.1408`, max point `-0.1280`, max CI lower bound `-0.1541`).

### Phase 5 — CoIL 2000 product recommender (`reports/phase5_recommender.json`, `9,822` customers, `4,825` eligible)

| Model | Hit@1 | Hit@3 | MRR | Hit@3 (outside top 3) | Hit@1 diff vs `popularity` (95% CI) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `popularity` | `0.6486` | `0.8826` | `0.7788` | `0.2858` | baseline |
| `item_cosine` | `0.7465` | `0.9033` | `0.8334` | `0.4625` | `+0.0979 [+0.0887, +0.1072]` |
| `truncated_svd` (`rank=1`) | `0.6601` | `0.8952` | `0.7884` | `0.3625` | `+0.0115 [+0.0096, +0.0137]` |
| `ease` (`served_model`) | `0.7656` | `0.9115` | `0.8470` | `0.4742` | `+0.1171 [+0.1077, +0.1261]` |
| `logistic` (`offline_cv_winner`) | `0.7731` | `0.9135` | `0.8515` | `0.4878` | `+0.1246 [+0.1150, +0.1341]` |

- `logistic - ease` on `Hit@1`: `+0.0075 [+0.0038, +0.0111]` (`Hit@3`: `+0.0020 [-0.0017, +0.0054]`; long-tail `Hit@3`: `+0.0136 [-0.0061, +0.0326]`).
- Serving decision (`D-022`): `reports/phase5_recommender.json` records `served_model: "ease"` and `offline_cv_winner: "logistic"`. `POST /api/recommend` accepts holdings and needs only (no 43 Dutch postal-code sociodemographic inputs), so the API exports the `22x22` **EASE** matrix (`reg_lambda = 100.0`, median of the 5 CV folds).

## How to run

```bash
# Install ML environment (Python 3.12, CPU only)
uv sync --directory ml --extra dev --locked

# Lint, format check, and unit tests (no raw data needed)
uv run --directory ml ruff check src tests
uv run --directory ml ruff format --check src tests
uv run --directory ml pytest

# Full pipeline (downloads freMTPL2 and CoIL 2000 into gitignored data/raw/)
uv run --directory ml python -m pricing.run_phase1
uv run --directory ml python -m pricing.run_phase2
uv run --directory ml python -m pricing.interactions
uv run --directory ml python -m pricing.run_phase3
uv run --directory ml python -m pricing.run_phase4
uv run --directory ml python -m recommender.run_phase5
uv run --directory ml python scripts/export_phase6.py

# Web API check (FastAPI + NumPy only, no training packages)
python -m pip install -r web/requirements.txt
cd web && uvicorn api.index:app --reload
```

API endpoints served from `web/api/index.py` (Vercel root directory: `web/`):
- `GET /api/health`
- `POST /api/quote` (returns GLM and LightGBM frequency, severity, annual premium, labeled `"simulated"`; invalid categories/ranges return `422`)
- `POST /api/recommend` (returns ranked products from holdings via EASE tagged `"model"` or cold-start needs via rules tagged `"rules"` / `"rules, not ML"`; unknown codes/keys return `422`)

## Limitations

- **Simulated demand:** customer switching probabilities (`beta` choice model) are invented, not observed from market quotes, competitors, or renewal behaviour.
- **One portfolio and period, no time split:** freMTPL2 reflects a single French motor portfolio without calendar dates, preventing out-of-time validation against inflation or regime shifts.
- **Missing claim amounts:** `9,094` of `9,116` policies with `ClaimNb > 0` and no matched claim row sit inside `IDpol <= 25000`; sensitivity analysis drops that block entirely.
- **Short-exposure calibration:** both GLM and LightGBM under-predict short-exposure policies (`(0, 0.25]` `freq_poa` `0.619` / `0.632`) and over-predict full-year policies (`== 1.00` `freq_poa` `1.216` / `1.192`). `Exposure` remains strictly a weight/multiplier per Invariant 1.
- **Fairness / proxy risk:** `DrivAge` and `Region` may act as proxies for protected or socioeconomic attributes in real underwriting; this repository is a research benchmark, not a real tariff.
- **Recommender API tradeoff:** `EASE` is served because `POST /api/recommend` omits the 43 CoIL 2000 Dutch sociodemographic attributes that gave `logistic` a `+0.75%` `Hit@1` edge in offline CV.
