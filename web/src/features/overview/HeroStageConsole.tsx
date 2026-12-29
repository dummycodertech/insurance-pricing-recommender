import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatPct, formatSignedPp } from "../../lib/format";

type StageTab = "motor" | "ranking";
type BetaKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";

const BETA_ITEMS: Array<{ key: BetaKey; label: string; short: string }> = [
  { key: "beta_2", label: "β = 2", short: "2" },
  { key: "beta_5", label: "β = 5", short: "5" },
  { key: "beta_10", label: "β = 10", short: "10" },
  { key: "beta_20", label: "β = 20", short: "20" },
  { key: "cheapest_wins", label: "Cheapest", short: "Min" },
];

const REC_MODELS = [
  { key: "popularity", label: "Popularity", tag: "Baseline" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", tag: "Offline CV" },
  { key: "item_cosine", label: "Item Cosine", tag: "Offline CV" },
  { key: "ease", label: "EASE (22×22)", tag: "Live API" },
  { key: "logistic", label: "Logistic (43 sociodem.)", tag: "Offline Leader" },
] as const;

function fmtEurM(val: number): string {
  const m = val / 1e6;
  return `${m >= 0 ? "+" : ""}${m.toFixed(2)}M EUR`;
}

export function HeroStageConsole({ results }: { results: ResultsArtifact | null }) {
  const [tab, setTab] = useState<StageTab>("motor");
  const [beta, setBeta] = useState<BetaKey>("beta_5");

  const regimes = results?.phase4_market.primary_market_glm_vs_lgbm.regimes;
  const activeSlice = regimes?.[beta]?.capped;
  const recModels = results?.phase5_recommender.full_coil2000_9822.models;

  // Inline SVG coordinates for GLM vs LightGBM loss ratio curve
  const svgW = 540;
  const svgH = 148;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const yMin = 88;
  const yMax = 112;
  const sx = (i: number) => padL + (i / (BETA_ITEMS.length - 1)) * (svgW - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (svgH - padT - padB);

  const ptsA = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_a.loss_ratio * 100) : [];
  const ptsB = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_b.loss_ratio * 100) : [];
  const activeIdx = BETA_ITEMS.findIndex((b) => b.key === beta);
  const linePath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");

  return (
    <div
      className="relative w-full overflow-hidden rounded-[24px] border border-white/[0.12] bg-[rgba(12,13,17,0.88)] backdrop-blur-2xl"
      style={{
        boxShadow:
          tab === "motor"
            ? "inset 0 1px 0 rgba(255,255,255,0.18), 0 0 80px rgba(217,91,22,0.14), 0 32px 80px rgba(0,0,0,0.65)"
            : "inset 0 1px 0 rgba(255,255,255,0.18), 0 0 80px rgba(184,204,56,0.14), 0 32px 80px rgba(0,0,0,0.65)",
      }}
    >
      {/* Window top bezel + strictly isolated segmented switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 sm:px-6 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-white/[0.14]" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/[0.07]" />
        </div>

        <div className="flex items-center gap-1 rounded-full border border-white/[0.10] bg-[#0B0C0F]/80 p-1">
          {(
            [
              ["motor", "01 · Motor Competition (Simulated)"],
              ["ranking", "02 · Dutch EASE Ranking (CoIL 2000)"],
            ] as Array<[StageTab, string]>
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative rounded-full px-3 sm:px-4 py-1 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? "text-[#0A0B0D]" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="hero-stage-tab"
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full"
                    style={{
                      backgroundColor: key === "motor" ? "#F59E0B" : "#B8CC38",
                    }}
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden md:inline text-[11px] text-[#6F747D]">
          {tab === "motor" ? "freMTPL2 · France" : "CoIL 2000 · Netherlands"}
        </span>
      </div>

      {/* Console body — never displays both systems simultaneously */}
      <div className="p-5 sm:p-7 min-h-[270px]">
        <AnimatePresence mode="wait">
          {tab === "motor" ? (
            <motion.div
              key="stage-motor"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1 rounded-full border border-white/[0.10] bg-white/[0.03] p-0.5">
                    {BETA_ITEMS.map((b) => {
                      const isSel = beta === b.key;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => setBeta(b.key)}
                          className={`relative rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            isSel ? "text-[#0A0B0D]" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                          }`}
                        >
                          {isSel && (
                            <motion.span
                              layoutId="hero-beta-pill"
                              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute inset-0 rounded-full bg-[#F7F6F2]"
                            />
                          )}
                          <span className="relative z-10">{b.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Badge tone="simulated">Simulated</Badge>
                </div>

                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] hover:text-[#FCD34D] transition-colors"
                >
                  Open Full Quote Workbench
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-7 rounded-2xl border border-white/[0.07] bg-black/25 p-3">
                  {regimes ? (
                    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-[155px] w-full">
                      <line
                        x1={padL}
                        y1={sy(100)}
                        x2={svgW - padR}
                        y2={sy(100)}
                        stroke="rgba(255,255,255,0.22)"
                        strokeDasharray="4 4"
                      />
                      <line
                        x1={sx(activeIdx)}
                        y1={padT}
                        x2={sx(activeIdx)}
                        y2={svgH - padB}
                        stroke="rgba(245,158,11,0.45)"
                        strokeDasharray="3 3"
                      />
                      {[90, 100, 110].map((t) => (
                        <text
                          key={t}
                          x={padL - 8}
                          y={sy(t) + 3}
                          textAnchor="end"
                          fill="#6F747D"
                          fontSize="10"
                          fontFamily="IBM Plex Mono"
                        >
                          {t}%
                        </text>
                      ))}
                      <path
                        d={linePath(ptsA)}
                        fill="none"
                        stroke="#9AA3B2"
                        strokeWidth="2"
                        strokeDasharray="5 4"
                      />
                      <path d={linePath(ptsB)} fill="none" stroke="#E57A2E" strokeWidth="2.4" />
                      {ptsA.map((v, i) => (
                        <circle
                          key={`a-${i}`}
                          cx={sx(i)}
                          cy={sy(v)}
                          r={i === activeIdx ? 4.5 : 2.8}
                          fill="#9AA3B2"
                        />
                      ))}
                      {ptsB.map((v, i) => (
                        <circle
                          key={`b-${i}`}
                          cx={sx(i)}
                          cy={sy(v)}
                          r={i === activeIdx ? 5 : 3}
                          fill="#F59E0B"
                        />
                      ))}
                      {BETA_ITEMS.map((b, i) => (
                        <text
                          key={b.key}
                          x={sx(i)}
                          y={svgH - 6}
                          textAnchor="middle"
                          fill={i === activeIdx ? "#F7F6F2" : "#6F747D"}
                          fontSize="10"
                          fontFamily="IBM Plex Mono"
                        >
                          {b.short === "Min" ? "Min" : `β=${b.short}`}
                        </text>
                      ))}
                    </svg>
                  ) : (
                    <div className="h-[155px] flex items-center justify-center text-xs text-[#6F747D]">
                      Loading committed results...
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
                    <div className="text-[11px] text-[#A4A7AE]">LR_A − LR_B</div>
                    <div className="mt-1 text-2xl font-light text-[#F7F6F2] font-mono-tabular">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.lr_a_minus_lr_b}
                          format={(n) => formatSignedPp(n, 2)}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-[#6F747D]">
                      B share: {activeSlice ? formatPct(activeSlice.insurer_b.exposure_share, 1) : "—"}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[rgba(229,122,46,0.3)] bg-[rgba(229,122,46,0.06)] p-4">
                    <div className="text-[11px] text-[#F6B274]">LightGBM Profit (B)</div>
                    <div className="mt-1 text-xl font-light text-[#FFF2D6] font-mono-tabular">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.insurer_b.underwriting_profit}
                          format={fmtEurM}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-[#A4A7AE] font-mono-tabular">
                      GLM: {activeSlice ? fmtEurM(activeSlice.insurer_a.underwriting_profit) : "—"}
                    </div>
                  </div>
                  <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-xs">
                    <span className="text-[#9AA3B2]">Insurer A (GLM) LR</span>
                    <span className="font-mono-tabular text-[#E07A6E]">
                      {activeSlice ? formatPct(activeSlice.insurer_a.loss_ratio, 2) : "—"}
                    </span>
                    <span className="text-white/[0.16]">|</span>
                    <span className="text-[#F59E0B]">Insurer B (LGBM) LR</span>
                    <span className="font-mono-tabular text-[#74C69D]">
                      {activeSlice ? formatPct(activeSlice.insurer_b.loss_ratio, 2) : "—"}
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="stage-ranking"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs text-[#A4A7AE]">
                    CoIL 2000 Offline CV (9,822 customers · 5-fold × 10 hide seeds)
                  </span>
                  <Badge tone="olive">EASE</Badge>
                </div>
                <Link
                  to="/recommender"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B8CC38] hover:text-[#D6E671] transition-colors"
                >
                  Try Live Holdings Studio
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0B0D09]/80">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] text-[#6F747D]">
                      <th className="px-4 py-2.5 text-left font-medium">Model</th>
                      <th className="px-4 py-2.5 text-left font-medium w-44">Hit@1</th>
                      <th className="px-4 py-2.5 text-left font-medium w-44">Long-Tail Hit@3</th>
                      <th className="px-4 py-2.5 text-right font-medium">MRR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {REC_MODELS.map(({ key, label, tag }) => {
                      const m = recModels?.[key];
                      const isEase = key === "ease";
                      return (
                        <tr
                          key={key}
                          className={`border-b border-white/[0.05] last:border-b-0 ${
                            isEase ? "bg-[rgba(184,204,56,0.06)]" : ""
                          }`}
                        >
                          <td className="px-4 py-2.5 text-[#F7F6F2] whitespace-nowrap">
                            <span>{label}</span>
                            <span className="ml-2 text-[10px] text-[#6F747D]">{tag}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 rounded-full bg-white/[0.07] overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${m ? m.hit1 * 100 : 0}%` }}
                                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                                  className="h-full rounded-full"
                                  style={{ backgroundColor: isEase ? "#B8CC38" : "#5C7330" }}
                                />
                              </div>
                              <span className="font-mono-tabular text-[#F7F6F2] w-12 text-right">
                                {m ? formatFixed(m.hit1, 4) : "—"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 rounded-full bg-white/[0.07] overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${m ? m.hit3_longtail * 100 : 0}%` }}
                                  transition={{ duration: 0.45, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                                  className="h-full rounded-full bg-[#5C6573]"
                                />
                              </div>
                              <span className="font-mono-tabular text-[#A4A7AE] w-12 text-right">
                                {m ? formatFixed(m.hit3_longtail, 4) : "—"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-tabular text-[#E2E0D6]">
                            {m ? formatFixed(m.mrr, 4) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
