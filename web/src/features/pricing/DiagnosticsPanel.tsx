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
import { Badge, Card, SmokedChartTooltip } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCiRaw, formatFixed, formatPct, formatSigned } from "../../lib/format";

type CalDim = "driv_age" | "area" | "exposure_band";

export function DiagnosticsPanel({ results }: { results: ResultsArtifact }) {
  const [calDim, setCalDim] = useState<CalDim>("driv_age");
  const [showGlmInt, setShowGlmInt] = useState(true);

  const p2 = results.phase2_models.primary_evaluation;
  const p3 = results.phase3_interactions;
  const gap = p3.gap_closed_poisson_deviance;

  const modelRows = [
    { key: "constant", label: "Constant Baseline" },
    { key: "glm", label: "Unpenalised GLM" },
    { key: "lgbm_freq_glm_sev", label: "Hybrid (LGBM Freq x GLM Sev)" },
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
      {/* >>> Model Benchmark Table */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-2xl text-[var(--ink-primary)]">
              Out-of-Fold Model Benchmark
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {p2.n_scored_policies.toLocaleString("en-US")} scored policies ·{" "}
              {p2.n_scored_groups.toLocaleString("en-US")} unique groups ·{" "}
              {p2.n_scored_claim_policies.toLocaleString("en-US")} claim policies
            </p>
          </div>
          <Badge tone="neutral">5-Fold Group CV</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th className="py-2.5 text-left font-medium">Model</th>
                <th className="py-2.5 text-right font-medium">Poisson Dev.</th>
                <th className="py-2.5 text-right font-medium">Gamma Dev. (cap)</th>
                <th className="py-2.5 text-right font-medium">Gini (cap)</th>
                <th className="py-2.5 text-right font-medium">Count P/A</th>
                <th className="py-2.5 text-right font-medium">Sev Cap P/A</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {modelRows.map(({ key, label }) => {
                const m = p2.models[key];
                if (!m) return null;
                return (
                  <tr
                    key={key}
                    className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 font-sans text-[var(--ink-primary)]">{label}</td>
                    <td className="py-3 text-right">{formatFixed(m.poisson_deviance, 6)}</td>
                    <td className="py-3 text-right">{formatFixed(m.gamma_deviance_capped, 6)}</td>
                    <td className="py-3 text-right">{formatFixed(m.pure_premium_gini_capped, 4)}</td>
                    <td className="py-3 text-right">
                      {formatFixed(m.claim_count_p_over_a_freq_target, 5)}
                    </td>
                    <td className="py-3 text-right">{formatFixed(m.capped_sev_p_over_a, 5)}</td>
                  </tr>
                );
              })}
              {/* GLM + 5 SHAP interactions row from Phase 3 */}
              <tr className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors">
                <td className="py-3 font-sans text-[#F5B971]">GLM + 5 SHAP Interactions</td>
                <td className="py-3 text-right text-[#F5B971]">
                  {formatFixed(gap.dev_glm_int, 6)}
                </td>
                <td className="py-3 text-right text-[var(--ink-muted)]">base GLM sev</td>
                <td className="py-3 text-right text-[#F5B971]">
                  {formatFixed(p3.pure_premium_gini_capped.point.glm_int ?? 0, 4)}
                </td>
                <td className="py-3 text-right text-[#F5B971]">
                  {glmIntCountPa !== null ? formatFixed(glmIntCountPa, 5) : "—"}
                </td>
                <td className="py-3 text-right text-[var(--ink-muted)]">—</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[11px] font-mono-tabular text-[var(--ink-secondary)]">
          <span>
            LGBM − GLM Poisson:{" "}
            {lgbmVsGlm?.poisson_deviance
              ? `${formatSigned(lgbmVsGlm.poisson_deviance.diff_b_minus_a, 6)} ${formatCiRaw(lgbmVsGlm.poisson_deviance.ci_low, lgbmVsGlm.poisson_deviance.ci_high, 6)}`
              : "—"}
          </span>
          <span>
            LGBM − GLM Gamma (weak signal):{" "}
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

      {/* >>> Double-Lift Decile Chart */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-2xl text-[var(--ink-primary)]">
              Double-Lift by LightGBM / GLM Ratio Decile
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Exposure-weighted OOF deciles showing where LightGBM corrects GLM mispricing
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={showGlmInt}
              onChange={(e) => setShowGlmInt(e.target.checked)}
              className="accent-[#F5B971]"
            />
            Show GLM + 5 int
          </label>
        </div>

        <div className="h-[300px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={p3.double_lift_deciles}
              margin={{ top: 12, right: 16, left: 4, bottom: 8 }}
            >
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="decile"
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 260]}
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip
                content={
                  <SmokedChartTooltip
                    labelPrefix="Decile "
                    valueFormatter={(v) => `${Number(v).toFixed(2)}`}
                  />
                }
              />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#A1A3A8" }}
                iconType="plainline"
              />
              <Line
                type="monotone"
                dataKey="mean_actual_capped_pp"
                name="Actual (capped PP)"
                stroke="#F4F4F1"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#F4F4F1" }}
              />
              <Line
                type="monotone"
                dataKey="mean_pred_glm_pp"
                name="GLM"
                stroke="var(--m1-series-glm)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: "#94A3B8" }}
              />
              {showGlmInt && (
                <Line
                  type="monotone"
                  dataKey="mean_pred_glm_int_pp"
                  name="GLM + 5 int"
                  stroke="var(--m1-series-int)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={{ r: 3, fill: "#F5B971" }}
                />
              )}
              <Line
                type="monotone"
                dataKey="mean_pred_lgbm_pp"
                name="LightGBM"
                stroke="var(--m1-series-lgbm)"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#E86A2C" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* >>> SHAP Interactions & Gap Closed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-2xl text-[var(--ink-primary)]">
                Top 10 Discovery SHAP Interactions
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                5,000-row discovery sample (one-hot LightGBM probe); ember = frozen top 5
              </p>
            </div>
            <Badge tone="ember">Frozen D-018</Badge>
          </div>

          <div className="flex flex-col gap-2.5">
            {p3.shap_top10.map((row) => {
              const key = [row.feature_a, row.feature_b].sort().join("::");
              const isFrozen = frozenSet.has(key);
              const pct = maxShap > 0 ? (row.mean_abs_interaction / maxShap) * 100 : 0;
              return (
                <div key={key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        isFrozen ? "text-[var(--ink-primary)]" : "text-[var(--ink-secondary)]"
                      }
                    >
                      {row.feature_a} x {row.feature_b}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[var(--ink-secondary)]">
                      {formatFixed(row.mean_abs_interaction, 6)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isFrozen ? "var(--m1-accent)" : "rgba(148,163,184,0.45)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="lg:col-span-5 flex flex-col justify-between gap-5 border-[rgba(245,185,113,0.3)]">
          <div>
            <Badge tone="neutral">Poisson Deviance Gap Closed</Badge>
            <div className="font-mono-tabular text-5xl font-light text-[#F5B971] mt-4">
              {formatPct(gap.gap_closed.point, 2)}
            </div>
            <div className="font-mono-tabular text-xs text-[var(--ink-secondary)] mt-1">
              95% cluster CI: {formatCiRaw(gap.gap_closed.ci_low, gap.gap_closed.ci_high, 4)}
            </div>
          </div>

          <dl className="border-t border-[var(--border-subtle)] pt-4 grid grid-cols-2 gap-y-2 text-xs font-mono-tabular">
            <dt className="font-sans text-[var(--ink-secondary)]">dev_GLM</dt>
            <dd className="text-right">{formatFixed(gap.dev_glm, 6)}</dd>
            <dt className="font-sans text-[var(--ink-secondary)]">dev_GLM_int</dt>
            <dd className="text-right text-[#F5B971]">{formatFixed(gap.dev_glm_int, 6)}</dd>
            <dt className="font-sans text-[var(--ink-secondary)]">dev_LGBM</dt>
            <dd className="text-right text-[var(--m1-accent)]">{formatFixed(gap.dev_lgbm, 6)}</dd>
          </dl>

          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
            Adding the 5 frozen <code className="font-mono-tabular">BonusMalus</code> pairwise
            interactions recovers roughly one fifth of LightGBM&apos;s Poisson deviance edge.
          </p>
        </Card>
      </div>

      {/* >>> Calibration by DrivAge, Area, and Exposure Band */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-display text-2xl text-[var(--ink-primary)]">
              Out-of-Fold Frequency Calibration
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Predicted / actual claim count; 1.00 = calibrated
            </p>
          </div>
          <div className="inline-flex rounded-full border border-white/[0.1] bg-[var(--bg-surface-elevated)] p-0.5 text-[11px]">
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
                    active
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="diag-cal-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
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
            <LineChart data={calData} margin={{ top: 14, right: 18, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="band"
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={false}
                tickLine={false}
                domain={calDomain}
                width={52}
              />
              <ReferenceLine
                y={1}
                stroke="rgba(244,244,241,0.45)"
                strokeDasharray="4 4"
                label={{
                  value: "1.00 CALIBRATED",
                  position: "insideTopRight",
                  fill: "#CBD5E1",
                  fontSize: 9,
                  fontFamily: "JetBrains Mono",
                }}
              />
              <Tooltip
                content={
                  <SmokedChartTooltip valueFormatter={(v) => Number(v).toFixed(4)} />
                }
              />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#A1A3A8" }}
                iconType="plainline"
              />
              <Line
                type="monotone"
                dataKey="glm"
                name="GLM"
                stroke="var(--m1-series-glm)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: "#94A3B8" }}
              />
              <Line
                type="monotone"
                dataKey="glmInt"
                name="GLM + 5 int"
                stroke="var(--m1-series-int)"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 3, fill: "#F5B971" }}
              />
              <Line
                type="monotone"
                dataKey="lgbm"
                name="LightGBM"
                stroke="var(--m1-series-lgbm)"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#E86A2C" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {calDim === "exposure_band" && (
          <p className="mt-3 text-xs text-[var(--ink-secondary)]">
            Both GLM and LightGBM under-predict short-exposure policies and over-predict full-year
            policies (classic mid-term cancellation / censoring bias). Per Invariant 1,{" "}
            <code className="font-mono-tabular">Exposure</code> remains strictly a weight and
            multiplier — never a feature.
          </p>
        )}
      </Card>
    </div>
  );
}
