# Phase 7 Design Brief — Insurance Pricing Market & Product Recommender

**Target Location:** `docs/DESIGN_BRIEF.md`
**Frontend Root:** `web/` (co-located with `web/api/index.py` and `web/artifacts/` under Vercel root directory `web/`)
**Framework:** Vite 6 + React 19 + TypeScript (strict) + Tailwind CSS v4 + Recharts + Framer Motion + Lucide React

---

## 1. Visual Direction & Core Philosophy

**Aesthetic Thesis:** *Obsidian Editorial Lab with Dual Atmospheric Lighting.*
High-contrast editorial serif display typography paired with smoked-glass data surfaces and warm, restrained ambient gradients. No stock insurance imagery, no SaaS marketing fluff, and no neon-on-navy gradients.

**Legibility Rule:** Atmospheric gradients belong **strictly** in the hero ambient backdrop and two high-level Insight Hero Cards. All interactive forms, confidence-interval tables, charts, and API outputs sit on opaque or high-density matte obsidian surfaces (`#0E0F11`) with `1px` crisp hairline borders.

**Visual Hard Isolation:** Module 1 (French Motor Pricing & Market) and Module 2 (Dutch Product Recommender) share one monochrome obsidian shell, but shift ambient lighting temperature and accent tokens when switching routes. The UI physically and visually reinforces that the two datasets, countries, and models never intersect.

---

## 2. Design Tokens (`web/src/styles/tokens.css`)

```css
:root {
  /* Global Obsidian Shell */
  --bg-canvas: #070808;
  --bg-surface: #0E0F11;
  --bg-surface-elevated: #141619;
  --bg-glass: rgba(14, 15, 17, 0.78);
  --border-subtle: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.16);

  /* Typography Ink */
  --ink-primary: #F4F4F1;
  --ink-secondary: #A1A3A8;
  --ink-muted: #686B72;

  /* Semantic Status & Honesty Badges */
  --badge-simulated-bg: rgba(217, 119, 6, 0.16);
  --badge-simulated-border: rgba(245, 158, 11, 0.42);
  --badge-simulated-ink: #FBBF24;

  --badge-rules-bg: rgba(148, 163, 184, 0.14);
  --badge-rules-border: rgba(148, 163, 184, 0.34);
  --badge-rules-ink: #CBD5E1;

  --status-pass: #4ADE80;
  --status-warn: #F59E0B;
  --status-loss: #F87171;

  /* Module 1 Theme — French Motor Pricing (Ember / Burnt Copper) */
  --m1-accent: #E86A2C;
  --m1-accent-soft: rgba(232, 106, 44, 0.14);
  --m1-glow-a: #D95D1E;
  --m1-glow-b: #6B1D14;
  --m1-glow-c: #F3C27A;
  --m1-series-glm: #94A3B8;      /* Insurer A (GLM) — cool neutral steel */
  --m1-series-lgbm: #E86A2C;     /* Insurer B (LightGBM) — warm ember */
  --m1-series-int: #F5B971;      /* GLM + 5 SHAP interactions — warm sand */

  /* Module 2 Theme — Dutch Product Recommender (Chartreuse / Smoked Olive) */
  --m2-accent: #C5DA42;
  --m2-accent-soft: rgba(197, 218, 66, 0.13);
  --m2-glow-a: #B5C738;
  --m2-glow-b: #2E3A12;
  --m2-glow-c: #E6F099;
  --m2-series-ease: #C5DA42;     /* Live EASE model */
  --m2-series-logistic: #86EFAC; /* Offline Logistic benchmark */
  --m2-series-pop: #64748B;      /* Popularity baseline */
}
```

### Typography Stack (Google Fonts / Self-Hosted WOFF2)

| Role | Font Family | Weights | Usage Rules |
| --- | --- | --- | --- |
| **Display / Hero** | `Instrument Serif` | `400` (Regular & Italic) | Page titles, Hero headline, Insight Card headings. Tracking `-0.02em`, line-height `1.05`. |
| **UI & Body** | `Instrument Sans` | `400, 500, 600` | Nav pills, form labels, prose explanations, badges. |
| **Data & Metrics** | `JetBrains Mono` | `300, 400, 500` | Every number, premium, CI (`[+0.0855, +0.1497]`), `git_sha`, and axis tick. Always set `font-variant-numeric: tabular-nums`. |

### Signature Visual Primitives

1. **Floating Pill Navigation:** Centered `backdrop-filter: blur(16px)` capsule (`rounded-full`, `bg-[rgba(14,15,17,0.82)]`, `border-subtle`) with active route highlight pill and live health indicator dot on the right.
2. **Atmospheric Insight Cards (2 max, Overview page only):** Soft multi-stop CSS radial mesh gradient (`--m1-glow-*` on left card, `--m2-glow-*` on right card) with subtle SVG noise grain overlay (`opacity: 0.06`), `rounded-3xl`, light-weight display headline at bottom-left, honesty tag at top-left.
3. **Oversized Light KPI Tiles:** Smoked-glass bottom tiles with `font-light` (`300`) large numerals (`text-4xl` in `JetBrains Mono`) and minimalist dot-matrix / bar micro-visuals underneath.
4. **Matte Audit Tables:** `#0E0F11` surface, `1px` horizontal dividers (`rgba(255,255,255,0.06)`), subtle row hover (`rgba(255,255,255,0.03)`), right-aligned monospace numbers, and inline CI ranges in `--ink-muted`.

---

## 3. Information Architecture & Route Map

Four top-level routes via React Router (`BrowserRouter`). No shared state or cross-linking of customer inputs between `/pricing` and `/recommender`.

| Route | Nav Label | Ambient Theme | Purpose & Live Endpoints |
| --- | --- | --- | --- |
| `/` | `Overview` | Split subtle halo (Ember left / Olive right) | Editorial hero, 2 glowing Insight Cards, 4 smoked KPI tiles, clear entry CTAs into the two isolated systems. |
| `/pricing` | `Pricing & Market` | **Ember / Copper** | Module 1: Live `POST /api/quote` dual-insurer workbench, simulated `beta` market lab, falsification controls, SHAP interaction gap-closed & double-lift diagnostics. |
| `/recommender` | `Recommender` | **Chartreuse / Olive** | Module 2: Live `POST /api/recommend` holdings/needs studio, `EASE` vs `rules, not ML` ranked output cards, CoIL 2000 offline CV benchmark & `D-022` disclosure. |
| `/audit` | `Audit & Limits` | **Neutral Obsidian** | Data audit (`freMTPL2` `IDpol <= 25000` anomaly, `32.61%` exact-twin leakage), purity/parity proof (`< 1e-9`), explicit limitations, and committed artifact manifest inspector. |

### Persistent Global Chrome

- **Top Bar:** Centered floating pill (`Overview` · `Pricing & Market` · `Recommender` · `Audit & Limits`) + right-side API status pill fed by `GET /api/health` (`API Live` green dot, expandable popover showing `git_sha`, `demand_label`, `recommender_model`).
- **Bottom Traceability Strip:** Compact monospace footer reading directly from `manifest.json` + `/api/health`:
  `sha: <manifest.git_sha.slice(0, 7)>  ·  demand: simulated  ·  recommender: ease (22x22)  ·  isolation: freMTPL2 | CoIL 2000`

---

## 4. Detailed Page Specifications

### 4.1 Overview (`/`)

1. **Hero Section:**
   - Eyebrow badge: `Applied ML Benchmark · Pure-NumPy FastAPI Serving`
   - `Instrument Serif` H1: *"Two Isolated Insurance Systems, Audited End to End."*
   - 2-line subtitle stating the hard separation (French motor pricing & simulated competition vs. Dutch product recommendation).
   - Two pill CTAs: **`Open Motor Pricing Lab ->`** (primary solid `#F4F4F1` pill) and **`Open Product Recommender`** (dark glass pill with `--m2-accent` hover rim).
2. **Dual Atmospheric Insight Cards (side-by-side grid, `gap-6`):**
   - **Card 1 (Ember Mesh):** Top pill `MODULE 1 · SIMULATED DEMAND`. Headline: *"+11.89pp Loss-Ratio Edge at β = 5"*. Subcopy: LightGBM captures profitable risks (`LR 0.9255`, `+1.54M EUR`), pushing GLM underwater (`LR 1.0444`, `-0.91M EUR`) on OOF `freMTPL2` policies. (Values populated dynamically from `results.json`.)
   - **Card 2 (Olive Mesh):** Top pill `MODULE 2 · COIL 2000`. Headline: *"+11.7pp Hit@1 Lift Over Popularity"*. Subcopy: Holdings-only `EASE` (`0.7656` vs `0.6486`) with zero leakage from dropped contribution columns (`44–64`) and deterministic cold-start rules. (Values populated dynamically from `results.json`.)
3. **Smoked KPI Strip (4 tiles):**
   - `678,013` — French motor policies (`528,765` unique rating groups)
   - `19.65%` — Deviance gap closed by 5 SHAP `BonusMalus` interactions
   - `9,822` — Dutch CoIL 2000 customers (5-fold x 10 hide seeds)
   - `< 1e-9` — Pure-NumPy serving parity vs. training pipeline

### 4.2 Module 1 — Pricing & Simulated Market (`/pricing`)

Organized into **3 stacked workspaces** (or clean internal sub-tabs: `Live Quote` · `Simulated Market` · `Model Diagnostics`).

1. **Live Dual-Insurer Quote Workbench (`POST /api/quote`):**
   - **Left Rail (Input Form):** Generated and range-validated directly from `web/artifacts/schema.json` (prevents client-side `422` surprises while displaying server `422` errors cleanly if triggered).
     - Sliders + numeric inputs: `DrivAge`, `BonusMalus`, `VehPower`, `VehAge`, `Density`.
     - Compact dark selects/pills: `VehBrand`, `VehGas`, `Area`, `Region`.
     - 3 one-click preset risk profiles (*Young Urban High-BM*, *Experienced Rural Low-BM*, *Mid-Tier Suburban*).
   - **Right Panel (Side-by-Side Comparison):**
     - **Insurer A (`GLM`)** card vs. **Insurer B (`LightGBM`)** card.
     - Displays: Predicted Frequency, Predicted Severity, Annual Pure Premium, and **Market-Scaled Premium** (explicitly tagged with the amber **`SIMULATED`** pill and `market_scale_b` tooltip from API/manifest).
     - Delta summary strip showing relative price ratio (`price_B / price_A`) and simulated choice probability `P(choose B)` at the currently selected `beta` elasticity (`beta = 5` default), explicitly labeled **`Simulated Choice Probability`**.

2. **Simulated Two-Insurer Market Lab (`results.json`):**
   - Prominent amber banner/pill: **`SIMULATED DEMAND — Choice elasticities (beta) are invented, not fitted to real quotes`**.
   - **Elasticity Switcher Pill:** `beta = 2` · `beta = 5 (Primary)` · `beta = 10` · `beta = 20` · `Cheapest Wins`.
   - **Pairing Toggle:** `GLM vs LightGBM` (default) · `GLM vs Hybrid (LGBM Freq + GLM Sev)` · `GLM + 5 Int vs LightGBM` · `Clean Block (IDpol > 25000)`.
   - **Live Metric Row:** Insurer B Exposure Share, `LR_A`, `LR_B`, `LR_A - LR_B` with 95% cluster-bootstrap CI, and Simulated Profit Delta (`EUR`).
   - **Chart 1:** Loss Ratio vs. Elasticity curve (Insurer A steel line vs. Insurer B ember line, horizontal `100%` breakeven dashed rule).
   - **Falsification Controls Panel (3 compact status cards with green `PASS` pills):**
     - *Control 1 — Identical (`GLM` vs `GLM`)* (from `results.json`).
     - *Control 2 — A/A (`LightGBM` across seeds)* (from `results.json`).
     - *Control 3 — Equal-Spread Noise Placebo* (from `results.json`).

3. **Model Diagnostics & SHAP Gap-Closed (`results.json`):**
   - **Model Benchmark Table:** `constant`, `glm`, `glm_int`, `lgbm_freq_glm_sev`, `lgbm` showing OOF Poisson Deviance, Capped Gamma Deviance (noting weak severity signal), Capped Pure-Premium Gini, and P/A Calibration.
   - **Double-Lift Decile Chart:** OOF `LGBM / GLM` ratio deciles comparing Actual Capped PP vs. GLM vs. LightGBM (with `GLM + 5 int` optional overlay).
   - **Top 5 Frozen SHAP Interactions:** Horizontal bar list (`DrivAge x BonusMalus`, `BonusMalus x VehBrand`, `BonusMalus x Density`, `VehAge x BonusMalus`, `BonusMalus x Region`) paired with the **Gap Closed** highlight card (`results.json`).

### 4.3 Module 2 — Dutch Product Recommender (`/recommender`)

Strict visual & lexical boundary: **zero currency symbols, zero premium/claim terminology, zero imports from `pricing/`**.

1. **Interactive Holdings & Needs Studio (`POST /api/recommend`):**
   - **Left Panel (Two-Mode Input):**
     - **Currently Held Policies (22 CoIL 2000 product toggles):** Searchable compact pill grid grouped cleanly by category (Liability, Motor/Transport, Property/Fire, Personal/Life/Leisure), sourced from `schema.json`.
     - **Stated Needs (13 need toggles):** Active whenever holdings are empty (or optionally combined), with a clear inline indicator: *"0 holdings selected -> falls back to deterministic cold-start rules (`rules, not ML`)."*
     - 3 one-click customer presets (*Empty Holdings + Family/Home Needs [Cold-Start]*, *Car + Third-Party Holder [EASE]*, *Multi-Policy Household [EASE]*).
   - **Right Panel (Ranked Recommendations — Matte Table Style):**
     - Dynamic source badge at top right switching automatically based on API response tag:
       - Olive pill: **`MODEL: EASE (22x22)`**
       - Slate pill: **`RULES, NOT ML (COLD-START)`**
     - Ranked rows showing rank, Dutch/English product name, product code (`monospace`), normalized relevance bar (for `EASE`) or matched need tags (for `rules`).

2. **Offline CV Benchmark & `D-022` Disclosure (`results.json`):**
   - Compact comparison table across all 5 evaluated methods on `9,822` customers (`4,825` eligible; 5-fold x 10 hide seeds): `Popularity`, `Truncated SVD (r=1)`, `Item Cosine`, `EASE`, `Logistic (43 sociodemographics)` showing `Hit@1`, `Hit@3`, `MRR`, and `Long-Tail Hit@3`.
   - Dedicated callout card (`Decision D-022`): Explicitly discloses why `EASE` is served live instead of `Logistic`, since collecting 43 Dutch postal/sociodemographic attributes in a public form is impractical, and notes that forbidden contribution columns (`44–64`) were dropped unconditionally.

### 4.4 Audit, Data Hygiene & Limitations (`/audit`)

- **Dataset Integrity Cards:**
  - `freMTPL2` `IDpol <= 25000` anomaly breakdown and clean-block sensitivity check.
  - Exact-twin leakage diagnostic (random split vs. SHA-256 `group_id` split).
  - Mid-term cancellation / short-exposure bias (keeping `Exposure` strictly as weight).
  - `CoIL 2000` leakage mutation test (`attributes 44–64` dropped, bit-for-bit invariant).
- **Explicit Limitations List (5 structured items):** Simulated demand, no temporal/out-of-time dates in `freMTPL2`, missing claim amounts block, proxy/fairness risk (`DrivAge`, `Region` — research benchmark, not a live tariff), and `EASE` vs. `Logistic` serving tradeoff.
- **Committed Artifacts & Parity Drawer:** Displays live `GET /api/health` payload alongside `web/artifacts/manifest.json` metadata (`< 1e-9` parity gate, `0` forbidden training packages in `web-deps`).

---

## 5. Folder Architecture & Isolation Boundaries (`web/`)

```text
web/
├── api/                         # Existing pure-NumPy FastAPI backend (untouched)
│   ├── index.py
│   └── _scorer.py
├── artifacts/                   # Existing committed JSON bundle (untouched)
│   ├── manifest.json            # Imported by frontend
│   ├── results.json             # Imported by frontend
│   ├── schema.json              # Imported by frontend
│   └── (glm/lgbm/ease weights)  # SERVER-ONLY — NEVER imported by frontend
├── scripts/
│   └── check_ui_isolation.mjs   # Guardrail test enforced in CI
├── src/
│   ├── app/                     # Router, Shell, FloatingNav, TraceabilityFooter
│   ├── components/              # Shared obsidian primitives (Card, Badge, MetricTile, Table)
│   ├── lib/
│   │   ├── api.ts               # Typed fetch wrappers (/api/health, /api/quote, /api/recommend)
│   │   ├── artifacts.ts         # Typed static imports ONLY for manifest/results/schema
│   │   └── format.ts            # Tabular number, %, CI, and EUR formatters (EUR used in pricing only)
│   ├── features/
│   │   ├── overview/            # Landing hero + dual atmospheric insight cards
│   │   ├── pricing/             # ISOLATED Module 1 (zero imports from recommender/)
│   │   │   ├── QuoteWorkbench.tsx
│   │   │   ├── SimulatedMarketLab.tsx
│   │   │   ├── DiagnosticsPanel.tsx
│   │   │   └── presets.ts
│   │   ├── recommender/         # ISOLATED Module 2 (zero imports from pricing/, zero currency)
│   │   │   ├── RecommenderStudio.tsx
│   │   │   ├── BenchmarkDisclosure.tsx
│   │   │   └── presets.ts
│   │   └── audit/               # Data anomalies, invariants, limitations, manifest viewer
│   ├── styles/
│   │   ├── tokens.css
│   │   └── globals.css
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vercel.json
```

---

## 6. Vercel & Local Dev Routing Configuration

### `web/vercel.json`

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index.py" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

### `web/vite.config.ts` (Key Settings)

- **Dev Proxy:** Proxy `/api` -> `http://127.0.0.1:8000` so `uvicorn api.index:app --reload` and `npm run dev` work seamlessly with zero CORS hacks.
- **Bundle Guard:** Allow reading `artifacts/{manifest,results,schema}.json`; verify production JS bundle stays compact (zero model weight JSONs bundled).

---

## 7. Phase 7 Guardrail & Acceptance Checklist

Before marking Phase 7 complete, add a `web-ui` job to `.github/workflows/ci.yml` verifying all 7 gates:

1. **Strict Module Isolation (`scripts/check_ui_isolation.mjs`):** Fails CI if any file in `src/features/pricing/` imports from `src/features/recommender/` or vice versa.
2. **Recommender Lexical Purity:** Fails CI if `src/features/recommender/` contains currency/pricing terms (`EUR`, `€`, `premium`, `BonusMalus`, `freMTPL2`, `loss_ratio`, `/api/quote`).
3. **Server-Only Weights Gate:** Fails CI if any `src/` file imports `glm_models.json`, `lgbm_freq.json`, `lgbm_sev.json`, `lgbm_meta.json`, `recommender_matrix.json`, or `recommender_rules.json`.
4. **Honesty Label Gate:** Market Lab, quote market-scaled outputs, and choice probability indicators must visibly render `"simulated"` / `"Simulated"`; recommender output must visibly render `"EASE"` vs. `"rules, not ML"` driven directly by the API response tag.
5. **Single Source of Truth:** Zero hardcoded benchmark metrics in React components where `results.json` or `manifest.json` provides the value.
6. **Type & Build Cleanliness:** `tsc --noEmit`, `eslint`, and `npm run build` exit `0` with zero errors.
7. **End-to-End Smoke Verification (Local + Vercel Preview):**
   - `GET /api/health` populates header dot and footer `git_sha`.
   - `POST /api/quote` returns valid GLM vs. LightGBM quotes and surfaces `422` validation gracefully.
   - `POST /api/recommend` switches cleanly between `model` (`EASE`) when `holdings.length >= 1` and `rules` (`"rules, not ML"`) when `holdings.length === 0`.
   - Direct browser reload on `/pricing`, `/recommender`, and `/audit` resolves cleanly without 404.
