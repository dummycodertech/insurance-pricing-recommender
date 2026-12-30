import { lazy, Suspense } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ApiSkeleton } from "../../components/ApiState";
import { DomainWarpCard } from "../../components/fx/DomainWarpCard";
import { GlassCard } from "../../components/Primitives";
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
      {/* Feature Bento: 3 luminous optical-glass cards (copper summary + amber & olive E9 liquid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <GlassCard
          tone="copper"
          intensity="feature"
          className="lg:col-span-4 rounded-[28px]"
          innerClassName="p-7 flex flex-col justify-between gap-6"
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-[#F4F1EA]">
                  Simulated β=5 market edge
                </span>
                <span
                  aria-hidden="true"
                  className="block h-[2px] w-10 rounded-full bg-[var(--ember)]"
                />
              </div>
              <Link
                to="/pricing"
                aria-label="Open Pricing"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.26] bg-black/25 text-[#F4F1EA] hover:border-[var(--amber)] transition-colors shrink-0"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="text-5xl sm:text-6xl font-light text-[#FFF1CC] tabular-nums tracking-tight leading-none pt-2">
              {lrEdgeSign}
              {lrEdgeVal}
              <span className="ml-1.5 text-xl font-normal text-[#E4E0D8]/85">pp</span>
            </div>
            <p className="text-sm text-[#E4E0D8]/90 leading-relaxed">
              Loss-ratio gap (GLM minus LightGBM) under simulated price elasticity. Claims are real;
              customer switching is assumed.
            </p>
          </div>

          <div className="border-t border-white/[0.14] pt-4 flex items-center justify-between gap-2 text-xs text-[#E4E0D8]/80">
            <span>GLM vs LightGBM profit</span>
            <span className="font-mono-tabular text-[#F4F1EA] whitespace-nowrap">
              {profAStr} / {profBStr}
            </span>
          </div>
        </GlassCard>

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

      {/* Stat tiles (distinct coherent optical-glass palette matching each dataset/domain) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/method" className="group block transition-transform duration-200 hover:-translate-y-0.5">
          <GlassCard
            tone="copper"
            intensity="feature"
            className="h-full"
            innerClassName="p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-[#F4F1EA]">French motor policies</span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.22] bg-black/20 text-[#F4F1EA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="text-[36px] font-light text-[#F4F1EA] tabular-nums leading-none whitespace-nowrap">
              {formatInt(manifest.pricing_n_policies)}
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-end gap-1.5 h-6" aria-hidden="true">
                {expBands.map((b) => {
                  const h = Math.max(18, Math.min(100, (b.freq_p_over_a ?? 0.5) * 76));
                  return (
                    <span
                      key={b.band}
                      className="flex-1 rounded-[2px] bg-[#F7D6B5]/80"
                      style={{ height: `${h}%` }}
                      title={`${b.band}: P/A ${b.freq_p_over_a?.toFixed(3) ?? "—"}`}
                    />
                  );
                })}
              </div>
              <span className="text-xs text-[#E4E0D8]/85">
                {nGroups > 0 ? `${formatInt(nGroups)} unique groups` : "Group-split CV"}
              </span>
            </div>
          </GlassCard>
        </Link>

        <Link to="/pricing" className="group block transition-transform duration-200 hover:-translate-y-0.5">
          <GlassCard
            tone="amber"
            intensity="feature"
            className="h-full"
            innerClassName="p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-[#F4F1EA]">Deviance gap closed</span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.22] bg-black/20 text-[#F4F1EA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="text-[36px] font-light text-[#FFF1CC] tabular-nums leading-none whitespace-nowrap">
              {gapClosed !== undefined ? formatPct(gapClosed, 2) : "—"}
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-end gap-1.5 h-6" aria-hidden="true">
                {shapTop5.map((s) => (
                  <span
                    key={`${s.feature_a}-${s.feature_b}`}
                    className="flex-1 rounded-[2px] bg-[#FFF1CC]/85"
                    style={{ height: `${Math.max(18, (s.mean_abs_interaction / maxShap) * 100)}%` }}
                    title={`${s.feature_a} × ${s.feature_b}`}
                  />
                ))}
              </div>
              <span className="text-xs text-[#E4E0D8]/85">Top 5 Bonus-Malus pairs</span>
            </div>
          </GlassCard>
        </Link>

        <Link to="/recommender" className="group block transition-transform duration-200 hover:-translate-y-0.5">
          <GlassCard
            tone="olive"
            intensity="feature"
            className="h-full"
            innerClassName="p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-[#F4F1EA]">CoIL 2000 customers</span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.22] bg-black/20 text-[#F4F1EA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="text-[36px] font-light text-[#EEF5BE] tabular-nums leading-none whitespace-nowrap">
              {formatInt(manifest.recommender_n_customers)}
            </div>
            <span className="text-xs text-[#E4E0D8]/85">5-fold × 10 hide seeds</span>
          </GlassCard>
        </Link>

        {/* Decision 3: Capped pure-premium Gini, LightGBM beside GLM */}
        <Link to="/pricing" className="group block transition-transform duration-200 hover:-translate-y-0.5">
          <GlassCard
            tone="slate"
            intensity="feature"
            className="h-full"
            innerClassName="p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-[#F4F1EA]">Pure-premium Gini (capped)</span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.22] bg-black/20 text-[#F4F1EA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 font-mono-tabular whitespace-nowrap">
              <span className="text-[28px] font-normal text-[#FFF1CC] leading-none">
                {lgbmGini !== undefined ? formatFixed(lgbmGini, 4) : "—"}
              </span>
              <span className="text-xs text-[#D5DCE8]">
                vs {glmGini !== undefined ? formatFixed(glmGini, 4) : "—"}
              </span>
            </div>
            <span className="text-xs text-[#E4E0D8]/85">LightGBM vs GLM out-of-fold</span>
          </GlassCard>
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
