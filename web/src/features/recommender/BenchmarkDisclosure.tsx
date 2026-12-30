import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_THEME, orderedLegendSorter } from "../../components/chartConfig";
import { ChartTooltip, ChartWithTable } from "../../components/ChartTheme";
import { useSpotlight } from "../../components/fx/useSpotlight";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatInt, formatSignedPp } from "../../lib/format";

const ORDER: Array<{ key: string; label: string; short: string }> = [
  { key: "popularity", label: "Popularity", short: "Pop" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", short: "SVD" },
  { key: "item_cosine", label: "Item cosine", short: "Cosine" },
  { key: "ease", label: "EASE (live API)", short: "EASE" },
  { key: "logistic", label: "Logistic (43 sociodem.)", short: "Logistic" },
];

const SERIES_ORDER = ["Hit@1", "Hit@3", "MRR", "Long-tail Hit@3"] as const;

export function BenchmarkDisclosure({ results }: { results: ResultsArtifact }) {
  const spotlight = useSpotlight();
  const p5 = results.phase5_recommender;
  const ev = p5.full_coil2000_9822;
  const logVsEase = p5.serving_decision.logistic_minus_ease_hit1;
  const logVsEaseHit3 = ev.paired_bootstrap_logistic_minus_ease.hit3;
  const logVsEaseLt = ev.paired_bootstrap_logistic_minus_ease.hit3_longtail;

  const chartData = ORDER.map(({ key, short }) => {
    const m = ev.models[key]!;
    return {
      key,
      model: short,
      hit1: Number((m.hit1 * 100).toFixed(2)),
      hit3: Number((m.hit3 * 100).toFixed(2)),
      mrr: Number((m.mrr * 100).toFixed(2)),
      longtail: Number((m.hit3_longtail * 100).toFixed(2)),
    };
  });

  const maxDiff = 0.16;

  return (
    <div className="flex flex-col gap-10">
      {/* Chart directly on background */}
      <section className="flex flex-col gap-4 min-w-0">
        <div className="border-b border-[var(--line)] pb-3">
          <h3 className="text-base font-medium text-[var(--text)]">
            Offline benchmark (5-fold × 10 hide seeds)
          </h3>
          <p className="text-xs text-[var(--text-2)] mt-1">
            <span className="font-mono-tabular">{formatInt(p5.dataset.n_total_customers)}</span>{" "}
            customers ·{" "}
            <span className="font-mono-tabular">{formatInt(ev.n_eligible_customers)}</span> eligible
            (2+ held) ·{" "}
            <span className="font-mono-tabular">{formatInt(ev.n_longtail_customer_trials)}</span>{" "}
            long-tail trials. Contribution fields are excluded to prevent leakage.
          </p>
        </div>

        <ChartWithTable
          caption="CoIL 2000 offline cross-validation metrics across five ranking methods"
          headers={["Method", "Hit@1", "Hit@3", "MRR", "Long-tail Hit@3"]}
          rows={ORDER.map(({ key, label }) => {
            const m = ev.models[key]!;
            return [
              label,
              `${(m.hit1 * 100).toFixed(2)}%`,
              `${(m.hit3 * 100).toFixed(2)}%`,
              `${(m.mrr * 100).toFixed(2)}%`,
              `${(m.hit3_longtail * 100).toFixed(2)}%`,
            ];
          })}
        >
          <div className="h-[310px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 12, right: 16, left: 4, bottom: 12 }}
                barGap={3}
                onMouseMove={(state) => {
                  const idx =
                    typeof state?.activeTooltipIndex === "number"
                      ? state.activeTooltipIndex
                      : -1;
                  if (idx >= 0 && chartData[idx]) {
                    spotlight.setActive(chartData[idx]!.key);
                  }
                }}
                onMouseLeave={spotlight.clear}
              >
                <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
                <XAxis
                  dataKey="model"
                  tick={CHART_THEME.tickStyle}
                  axisLine={{ stroke: CHART_THEME.axisLine }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={CHART_THEME.tickStyle}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  content={<ChartTooltip valueFormatter={(v) => `${Number(v).toFixed(2)}%`} />}
                />
                <Legend
                  wrapperStyle={{ ...CHART_THEME.legendStyle, paddingTop: 14 }}
                  itemSorter={orderedLegendSorter(SERIES_ORDER)}
                />
                <Bar dataKey="hit1" name="Hit@1" fill={CHART_THEME.colors.lime} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={CHART_THEME.colors.lime}
                      fillOpacity={spotlight.isDimmed(entry.key) ? 0.3 : 1}
                    />
                  ))}
                </Bar>
                <Bar dataKey="hit3" name="Hit@3" fill={CHART_THEME.colors.limeMuted} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={CHART_THEME.colors.limeMuted}
                      fillOpacity={spotlight.isDimmed(entry.key) ? 0.3 : 1}
                    />
                  ))}
                </Bar>
                <Bar dataKey="mrr" name="MRR" fill={CHART_THEME.colors.observed} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={CHART_THEME.colors.observed}
                      fillOpacity={spotlight.isDimmed(entry.key) ? 0.3 : 1}
                    />
                  ))}
                </Bar>
                <Bar dataKey="longtail" name="Long-tail Hit@3" fill={CHART_THEME.colors.slateMuted} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={CHART_THEME.colors.slateMuted}
                      fillOpacity={spotlight.isDimmed(entry.key) ? 0.3 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartWithTable>
      </section>

      {/* Table with inline CI whisker plots */}
      <section className="overflow-x-auto border-t border-[var(--line)] pt-6">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--text-2)]">
              <th className="py-2.5 text-left font-medium">Method</th>
              <th className="py-2.5 text-right font-medium">Hit@1</th>
              <th className="py-2.5 text-right font-medium">Hit@3</th>
              <th className="py-2.5 text-right font-medium">MRR</th>
              <th className="py-2.5 text-right font-medium">Long-tail Hit@3</th>
              <th className="py-2.5 pl-4 text-left font-medium min-w-[140px]">
                Hit@1 lift CI vs Pop
              </th>
              <th className="py-2.5 text-right font-medium">Δ Hit@1 (95% CI)</th>
            </tr>
          </thead>
          <tbody className="font-mono-tabular" onPointerLeave={spotlight.clear}>
            {ORDER.map(({ key, label }) => {
              const m = ev.models[key]!;
              const ci = ev.paired_bootstrap_vs_popularity[`${key}_minus_popularity`]?.hit1;
              const isEase = key === "ease";
              const dimmed = spotlight.isDimmed(key);
              const lowPct = ci ? Math.max(0, Math.min(100, (ci.ci_low / maxDiff) * 100)) : 0;
              const highPct = ci ? Math.max(0, Math.min(100, (ci.ci_high / maxDiff) * 100)) : 0;
              const ptPct = ci ? Math.max(0, Math.min(100, (ci.diff_b_minus_a / maxDiff) * 100)) : 0;

              return (
                <tr
                  key={key}
                  tabIndex={0}
                  {...spotlight.bindHandlers(key)}
                  onPointerUp={(e) => {
                    if (e.pointerType === "touch") spotlight.toggle(key);
                  }}
                  className={`border-b border-[var(--line)] transition-opacity duration-200 focus:outline-none focus-visible:bg-white/[0.04] cursor-default ${
                    dimmed ? "opacity-30" : "opacity-100"
                  } ${isEase ? "bg-[var(--lime-soft)]" : "hover:bg-white/[0.02]"}`}
                >
                  <td className="py-3 pr-3 font-sans text-[var(--text)] whitespace-nowrap">
                    {label}
                  </td>
                  <td className="py-3 text-right">{formatFixed(m.hit1, 4)}</td>
                  <td className="py-3 text-right">{formatFixed(m.hit3, 4)}</td>
                  <td className="py-3 text-right">{formatFixed(m.mrr, 4)}</td>
                  <td className="py-3 text-right">{formatFixed(m.hit3_longtail, 4)}</td>
                  <td className="py-3 pl-4">
                    {ci ? (
                      <div className="relative h-4 flex items-center" aria-hidden="true">
                        <div className="w-full h-px bg-[var(--line-strong)]" />
                        <div
                          className="absolute h-[2px]"
                          style={{
                            left: `${lowPct}%`,
                            width: `${Math.max(1.5, highPct - lowPct)}%`,
                            backgroundColor: isEase ? "var(--lime)" : "var(--slate)",
                          }}
                        />
                        <div
                          className="absolute h-2 w-2 -translate-x-1/2 rounded-full"
                          style={{
                            left: `${ptPct}%`,
                            backgroundColor: isEase ? "var(--lime)" : "var(--text)",
                          }}
                        />
                      </div>
                    ) : (
                      <span className="font-sans text-[var(--text-2)]">baseline</span>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right text-[var(--text-2)] whitespace-nowrap">
                    {ci
                      ? `${formatSignedPp(ci.diff_b_minus_a, 2)} ${formatCi(ci.ci_low, ci.ci_high, 4)}`
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Plain-prose explanation */}
      <section className="border-t border-[var(--line)] pt-6 flex flex-col gap-2 max-w-3xl">
        <h3 className="text-lg font-medium text-[var(--text)]">
          Why the live model is not the top scorer
        </h3>
        <p className="text-sm text-[var(--text-2)] leading-relaxed">
          Per-product logistic regression edged EASE on Hit@1 by{" "}
          <span className="font-mono-tabular text-[var(--lime)]">
            {formatSignedPp(logVsEase.diff_b_minus_a, 2)}
          </span>{" "}
          <span className="font-mono-tabular text-[var(--text)]">
            {formatCi(logVsEase.ci_low, logVsEase.ci_high, 4)}
          </span>
          , while Hit@3{" "}
          <span className="font-mono-tabular">
            {logVsEaseHit3 ? formatCi(logVsEaseHit3.ci_low, logVsEaseHit3.ci_high, 4) : "—"}
          </span>{" "}
          and long-tail Hit@3{" "}
          <span className="font-mono-tabular">
            {logVsEaseLt ? formatCi(logVsEaseLt.ci_low, logVsEaseLt.ci_high, 4) : "—"}
          </span>{" "}
          both cross zero. Because logistic requires 43 Dutch postal-code sociodemographic
          attributes impractical to request in a public form, the live API serves the holdings-only{" "}
          <span className="font-mono-tabular text-[var(--text)]">22×22</span> EASE matrix.
        </p>
      </section>
    </div>
  );
}
