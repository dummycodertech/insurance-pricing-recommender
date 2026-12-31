import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge, GlassCard } from "../../components/Primitives";
import { manifest, type ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

export type StageTab = "motor" | "ranking";
type BetaKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";

const BETA_ITEMS: ReadonlyArray<{
  key: BetaKey;
  label: string;
  sub: string | null;
}> = [
  { key: "beta_2", label: "A little", sub: "β=2" },
  { key: "beta_5", label: "Somewhat", sub: "β=5" },
  { key: "beta_10", label: "A lot", sub: "β=10" },
  { key: "beta_20", label: "Very much", sub: "β=20" },
  { key: "cheapest_wins", label: "Cheapest only", sub: null },
];

const REC_MODELS = [
  { key: "popularity", label: "Popularity", tag: "Baseline" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", tag: "Offline CV" },
  { key: "item_cosine", label: "Item Cosine", tag: "Offline CV" },
  { key: "ease", label: "EASE (22×22)", tag: "Live model" },
  { key: "logistic", label: "Logistic (43 sociodem.)", tag: "Offline top" },
] as const;

const BAR_SCALE_MAX = 128;

// >>> Positive: "EUR 1.85M" | Negative: "-EUR 1.27M"
function formatEurM(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const m = Math.abs(value) / 1e6;
  return `${value < 0 ? "-EUR " : "EUR "}${m.toFixed(2)}M`;
}

// >>> Dynamic summary sentence generated strictly from active loss ratios
function buildBarSummary(lrA: number, lrB: number): string {
  const aOver = lrA > 100;
  const bOver = lrB > 100;
  if (aOver && bOver) {
    return `At this setting, both insurers' claims exceed their premiums: A pays €${(lrA - 100).toFixed(2)} more and B pays €${(lrB - 100).toFixed(2)} more per €100 collected.`;
  }
  if (aOver) {
    return `At this setting, Insurer A's (GLM) claims exceed its premiums by €${(lrA - 100).toFixed(2)} per €100 collected; Insurer B (LightGBM) keeps €${(100 - lrB).toFixed(2)} before expenses.`;
  }
  if (bOver) {
    return `At this setting, Insurer B's (LightGBM) claims exceed its premiums by €${(lrB - 100).toFixed(2)} per €100 collected; Insurer A (GLM) keeps €${(100 - lrA).toFixed(2)} before expenses.`;
  }
  return `At this setting, neither insurer's claims exceed its premiums; A keeps €${(100 - lrA).toFixed(2)} and B keeps €${(100 - lrB).toFixed(2)} per €100 collected before expenses.`;
}

// >>> Thick horizontal comparison bar ("Claims paid for every €100 collected")
function LossRatioBar({
  label,
  value,
  fillColor,
}: {
  label: string;
  value: number;
  fillColor: string;
}) {
  const capped = Math.min(value, 100);
  const excess = Math.max(0, value - 100);
  const gap = Math.max(0, 100 - value);

  const linePct = (100 / BAR_SCALE_MAX) * 100;
  const baseWidthPct = (capped / BAR_SCALE_MAX) * 100;
  const excessWidthPct = (excess / BAR_SCALE_MAX) * 100;
  const gapWidthPct = (gap / BAR_SCALE_MAX) * 100;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium" style={{ color: fillColor }}>
          {label}
        </span>
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="font-mono-tabular text-lg font-medium text-[var(--text)]">
            €{value.toFixed(2)}
          </span>
          <span className="text-xs text-[#C3CEDB]">
            per €100 premium ({value.toFixed(1)}%)
          </span>
          {value > 100 ? (
            <span className="text-xs text-[#FF9A91]">
              €{excess.toFixed(2)} more than it collected
            </span>
          ) : (
            <span className="text-xs text-[#C3CEDB]">
              €{gap.toFixed(2)} left before expenses
            </span>
          )}
        </div>
      </div>

      <div className="relative h-9 w-full rounded-[4px] bg-white/[0.05] overflow-hidden">
        {/* Base portion up to €100 collected */}
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-300 ease-out"
          style={{ width: `${baseWidthPct}%`, backgroundColor: fillColor }}
        />

        {/* Portion past €100 highlighted in loss tone */}
        {excess > 0 && (
          <div
            className="absolute inset-y-0 transition-[width] duration-300 ease-out"
            style={{
              left: `${linePct}%`,
              width: `${excessWidthPct}%`,
              backgroundColor: "#E5675C",
            }}
          />
        )}

        {/* Gap left before €100 when under breakeven */}
        {gap > 0 && (
          <div
            className="absolute inset-y-1 border border-dashed border-white/[0.28] rounded-[2px] transition-[left,width] duration-300 ease-out pointer-events-none"
            style={{ left: `${baseWidthPct}%`, width: `${gapWidthPct}%` }}
          />
        )}

        {/* Clear €100 collected vertical reference line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#F4F1EA]/90 z-10"
          style={{ left: `${linePct}%` }}
        />
      </div>
    </div>
  );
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

  const lrA = activeSlice ? activeSlice.insurer_a.loss_ratio * 100 : null;
  const lrB = activeSlice ? activeSlice.insurer_b.loss_ratio * 100 : null;

  // Second graphic (existing line chart upgraded with matching labels, value on every point, click-to-select)
  const svgW = 952;
  const svgH = 264;
  const padL = 110;
  const padR = 114;
  const padT = 32;
  const padB = 42;
  const yMin = 84;
  const yMax = 124;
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
  const line100Pct = (100 / BAR_SCALE_MAX) * 100;

  return (
    <GlassCard
      tone={tab === "motor" ? "ocean" : "moss"}
      intensity="workspace"
      className="w-full min-w-0 rounded-[24px]"
    >
      {/* Header switcher — never shows both systems together */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.10] bg-black/25 px-4 sm:px-6 py-3 backdrop-blur-sm">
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
              className="flex flex-col gap-6 min-w-0"
            >
              {/* Primary control + title row */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-lg font-medium text-[var(--text)]">
                      Claims paid per €100 of premium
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
                  <span className="text-sm text-[#C3CEDB]">
                    How much do drivers care about price?
                  </span>
                  <div
                    role="group"
                    aria-label="How much do drivers care about price?"
                    className="flex flex-wrap items-stretch gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] p-1"
                  >
                    {BETA_ITEMS.map((b) => {
                      const isSel = beta === b.key;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => setBeta(b.key)}
                          aria-pressed={isSel}
                          className={`relative rounded-[6px] px-3 py-1.5 text-center transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${
                            isSel
                              ? "text-[var(--bg)]"
                              : "text-[var(--text-2)] hover:text-[var(--text)]"
                          }`}
                        >
                          {isSel && (
                            <motion.span
                              layoutId="hero-beta-pill"
                              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute inset-0 rounded-[6px] bg-[var(--text)]"
                            />
                          )}
                          <span className="relative z-10 text-xs font-medium whitespace-nowrap">
                            {b.label}
                          </span>
                          {b.sub && (
                            <span
                              className={`relative z-10 text-xs font-mono-tabular whitespace-nowrap ${
                                isSel ? "text-[var(--bg)]/75" : "text-[var(--text-muted)]"
                              }`}
                            >
                              {b.sub}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Main graphic: two thick horizontal bars (0..€128 scale, clear €100 line) */}
              <GlassCard
                tone="slate"
                intensity="workspace"
                innerClassName="p-4 sm:p-5 flex flex-col gap-3"
              >
                <div className="relative h-4 text-xs font-mono-tabular text-[#C3CEDB]">
                  <span className="absolute left-0">€0</span>
                  <span
                    className="absolute -translate-x-1/2 whitespace-nowrap text-[var(--text)]"
                    style={{ left: `${line100Pct}%` }}
                  >
                    €100 premium
                  </span>
                </div>

                {lrA !== null && lrB !== null ? (
                  <div className="flex flex-col gap-4">
                    <LossRatioBar label="Insurer A (GLM)" value={lrA} fillColor="#BCD4F5" />
                    <LossRatioBar label="Insurer B (LightGBM)" value={lrB} fillColor="#E79E05" />
                  </div>
                ) : (
                  <div className="h-[132px] flex items-center justify-center text-xs text-[var(--text-2)]">
                    Loading results...
                  </div>
                )}

                {lrA !== null && lrB !== null && (
                  <p className="pt-2 border-t border-white/[0.12] text-sm text-[var(--text)] leading-relaxed">
                    {buildBarSummary(lrA, lrB)}
                  </p>
                )}
              </GlassCard>

              {/* Three stats, each with one plain line saying what it means */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0 items-stretch">
                <GlassCard
                  tone="slate"
                  intensity="feature"
                  innerClassName="p-4 flex flex-col justify-between gap-2"
                >
                  <div className="text-xs text-[#D5DCE8]">GLM&apos;s loss ratio is higher by</div>
                  <div className="text-2xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                    {activeSlice ? (
                      <AnimatedNumber
                        value={activeSlice.lr_a_minus_lr_b}
                        format={(n) => formatSignedPp(n, 2)}
                      />
                    ) : (
                      "—"
                    )}
                  </div>
                  <p className="text-xs text-[#E4E0D8]/80 leading-relaxed">
                    Percentage-point gap between A&apos;s and B&apos;s claims per €100 collected.
                  </p>
                </GlassCard>

                <GlassCard
                  tone="copper"
                  intensity="feature"
                  innerClassName="p-4 flex flex-col justify-between gap-2"
                >
                  <div className="text-xs text-[#F7D6B5]">LightGBM&apos;s share of customers</div>
                  <div className="text-2xl font-normal text-[var(--text)] font-mono-tabular whitespace-nowrap">
                    {activeSlice ? (
                      <AnimatedNumber
                        value={activeSlice.insurer_b.exposure_share}
                        format={(n) => formatPct(n, 1)}
                      />
                    ) : (
                      "—"
                    )}
                  </div>
                  <p className="text-xs text-[#E4E0D8]/80 leading-relaxed">
                    Share of total policy-years Insurer B wins from simulated driver choices.
                  </p>
                </GlassCard>

                <GlassCard
                  tone="amber"
                  intensity="feature"
                  innerClassName="p-4 flex flex-col justify-between gap-2"
                >
                  <div className="text-xs text-[#FFF1CC]">Simulated profit</div>
                  <div className="grid grid-cols-2 gap-3">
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
                      <div className="text-xs text-[#FFF1CC]">B: LightGBM</div>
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
                  <p className="text-xs text-[#E4E0D8]/85 leading-relaxed">
                    Each insurer&apos;s expected written premiums minus real capped claims on won
                    policies, before expenses.
                  </p>
                </GlassCard>
              </div>

              {/* Second graphic: line chart across all 5 price-sensitivity settings */}
              <GlassCard
                tone="ocean"
                intensity="workspace"
                innerClassName="p-4 sm:p-5 flex flex-col gap-2"
              >
                <h4 className="text-sm font-medium text-[var(--text)]">
                  How this changes as drivers care more about price
                </h4>
                <p className="text-xs text-[var(--text-2)]">
                  Click any point to switch the bars above.
                </p>

                {regimes ? (
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      className="w-full min-w-[600px] h-auto"
                      role="img"
                      aria-label="Claims per €100 of premium for Insurer A GLM and Insurer B LightGBM across all five price-sensitivity settings"
                    >
                      {/* Y-axis label */}
                      <text
                        x={16}
                        y={padT + (svgH - padT - padB) / 2}
                        transform={`rotate(-90 16 ${padT + (svgH - padT - padB) / 2})`}
                        textAnchor="middle"
                        fill="#A9A69F"
                        fontSize="12"
                        fontFamily="Plus Jakarta Sans"
                      >
                        Claims per €100 premium
                      </text>

                      {/* Y ticks */}
                      {[90, 100, 110, 120].map((t) => (
                        <g key={t}>
                          <line
                            x1={padL}
                            y1={sy(t)}
                            x2={svgW - padR}
                            y2={sy(t)}
                            stroke={t === 100 ? "rgba(244,241,234,0.45)" : "rgba(255,255,255,0.08)"}
                            strokeDasharray={t === 100 ? "5 4" : undefined}
                          />
                          <text
                            x={padL - 10}
                            y={sy(t) + 4}
                            textAnchor="end"
                            fill="#A9A69F"
                            fontSize="12"
                            fontFamily="IBM Plex Mono"
                          >
                            €{t}
                          </text>
                        </g>
                      ))}

                      {/* Labelled €100 line */}
                      <text
                        x={svgW - padR - 6}
                        y={sy(100) + 15}
                        textAnchor="end"
                        fill="#D0DAE5"
                        fontSize="12"
                        fontFamily="Plus Jakarta Sans"
                      >
                        €100 break-even
                      </text>

                      {/* Active vertical highlight */}
                      <line
                        x1={sx(activeIdx)}
                        y1={padT}
                        x2={sx(activeIdx)}
                        y2={svgH - padB}
                        stroke="rgba(231,158,5,0.45)"
                        strokeDasharray="3 3"
                      />

                      <path
                        d={linePath(ptsA)}
                        fill="none"
                        stroke="#BCD4F5"
                        strokeWidth="2.2"
                        strokeDasharray="5 4"
                      />
                      <path d={linePath(ptsB)} fill="none" stroke="#E79E05" strokeWidth="2.6" />

                      {/* Clickable points with exact value printed on every point */}
                      {BETA_ITEMS.map((b, i) => {
                        const va = ptsA[i]!;
                        const vb = ptsB[i]!;
                        const x = sx(i);
                        const ya = sy(va);
                        const yb = sy(vb);
                        const isSel = i === activeIdx;
                        const selectItem = () => setBeta(b.key);
                        return (
                          <g
                            key={b.key}
                            role="button"
                            tabIndex={0}
                            aria-label={`Select ${b.label}: GLM €${va.toFixed(2)}, LightGBM €${vb.toFixed(2)}`}
                            onClick={selectItem}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                selectItem();
                              }
                            }}
                            className="cursor-pointer focus:outline-none"
                          >
                            {/* Wide invisible hit column */}
                            <rect
                              x={x - 56}
                              y={padT - 8}
                              width={112}
                              height={svgH - padT - padB + 40}
                              fill="transparent"
                            />

                            {/* Insurer A marker + value above */}
                            {isSel && (
                              <circle
                                cx={x}
                                cy={ya}
                                r={9}
                                fill="none"
                                stroke="#BCD4F5"
                                strokeOpacity="0.45"
                                strokeWidth="1.5"
                              />
                            )}
                            <circle cx={x} cy={ya} r={isSel ? 5 : 3.5} fill="#BCD4F5" />
                            <text
                              x={x}
                              y={ya - 11}
                              textAnchor="middle"
                              fill={isSel ? "#FFFFFF" : "#BCD4F5"}
                              fontSize="12"
                              fontFamily="IBM Plex Mono"
                              fontWeight={isSel ? "500" : "400"}
                            >
                              €{va.toFixed(2)}
                            </text>

                            {/* Insurer B marker + value below */}
                            {isSel && (
                              <circle
                                cx={x}
                                cy={yb}
                                r={9}
                                fill="none"
                                stroke="#E79E05"
                                strokeOpacity="0.5"
                                strokeWidth="1.5"
                              />
                            )}
                            <circle cx={x} cy={yb} r={isSel ? 5.5 : 3.5} fill="#E79E05" />
                            <text
                              x={x}
                              y={yb + 20}
                              textAnchor="middle"
                              fill={isSel ? "#FFF1CC" : "#E79E05"}
                              fontSize="12"
                              fontFamily="IBM Plex Mono"
                              fontWeight={isSel ? "500" : "400"}
                            >
                              €{vb.toFixed(2)}
                            </text>

                            {/* Matching X axis label */}
                            <text
                              x={x}
                              y={svgH - 12}
                              textAnchor="middle"
                              fill={isSel ? "#F4F1EA" : "#A9A69F"}
                              fontSize="12"
                              fontFamily="Plus Jakarta Sans"
                              fontWeight={isSel ? "600" : "400"}
                            >
                              {b.label}
                            </text>
                          </g>
                        );
                      })}

                      {/* Direct line-end names */}
                      <text
                        x={sx(lastIdx) + 12}
                        y={endY_A + 4}
                        fill="#BCD4F5"
                        fontSize="12"
                        fontFamily="Plus Jakarta Sans"
                        fontWeight="500"
                      >
                        A: GLM
                      </text>
                      <text
                        x={sx(lastIdx) + 12}
                        y={endY_B + 4}
                        fill="#E79E05"
                        fontSize="12"
                        fontFamily="Plus Jakarta Sans"
                        fontWeight="500"
                      >
                        B: LightGBM
                      </text>
                    </svg>
                  </div>
                ) : (
                  <div className="h-[220px] flex items-center justify-center text-xs text-[var(--text-2)]">
                    Loading results...
                  </div>
                )}
              </GlassCard>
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

              <GlassCard tone="olive" intensity="workspace" innerClassName="p-2 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--text-2)]">
                      <th className="px-3 py-2.5 text-left font-medium">Method</th>
                      <th className="px-3 py-2.5 text-left font-medium min-w-[140px]">Hit@1</th>
                      <th className="px-3 py-2.5 text-right font-medium">Hit@3</th>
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
                          <td className="px-3 py-2.5 text-right font-mono-tabular text-[var(--text)]">
                            {m ? formatPct(m.hit3, 1) : "—"}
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
              </GlassCard>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlassCard>
  );
}
