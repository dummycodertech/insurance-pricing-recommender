import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge, GlassCard } from "../../components/Primitives";
import { manifest, type ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

type StageTab = "motor" | "ranking";
type BetaKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";

const BETA_ITEMS: Array<{ key: BetaKey; label: string; short: string }> = [
  { key: "beta_2", label: "β = 2", short: "β=2" },
  { key: "beta_5", label: "β = 5", short: "β=5" },
  { key: "beta_10", label: "β = 10", short: "β=10" },
  { key: "beta_20", label: "β = 20", short: "β=20" },
  { key: "cheapest_wins", label: "Cheapest", short: "Min" },
];

const REC_MODELS = [
  { key: "popularity", label: "Popularity", tag: "Baseline" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", tag: "Offline CV" },
  { key: "item_cosine", label: "Item Cosine", tag: "Offline CV" },
  { key: "ease", label: "EASE (22×22)", tag: "Live model" },
  { key: "logistic", label: "Logistic (43 sociodem.)", tag: "Offline top" },
] as const;

// >>> Positive: "EUR 1.54M" | Negative: "-EUR 0.91M"
function formatEurM(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const m = Math.abs(value) / 1e6;
  return `${value < 0 ? "-EUR " : "EUR "}${m.toFixed(2)}M`;
}

export function HeroStageConsole({ results }: { results: ResultsArtifact | null }) {
  const [tab, setTab] = useState<StageTab>("motor");
  const [beta, setBeta] = useState<BetaKey>("beta_5");

  const regimes = results?.phase4_market.primary_market_glm_vs_lgbm.regimes;
  const activeSlice = regimes?.[beta]?.capped;
  const recModels = results?.phase5_recommender.full_coil2000_9822.models;

  const svgW = 540;
  const svgH = 168;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const yMin = 88;
  const yMax = 114;
  const sx = (i: number) => padL + (i / (BETA_ITEMS.length - 1)) * (svgW - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (svgH - padT - padB);

  const ptsA = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_a.loss_ratio * 100) : [];
  const ptsB = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_b.loss_ratio * 100) : [];
  const activeIdx = BETA_ITEMS.findIndex((b) => b.key === beta);
  const linePath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");

  return (
    <GlassCard
      tone="twilight"
      intensity="workspace"
      className="w-full min-w-0"
    >
      {/* Header switcher — never shows both systems together */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.10] bg-black/25 px-4 sm:px-6 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] p-1 max-w-full">
          {(
            [
              ["motor", "Motor competition"],
              ["ranking", "Dutch policy ranking"],
            ] as Array<[StageTab, string]>
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative rounded-[6px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? "text-[var(--bg)]" : "text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="hero-stage-tab"
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-[6px]"
                    style={{
                      backgroundColor: key === "motor" ? "var(--amber)" : "var(--lime)",
                    }}
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-xs text-[var(--text-2)]">
          {tab === "motor" ? "freMTPL2 · France" : "CoIL 2000 · Netherlands"}
        </span>
      </div>

      <div className="p-4 sm:p-6 min-w-0">
        <AnimatePresence mode="wait">
          {tab === "motor" ? (
            <motion.div
              key="stage-motor"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col gap-5 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] p-1">
                    {BETA_ITEMS.map((b) => {
                      const isSel = beta === b.key;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => setBeta(b.key)}
                          className={`relative rounded-[6px] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            isSel ? "text-[var(--bg)]" : "text-[var(--text-2)] hover:text-[var(--text)]"
                          }`}
                        >
                          {isSel && (
                            <motion.span
                              layoutId="hero-beta-pill"
                              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute inset-0 rounded-[6px] bg-[var(--text)]"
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
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--amber)] hover:text-[var(--text)] transition-colors"
                >
                  Open Live Quote
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center min-w-0">
                <div className="lg:col-span-7 min-w-0 rounded-[12px] border border-[var(--line)] bg-[var(--bg)] p-3">
                  {regimes ? (
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      className="h-[168px] w-full"
                      role="img"
                      aria-label="Loss ratio percentage for GLM versus LightGBM across elasticity values"
                    >
                      <line
                        x1={padL}
                        y1={sy(100)}
                        x2={svgW - padR}
                        y2={sy(100)}
                        stroke="rgba(255,255,255,0.24)"
                        strokeDasharray="4 4"
                      />
                      <line
                        x1={sx(activeIdx)}
                        y1={padT}
                        x2={sx(activeIdx)}
                        y2={svgH - padB}
                        stroke="rgba(231,158,5,0.5)"
                        strokeDasharray="3 3"
                      />
                      {[90, 100, 110].map((t) => (
                        <text
                          key={t}
                          x={padL - 8}
                          y={sy(t) + 4}
                          textAnchor="end"
                          fill="#A9A69F"
                          fontSize="12"
                          fontFamily="IBM Plex Mono"
                        >
                          {t}%
                        </text>
                      ))}
                      <path
                        d={linePath(ptsA)}
                        fill="none"
                        stroke="#9AA3B5"
                        strokeWidth="2"
                        strokeDasharray="5 4"
                      />
                      <path d={linePath(ptsB)} fill="none" stroke="#E79E05" strokeWidth="2.4" />
                      {ptsA.map((v, i) => (
                        <circle
                          key={`a-${i}`}
                          cx={sx(i)}
                          cy={sy(v)}
                          r={i === activeIdx ? 4.5 : 3}
                          fill="#9AA3B5"
                        />
                      ))}
                      {ptsB.map((v, i) => (
                        <circle
                          key={`b-${i}`}
                          cx={sx(i)}
                          cy={sy(v)}
                          r={i === activeIdx ? 5 : 3}
                          fill="#E79E05"
                        />
                      ))}
                      {BETA_ITEMS.map((b, i) => (
                        <text
                          key={b.key}
                          x={sx(i)}
                          y={svgH - 6}
                          textAnchor="middle"
                          fill={i === activeIdx ? "#F4F1EA" : "#A9A69F"}
                          fontSize="12"
                          fontFamily="IBM Plex Mono"
                        >
                          {b.short}
                        </text>
                      ))}
                    </svg>
                  ) : (
                    <div className="h-[168px] flex items-center justify-center text-xs text-[var(--text-2)]">
                      Loading results...
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-2)]/50 p-4">
                    <div className="text-xs text-[var(--text-2)]">Loss ratio gap (A − B)</div>
                    <div className="mt-1 text-xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.lr_a_minus_lr_b}
                          format={(n) => formatSignedPp(n, 2)}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-2)]">
                      B share: {activeSlice ? formatPct(activeSlice.insurer_b.exposure_share, 1) : "—"}
                    </div>
                  </div>
                  <div className="rounded-[12px] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-4">
                    <div className="text-xs text-[var(--amber)]">LightGBM profit (B)</div>
                    <div className="mt-1 text-xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.insurer_b.underwriting_profit}
                          format={formatEurM}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-2)] font-mono-tabular">
                      GLM: {activeSlice ? formatEurM(activeSlice.insurer_a.underwriting_profit) : "—"}
                    </div>
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-xs">
                    <span className="text-[var(--slate)]">
                      GLM LR:{" "}
                      <span className="font-mono-tabular text-[var(--loss)]">
                        {activeSlice ? formatPct(activeSlice.insurer_a.loss_ratio, 2) : "—"}
                      </span>
                    </span>
                    <span className="text-[var(--amber)]">
                      LightGBM LR:{" "}
                      <span className="font-mono-tabular text-[var(--pass)]">
                        {activeSlice ? formatPct(activeSlice.insurer_b.loss_ratio, 2) : "—"}
                      </span>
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
              className="flex flex-col gap-4 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--text-2)]">
                    CoIL 2000 offline CV ({formatInt(manifest.recommender_n_customers)} customers, 5-fold × 10 hide seeds)
                  </span>
                  <Badge tone="lime">EASE</Badge>
                </div>
                <Link
                  to="/recommender"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--lime)] hover:text-[var(--text)] transition-colors"
                >
                  Open Holdings Studio
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="overflow-x-auto border-t border-[var(--line)]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--text-2)]">
                      <th className="px-3 py-2.5 text-left font-medium">Method</th>
                      <th className="px-3 py-2.5 text-left font-medium min-w-[140px]">Hit@1</th>
                      <th className="px-3 py-2.5 text-left font-medium min-w-[140px]">Long-tail Hit@3</th>
                      <th className="px-3 py-2.5 text-right font-medium">MRR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {REC_MODELS.map(({ key, label, tag }) => {
                      const m = recModels?.[key];
                      const isEase = key === "ease";
                      return (
                        <tr
                          key={key}
                          className={`border-b border-[var(--line)] last:border-b-0 ${
                            isEase ? "bg-[var(--lime-soft)]" : ""
                          }`}
                        >
                          <td className="px-3 py-2.5 text-[var(--text)] whitespace-nowrap">
                            <span>{label}</span>
                            <span className="ml-2 text-xs text-[var(--text-2)]">· {tag}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${m ? m.hit1 * 100 : 0}%`,
                                    backgroundColor: isEase ? "var(--lime)" : "var(--lime-muted)",
                                  }}
                                />
                              </div>
                              <span className="font-mono-tabular text-[var(--text)] w-14 text-right">
                                {m ? formatFixed(m.hit1, 4) : "—"}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--slate)]"
                                  style={{ width: `${m ? m.hit3_longtail * 100 : 0}%` }}
                                />
                              </div>
                              <span className="font-mono-tabular text-[var(--text-2)] w-14 text-right">
                                {m ? formatFixed(m.hit3_longtail, 4) : "—"}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular text-[var(--text)]">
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
    </GlassCard>
  );
}
