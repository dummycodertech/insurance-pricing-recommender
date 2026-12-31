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
import { CHART_THEME, orderedLegendSorter } from "../../components/chartConfig";
import { ChartTooltip, ChartWithTable } from "../../components/ChartTheme";
import { DoubleLiftChart } from "../../components/charts/DoubleLiftChart";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCiRaw, formatFixed, formatInt, formatPct, formatSigned } from "../../lib/format";

type CalDim = "driv_age" | "area" | "exposure_band";

const CAL_ORDER = ["GLM", "GLM + 5 int", "LightGBM"] as const;

export function DiagnosticsPanel({ results }: { results: ResultsArtifact }) {
  const [calDim, setCalDim] = useState<CalDim>("driv_age");
  const [showGlmInt, setShowGlmInt] = useState(true);

  const p2 = results.phase2_models.primary_evaluation;
  const relGain = results.phase2_models.relative_gain_ci;
  const freqGini = results.phase2_models.scorecard_diagnostics?.frequency_gini;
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

  const pairwisePairs = [
    { key: "glm_minus_constant", label: "GLM − Constant" },
    { key: "lgbm_freq_glm_sev_minus_constant", label: "Hybrid − Constant" },
    { key: "lgbm_freq_glm_sev_minus_glm", label: "Hybrid − GLM" },
    { key: "lgbm_minus_constant", label: "LightGBM − Constant" },
    { key: "lgbm_minus_glm", label: "LightGBM − GLM" },
    { key: "lgbm_minus_lgbm_freq_glm_sev", label: "LightGBM − Hybrid" },
  ] as const;

  return (
    <div className="flex flex-col gap-10">
      {/* Out-of-fold benchmark table directly on background with hairline rules */}
      <section className="flex flex-col gap-4">
        <div className="border-b border-[var(--line)] pb-3">
          <h3 className="text-base font-medium text-[var(--text)]">Out-of-fold model benchmark</h3>
          <p className="text-xs text-[var(--text-2)] mt-1">
            <span className="font-mono-tabular">{formatInt(p2.n_scored_policies)}</span> scored
            policies · <span className="font-mono-tabular">{formatInt(p2.n_scored_groups)}</span>{" "}
            unique groups · 5-fold group CV
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--text-2)]">
                <th className="py-2.5 text-left font-medium">Model</th>
                <th className="py-2.5 text-right font-medium">Poisson dev.</th>
                <th className="py-2.5 text-right font-medium">D² (dev. expl.)</th>
                <th className="py-2.5 text-right font-medium">Gamma dev. (cap)</th>
                <th className="py-2.5 text-right font-medium">Freq. Gini</th>
                <th className="py-2.5 text-right font-medium">Gini (cap)</th>
                <th className="py-2.5 text-right font-medium">Count P/A</th>
                <th className="py-2.5 text-right font-medium">Sev cap P/A</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {modelRows.map(({ key, label }) => {
                const m = p2.models[key];
                if (!m) return null;
                const d2Val =
                  relGain && relGain.dev_constant > 0
                    ? key === "constant"
                      ? 0
                      : key === "glm"
                        ? relGain.d2_glm
                        : relGain.d2_lgbm
                    : null;
                const fgVal = freqGini?.[key] ?? null;
                return (
                  <tr key={key} className="border-b border-[var(--line)] hover:bg-white/[0.02]">
                    <td className="py-3 font-sans text-[var(--text)] whitespace-nowrap">{label}</td>
                    <td className="py-3 text-right">{formatFixed(m.poisson_deviance, 6)}</td>
                    <td className="py-3 text-right">
                      {d2Val !== null ? formatPct(d2Val, 2) : "—"}
                    </td>
                    <td className="py-3 text-right">{formatFixed(m.gamma_deviance_capped, 6)}</td>
                    <td className="py-3 text-right">
                      {fgVal !== null ? formatFixed(fgVal, 4) : "—"}
                    </td>
                    <td className="py-3 text-right">{formatFixed(m.pure_premium_gini_capped, 4)}</td>
                    <td className="py-3 text-right">
                      {formatFixed(m.claim_count_p_over_a_freq_target, 5)}
                    </td>
                    <td className="py-3 text-right">{formatFixed(m.capped_sev_p_over_a, 5)}</td>
                  </tr>
                );
              })}
              <tr className="border-b border-[var(--line)] hover:bg-white/[0.02]">
                <td className="py-3 font-sans text-[var(--ember)] whitespace-nowrap">
                  GLM + 5 SHAP interactions
                </td>
                <td className="py-3 text-right text-[var(--ember)]">{formatFixed(gap.dev_glm_int, 6)}</td>
                <td className="py-3 text-right text-[var(--ember)]">
                  {relGain && relGain.dev_constant > 0
                    ? formatPct(1 - gap.dev_glm_int / relGain.dev_constant, 2)
                    : "—"}
                </td>
                <td className="py-3 text-right font-sans text-[var(--text-2)]">base GLM sev</td>
                <td className="py-3 text-right text-[var(--text-2)]">—</td>
                <td className="py-3 text-right text-[var(--ember)]">
                  {formatFixed(p3.pure_premium_gini_capped.point.glm_int ?? 0, 4)}
                </td>
                <td className="py-3 text-right text-[var(--ember)]">
                  {glmIntCountPa !== null ? formatFixed(glmIntCountPa, 5) : "—"}
                </td>
                <td className="py-3 text-right font-sans text-[var(--text-2)]">base GLM</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto border-t border-[var(--line)] pt-3">
          <div className="text-xs font-medium text-[var(--text-2)] mb-2">
            Pairwise cluster-bootstrap differences (95% CI, 1,000 resamples)
          </div>
          <table className="w-full text-xs font-mono-tabular">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--text-2)] font-sans">
                <th className="py-1.5 text-left font-medium">Comparison</th>
                <th className="py-1.5 text-right font-medium">Δ Poisson dev.</th>
                <th className="py-1.5 text-right font-medium">Δ Gamma dev. (cap)</th>
                <th className="py-1.5 text-right font-medium">Δ Capped Gini</th>
              </tr>
            </thead>
            <tbody>
              {pairwisePairs.map(({ key, label }) => {
                const pair = p2.pairwise_cluster_bootstrap_cis[key];
                if (!pair) return null;
                return (
                  <tr key={key} className="border-b border-[var(--line)] last:border-b-0">
                    <td className="py-2 font-sans text-[var(--text)] whitespace-nowrap">{label}</td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap text-[var(--text-2)]">
                      {pair.poisson_deviance
                        ? `${formatSigned(pair.poisson_deviance.diff_b_minus_a, 6)} ${formatCiRaw(pair.poisson_deviance.ci_low, pair.poisson_deviance.ci_high, 6)}`
                        : "—"}
                    </td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap text-[var(--text-2)]">
                      {pair.gamma_deviance_capped
                        ? `${formatSigned(pair.gamma_deviance_capped.diff_b_minus_a, 6)} ${formatCiRaw(pair.gamma_deviance_capped.ci_low, pair.gamma_deviance_capped.ci_high, 6)}`
                        : "—"}
                    </td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap text-[var(--text-2)]">
                      {pair.pure_premium_gini_capped
                        ? `${formatSigned(pair.pure_premium_gini_capped.diff_b_minus_a, 4)} ${formatCiRaw(pair.pure_premium_gini_capped.ci_low, pair.pure_premium_gini_capped.ci_high, 4)}`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {relGain && (
          <p className="text-xs text-[var(--text-2)] leading-relaxed pt-2">
            LightGBM Poisson deviance gain over GLM:{" "}
            <span className="font-mono-tabular text-[var(--amber)]">
              {formatFixed(relGain.relative_gain_pct.point, 2)}%
            </span>{" "}
            <span className="font-mono-tabular text-[var(--text)]">
              ({formatFixed(relGain.relative_gain_pct.ci_low, 2)}% to{" "}
              {formatFixed(relGain.relative_gain_pct.ci_high, 2)}%)
            </span>
            , paired cluster bootstrap ({formatInt(relGain.n_boot)} resamples across{" "}
            {formatInt(relGain.n_clusters)} groups).
          </p>
        )}
      </section>

      {/* Shared Double-Lift chart */}
      <section className="flex flex-col gap-4 border-t border-[var(--line)] pt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-medium text-[var(--text)]">
              Double-lift by LightGBM / GLM ratio decile
            </h3>
            <p className="text-xs text-[var(--text-2)]">
              Exposure-weighted OOF deciles comparing observed capped pure premium against predictions.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={showGlmInt}
              onChange={(e) => setShowGlmInt(e.target.checked)}
              className="accent-[var(--ember)]"
            />
            Show GLM + 5 int
          </label>
        </div>
        <DoubleLiftChart data={p3.double_lift_deciles} variant="full" showGlmInt={showGlmInt} />
      </section>

      {/* SHAP interactions + gap closed */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 border-t border-[var(--line)] pt-8">
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div>
            <h3 className="text-base font-medium text-[var(--text)]">
              Top 10 discovery SHAP interactions
            </h3>
            <p className="text-xs text-[var(--text-2)]">
              5,000-row discovery sample; amber highlights the 5 pairs frozen before refitting.
            </p>
          </div>
          <ChartWithTable
            caption="Top 10 pairwise SHAP interaction strengths on the 5,000-row discovery sample"
            headers={["Feature pair", "Mean |SHAP interaction|", "Frozen for GLM refit"]}
            rows={p3.shap_top10.map((row) => {
              const key = [row.feature_a, row.feature_b].sort().join("::");
              return [
                `${row.feature_a} × ${row.feature_b}`,
                formatFixed(row.mean_abs_interaction, 6),
                frozenSet.has(key) ? "Yes" : "No",
              ];
            })}
          >
            <div className="flex flex-col gap-3">
              {p3.shap_top10.map((row) => {
                const key = [row.feature_a, row.feature_b].sort().join("::");
                const isFrozen = frozenSet.has(key);
                const pct = maxShap > 0 ? (row.mean_abs_interaction / maxShap) * 100 : 0;
                return (
                  <div
                    key={key}
                    title={`${row.feature_a} × ${row.feature_b}: ${formatFixed(row.mean_abs_interaction, 6)}${isFrozen ? " (frozen)" : ""}`}
                    className="flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className={isFrozen ? "text-[var(--text)]" : "text-[var(--text-2)]"}>
                        {row.feature_a} × {row.feature_b}
                      </span>
                      <span className="font-mono-tabular text-[var(--text-2)]">
                        {formatFixed(row.mean_abs_interaction, 6)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isFrozen ? "var(--amber)" : "var(--slate)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </ChartWithTable>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between gap-5 lg:border-l lg:border-[var(--line)] lg:pl-8">
          <div>
            <span className="text-xs text-[var(--text-2)]">Poisson deviance gap closed</span>
            <div className="text-5xl font-light text-[var(--text)] tabular-nums mt-2">
              {formatPct(gap.gap_closed.point, 2)}
            </div>
            <div className="font-mono-tabular text-xs text-[var(--text-2)] mt-1.5">
              95% cluster CI {formatCiRaw(gap.gap_closed.ci_low, gap.gap_closed.ci_high, 4)}
            </div>
          </div>

          <dl className="border-t border-[var(--line)] pt-4 grid grid-cols-2 gap-y-2 text-xs font-mono-tabular">
            <dt className="font-sans text-[var(--text-2)]">GLM deviance</dt>
            <dd className="text-right text-[var(--text)]">{formatFixed(gap.dev_glm, 6)}</dd>
            <dt className="font-sans text-[var(--text-2)]">GLM + 5 int</dt>
            <dd className="text-right text-[var(--ember)]">{formatFixed(gap.dev_glm_int, 6)}</dd>
            <dt className="font-sans text-[var(--text-2)]">LightGBM deviance</dt>
            <dd className="text-right text-[var(--amber)]">{formatFixed(gap.dev_lgbm, 6)}</dd>
          </dl>

          <p className="text-xs text-[var(--text-2)] leading-relaxed">
            Adding the 5 Bonus-Malus pairwise interactions recovers{" "}
            <span className="font-mono-tabular text-[var(--text)]">
              {formatPct(gap.gap_closed.point, 1)}
            </span>{" "}
            ({formatFixed(gap.gap_closed.ci_low * 100, 1)}% to{" "}
            {formatFixed(gap.gap_closed.ci_high * 100, 1)}%) of LightGBM&apos;s Poisson deviance
            reduction over the base GLM.
          </p>
        </div>
      </section>

      {/* Calibration chart */}
      <section className="flex flex-col gap-4 border-t border-[var(--line)] pt-8 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-medium text-[var(--text)]">
              Out-of-fold frequency calibration
            </h3>
            <p className="text-xs text-[var(--text-2)]">Predicted / actual claim count (1.00 = calibrated).</p>
          </div>
          <div className="inline-flex rounded-[8px] border border-[var(--line)] bg-[var(--surface-1)] p-0.5 text-xs">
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
                  className={`relative rounded-[6px] px-3 py-1 transition-colors cursor-pointer ${
                    active ? "text-[var(--text)]" : "text-[var(--text-2)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="diag-cal-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-[6px] bg-[var(--surface-2)]"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <ChartWithTable
          caption={`Out-of-fold frequency calibration by ${calDim}`}
          headers={["Band", "GLM", "GLM + 5 int", "LightGBM"]}
          rows={calData.map((d) => [
            d.band,
            d.glm !== null ? d.glm.toFixed(4) : "—",
            d.glmInt !== null ? d.glmInt.toFixed(4) : "—",
            d.lgbm !== null ? d.lgbm.toFixed(4) : "—",
          ])}
        >
          <div className="h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={calData} margin={{ top: 16, right: 112, left: 6, bottom: 18 }}>
                <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
                <XAxis
                  dataKey="band"
                  tick={CHART_THEME.tickStyle}
                  axisLine={{ stroke: CHART_THEME.axisLine }}
                  tickLine={false}
                />
                <YAxis
                  tick={CHART_THEME.tickStyle}
                  axisLine={false}
                  tickLine={false}
                  domain={calDomain}
                  width={68}
                  label={{
                    value: "Pred / Act",
                    angle: -90,
                    position: "insideLeft",
                    offset: 6,
                    style: CHART_THEME.axisLabelStyle,
                  }}
                />
                <ReferenceLine
                  y={1}
                  stroke="rgba(244,241,234,0.36)"
                  strokeDasharray="4 4"
                  label={{
                    value: "1.00 calibrated",
                    position: "right",
                    fill: CHART_THEME.tickColor,
                    fontSize: 12,
                  }}
                />
                <Tooltip
                  cursor={CHART_THEME.crosshair}
                  content={<ChartTooltip valueFormatter={(v) => Number(v).toFixed(4)} />}
                />
                <Legend
                  wrapperStyle={{ ...CHART_THEME.legendStyle, paddingTop: 14 }}
                  iconType="plainline"
                  itemSorter={orderedLegendSorter(CAL_ORDER)}
                />
                <Line
                  type="monotone"
                  dataKey="glm"
                  name="GLM"
                  stroke={CHART_THEME.colors.slate}
                  strokeWidth={1.8}
                  strokeDasharray="5 4"
                  dot={{ r: 3, fill: CHART_THEME.colors.slate }}
                />
                <Line
                  type="monotone"
                  dataKey="glmInt"
                  name="GLM + 5 int"
                  stroke={CHART_THEME.colors.ember}
                  strokeWidth={1.8}
                  strokeDasharray="6 4"
                  dot={{ r: 3, fill: CHART_THEME.colors.ember }}
                />
                <Line
                  type="monotone"
                  dataKey="lgbm"
                  name="LightGBM"
                  stroke={CHART_THEME.colors.amber}
                  strokeWidth={2.2}
                  dot={{ r: 3.5, fill: CHART_THEME.colors.amber }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartWithTable>

        {calDim === "exposure_band" && (
          <p className="text-xs text-[var(--text-2)] leading-relaxed">
            Short-exposure policies carry higher observed frequency per unit exposure than full-year
            policies (P/A &lt; 1 on (0, 0.25]). Exposure remains strictly a weight and multiplier.
          </p>
        )}
      </section>
    </div>
  );
}
