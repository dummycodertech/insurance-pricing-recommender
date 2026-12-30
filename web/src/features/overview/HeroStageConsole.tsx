import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge } from "../../components/Primitives";
import { manifest, type ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

export type StageTab = "motor" | "ranking";
type BetaKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";

const BETA_ITEMS: Array<{ key: BetaKey; label: string; short: string }> = [
  { key: "beta_2", label: "β = 2", short: "β=2" },
  { key: "beta_5", label: "β = 5", short: "β=5" },
  { key: "beta_10", label: "β = 10", short: "β=10" },
  { key: "beta_20", label: "β = 20", short: "β=20" },
  { key: "cheapest_wins", label: "Cheapest", short: "Cheapest" },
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

export function HeroStageConsole({
  results,
  tab: controlledTab,
  onTabChange,
}: {
  results: ResultsArtifact | null;
  tab?: StageTab;
  onTabChange?: (next: StageTab) => void;
}) {
  const [internalTab, setInternalTab] = useState<StageTab>("motor");
  const tab = controlledTab ?? internalTab;
  const setTab = (next: StageTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [beta, setBeta] = useState<BetaKey>("beta_5");

  const regimes = results?.phase4_market.primary_market_glm_vs_lgbm.regimes;
  const activeSlice = regimes?.[beta]?.capped;
  const recModels = results?.phase5_recommender.full_coil2000_9822.models;

  const svgW = 608;
  const svgH = 212;
  const padL = 68;
  const padR = 108;
  const padT = 22;
  const padB = 34;
  const yMin = 88;
  const yMax = 120;
  const sx = (i: number) => padL + (i / (BETA_ITEMS.length - 1)) * (svgW - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (svgH - padT - padB);

  const ptsA = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_a.loss_ratio * 100) : [];
  const ptsB = regimes ? BETA_ITEMS.map((b) => regimes[b.key]!.capped.insurer_b.loss_ratio * 100) : [];
  const activeIdx = BETA_ITEMS.findIndex((b) => b.key === beta);
  const linePath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");

  const lastIdx = BETA_ITEMS.length - 1;
  const endY_A = ptsA[lastIdx] !== undefined ? sy(ptsA[lastIdx]!) : 0;
  const endY_B = ptsB[lastIdx] !== undefined ? sy(ptsB[lastIdx]!) : 0;

  return (
    <div
      className="w-full min-w-0 rounded-[20px] border border-white/[0.10] overflow-hidden shadow-2xl"
      style={{ backgroundColor: "rgba(10, 15, 24, 0.92)" }}
    >
      {/* Header switcher — never shows both systems together */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-black/20 px-4 sm:px-6 py-3">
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
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-medium text-[var(--text)]">
                    What happens when customers shop harder on price?
                  </h3>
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

              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[#C3CEDB]">Price sensitivity</span>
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
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
                <div className="lg:col-span-7 min-w-0 flex flex-col gap-2.5">
                  <div className="rounded-[12px] border border-[var(--line)] bg-[#070B12] p-3">
                    {regimes ? (
                      <svg
                        viewBox={`0 0 ${svgW} ${svgH}`}
                        className="h-[206px] w-full"
                        role="img"
                        aria-label="Loss ratio (claims divided by premiums) for GLM versus LightGBM across price sensitivity values"
                      >
                        {/* Y-axis label */}
                        <text
                          x={13}
                          y={padT + (svgH - padT - padB) / 2}
                          transform={`rotate(-90 13 ${padT + (svgH - padT - padB) / 2})`}
                          textAnchor="middle"
                          fill="#A9A69F"
                          fontSize="12"
                          fontFamily="Plus Jakarta Sans"
                        >
                          Loss ratio (claims ÷ premiums)
                        </text>

                        {/* 100% breakeven rule */}
                        <line
                          x1={padL}
                          y1={sy(100)}
                          x2={svgW - padR}
                          y2={sy(100)}
                          stroke="rgba(255,255,255,0.28)"
                          strokeDasharray="4 4"
                        />
                        <text
                          x={svgW - padR - 4}
                          y={sy(100) + 16}
                          textAnchor="end"
                          fill="#A9A69F"
                          fontSize="12"
                          fontFamily="Plus Jakarta Sans"
                        >
                          Above this, claims exceed premiums
                        </text>

                        {/* Active price sensitivity cursor */}
                        <line
                          x1={sx(activeIdx)}
                          y1={padT}
                          x2={sx(activeIdx)}
                          y2={svgH - padB}
                          stroke="rgba(231,158,5,0.5)"
                          strokeDasharray="3 3"
                        />

                        {[90, 100, 110, 120].map((t) => (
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
                          stroke="#BCD4F5"
                          strokeWidth="2.1"
                          strokeDasharray="5 4"
                        />
                        <path d={linePath(ptsB)} fill="none" stroke="#E79E05" strokeWidth="2.5" />

                        {ptsA.map((v, i) => (
                          <circle
                            key={`a-${i}`}
                            cx={sx(i)}
                            cy={sy(v)}
                            r={i === activeIdx ? 4.5 : 3}
                            fill="#BCD4F5"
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

                        {/* Direct line-end labels */}
                        <text
                          x={sx(lastIdx) + 8}
                          y={endY_A + 4}
                          fill="#BCD4F5"
                          fontSize="12"
                          fontFamily="Plus Jakarta Sans"
                          fontWeight="500"
                        >
                          A: GLM
                        </text>
                        <text
                          x={sx(lastIdx) + 8}
                          y={endY_B + 4}
                          fill="#E79E05"
                          fontSize="12"
                          fontFamily="Plus Jakarta Sans"
                          fontWeight="500"
                        >
                          B: LightGBM
                        </text>

                        {BETA_ITEMS.map((b, i) => (
                          <text
                            key={b.key}
                            x={sx(i)}
                            y={svgH - 8}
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
                      <div className="h-[206px] flex items-center justify-center text-xs text-[var(--text-2)]">
                        Loading results...
                      </div>
                    )}
                  </div>

                  {/* Dynamic sentence updated with β from committed results */}
                  <p className="text-sm text-[var(--text)] leading-relaxed">
                    {activeSlice
                      ? `For every €100 in premiums, the GLM insurer pays €${(
                          activeSlice.insurer_a.loss_ratio * 100
                        ).toFixed(2)} in claims. The LightGBM insurer pays €${(
                          activeSlice.insurer_b.loss_ratio * 100
                        ).toFixed(2)}.`
                      : "Loading loss ratios..."}
                  </p>
                  <p className="text-xs text-[#C3CEDB]">
                    The harder customers shop, the worse GLM does. LightGBM barely moves.
                  </p>
                </div>

                <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0 items-stretch">
                  <div className="rounded-[12px] border border-[var(--line)] bg-[#0E1522]/75 p-4 flex flex-col justify-between gap-2">
                    <div className="text-xs text-[#C3CEDB]">GLM&apos;s loss ratio is higher by</div>
                    <div className="text-xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.lr_a_minus_lr_b}
                          format={(n) => formatSignedPp(n, 2)}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                  </div>
                  <div className="rounded-[12px] border border-[var(--line)] bg-[#0E1522]/75 p-4 flex flex-col justify-between gap-2">
                    <div className="text-xs text-[#C3CEDB]">LightGBM&apos;s share of customers</div>
                    <div className="text-xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                      {activeSlice ? (
                        <AnimatedNumber
                          value={activeSlice.insurer_b.exposure_share}
                          format={(n) => formatPct(n, 1)}
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-2 rounded-[12px] border border-[var(--amber-border)] bg-[var(--amber-soft)] p-4">
                    <div className="text-xs text-[var(--amber)]">Simulated profit</div>
                    <div className="mt-2 grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs text-[#BCD4F5]">A: GLM</div>
                        <div className="mt-0.5 text-lg font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                          {activeSlice ? (
                            <AnimatedNumber
                              value={activeSlice.insurer_a.underwriting_profit}
                              format={formatEurM}
                            />
                          ) : (
                            "—"
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[var(--amber)]">B: LightGBM</div>
                        <div className="mt-0.5 text-lg font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                          {activeSlice ? (
                            <AnimatedNumber
                              value={activeSlice.insurer_b.underwriting_profit}
                              format={formatEurM}
                            />
                          ) : (
                            "—"
                          )}
                        </div>
                      </div>
                    </div>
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
    </div>
  );
}
