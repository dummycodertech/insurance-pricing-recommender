import { useState } from "react";
import { motion } from "framer-motion";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, SmokedChartTooltip } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCiRaw, formatFixed, formatInt, formatPct, formatSigned } from "../../lib/format";

type CalDim = "driv_age" | "area" | "exposure_band";

export function DiagnosticsPanel({ results }: { results: ResultsArtifact }) {
  const [calDim, setCalDim] = useState<CalDim>("driv_age");
  const [showGlmInt, setShowGlmInt] = useState(true);

  const p2 = results.phase2_models.primary_evaluation;
  const p3 = results.phase3_interactions;
  const gap = p3.gap_closed_poisson_deviance;

  const modelRows = [
    { key: "constant", label: "Constant baseline" },
    { key: "glm", label: "Unpenalised GLM" },
    { key: "lgbm_freq_glm_sev", label: "Hybrid (LGBM freq × GLM sev)" },
    { key: "lgbm", label: "LightGBM (Poisson + Gamma)" },
  ];

  const frozenSet = new Set(
    p3.frozen_interaction_pairs.map((pair) => [...pair].sort().join("::")),
  );
  const maxShap = Math.max(...p3.shap_top10.map((r) => r.mean_abs_interaction));

  const calBands = p3.calibration.glm?.[calDim] ?? [];
  const calData = calBands.map((row, idx) => ({
    band: row.band,
    glm: row.freq_p_over_a,
    glmInt: p3.calibration.glm_int?.[calDim]?.[idx]?.freq_p_over_a ?? null,
    lgbm: p3.calibration.lgbm?.[calDim]?.[idx]?.freq_p_over_a ?? null,
  }));

  const glmIntAgeRows = p3.calibration.glm_int?.driv_age ?? [];
  const glmIntPredSum = glmIntAgeRows.reduce((s, r) => s + r.pred_claim_count, 0);
  const glmIntActSum = glmIntAgeRows.reduce((s, r) => s + r.actual_claim_count_freq_target, 0);
  const glmIntCountPa = glmIntActSum > 0 ? glmIntPredSum / glmIntActSum : null;

  const calVals = calData
    .flatMap((d) => [d.glm, d.glmInt, d.lgbm])
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const calMin = Math.min(1.0, ...calVals);
  const calMax = Math.max(1.0, ...calVals);
  const calPad = Math.max(0.03, (calMax - calMin) * 0.22);
  const calDomain: [number, number] = [
    Number((calMin - calPad).toFixed(3)),
    Number((calMax + calPad).toFixed(3)),
  ];

  const lgbmVsGlm = p2.pairwise_cluster_bootstrap_cis.lgbm_minus_glm;
  const glmVsConst = p2.pairwise_cluster_bootstrap_cis.glm_minus_constant;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-sm font-medium text-[#F7F6F2]">Out-of-fold model benchmark</h3>
            <p className="text-xs text-[#6F747D] mt-0.5">
              <span className="font-mono-tabular">{formatInt(p2.n_scored_policies)}</span> scored
              policies · <span className="font-mono-tabular">{formatInt(p2.n_scored_groups)}</span>{" "}
              unique groups · 5-fold group CV
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] text-[#6F747D]">
                <th className="py-2 text-left font-medium">Model</th>
                <th className="py-2 text-right font-medium">Poisson dev.</th>
                <th className="py-2 text-right font-medium">Gamma dev. (cap)</th>
                <th className="py-2 text-right font-medium">Gini (cap)</th>
                <th className="py-2 text-right font-medium">Count P/A</th>
                <th className="py-2 text-right font-medium">Sev cap P/A</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {modelRows.map(({ key, label }) => {
                const m = p2.models[key];
                if (!m) return null;
                return (
                  <tr key={key} className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                    <td className="py-2.5 font-sans text-[#F7F6F2]">{label}</td>
                    <td className="py-2.5 text-right">{formatFixed(m.poisson_deviance, 6)}</td>
                    <td className="py-2.5 text-right">{formatFixed(m.gamma_deviance_capped, 6)}</td>
                    <td className="py-2.5 text-right">{formatFixed(m.pure_premium_gini_capped, 4)}</td>
                    <td className="py-2.5 text-right">
                      {formatFixed(m.claim_count_p_over_a_freq_target, 5)}
                    </td>
                    <td className="py-2.5 text-right">{formatFixed(m.capped_sev_p_over_a, 5)}</td>
                  </tr>
                );
              })}
              <tr className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                <td className="py-2.5 font-sans text-[#F3C27A]">GLM + 5 SHAP interactions</td>
                <td className="py-2.5 text-right text-[#F3C27A]">{formatFixed(gap.dev_glm_int, 6)}</td>
                <td className="py-2.5 text-right font-sans text-[#6F747D]">base GLM sev</td>
                <td className="py-2.5 text-right text-[#F3C27A]">
                  {formatFixed(p3.pure_premium_gini_capped.point.glm_int ?? 0, 4)}
                </td>
                <td className="py-2.5 text-right text-[#F3C27A]">
                  {glmIntCountPa !== null ? formatFixed(glmIntCountPa, 5) : "—"}
                </td>
                <td className="py-2.5 text-right text-[#6F747D]">—</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[11px] font-mono-tabular text-[#A4A7AE]">
          <span>
            LGBM − GLM Poisson:{" "}
            {lgbmVsGlm?.poisson_deviance
              ? `${formatSigned(lgbmVsGlm.poisson_deviance.diff_b_minus_a, 6)} ${formatCiRaw(lgbmVsGlm.poisson_deviance.ci_low, lgbmVsGlm.poisson_deviance.ci_high, 6)}`
              : "—"}
          </span>
          <span>
            LGBM − GLM Gamma:{" "}
            {lgbmVsGlm?.gamma_deviance_capped
              ? `${formatSigned(lgbmVsGlm.gamma_deviance_capped.diff_b_minus_a, 6)} ${formatCiRaw(lgbmVsGlm.gamma_deviance_capped.ci_low, lgbmVsGlm.gamma_deviance_capped.ci_high, 6)}`
              : "—"}
          </span>
          <span>
            GLM − Constant Gamma:{" "}
            {glmVsConst?.gamma_deviance_capped
              ? `${formatSigned(glmVsConst.gamma_deviance_capped.diff_b_minus_a, 6)} ${formatCiRaw(glmVsConst.gamma_deviance_capped.ci_low, glmVsConst.gamma_deviance_capped.ci_high, 6)}`
              : "—"}
          </span>
        </div>
      </Card>

      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-medium text-[#F7F6F2]">
              Double-lift by LightGBM / GLM ratio decile
            </h3>
            <p className="text-xs text-[#6F747D]">
              Exposure-weighted OOF deciles comparing actual capped pure premium vs. predictions
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#A4A7AE] cursor-pointer">
            <input
              type="checkbox"
              checked={showGlmInt}
              onChange={(e) => setShowGlmInt(e.target.checked)}
              className="accent-[#F3C27A]"
            />
            Show GLM + 5 int
          </label>
        </div>

        <div className="h-[300px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={p3.double_lift_deciles} margin={{ top: 12, right: 18, left: 4, bottom: 8 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="decile"
                tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 260]}
                tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip
                content={
                  <SmokedChartTooltip labelPrefix="Decile " valueFormatter={(v) => Number(v).toFixed(2)} />
                }
              />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "Plus Jakarta Sans", color: "#A4A7AE" }}
                iconType="plainline"
              />
              <Line
                type="monotone"
                dataKey="mean_actual_capped_pp"
                name="Actual (capped PP)"
                stroke="#F7F6F2"
                strokeWidth={2.2}
                dot={{ r: 3, fill: "#F7F6F2" }}
              />
              <Line
                type="monotone"
                dataKey="mean_pred_glm_pp"
                name="GLM"
                stroke="#9AA3B2"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                dot={{ r: 2.5, fill: "#9AA3B2" }}
              />
              {showGlmInt && (
                <Line
                  type="monotone"
                  dataKey="mean_pred_glm_int_pp"
                  name="GLM + 5 int"
                  stroke="#F3C27A"
                  strokeWidth={1.8}
                  strokeDasharray="6 4"
                  dot={{ r: 2.5, fill: "#F3C27A" }}
                />
              )}
              <Line
                type="monotone"
                dataKey="mean_pred_lgbm_pp"
                name="LightGBM"
                stroke="#E57A2E"
                strokeWidth={2.3}
                dot={{ r: 3.5, fill: "#F59E0B" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <div className="mb-4 border-b border-white/[0.08] pb-3">
            <h3 className="text-sm font-medium text-[#F7F6F2]">Top 10 discovery SHAP interactions</h3>
            <p className="text-xs text-[#6F747D]">
              5,000-row discovery sample (one-hot LightGBM probe); amber = top 5 frozen per D-018
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            {p3.shap_top10.map((row) => {
              const key = [row.feature_a, row.feature_b].sort().join("::");
              const isFrozen = frozenSet.has(key);
              const pct = maxShap > 0 ? (row.mean_abs_interaction / maxShap) * 100 : 0;
              return (
                <div key={key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={isFrozen ? "text-[#F7F6F2]" : "text-[#8A8F99]"}>
                      {row.feature_a} × {row.feature_b}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#A4A7AE]">
                      {formatFixed(row.mean_abs_interaction, 6)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isFrozen ? "#E57A2E" : "rgba(154,163,178,0.40)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="lg:col-span-5 flex flex-col justify-between gap-5 border-[rgba(243,194,122,0.3)]">
          <div>
            <span className="text-xs text-[#A4A7AE]">Poisson deviance gap closed</span>
            <div className="text-5xl font-extralight text-[#FFF2D6] font-sans tabular-nums mt-3">
              {formatPct(gap.gap_closed.point, 2)}
            </div>
            <div className="font-mono-tabular text-xs text-[#A4A7AE] mt-1.5">
              95% cluster CI {formatCiRaw(gap.gap_closed.ci_low, gap.gap_closed.ci_high, 4)}
            </div>
          </div>

          <dl className="border-t border-white/[0.08] pt-4 grid grid-cols-2 gap-y-2 text-xs font-mono-tabular">
            <dt className="font-sans text-[#A4A7AE]">dev_GLM</dt>
            <dd className="text-right text-[#F7F6F2]">{formatFixed(gap.dev_glm, 6)}</dd>
            <dt className="font-sans text-[#A4A7AE]">dev_GLM_int</dt>
            <dd className="text-right text-[#F3C27A]">{formatFixed(gap.dev_glm_int, 6)}</dd>
            <dt className="font-sans text-[#A4A7AE]">dev_LGBM</dt>
            <dd className="text-right text-[#E57A2E]">{formatFixed(gap.dev_lgbm, 6)}</dd>
          </dl>

          <p className="text-xs text-[#6F747D] leading-relaxed">
            Adding the 5 frozen BonusMalus pairwise interactions recovers roughly one fifth of
            LightGBM&apos;s Poisson deviance reduction over the base GLM.
          </p>
        </Card>
      </div>

      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-medium text-[#F7F6F2]">Out-of-fold frequency calibration</h3>
            <p className="text-xs text-[#6F747D]">Predicted / actual claim count</p>
          </div>
          <div className="inline-flex rounded-full border border-white/[0.10] bg-white/[0.03] p-0.5 text-[11px]">
            {(
              [
                ["driv_age", "DrivAge"],
                ["area", "Area"],
                ["exposure_band", "Exposure Band"],
              ] as Array<[CalDim, string]>
            ).map(([key, label]) => {
              const active = calDim === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCalDim(key)}
                  className={`relative rounded-full px-3 py-1 transition-colors cursor-pointer ${
                    active ? "text-[#F7F6F2]" : "text-[#6F747D] hover:text-[#A4A7AE]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="diag-cal-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-white/[0.14]"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-[270px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={calData} margin={{ top: 14, right: 92, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="band"
                tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#8A8F99", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                axisLine={false}
                tickLine={false}
                domain={calDomain}
                width={48}
              />
              <ReferenceLine
                y={1}
                stroke="rgba(255,255,255,0.34)"
                strokeDasharray="4 4"
                label={{
                  value: "1.00 CALIBRATED",
                  position: "right",
                  fill: "#A4A7AE",
                  fontSize: 9,
                  fontFamily: "IBM Plex Mono",
                }}
              />
              <Tooltip content={<SmokedChartTooltip valueFormatter={(v) => Number(v).toFixed(4)} />} />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "Plus Jakarta Sans", color: "#A4A7AE" }}
                iconType="plainline"
              />
              <Line
                type="monotone"
                dataKey="glm"
                name="GLM"
                stroke="#9AA3B2"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                dot={{ r: 2.5, fill: "#9AA3B2" }}
              />
              <Line
                type="monotone"
                dataKey="glmInt"
                name="GLM + 5 int"
                stroke="#F3C27A"
                strokeWidth={1.8}
                strokeDasharray="6 4"
                dot={{ r: 2.5, fill: "#F3C27A" }}
              />
              <Line
                type="monotone"
                dataKey="lgbm"
                name="LightGBM"
                stroke="#E57A2E"
                strokeWidth={2.3}
                dot={{ r: 3.5, fill: "#F59E0B" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {calDim === "exposure_band" && (
          <p className="mt-3 text-xs text-[#A4A7AE] leading-relaxed">
            Short-exposure policies show higher observed frequency per unit exposure than full-year
            policies (P/A &lt; 1 on (0, 0.25]). Exposure remains strictly a weight and multiplier.
          </p>
        )}
      </Card>
    </div>
  );
}
