import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card, SmokedChartTooltip } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatInt, formatPct } from "../../lib/format";

const ORDER: Array<{ key: string; label: string; short: string }> = [
  { key: "popularity", label: "Popularity", short: "Pop" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", short: "SVD" },
  { key: "item_cosine", label: "Item Cosine", short: "Cosine" },
  { key: "ease", label: "EASE (API Model)", short: "EASE" },
  { key: "logistic", label: "Logistic (43 sociodem.)", short: "Logistic" },
];

export function BenchmarkDisclosure({ results }: { results: ResultsArtifact }) {
  const p5 = results.phase5_recommender;
  const ev = p5.full_coil2000_9822;
  const logVsEase = p5.serving_decision.logistic_minus_ease_hit1;
  const logVsEaseHit3 = ev.paired_bootstrap_logistic_minus_ease.hit3;
  const logVsEaseLt = ev.paired_bootstrap_logistic_minus_ease.hit3_longtail;

  const chartData = ORDER.map(({ key, short }) => {
    const m = ev.models[key]!;
    return {
      model: short,
      hit1: Number((m.hit1 * 100).toFixed(2)),
      hit3: Number((m.hit3 * 100).toFixed(2)),
      mrr: Number((m.mrr * 100).toFixed(2)),
      longtail: Number((m.hit3_longtail * 100).toFixed(2)),
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-2xl text-[var(--ink-primary)]">
              Offline Benchmark (5-Fold x 10 Hide Seeds)
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {formatInt(p5.dataset.n_total_customers)} customers ·{" "}
              {formatInt(ev.n_eligible_customers)} eligible (2+ held) ·{" "}
              {formatInt(ev.n_longtail_customer_trials)} long-tail trials ·{" "}
              {p5.dataset.n_forbidden_contribution_cols_dropped} forbidden attributes (44–64)
              dropped
            </p>
          </div>
          <Badge tone="olive">No Leakage Gate Passed</Badge>
        </div>

        <div className="h-[290px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="model"
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fill: "#A1A3A8", fontSize: 11, fontFamily: "JetBrains Mono" }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip
                content={
                  <SmokedChartTooltip valueFormatter={(v) => `${Number(v).toFixed(2)}%`} />
                }
              />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#A1A3A8" }}
              />
              <Bar dataKey="hit1" name="Hit@1" fill="#C5DA42" radius={[4, 4, 0, 0]} />
              <Bar dataKey="hit3" name="Hit@3" fill="#6E8A48" radius={[4, 4, 0, 0]} />
              <Bar dataKey="mrr" name="MRR" fill="#D8D6CC" radius={[4, 4, 0, 0]} />
              <Bar
                dataKey="longtail"
                name="Hit@3 (outside top 3)"
                fill="#64748B"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th className="py-2.5 text-left font-medium">Method</th>
                <th className="py-2.5 text-right font-medium">Hit@1</th>
                <th className="py-2.5 text-right font-medium">Hit@3</th>
                <th className="py-2.5 text-right font-medium">MRR</th>
                <th className="py-2.5 text-right font-medium">Long-Tail Hit@3</th>
                <th className="py-2.5 text-right font-medium">Hit@1 vs Popularity (95% CI)</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {ORDER.map(({ key, label }) => {
                const m = ev.models[key]!;
                const ci = ev.paired_bootstrap_vs_popularity[`${key}_minus_popularity`]?.hit1;
                const isEase = key === "ease";
                return (
                  <tr
                    key={key}
                    className={`border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors ${
                      isEase ? "bg-[rgba(197,218,66,0.05)]" : ""
                    }`}
                  >
                    <td className="py-3 font-sans text-[var(--ink-primary)]">{label}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit1, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit3, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.mrr, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit3_longtail, 4)}</td>
                    <td className="py-3 text-right text-[var(--ink-secondary)]">
                      {ci
                        ? `${ci.diff_b_minus_a >= 0 ? "+" : ""}${formatFixed(ci.diff_b_minus_a, 4)} ${formatCi(ci.ci_low, ci.ci_high, 4)}`
                        : "baseline"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* >>> Decision D-022 Disclosure */}
      <Card className="border-[rgba(197,218,66,0.3)] flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-2xl text-[var(--ink-primary)]">
            Serving Tradeoff Disclosure (Decision D-022)
          </h3>
          <Badge tone="olive">Live: EASE · Offline Leader: Logistic</Badge>
        </div>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          Per the pre-registered offline rule,{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">logistic</code> beat{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">EASE</code> on Hit@1 by{" "}
          <span className="font-mono-tabular text-[var(--m2-accent)]">
            +{formatPct(logVsEase.diff_b_minus_a, 2)}
          </span>{" "}
          <span className="font-mono-tabular text-[var(--ink-muted)]">
            {formatCi(logVsEase.ci_low, logVsEase.ci_high, 4)}
          </span>{" "}
          (Hit@3:{" "}
          <span className="font-mono-tabular">
            {logVsEaseHit3 ? formatCi(logVsEaseHit3.ci_low, logVsEaseHit3.ci_high, 4) : "—"}
          </span>
          ; long-tail Hit@3:{" "}
          <span className="font-mono-tabular">
            {logVsEaseLt ? formatCi(logVsEaseLt.ci_low, logVsEaseLt.ci_high, 4) : "—"}
          </span>{" "}
          — both include zero).
        </p>
        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          Because <code className="font-mono-tabular">logistic</code> requires 43 Dutch postal-code
          sociodemographic attributes that are impractical to ask in a public form, the API serves
          the holdings-only <code className="font-mono-tabular">22x22</code>{" "}
          <code className="font-mono-tabular">EASE</code> matrix (Hit@1{" "}
          <span className="font-mono-tabular">{formatFixed(ev.models.ease!.hit1, 4)}</span> vs{" "}
          <span className="font-mono-tabular">{formatFixed(ev.models.popularity!.hit1, 4)}</span>{" "}
          popularity). Mutating forbidden attributes 44–64 leaves all features and outputs
          bit-for-bit identical.
        </p>
      </Card>
    </div>
  );
}
