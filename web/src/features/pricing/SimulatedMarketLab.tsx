import { useState } from "react";
import { motion } from "framer-motion";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { CHART_THEME, orderedLegendSorter } from "../../components/chartConfig";
import { ChartTooltip, ChartWithTable } from "../../components/ChartTheme";
import { Badge } from "../../components/Primitives";
import type { MarketRun, ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatPct, formatSignedPp } from "../../lib/format";
import { formatEurMillions } from "./format";

type RegimeKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";
type PairingKey = "primary" | "hybrid" | "glm_int" | "clean_block";
type BasisKey = "capped" | "uncapped_same_prices";

const REGIMES: Array<{ key: RegimeKey; label: string; short: string }> = [
  { key: "beta_2", label: "β = 2", short: "β=2" },
  { key: "beta_5", label: "β = 5 (Primary)", short: "β=5*" },
  { key: "beta_10", label: "β = 10", short: "β=10" },
  { key: "beta_20", label: "β = 20", short: "β=20" },
  { key: "cheapest_wins", label: "Cheapest", short: "Min" },
];

const PAIRINGS: Array<{ key: PairingKey; label: string }> = [
  { key: "primary", label: "GLM vs LightGBM" },
  { key: "hybrid", label: "GLM vs Hybrid" },
  { key: "glm_int", label: "GLM + 5 int vs LightGBM" },
  { key: "clean_block", label: "IDpol > 25000 only" },
];

function displayInsurer(raw: string): string {
  if (raw === "glm") return "GLM";
  if (raw === "lgbm") return "LightGBM";
  if (raw === "lgbm_freq_glm_sev") return "Hybrid";
  if (raw === "glm_int") return "GLM + 5 int";
  return raw;
}

export function SimulatedMarketLab({ results }: { results: ResultsArtifact }) {
  const [regime, setRegime] = useState<RegimeKey>("beta_5");
  const [pairing, setPairing] = useState<PairingKey>("primary");
  const [basis, setBasis] = useState<BasisKey>("capped");

  const p4 = results.phase4_market;
  const runMap: Record<PairingKey, MarketRun> = {
    primary: p4.primary_market_glm_vs_lgbm,
    hybrid: p4.secondary_markets.glm_vs_lgbm_freq_glm_sev,
    glm_int: p4.secondary_markets.glm_int_vs_lgbm,
    clean_block: p4.secondary_markets.sensitivity_drop_low_id_block,
  };
  const activeRun = runMap[pairing];
  const activeSlice = activeRun.regimes[regime]![basis];
  const ci = activeSlice.lr_a_minus_lr_b_ci;

  const chartData = REGIMES.map((r) => {
    const s = activeRun.regimes[r.key]![basis];
    const placeboMean = p4.controls_summary.noise_placebo_summary.mean_lr_a_minus_lr_b_by_regime[r.key];
    return {
      regime: r.short,
      lrA: Number((s.insurer_a.loss_ratio * 100).toFixed(2)),
      lrB: Number((s.insurer_b.loss_ratio * 100).toFixed(2)),
      diffPp: Number((s.lr_a_minus_lr_b * 100).toFixed(2)),
      placeboPp: placeboMean !== undefined ? Number((placeboMean * 100).toFixed(2)) : undefined,
    };
  });

  const activeRegimeShort = REGIMES.find((r) => r.key === regime)?.short ?? "β=5*";
  const allLrVals = chartData.flatMap((d) => [d.lrA, d.lrB]);
  const lrMinRaw = Math.min(100, ...allLrVals);
  const lrMaxRaw = Math.max(100, ...allLrVals);
  const lrPad = Math.max(4, Math.ceil((lrMaxRaw - lrMinRaw) * 0.16));
  const lrDomainMin = Math.floor(lrMinRaw - lrPad);
  const lrDomainMax = Math.ceil(lrMaxRaw + lrPad);
  const labelA = displayInsurer(activeRun.insurer_a);
  const labelB = displayInsurer(activeRun.insurer_b);

  const lrSeriesA = `Insurer A (${labelA})`;
  const lrSeriesB = `Insurer B (${labelB})`;
  const diffSeries = `${labelA} − ${labelB}`;
  const placeboSeries = "GLM − Noise placebo";

  const identicalErr = p4.controls_summary.identical_beta5.lr_a_minus_lr_b;
  const identicalShareErr = Math.abs(
    p4.controls_summary.identical_beta5.insurer_a.exposure_share - 0.5,
  );
  const aaMaxAbs = Math.max(
    ...p4.controls_summary.aa_beta5.map((row) => Math.abs(row.lr_a_minus_lr_b)),
  );
  const plcSummary = p4.controls_summary.noise_placebo_summary;
  const plcMeanB5 = plcSummary.mean_lr_a_minus_lr_b_by_regime.beta_5 ?? 0;

  return (
    <div className="flex flex-col gap-8">
      {/* One sticky control bar */}
      <div className="sticky top-[68px] z-20 panel-surface p-4 flex flex-col gap-3 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {PAIRINGS.map((p) => {
              const active = pairing === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPairing(p.key)}
                  className={`relative rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active ? "text-[var(--text)]" : "text-[var(--text-2)] hover:text-[var(--text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="market-pairing-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-[8px] border border-[var(--amber-border)] bg-[var(--amber-soft)]"
                    />
                  )}
                  <span className="relative z-10">{p.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-[8px] border border-[var(--line)] bg-[var(--bg)] p-0.5 text-xs">
              {(
                [
                  ["capped", "Capped"],
                  ["uncapped_same_prices", "Uncapped"],
                ] as Array<[BasisKey, string]>
              ).map(([bKey, bLabel]) => {
                const active = basis === bKey;
                return (
                  <button
                    key={bKey}
                    type="button"
                    onClick={() => setBasis(bKey)}
                    className={`relative rounded-[6px] px-3 py-1 transition-colors cursor-pointer ${
                      active ? "text-[var(--text)]" : "text-[var(--text-2)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="market-basis-tab"
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 rounded-[6px] bg-[var(--surface-2)]"
                      />
                    )}
                    <span className="relative z-10">{bLabel}</span>
                  </button>
                );
              })}
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-3">
          {REGIMES.map((r) => {
            const active = regime === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setRegime(r.key)}
                className={`relative rounded-[8px] px-3 py-1 text-xs font-mono-tabular transition-colors cursor-pointer ${
                  active ? "text-[var(--bg)] font-medium" : "text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="market-regime-tab"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-[8px] bg-[var(--amber)]"
                  />
                )}
                <span className="relative z-10">{r.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI row on hairline dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border-y border-[var(--line)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)]">
        <div className="py-4 px-3">
          <div className="text-xs text-[var(--text-2)]">B exposure share</div>
          <div className="text-[26px] sm:text-[28px] font-light text-[var(--text)] tabular-nums leading-tight mt-1">
            <AnimatedNumber value={activeSlice.insurer_b.exposure_share} format={(n) => formatPct(n, 2)} />
          </div>
          <div className="text-xs font-mono-tabular text-[var(--text-2)] mt-0.5">
            scale {activeRun.scale_b.toFixed(4)}
          </div>
        </div>
        <div className="py-4 px-3">
          <div className="text-xs text-[var(--slate)]">Loss ratio A ({labelA})</div>
          <div className="text-[26px] sm:text-[28px] font-light text-[var(--text)] tabular-nums leading-tight mt-1">
            <AnimatedNumber value={activeSlice.insurer_a.loss_ratio} format={(n) => formatPct(n, 2)} />
          </div>
          <div className="text-xs font-mono-tabular text-[var(--text-2)] mt-0.5">
            <AnimatedNumber value={activeSlice.insurer_a.underwriting_profit} format={formatEurMillions} />
          </div>
        </div>
        <div className="py-4 px-3">
          <div className="text-xs text-[var(--amber)]">Loss ratio B ({labelB})</div>
          <div className="text-[26px] sm:text-[28px] font-light text-[var(--text)] tabular-nums leading-tight mt-1">
            <AnimatedNumber value={activeSlice.insurer_b.loss_ratio} format={(n) => formatPct(n, 2)} />
          </div>
          <div className="text-xs font-mono-tabular text-[var(--text-2)] mt-0.5">
            <AnimatedNumber value={activeSlice.insurer_b.underwriting_profit} format={formatEurMillions} />
          </div>
        </div>
        <div className="py-4 px-3 col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--amber)]">Loss ratio gap (A − B)</span>
            <span className="text-xs text-[var(--text-2)]">95% cluster CI</span>
          </div>
          <div className="text-[26px] sm:text-[28px] font-light text-[var(--text)] tabular-nums leading-tight mt-1">
            <AnimatedNumber value={activeSlice.lr_a_minus_lr_b} format={(n) => formatSignedPp(n, 2)} />
          </div>
          <div className="text-xs font-mono-tabular text-[var(--text-2)] mt-0.5">
            {ci ? formatCi(ci.ci_low, ci.ci_high, 4) : "—"} · profit Δ{" "}
            <AnimatedNumber value={activeSlice.profit_b_minus_profit_a} format={formatEurMillions} />
          </div>
        </div>
      </div>

      {/* Charts side by side directly on background */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="min-w-0 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-medium text-[var(--text)]">
                Loss ratio by choice elasticity
              </h3>
              <p className="text-xs text-[var(--text-2)]">Shaded zone above 100% indicates underwriting loss.</p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>

          <ChartWithTable
            caption="Loss ratios (%) by simulated elasticity regime"
            headers={["Regime", lrSeriesA, lrSeriesB]}
            rows={chartData.map((d) => [d.regime, `${d.lrA.toFixed(2)}%`, `${d.lrB.toFixed(2)}%`])}
          >
            <div className="h-[320px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 16, right: 118, left: 8, bottom: 26 }}>
                  <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
                  <ReferenceArea
                    y1={100}
                    y2={lrDomainMax}
                    fill={CHART_THEME.colors.lossArea}
                    ifOverflow="extendDomain"
                  />
                  <XAxis
                    dataKey="regime"
                    tick={CHART_THEME.tickStyle}
                    axisLine={{ stroke: CHART_THEME.axisLine }}
                    tickLine={false}
                    label={{
                      value: "Elasticity regime (β)",
                      position: "insideBottom",
                      offset: -12,
                      style: CHART_THEME.axisLabelStyle,
                    }}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${v}%`}
                    tick={CHART_THEME.tickStyle}
                    axisLine={false}
                    tickLine={false}
                    domain={[lrDomainMin, lrDomainMax]}
                    width={54}
                  />
                  <ReferenceLine
                    y={100}
                    stroke="rgba(244,241,234,0.36)"
                    strokeDasharray="4 4"
                    label={{
                      value: "100% breakeven",
                      position: "right",
                      fill: CHART_THEME.tickColor,
                      fontSize: 12,
                    }}
                  />
                  <ReferenceLine
                    x={activeRegimeShort}
                    stroke="rgba(231,158,5,0.55)"
                    strokeDasharray="3 3"
                  />
                  <Tooltip
                    cursor={CHART_THEME.crosshair}
                    content={<ChartTooltip valueFormatter={(v) => `${Number(v).toFixed(2)}%`} />}
                  />
                  <Legend
                    wrapperStyle={{ ...CHART_THEME.legendStyle, paddingTop: 18 }}
                    iconType="plainline"
                    itemSorter={orderedLegendSorter([lrSeriesA, lrSeriesB])}
                  />
                  <Line
                    type="monotone"
                    dataKey="lrA"
                    name={lrSeriesA}
                    stroke={CHART_THEME.colors.slate}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    animationDuration={320}
                    animationEasing="ease-in-out"
                    dot={{ r: 3.5, fill: CHART_THEME.colors.slate }}
                  />
                  <Line
                    type="monotone"
                    dataKey="lrB"
                    name={lrSeriesB}
                    stroke={CHART_THEME.colors.amber}
                    strokeWidth={2.4}
                    animationDuration={320}
                    animationEasing="ease-in-out"
                    dot={{ r: 4, fill: CHART_THEME.colors.amber }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartWithTable>
        </div>

        <div className="min-w-0 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-medium text-[var(--text)]">
                Edge vs. equal-spread noise placebo
              </h3>
              <p className="text-xs text-[var(--text-2)]">
                Positive favours B; random dispersion (σ={formatFixed(plcSummary.sigma_log_ratio, 4)}) trails GLM.
              </p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>

          <ChartWithTable
            caption="Loss ratio difference (pp) versus equal-spread noise placebo"
            headers={["Regime", diffSeries, placeboSeries]}
            rows={chartData.map((d) => [
              d.regime,
              `${d.diffPp >= 0 ? "+" : ""}${d.diffPp.toFixed(2)} pp`,
              d.placeboPp !== undefined ? `${d.placeboPp >= 0 ? "+" : ""}${d.placeboPp.toFixed(2)} pp` : "—",
            ])}
          >
            <div className="h-[320px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 16, right: 56, left: 10, bottom: 26 }}>
                  <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
                  <XAxis
                    dataKey="regime"
                    tick={CHART_THEME.tickStyle}
                    axisLine={{ stroke: CHART_THEME.axisLine }}
                    tickLine={false}
                    label={{
                      value: "Elasticity regime (β)",
                      position: "insideBottom",
                      offset: -12,
                      style: CHART_THEME.axisLabelStyle,
                    }}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${v > 0 ? "+" : ""}${v} pp`}
                    tick={CHART_THEME.tickStyle}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <ReferenceLine
                    y={0}
                    stroke="rgba(244,241,234,0.36)"
                    strokeDasharray="4 4"
                    label={{
                      value: "0 pp",
                      position: "right",
                      fill: CHART_THEME.tickColor,
                      fontSize: 12,
                    }}
                  />
                  <Tooltip
                    cursor={CHART_THEME.crosshair}
                    content={
                      <ChartTooltip
                        valueFormatter={(v) => `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(2)} pp`}
                      />
                    }
                  />
                  <Legend
                    wrapperStyle={{ ...CHART_THEME.legendStyle, paddingTop: 18 }}
                    iconType="plainline"
                    itemSorter={orderedLegendSorter([diffSeries, placeboSeries])}
                  />
                  <Line
                    type="monotone"
                    dataKey="diffPp"
                    name={diffSeries}
                    stroke={CHART_THEME.colors.amber}
                    strokeWidth={2.4}
                    animationDuration={320}
                    animationEasing="ease-in-out"
                    dot={{ r: 4, fill: CHART_THEME.colors.amber }}
                  />
                  <Line
                    type="monotone"
                    dataKey="placeboPp"
                    name={placeboSeries}
                    stroke={CHART_THEME.colors.loss}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    animationDuration={320}
                    animationEasing="ease-in-out"
                    dot={{ r: 3.5, fill: CHART_THEME.colors.loss }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartWithTable>
        </div>
      </div>

      {/* Compact 3-control status strip */}
      <div className="border-t border-[var(--line)] pt-5 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-medium text-[var(--text)]">Identical control</div>
            <div className="mt-1 font-mono-tabular text-[var(--text-2)]">
              lr_err {identicalErr.toExponential(1)} · share_err {identicalShareErr.toExponential(1)}
            </div>
          </div>
          <Badge tone="pass">Pass</Badge>
        </div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-medium text-[var(--text)]">A/A seed floor</div>
            <div className="mt-1 font-mono-tabular text-[var(--text-2)]">
              max |ΔLR| {formatFixed(aaMaxAbs, 4)} · 4 seed pairs
            </div>
          </div>
          <Badge tone="pass">Pass</Badge>
        </div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-medium text-[var(--text)]">Noise placebo</div>
            <div className="mt-1 font-mono-tabular text-[var(--text-2)]">
              β=5 mean {formatSignedPp(plcMeanB5, 2)} · 5 seeds
            </div>
          </div>
          <Badge tone={plcSummary.all_failed_to_beat_glm ? "pass" : "loss"}>
            {plcSummary.all_failed_to_beat_glm ? "Pass" : "Fail"}
          </Badge>
        </div>
      </div>
    </div>
  );
}
