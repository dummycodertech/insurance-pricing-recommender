import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatPct, formatSignedPp } from "../../lib/format";

const MARKET_FRAMES = [
  { key: "beta_2", label: "β = 2" },
  { key: "beta_5", label: "β = 5 (Primary)" },
  { key: "beta_20", label: "β = 20" },
  { key: "cheapest_wins", label: "Cheapest Wins" },
] as const;

const REC_FRAMES = [
  { key: "popularity", label: "Popularity", tag: "baseline", tone: "neutral" as const },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", tag: "offline CV", tone: "neutral" as const },
  { key: "item_cosine", label: "Item Cosine", tag: "offline CV", tone: "neutral" as const },
  { key: "ease", label: "EASE (22×22)", tag: "served live", tone: "olive" as const },
  { key: "logistic", label: "Logistic (43 sociodem.)", tag: "offline leader", tone: "olive" as const },
  { key: "cold_start", label: "Empty Holdings", tag: "rules, not ML", tone: "rules" as const },
] as const;

export function TelemetryPreview({ results }: { results: ResultsArtifact | null }) {
  const reduced = useReducedMotion();
  const [marketIdx, setMarketIdx] = useState(1);
  const [recIdx, setRecIdx] = useState(3);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduced || paused) return;
    const id = window.setInterval(() => {
      setMarketIdx((i) => (i + 1) % MARKET_FRAMES.length);
      setRecIdx((i) => (i + 1) % REC_FRAMES.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [reduced, paused]);

  const mFrame = MARKET_FRAMES[marketIdx]!;
  const mData = results?.phase4_market.primary_market_glm_vs_lgbm.regimes[mFrame.key]?.capped;
  const lrA = mData?.insurer_a.loss_ratio ?? 0;
  const lrB = mData?.insurer_b.loss_ratio ?? 0;
  const shareB = mData?.insurer_b.exposure_share ?? 0;
  const lrMax = Math.max(1.18, lrA + 0.06, lrB + 0.06);

  const rFrame = REC_FRAMES[recIdx]!;
  const recModels = results?.phase5_recommender.full_coil2000_9822.models;
  const popHit1 = recModels?.popularity?.hit1 ?? 0;
  const activeRecModel = rFrame.key !== "cold_start" ? recModels?.[rFrame.key] : undefined;

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative w-full overflow-hidden rounded-3xl border border-white/[0.12] bg-[rgba(12,13,15,0.82)] backdrop-blur-xl shadow-2xl"
    >
      {/* Top chrome strip */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 sm:px-5 py-2.5 text-[10px] font-mono-tabular uppercase tracking-[0.1em] text-[var(--ink-muted)]">
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--m1-accent)]" />
          Dual-Engine Telemetry · Committed Artifacts
        </span>
        <span className="hidden sm:inline">{paused ? "paused" : "auto-cycling"}</span>
      </div>

      <div className="relative grid grid-cols-1 md:grid-cols-2">
        {/* Vertical ⊥ ISOLATED seam */}
        <div
          aria-hidden="true"
          className="hidden md:flex absolute inset-y-0 left-1/2 -translate-x-1/2 z-10 flex-col items-center justify-center pointer-events-none"
        >
          <div className="h-full w-px bg-white/[0.10]" />
          <span className="absolute rounded-full border border-white/[0.16] bg-[#0B0C0E] px-2.5 py-1 text-[9px] font-mono-tabular tracking-[0.14em] text-[var(--ink-secondary)] whitespace-nowrap">
            ⊥ ISOLATED
          </span>
        </div>

        {/* Left (Ember): auto-cycling simulated β market preview */}
        <Link
          to="/pricing"
          className="group relative flex flex-col justify-between gap-4 p-5 sm:p-6 hover:bg-[rgba(232,106,44,0.04)] transition-colors border-b md:border-b-0 border-white/[0.08]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="simulated">Simulated · {mFrame.label}</Badge>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[var(--ink-muted)] group-hover:text-[#F7A47B] transition-colors">
              /pricing
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={mFrame.key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24 }}
              className="flex flex-col gap-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[var(--ink-secondary)]">
                  LR_A − LR_B (capped)
                </span>
                <span className="font-mono-tabular text-2xl sm:text-3xl font-light text-[#F7A47B]">
                  {mData ? formatSignedPp(mData.lr_a_minus_lr_b, 2) : "—"}
                </span>
              </div>

              {/* Dual LR bar comparison with 100% breakeven line */}
              <div className="relative flex flex-col gap-2 pt-1">
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-white/[0.45] z-10"
                  style={{ left: `${(1.0 / lrMax) * 100}%` }}
                />
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                    <span className="text-[var(--m1-series-glm)]">Insurer A (GLM)</span>
                    <span className={lrA > 1 ? "text-[#F87171]" : "text-[var(--ink-primary)]"}>
                      {mData ? formatPct(lrA, 2) : "—"}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      animate={{ width: `${Math.min(100, (lrA / lrMax) * 100)}%` }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: lrA > 1 ? "#F87171" : "var(--m1-series-glm)" }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                    <span className="text-[var(--m1-accent)]">Insurer B (LightGBM)</span>
                    <span className="text-[#4ADE80]">
                      {mData ? formatPct(lrB, 2) : "—"}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      animate={{ width: `${Math.min(100, (lrB / lrMax) * 100)}%` }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                      className="h-full rounded-full bg-[var(--m1-accent)]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[var(--ink-muted)] pt-1">
                <span>100% breakeven marked</span>
                <span>B share: {mData ? formatPct(shareB, 1) : "—"}</span>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Step dots */}
          <div className="flex items-center gap-1.5">
            {MARKET_FRAMES.map((f, idx) => (
              <button
                key={f.key}
                type="button"
                aria-label={`Preview ${f.label}`}
                onClick={(e) => {
                  e.preventDefault();
                  setMarketIdx(idx);
                }}
                className={`h-1 rounded-full transition-all cursor-pointer ${
                  idx === marketIdx ? "w-5 bg-[var(--m1-accent)]" : "w-2 bg-white/[0.16]"
                }`}
              />
            ))}
          </div>
        </Link>

        {/* Mobile seam */}
        <div className="md:hidden flex items-center justify-center border-b border-white/[0.08] py-1.5 text-[9px] font-mono-tabular tracking-[0.14em] text-[var(--ink-muted)]">
          ⊥ ISOLATED · freMTPL2 (FR) vs CoIL 2000 (NL)
        </div>

        {/* Right (Olive): auto-cycling CoIL 2000 5-model Hit@1 & Long-Tail progression + cold-start */}
        <Link
          to="/recommender"
          className="group relative flex flex-col justify-between gap-4 p-5 sm:p-6 hover:bg-[rgba(197,218,66,0.04)] transition-colors"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone={rFrame.tone}>CoIL 2000 · {rFrame.tag}</Badge>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[var(--ink-muted)] group-hover:text-[#DCED74] transition-colors">
              /recommender
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={rFrame.key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24 }}
              className="flex flex-col gap-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[var(--ink-secondary)]">{rFrame.label}</span>
                <span className="font-mono-tabular text-2xl sm:text-3xl font-light text-[#DCED74]">
                  {activeRecModel
                    ? formatPct(activeRecModel.hit1, 2)
                    : rFrame.key === "cold_start"
                      ? "rules, not ML"
                      : "—"}
                </span>
              </div>

              {activeRecModel ? (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className="text-[#C5DA42]">Hit@1 (vs {formatPct(popHit1, 1)} pop)</span>
                      <span className="text-[var(--ink-primary)]">
                        {formatFixed(activeRecModel.hit1, 4)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <motion.div
                        animate={{ width: `${Math.min(100, activeRecModel.hit1 * 100)}%` }}
                        transition={{ duration: 0.5, ease: "easeOut" }}
                        className="h-full rounded-full bg-[#C5DA42]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className="text-[var(--ink-secondary)]">Long-Tail Hit@3</span>
                      <span className="text-[var(--ink-primary)]">
                        {formatFixed(activeRecModel.hit3_longtail, 4)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <motion.div
                        animate={{ width: `${Math.min(100, activeRecModel.hit3_longtail * 100)}%` }}
                        transition={{ duration: 0.5, ease: "easeOut" }}
                        className="h-full rounded-full bg-[#64748B]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--badge-rules-border)] bg-[var(--badge-rules-bg)] p-3 text-[11px] text-[#CBD5E1] leading-relaxed">
                  When holdings are empty, CoIL 2000 routes stated needs through a hand-written
                  rules table ordered by training prevalence — tagged{" "}
                  <code className="font-mono-tabular">rules, not ML</code>.
                </div>
              )}

              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[var(--ink-muted)] pt-1">
                <span>44–64 contrib. cols dropped</span>
                <span>
                  {activeRecModel
                    ? `MRR: ${formatFixed(activeRecModel.mrr, 4)}`
                    : "deterministic fallback"}
                </span>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Step dots */}
          <div className="flex items-center gap-1.5">
            {REC_FRAMES.map((f, idx) => (
              <button
                key={f.key}
                type="button"
                aria-label={`Preview ${f.label}`}
                onClick={(e) => {
                  e.preventDefault();
                  setRecIdx(idx);
                }}
                className={`h-1 rounded-full transition-all cursor-pointer ${
                  idx === recIdx ? "w-5 bg-[var(--m2-accent)]" : "w-2 bg-white/[0.16]"
                }`}
              />
            ))}
          </div>
        </Link>
      </div>
    </div>
  );
}
