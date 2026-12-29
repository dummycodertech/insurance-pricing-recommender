import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { LiquidGlassCard } from "../../components/LiquidGlassCard";
import { manifest, type ResultsArtifact } from "../../lib/artifacts";
import { formatInt, formatPct, formatSignedPp } from "../../lib/format";

export function CrocusSplitDeck({ results }: { results: ResultsArtifact | null }) {
  const [hoverDecile, setHoverDecile] = useState<number | null>(null);

  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const lrEdgeVal = b5 ? (b5.lr_a_minus_lr_b * 100).toFixed(2) : "—";
  const lrEdgeSign = b5 && b5.lr_a_minus_lr_b >= 0 ? "+" : "";
  const profBM = b5 ? `${(b5.insurer_b.underwriting_profit / 1e6).toFixed(2)}M` : "—";
  const profAM = b5 ? `${(b5.insurer_a.underwriting_profit / 1e6).toFixed(2)}M` : "—";

  const easeHit1 = results?.phase5_recommender.full_coil2000_9822.models.ease?.hit1;
  const popHit1 = results?.phase5_recommender.full_coil2000_9822.models.popularity?.hit1;
  const hit1Lift =
    easeHit1 !== undefined && popHit1 !== undefined ? formatSignedPp(easeHit1 - popHit1, 2) : "—";

  const gapClosed = results?.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point;
  const nGroups = results?.phase1_data_audit.split_summary
    ? Object.values(results.phase1_data_audit.split_summary).reduce((s, x) => s + x.n_groups, 0)
    : 0;

  // Real 10 OOF Double-Lift deciles rendered as glowing cream/amber micro-dot histogram
  const deciles = results?.phase3_interactions.double_lift_deciles ?? [];
  const maxActual = Math.max(...deciles.map((d) => d.mean_actual_capped_pp), 1);
  const activeDecile =
    hoverDecile !== null ? deciles.find((d) => d.decile === hoverDecile) : null;

  // Real mini data strips for the 4 frosted-stone dock KPI tiles
  const expBands = results?.phase2_models.primary_evaluation.calibration.glm?.exposure_band ?? [];
  const shapTop5 = results?.phase3_interactions.shap_top10.slice(0, 5) ?? [];
  const maxShap = Math.max(...shapTop5.map((s) => s.mean_abs_interaction), 1e-9);
  const recOrder = ["popularity", "truncated_svd", "item_cosine", "ease", "logistic"] as const;
  const recModels = results?.phase5_recommender.full_coil2000_9822.models;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20 sm:pt-28">
      <div className="overflow-hidden rounded-[36px] border border-white/[0.10] shadow-2xl">
        {/* >>> Top Warm Atmospheric Horizon (Crocus sunlit burnt-amber / cognac to deep umber) */}
        <div
          className="relative px-6 sm:px-10 pt-10 sm:pt-12 pb-12 sm:pb-14"
          style={{
            background:
              "radial-gradient(65% 85% at 14% 28%, rgba(245,158,11,0.42) 0%, rgba(217,91,22,0.28) 38%, transparent 72%), radial-gradient(60% 75% at 88% 20%, rgba(164,62,22,0.34) 0%, transparent 70%), linear-gradient(180deg, #4A1E0C 0%, #2B1209 62%, #241C19 100%)",
          }}
        >
          <div className="frost-grain absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-7 items-stretch">
            {/* Left 4 cols: Crocus ultra-light oversized KPI + Real 10-decile dot-matrix histogram */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-8">
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#FFF2D6]/85">
                    Simulated β=5 Market Edge
                  </span>
                  <Link
                    to="/pricing"
                    aria-label="Open Motor Pricing Lab"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.24] bg-white/[0.08] text-[#FFF8EC] backdrop-blur-md hover:bg-white/[0.16] transition-colors"
                  >
                    <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                </div>

                <div className="flex items-baseline gap-1.5 text-[#FFFBF4]">
                  <span className="text-6xl sm:text-7xl font-extralight tracking-[-0.04em] leading-none font-sans tabular-nums">
                    {lrEdgeSign}
                    {lrEdgeVal}
                  </span>
                  <sup className="text-lg font-light text-[#FFF2D6]/80 -top-6">pp</sup>
                </div>

                <p className="text-xs text-[#FFF2D6]/75 leading-relaxed max-w-[260px]">
                  OOF loss-ratio advantage (GLM minus LightGBM) at revenue-neutral scaling. Hover
                  columns for actual double-lift deciles.
                </p>
              </div>

              {/* Real data-encoded 10-decile dot-matrix histogram */}
              <div className="relative rounded-2xl border border-white/[0.14] bg-black/22 p-4 backdrop-blur-md">
                {/* Floating frosted +19.65% SHAP callout badge */}
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#FFF2D6]/75">
                    {activeDecile
                      ? `Decile ${activeDecile.decile}: ${activeDecile.mean_actual_capped_pp.toFixed(1)} EUR`
                      : "OOF double-lift deciles"}
                  </span>
                  <span className="rounded-full border border-white/[0.22] bg-white/[0.14] px-2 py-0.5 text-[10px] font-medium text-[#FFFBF4] font-mono-tabular backdrop-blur-md">
                    {gapClosed !== undefined ? `+${formatPct(gapClosed, 2)} SHAP` : "—"}
                  </span>
                </div>

                <div className="grid grid-cols-10 gap-1.5 items-end h-[88px]">
                  {deciles.map((d) => {
                    const dots = Math.max(1, Math.round((d.mean_actual_capped_pp / maxActual) * 9));
                    const isHi = hoverDecile === d.decile;
                    return (
                      <div
                        key={d.decile}
                        onMouseEnter={() => setHoverDecile(d.decile)}
                        onMouseLeave={() => setHoverDecile(null)}
                        className="flex flex-col-reverse items-center gap-1 h-full justify-start cursor-pointer"
                        title={`Decile ${d.decile} — Actual: ${d.mean_actual_capped_pp.toFixed(1)} | GLM: ${d.mean_pred_glm_pp.toFixed(1)} | LGBM: ${d.mean_pred_lgbm_pp.toFixed(1)}`}
                      >
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <span
                            key={idx}
                            className="h-1.5 w-1.5 rounded-full transition-all duration-200"
                            style={{
                              backgroundColor:
                                idx < dots
                                  ? isHi
                                    ? "#FFFBF4"
                                    : idx >= 6
                                      ? "#F59E0B"
                                      : "rgba(255,242,214,0.68)"
                                  : "rgba(255,255,255,0.09)",
                              boxShadow:
                                idx < dots && isHi ? "0 0 8px rgba(255,242,214,0.9)" : "none",
                            }}
                          />
                        ))}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] font-mono-tabular text-[#FFF2D6]/55">
                  <span>D1</span>
                  <span>LGBM / GLM decile</span>
                  <span>D10</span>
                </div>
              </div>
            </div>

            {/* Right 8 cols: Two tall sculptural Crocus liquid-glass refraction cards */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <LiquidGlassCard
                to="/pricing"
                tone="amber"
                label="Motor Pricing · Simulated"
                statement={
                  <>
                    At β = 5 simulated elasticity, LightGBM outperforms GLM by{" "}
                    <span className="font-normal">{lrEdgeVal}pp</span> in loss ratio (+{profBM} vs{" "}
                    {profAM} EUR).
                  </>
                }
                footerMeta="freMTPL2 · French motor third-party liability"
              />
              <LiquidGlassCard
                to="/recommender"
                tone="olive"
                label="Product Ranking · CoIL 2000"
                statement={
                  <>
                    Holdings-only 22×22 EASE lifts Hit@1 by{" "}
                    <span className="font-normal">{hit1Lift}</span> over popularity with zero
                    contribution leakage.
                  </>
                }
                footerMeta="CoIL 2000 · UCI id 125 · Non-commercial"
              />
            </div>
          </div>
        </div>

        {/* >>> Lower Frosted-Stone Dock (seamless melt into smoked graphite) */}
        <div
          className="px-6 sm:px-10 py-8 sm:py-9 backdrop-blur-2xl"
          style={{
            background:
              "linear-gradient(180deg, rgba(42,38,35,0.72) 0%, rgba(25,26,29,0.92) 55%, #0C0D0F 100%)",
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Tile 1: Policies + real exposure-band bar strip */}
            <Link
              to="/method"
              className="group glass-tile rounded-[22px] p-5 flex flex-col justify-between gap-5 hover:border-white/[0.22] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-[#C7C5BF]">French motor policies</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.16] text-[#D8D6D0] group-hover:bg-white/[0.1] transition-colors">
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
              <div className="text-3xl font-light text-[#F7F6F2] font-sans tabular-nums tracking-tight">
                {formatInt(manifest.pricing_n_policies)}
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end gap-1.5 h-6">
                  {expBands.map((b) => {
                    const h = Math.max(20, Math.min(100, (b.freq_p_over_a ?? 0.5) * 76));
                    return (
                      <span
                        key={b.band}
                        className="flex-1 rounded-t-sm bg-[#E57A2E]/75"
                        style={{ height: `${h}%` }}
                        title={`${b.band}: P/A ${b.freq_p_over_a?.toFixed(3) ?? "—"}`}
                      />
                    );
                  })}
                </div>
                <span className="text-[11px] text-[#9A9DA4]">
                  {nGroups > 0 ? `${formatInt(nGroups)} SHA-256 groups` : "SHA-256 grouped CV"}
                </span>
              </div>
            </Link>

            {/* Tile 2: Deviance gap closed + real 5-bar SHAP spectrum */}
            <Link
              to="/pricing"
              className="group glass-tile rounded-[22px] p-5 flex flex-col justify-between gap-5 hover:border-white/[0.22] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-[#C7C5BF]">Deviance gap closed</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.16] text-[#D8D6D0] group-hover:bg-white/[0.1] transition-colors">
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
              <div className="text-3xl font-light text-[#F7F6F2] font-sans tabular-nums tracking-tight">
                {gapClosed !== undefined ? formatPct(gapClosed, 2) : "—"}
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end gap-1.5 h-6">
                  {shapTop5.map((s) => (
                    <span
                      key={`${s.feature_a}-${s.feature_b}`}
                      className="flex-1 rounded-t-sm bg-[#F3C27A]/80"
                      style={{ height: `${Math.max(18, (s.mean_abs_interaction / maxShap) * 100)}%` }}
                      title={`${s.feature_a} × ${s.feature_b}`}
                    />
                  ))}
                </div>
                <span className="text-[11px] text-[#9A9DA4]">5 SHAP BonusMalus pairs</span>
              </div>
            </Link>

            {/* Tile 3: CoIL 2000 customers + real 5-model Hit@1 mini-step dots */}
            <Link
              to="/recommender"
              className="group glass-tile rounded-[22px] p-5 flex flex-col justify-between gap-5 hover:border-white/[0.22] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-[#C7C5BF]">Dutch CoIL 2000 customers</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.16] text-[#D8D6D0] group-hover:bg-white/[0.1] transition-colors">
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
              <div className="text-3xl font-light text-[#F7F6F2] font-sans tabular-nums tracking-tight">
                {formatInt(manifest.recommender_n_customers)}
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end justify-between h-6 px-1">
                  {recOrder.map((k) => {
                    const hit = recModels?.[k]?.hit1 ?? 0.65;
                    const lift = Math.max(0, Math.min(100, ((hit - 0.62) / 0.18) * 100));
                    return (
                      <div key={k} className="flex flex-col items-center justify-end h-full">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            marginBottom: `${lift * 0.16}px`,
                            backgroundColor: k === "ease" ? "#B8CC38" : "rgba(226,224,214,0.55)",
                          }}
                          title={`${k}: Hit@1 ${hit.toFixed(4)}`}
                        />
                      </div>
                    );
                  })}
                </div>
                <span className="text-[11px] text-[#9A9DA4]">5-fold × 10 hide seeds</span>
              </div>
            </Link>

            {/* Tile 4: Pure-NumPy parity + binary bars */}
            <Link
              to="/method"
              className="group glass-tile rounded-[22px] p-5 flex flex-col justify-between gap-5 hover:border-white/[0.22] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-[#C7C5BF]">Pure-NumPy parity</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.16] text-[#D8D6D0] group-hover:bg-white/[0.1] transition-colors">
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
              <div className="text-3xl font-light text-[#F7F6F2] font-mono-tabular tracking-tight">
                &lt; 1e-9
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1 h-6">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <span
                      key={i}
                      className="h-2 flex-1 rounded-full bg-[#74C69D]/75"
                    />
                  ))}
                </div>
                <span className="text-[11px] text-[#9A9DA4]">0 training deps in web/</span>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
