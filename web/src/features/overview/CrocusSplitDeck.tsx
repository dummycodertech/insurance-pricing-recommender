import { lazy, Suspense } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ApiSkeleton } from "../../components/ApiState";
import { DomainWarpCard } from "../../components/fx/DomainWarpCard";
import { manifest, type ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

const DoubleLiftChart = lazy(() =>
  import("../../components/charts/DoubleLiftChart").then((m) => ({ default: m.DoubleLiftChart })),
);

function formatEurM(value: number): string {
  const m = Math.abs(value) / 1e6;
  return `${value < 0 ? "-EUR " : "EUR "}${m.toFixed(2)}M`;
}

export function CrocusSplitDeck({ results }: { results: ResultsArtifact | null }) {
  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const lrEdgeVal = b5 ? (b5.lr_a_minus_lr_b * 100).toFixed(2) : "—";
  const lrEdgeSign = b5 && b5.lr_a_minus_lr_b >= 0 ? "+" : "";
  const profBStr = b5 ? formatEurM(b5.insurer_b.underwriting_profit) : "—";
  const profAStr = b5 ? formatEurM(b5.insurer_a.underwriting_profit) : "—";

  const easeHit1 = results?.phase5_recommender.full_coil2000_9822.models.ease?.hit1;
  const popHit1 = results?.phase5_recommender.full_coil2000_9822.models.popularity?.hit1;
  const hit1Lift =
    easeHit1 !== undefined && popHit1 !== undefined ? formatSignedPp(easeHit1 - popHit1, 2) : "—";

  const gapClosed = results?.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point;
  const nGroups = results?.phase1_data_audit.split_summary
    ? Object.values(results.phase1_data_audit.split_summary).reduce((s, x) => s + x.n_groups, 0)
    : 0;

  // Decision 3: capped pure-premium Gini, LightGBM beside GLM, read from results.json
  const p2Models = results?.phase2_models.primary_evaluation.models;
  const lgbmGini = p2Models?.lgbm?.pure_premium_gini_capped;
  const glmGini = p2Models?.glm?.pure_premium_gini_capped;

  // Real data strips
  const expBands = results?.phase2_models.primary_evaluation.calibration.glm?.exposure_band ?? [];
  const shapTop5 = results?.phase3_interactions.shap_top10.slice(0, 5) ?? [];
  const maxShap = Math.max(...shapTop5.map((s) => s.mean_abs_interaction), 1e-9);
  const deciles = results?.phase3_interactions.double_lift_deciles ?? [];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20 sm:pt-24 flex flex-col gap-10">
      {/* Feature Bento: 2 luminous glass cards (max 25 words each) + main finding */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-4 panel-surface p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--text)]">
                Simulated β=5 market edge
              </span>
              <Link
                to="/pricing"
                aria-label="Open Pricing"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--text)] hover:border-[var(--amber)] transition-colors"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="text-5xl sm:text-6xl font-light text-[var(--amber)] tabular-nums tracking-tight leading-none">
              {lrEdgeSign}
              {lrEdgeVal}
              <span className="ml-1.5 text-xl font-normal text-[var(--text-2)]">pp</span>
            </div>
            <p className="text-sm text-[var(--text-2)] leading-relaxed">
              Loss-ratio gap (GLM minus LightGBM) under simulated price elasticity. Claims are real;
              customer switching is assumed.
            </p>
          </div>

          <div className="border-t border-[var(--line)] pt-4 flex items-center justify-between text-xs text-[var(--text-2)]">
            <span>GLM vs LightGBM profit</span>
            <span className="font-mono-tabular text-[var(--text)]">
              {profAStr} / {profBStr}
            </span>
          </div>
        </div>

        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <DomainWarpCard
            to="/pricing"
            tone="amber"
            label="Motor pricing · Simulated"
            statement={
              <>
                LightGBM beats GLM by {lrEdgeVal} pp in loss ratio at β = 5 ({profBStr} vs{" "}
                {profAStr}).
              </>
            }
            footerMeta="freMTPL2 · France · Elasticities assumed, not observed"
          />
          <DomainWarpCard
            to="/recommender"
            tone="olive"
            label="Policy ranking · CoIL 2000"
            statement={
              <>
                Holdings-only EASE lifts Hit@1 by {hit1Lift} over popularity, excluding
                contribution fields.
              </>
            }
            footerMeta="UCI id 125 · Netherlands · Non-commercial"
          />
        </div>
      </div>

      {/* Stat tiles (all data-backed; Decision 3 replaces parity tile with capped Gini) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/method"
          className="group panel-surface p-5 flex flex-col justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs text-[var(--text-2)]">French motor policies</span>
            <ArrowUpRight className="h-4 w-4 text-[var(--text-2)] group-hover:text-[var(--text)]" />
          </div>
          <div className="text-[36px] font-light text-[var(--text)] tabular-nums leading-none whitespace-nowrap">
            {formatInt(manifest.pricing_n_policies)}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-end gap-1.5 h-6" aria-hidden="true">
              {expBands.map((b) => {
                const h = Math.max(18, Math.min(100, (b.freq_p_over_a ?? 0.5) * 76));
                return (
                  <span
                    key={b.band}
                    className="flex-1 rounded-[2px] bg-[var(--ember)]/80"
                    style={{ height: `${h}%` }}
                    title={`${b.band}: P/A ${b.freq_p_over_a?.toFixed(3) ?? "—"}`}
                  />
                );
              })}
            </div>
            <span className="text-xs text-[var(--text-2)]">
              {nGroups > 0 ? `${formatInt(nGroups)} unique groups` : "Group-split CV"}
            </span>
          </div>
        </Link>

        <Link
          to="/pricing"
          className="group panel-surface p-5 flex flex-col justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs text-[var(--text-2)]">Deviance gap closed</span>
            <ArrowUpRight className="h-4 w-4 text-[var(--text-2)] group-hover:text-[var(--text)]" />
          </div>
          <div className="text-[36px] font-light text-[var(--text)] tabular-nums leading-none whitespace-nowrap">
            {gapClosed !== undefined ? formatPct(gapClosed, 2) : "—"}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-end gap-1.5 h-6" aria-hidden="true">
              {shapTop5.map((s) => (
                <span
                  key={`${s.feature_a}-${s.feature_b}`}
                  className="flex-1 rounded-[2px] bg-[var(--amber)]/80"
                  style={{ height: `${Math.max(18, (s.mean_abs_interaction / maxShap) * 100)}%` }}
                  title={`${s.feature_a} × ${s.feature_b}`}
                />
              ))}
            </div>
            <span className="text-xs text-[var(--text-2)]">Top 5 Bonus-Malus pairs</span>
          </div>
        </Link>

        <Link
          to="/recommender"
          className="group panel-surface p-5 flex flex-col justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs text-[var(--text-2)]">CoIL 2000 customers</span>
            <ArrowUpRight className="h-4 w-4 text-[var(--text-2)] group-hover:text-[var(--text)]" />
          </div>
          <div className="text-[36px] font-light text-[var(--text)] tabular-nums leading-none whitespace-nowrap">
            {formatInt(manifest.recommender_n_customers)}
          </div>
          <span className="text-xs text-[var(--text-2)]">5-fold × 10 hide seeds</span>
        </Link>

        {/* Decision 3: Capped pure-premium Gini, LightGBM beside GLM */}
        <Link
          to="/pricing"
          className="group panel-surface p-5 flex flex-col justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs text-[var(--text-2)]">Pure-premium Gini (capped)</span>
            <ArrowUpRight className="h-4 w-4 text-[var(--text-2)] group-hover:text-[var(--text)]" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 font-mono-tabular whitespace-nowrap">
            <span className="text-[28px] font-normal text-[var(--amber)] leading-none">
              {lgbmGini !== undefined ? formatFixed(lgbmGini, 4) : "—"}
            </span>
            <span className="text-xs text-[var(--slate)]">
              vs {glmGini !== undefined ? formatFixed(glmGini, 4) : "—"}
            </span>
          </div>
          <span className="text-xs text-[var(--text-2)]">LightGBM vs GLM out-of-fold</span>
        </Link>
      </div>

      {/* Real 10-decile Double-Lift chart (replaces decorative dot-matrix; reuses shared component) */}
      {deciles.length > 0 && (
        <div className="border-t border-[var(--line)] pt-8 flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-lg font-medium text-[var(--text)]">
                Double-lift across 10 ratio deciles
              </h3>
              <p className="text-sm text-[var(--text-2)]">
                Observed capped pure premium compared against GLM and LightGBM out-of-fold predictions.
              </p>
            </div>
            <Link
              to="/pricing"
              className="text-xs font-medium text-[var(--amber)] hover:text-[var(--text)] transition-colors"
            >
              Inspect full diagnostics
            </Link>
          </div>
          <Suspense fallback={<ApiSkeleton rows={3} />}>
            <DoubleLiftChart data={deciles} variant="compact" />
          </Suspense>
        </div>
      )}
    </section>
  );
}
