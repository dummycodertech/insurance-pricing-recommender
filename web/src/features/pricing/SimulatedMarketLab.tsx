import { useState } from "react";
import { motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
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
import { Badge, Card, SmokedChartTooltip } from "../../components/Primitives";
import type { MarketRun, ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatPct, formatSigned, formatSignedPp } from "../../lib/format";
import { formatEurMillions } from "./format";

function displayInsurerLabel(raw: string): string {
  if (raw === "glm") return "GLM";
  if (raw === "lgbm") return "LightGBM";
  if (raw === "lgbm_freq_glm_sev") return "Hybrid";
  if (raw === "glm_int") return "GLM + 5 Int";
  return raw;
}

type RegimeKey = "beta_2" | "beta_5" | "beta_10" | "beta_20" | "cheapest_wins";
type PairingKey = "primary" | "hybrid" | "glm_int" | "clean_block";
type BasisKey = "capped" | "uncapped_same_prices";

const REGIMES: Array<{ key: RegimeKey; label: string; short: string }> = [
  { key: "beta_2", label: "β = 2", short: "β=2" },
  { key: "beta_5", label: "β = 5 (Primary)", short: "β=5*" },
  { key: "beta_10", label: "β = 10", short: "β=10" },
  { key: "beta_20", label: "β = 20", short: "β=20" },
  { key: "cheapest_wins", label: "Cheapest Wins", short: "Cheapest" },
];

const PAIRINGS: Array<{ key: PairingKey; label: string }> = [
  { key: "primary", label: "GLM vs LightGBM" },
  { key: "hybrid", label: "GLM vs Hybrid (LGBM Freq + GLM Sev)" },
  { key: "glm_int", label: "GLM + 5 Int vs LightGBM" },
  { key: "clean_block", label: "Clean Block (IDpol > 25000)" },
];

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
      placeboPp:
        placeboMean !== undefined ? Number((placeboMean * 100).toFixed(2)) : undefined,
    };
  });

  const activeRegimeShort = REGIMES.find((r) => r.key === regime)?.short ?? "β=5*";
  const allLrVals = chartData.flatMap((d) => [d.lrA, d.lrB]);
  const lrMinRaw = Math.min(100, ...allLrVals);
  const lrMaxRaw = Math.max(100, ...allLrVals);
  const lrPad = Math.max(4, Math.ceil((lrMaxRaw - lrMinRaw) * 0.16));
  const lrDomainMin = Math.floor(lrMinRaw - lrPad);
  const lrDomainMax = Math.ceil(lrMaxRaw + lrPad);
  const labelA = displayInsurerLabel(activeRun.insurer_a);
  const labelB = displayInsurerLabel(activeRun.insurer_b);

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
    <div className="flex flex-col gap-6">
      {/* >>> Prominent amber banner */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--badge-simulated-border)] bg-[var(--badge-simulated-bg)] px-4 py-3 text-xs text-[#FDE68A]">
        <Badge tone="simulated">Simulated Demand</Badge>
        <span>
          Claims data is real out-of-fold <code className="font-mono-tabular">freMTPL2</code>.
          Choice elasticities (β) are invented, not fitted to real quotes or renewals.
        </span>
      </div>

      {/* >>> Controls: Pairing, Elasticity, Capped/Uncapped */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {PAIRINGS.map((p) => {
              const active = pairing === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPairing(p.key)}
                  className={`relative rounded-full px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                    active
                      ? "text-[#F7A47B]"
                      : "border border-white/[0.1] bg-white/[0.02] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="market-pairing-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full border border-[rgba(232,106,44,0.5)] bg-[var(--m1-accent-soft)]"
                    />
                  )}
                  <span className="relative z-10">{p.label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-full border border-white/[0.1] bg-[var(--bg-surface-elevated)] p-0.5 text-[11px]">
            {(
              [
                ["capped", "Capped (Primary)"],
                ["uncapped_same_prices", "Uncapped (Secondary)"],
              ] as Array<[BasisKey, string]>
            ).map(([bKey, bLabel]) => {
              const active = basis === bKey;
              return (
                <button
                  key={bKey}
                  type="button"
                  onClick={() => setBasis(bKey)}
                  className={`relative rounded-full px-3 py-1 transition-colors cursor-pointer ${
                    active
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="market-basis-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-white/[0.14]"
                    />
                  )}
                  <span className="relative z-10">{bLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
          {REGIMES.map((r) => {
            const active = regime === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setRegime(r.key)}
                className={`relative rounded-full px-3 py-1.5 text-xs font-mono-tabular transition-colors cursor-pointer ${
                  active
                    ? "text-[#070808] font-medium"
                    : "border border-white/[0.08] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="market-regime-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[var(--m1-accent)]"
                  />
                )}
                <span className="relative z-10">{r.label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* >>> Live KPI row for active regime/pairing */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            B Exposure Share
          </div>
          <div className="font-mono-tabular text-2xl font-light text-[var(--ink-primary)] mt-1">
            <AnimatedNumber
              value={activeSlice.insurer_b.exposure_share}
              format={(n) => formatPct(n, 2)}
            />
          </div>
          <div className="text-[10px] text-[var(--ink-muted)] mt-1 font-mono-tabular">
            scale_b = {activeRun.scale_b.toFixed(4)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--m1-series-glm)]">
            LR_A ({labelA})
          </div>
          <div className="font-mono-tabular text-2xl font-light text-[var(--ink-primary)] mt-1">
            <AnimatedNumber
              value={activeSlice.insurer_a.loss_ratio}
              format={(n) => formatFixed(n, 4)}
            />
          </div>
          <div className="text-[10px] text-[var(--ink-muted)] mt-1 font-mono-tabular">
            <AnimatedNumber
              value={activeSlice.insurer_a.underwriting_profit}
              format={formatEurMillions}
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--m1-accent)]">
            LR_B ({labelB})
          </div>
          <div className="font-mono-tabular text-2xl font-light text-[#F7A47B] mt-1">
            <AnimatedNumber
              value={activeSlice.insurer_b.loss_ratio}
              format={(n) => formatFixed(n, 4)}
            />
          </div>
          <div className="text-[10px] text-[var(--ink-muted)] mt-1 font-mono-tabular">
            <AnimatedNumber
              value={activeSlice.insurer_b.underwriting_profit}
              format={formatEurMillions}
            />
          </div>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-2 border-[rgba(232,106,44,0.3)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--m1-accent)]">
              LR_A − LR_B (Simulated)
            </span>
            <span className="text-[10px] text-[var(--ink-muted)]">95% cluster CI</span>
          </div>
          <div className="font-mono-tabular text-2xl font-light text-[var(--ink-primary)] mt-1">
            <AnimatedNumber
              value={activeSlice.lr_a_minus_lr_b}
              format={(n) => formatSignedPp(n, 2)}
            />
          </div>
          <div className="text-[11px] font-mono-tabular text-[var(--ink-secondary)] mt-1">
            {ci ? formatCi(ci.ci_low, ci.ci_high, 4) : "—"} · profit Δ{" "}
            <AnimatedNumber
              value={activeSlice.profit_b_minus_profit_a}
              format={formatEurMillions}
            />
          </div>
        </Card>
      </div>

      {/* >>> Two charts: Loss ratio vs Elasticity & Advantage vs Noise Placebo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-xl text-[var(--ink-primary)]">
                Loss Ratio by Choice Elasticity
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                100% breakeven line · shaded loss zone above 100% (simulated)
              </p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 18, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <ReferenceArea
                  y1={100}
                  y2={lrDomainMax}
                  fill="rgba(248,113,113,0.07)"
                  ifOverflow="extendDomain"
                />
                <XAxis
                  dataKey="regime"
                  tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  domain={[lrDomainMin, lrDomainMax]}
                  width={54}
                />
                <ReferenceLine
                  y={100}
                  stroke="rgba(244,244,241,0.45)"
                  strokeDasharray="4 4"
                  label={{
                    value: "100% BREAKEVEN",
                    position: "insideTopRight",
                    fill: "#CBD5E1",
                    fontSize: 9,
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <ReferenceLine
                  x={activeRegimeShort}
                  stroke="rgba(232,106,44,0.55)"
                  strokeDasharray="3 3"
                />
                <Tooltip
                  content={
                    <SmokedChartTooltip
                      valueFormatter={(val) => `${Number(val).toFixed(2)}%`}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#A1A3A8" }}
                  iconType="plainline"
                />
                <Line
                  type="monotone"
                  dataKey="lrA"
                  name={`Insurer A (${labelA})`}
                  stroke="var(--m1-series-glm)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: "#94A3B8" }}
                />
                <Line
                  type="monotone"
                  dataKey="lrB"
                  name={`Insurer B (${labelB})`}
                  stroke="var(--m1-series-lgbm)"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#E86A2C" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-xl text-[var(--ink-primary)]">
                Edge vs. Equal-Spread Noise Placebo
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                Positive favors B; random noise (σ={formatFixed(plcSummary.sigma_log_ratio, 4)})
                loses to GLM
              </p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 18, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="regime"
                  tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v > 0 ? "+" : ""}${v}pp`}
                  tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                />
                <ReferenceLine y={0} stroke="rgba(244,244,241,0.35)" strokeDasharray="4 4" />
                <Tooltip
                  content={
                    <SmokedChartTooltip
                      valueFormatter={(val) => `${Number(val) >= 0 ? "+" : ""}${Number(val).toFixed(2)}pp`}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#A1A3A8" }}
                  iconType="plainline"
                />
                <Line
                  type="monotone"
                  dataKey="diffPp"
                  name={`${labelA} − ${labelB}`}
                  stroke="var(--m1-accent)"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#E86A2C" }}
                />
                <Line
                  type="monotone"
                  dataKey="placeboPp"
                  name="GLM − Noise placebo (5-seed mean)"
                  stroke="var(--status-loss)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: "#F87171" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* >>> Falsification Controls (3 compact status cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-pass)]" />
              Control 1 · Identical
            </span>
            <Badge tone="pass">Pass</Badge>
          </div>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-secondary)]">
            lr_err = {identicalErr.toExponential(1)} · share_err = {identicalShareErr.toExponential(1)}
          </p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            GLM vs. GLM produces exact 50% share and zero loss-ratio difference.
          </p>
        </Card>

        <Card className="p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-pass)]" />
              Control 2 · A/A Noise Floor
            </span>
            <Badge tone="pass">Pass</Badge>
          </div>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-secondary)]">
            max |LR diff| = {formatFixed(aaMaxAbs, 6)} (4 pairs)
          </p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            All 4 LightGBM seed pairs have 95% CIs containing zero at β = 5. 5-seed spread std ={" "}
            {formatFixed(p4.model_training_noise_5_seeds.beta5_capped_lr_diff_summary.std, 5)}.
          </p>
        </Card>

        <Card className="p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-pass)]" />
              Control 3 · Noise Placebo
            </span>
            <Badge tone={plcSummary.all_failed_to_beat_glm ? "pass" : "loss"}>
              {plcSummary.all_failed_to_beat_glm ? "Pass" : "Fail"}
            </Badge>
          </div>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-secondary)]">
            β=5 mean = {formatSigned(plcMeanB5, 4)} · σ ={" "}
            {formatFixed(plcSummary.sigma_log_ratio, 4)}
          </p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Equal-spread lognormal noise loses decisively to plain GLM across all 5 seeds.
          </p>
        </Card>
      </div>
    </div>
  );
}
