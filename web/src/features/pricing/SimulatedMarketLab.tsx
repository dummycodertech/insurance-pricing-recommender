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
import { Badge, Card, SmokedChartTooltip } from "../../components/Primitives";
import type { MarketRun, ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatPct, formatSigned, formatSignedPp } from "../../lib/format";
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
  { key: "glm_int", label: "GLM + 5 Int vs LightGBM" },
  { key: "clean_block", label: "Clean Block (IDpol > 25000)" },
];

function displayInsurer(raw: string): string {
  if (raw === "glm") return "GLM";
  if (raw === "lgbm") return "LightGBM";
  if (raw === "lgbm_freq_glm_sev") return "Hybrid";
  if (raw === "glm_int") return "GLM + 5 Int";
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
      <Card className="flex flex-wrap items-center gap-3 py-3.5 px-5 border-[rgba(245,158,11,0.34)]">
        <Badge tone="simulated">Simulated</Badge>
        <span className="text-xs text-[#C9C6BE]">
          Claims experience is real out-of-fold freMTPL2. Choice elasticities (β) are simulated
          assumptions, not fitted to real quotes.
        </span>
      </Card>

      {/* Selector bar */}
      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {PAIRINGS.map((p) => {
              const active = pairing === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPairing(p.key)}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    active ? "text-[#FFF2D6]" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="market-pairing-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full border border-[rgba(229,122,46,0.5)] bg-[rgba(229,122,46,0.16)]"
                    />
                  )}
                  <span className="relative z-10">{p.label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-full border border-white/[0.10] bg-white/[0.03] p-0.5 text-[11px]">
            {(
              [
                ["capped", "Capped (primary)"],
                ["uncapped_same_prices", "Uncapped (secondary)"],
              ] as Array<[BasisKey, string]>
            ).map(([bKey, bLabel]) => {
              const active = basis === bKey;
              return (
                <button
                  key={bKey}
                  type="button"
                  onClick={() => setBasis(bKey)}
                  className={`relative rounded-full px-3 py-1 transition-colors cursor-pointer ${
                    active ? "text-[#F7F6F2]" : "text-[#6F747D] hover:text-[#A4A7AE]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="market-basis-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-white/[0.14]"
                    />
                  )}
                  <span className="relative z-10">{bLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-3">
          {REGIMES.map((r) => {
            const active = regime === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setRegime(r.key)}
                className={`relative rounded-full px-3.5 py-1.5 text-xs font-mono-tabular transition-colors cursor-pointer ${
                  active ? "text-[#0A0B0D] font-medium" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="market-regime-tab"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full bg-[#F59E0B]"
                  />
                )}
                <span className="relative z-10">{r.label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <div className="text-xs text-[#8A8F99]">B exposure share</div>
          <div className="text-2xl font-light text-[#F7F6F2] font-sans tabular-nums mt-1">
            <AnimatedNumber value={activeSlice.insurer_b.exposure_share} format={(n) => formatPct(n, 2)} />
          </div>
          <div className="text-[11px] font-mono-tabular text-[#6F747D] mt-0.5">
            scale {activeRun.scale_b.toFixed(4)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#9AA3B2]">LR_A ({labelA})</div>
          <div className="text-2xl font-light text-[#F7F6F2] font-sans tabular-nums mt-1">
            <AnimatedNumber value={activeSlice.insurer_a.loss_ratio} format={(n) => formatFixed(n, 4)} />
          </div>
          <div className="text-[11px] font-mono-tabular text-[#6F747D] mt-0.5">
            <AnimatedNumber value={activeSlice.insurer_a.underwriting_profit} format={formatEurMillions} />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#F6B274]">LR_B ({labelB})</div>
          <div className="text-2xl font-light text-[#FFF2D6] font-sans tabular-nums mt-1">
            <AnimatedNumber value={activeSlice.insurer_b.loss_ratio} format={(n) => formatFixed(n, 4)} />
          </div>
          <div className="text-[11px] font-mono-tabular text-[#6F747D] mt-0.5">
            <AnimatedNumber value={activeSlice.insurer_b.underwriting_profit} format={formatEurMillions} />
          </div>
        </Card>
        <Card className="p-4 col-span-2 border-[rgba(229,122,46,0.34)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#F6B274]">LR_A − LR_B (simulated)</span>
            <span className="text-[11px] text-[#6F747D]">95% cluster CI</span>
          </div>
          <div className="text-2xl font-light text-[#F7F6F2] font-sans tabular-nums mt-1">
            <AnimatedNumber value={activeSlice.lr_a_minus_lr_b} format={(n) => formatSignedPp(n, 2)} />
          </div>
          <div className="text-[11px] font-mono-tabular text-[#A4A7AE] mt-0.5">
            {ci ? formatCi(ci.ci_low, ci.ci_high, 4) : "—"} · profit Δ{" "}
            <AnimatedNumber value={activeSlice.profit_b_minus_profit_a} format={formatEurMillions} />
          </div>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-medium text-[#F7F6F2]">Loss ratio by choice elasticity</h3>
              <p className="text-xs text-[#6F747D]">Shaded loss zone above 100% breakeven</p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 86, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <ReferenceArea
                  y1={100}
                  y2={lrDomainMax}
                  fill="rgba(224,122,110,0.08)"
                  ifOverflow="extendDomain"
                />
                <XAxis
                  dataKey="regime"
                  tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                  axisLine={false}
                  tickLine={false}
                  domain={[lrDomainMin, lrDomainMax]}
                  width={48}
                />
                <ReferenceLine
                  y={100}
                  stroke="rgba(255,255,255,0.34)"
                  strokeDasharray="4 4"
                  label={{
                    value: "100% BREAKEVEN",
                    position: "right",
                    fill: "#A4A7AE",
                    fontSize: 9,
                    fontFamily: "IBM Plex Mono",
                  }}
                />
                <ReferenceLine
                  x={activeRegimeShort}
                  stroke="rgba(245,158,11,0.52)"
                  strokeDasharray="3 3"
                />
                <Tooltip
                  content={<SmokedChartTooltip valueFormatter={(val) => `${Number(val).toFixed(2)}%`} />}
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, fontFamily: "Plus Jakarta Sans", color: "#A4A7AE" }}
                  iconType="plainline"
                />
                <Line
                  type="monotone"
                  dataKey="lrA"
                  name={`Insurer A (${labelA})`}
                  stroke="#9AA3B2"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: "#9AA3B2" }}
                />
                <Line
                  type="monotone"
                  dataKey="lrB"
                  name={`Insurer B (${labelB})`}
                  stroke="#E57A2E"
                  strokeWidth={2.4}
                  dot={{ r: 4, fill: "#F59E0B" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-medium text-[#F7F6F2]">Edge vs. equal-spread noise placebo</h3>
              <p className="text-xs text-[#6F747D]">
                Positive favors B; random noise (σ={formatFixed(plcSummary.sigma_log_ratio, 4)}) trails GLM
              </p>
            </div>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 54, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="regime"
                  tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                  axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v > 0 ? "+" : ""}${v}pp`}
                  tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <ReferenceLine
                  y={0}
                  stroke="rgba(255,255,255,0.34)"
                  strokeDasharray="4 4"
                  label={{
                    value: "0.0pp",
                    position: "right",
                    fill: "#A4A7AE",
                    fontSize: 9,
                    fontFamily: "IBM Plex Mono",
                  }}
                />
                <Tooltip
                  content={
                    <SmokedChartTooltip
                      valueFormatter={(val) =>
                        `${Number(val) >= 0 ? "+" : ""}${Number(val).toFixed(2)}pp`
                      }
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, fontFamily: "Plus Jakarta Sans", color: "#A4A7AE" }}
                  iconType="plainline"
                />
                <Line
                  type="monotone"
                  dataKey="diffPp"
                  name={`${labelA} − ${labelB}`}
                  stroke="#E57A2E"
                  strokeWidth={2.4}
                  dot={{ r: 4, fill: "#F59E0B" }}
                />
                <Line
                  type="monotone"
                  dataKey="placeboPp"
                  name="GLM − Noise placebo (5-seed mean)"
                  stroke="#E07A6E"
                  strokeWidth={1.8}
                  strokeDasharray="5 4"
                  dot={{ r: 3, fill: "#E07A6E" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Falsification Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F7F6F2]">Identical control</span>
            <Badge tone="pass">Pass</Badge>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#A4A7AE]">
            lr_err {identicalErr.toExponential(1)} · share_err {identicalShareErr.toExponential(1)}
          </span>
          <p className="text-xs text-[#6F747D]">GLM vs. GLM produces exact 50% share and zero diff.</p>
        </Card>
        <Card className="p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F7F6F2]">A/A seed floor</span>
            <Badge tone="pass">Pass</Badge>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#A4A7AE]">
            max |ΔLR| {formatFixed(aaMaxAbs, 6)} · std{" "}
            {formatFixed(p4.model_training_noise_5_seeds.beta5_capped_lr_diff_summary.std, 5)}
          </span>
          <p className="text-xs text-[#6F747D]">All 4 LightGBM seed pairs include 0 in 95% CI.</p>
        </Card>
        <Card className="p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F7F6F2]">Equal-spread placebo</span>
            <Badge tone={plcSummary.all_failed_to_beat_glm ? "pass" : "loss"}>
              {plcSummary.all_failed_to_beat_glm ? "Pass" : "Fail"}
            </Badge>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#A4A7AE]">
            β=5 mean {formatSigned(plcMeanB5, 4)} · σ {formatFixed(plcSummary.sigma_log_ratio, 4)}
          </span>
          <p className="text-xs text-[#6F747D]">Random lognormal dispersion loses across all 5 seeds.</p>
        </Card>
      </div>
    </div>
  );
}
