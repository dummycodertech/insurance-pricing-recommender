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
import { Card, SmokedChartTooltip } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatInt, formatPct } from "../../lib/format";

const ORDER: Array<{ key: string; label: string; short: string }> = [
  { key: "popularity", label: "Popularity", short: "Pop" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)", short: "SVD" },
  { key: "item_cosine", label: "Item cosine", short: "Cosine" },
  { key: "ease", label: "EASE (live API)", short: "EASE" },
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
      <Card className="min-w-0">
        <div className="mb-4 border-b border-white/[0.08] pb-3">
          <h3 className="text-sm font-medium text-[#F7F6F2]">
            Offline benchmark (5-fold × 10 hide seeds)
          </h3>
          <p className="text-xs text-[#6F747D] mt-0.5">
            <span className="font-mono-tabular">{formatInt(p5.dataset.n_total_customers)}</span>{" "}
            customers · <span className="font-mono-tabular">{formatInt(ev.n_eligible_customers)}</span>{" "}
            eligible (2+ held) ·{" "}
            <span className="font-mono-tabular">{formatInt(ev.n_longtail_customer_trials)}</span>{" "}
            long-tail trials · {p5.dataset.n_forbidden_contribution_cols_dropped} forbidden
            attributes (44–64) dropped
          </p>
        </div>

        <div className="h-[290px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }} barGap={3}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="model"
                tick={{ fill: "#A4A7AE", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fill: "#A4A7AE", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip
                content={<SmokedChartTooltip valueFormatter={(v) => `${Number(v).toFixed(2)}%`} />}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, fontFamily: "Plus Jakarta Sans", color: "#A4A7AE" }}
              />
              <Bar dataKey="hit1" name="Hit@1" fill="#B8CC38" radius={[4, 4, 0, 0]} />
              <Bar dataKey="hit3" name="Hit@3" fill="#5C7330" radius={[4, 4, 0, 0]} />
              <Bar dataKey="mrr" name="MRR" fill="#E2E0D6" radius={[4, 4, 0, 0]} />
              <Bar
                dataKey="longtail"
                name="Long-tail Hit@3"
                fill="#5C6573"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] text-[#6F747D]">
                <th className="py-2 text-left font-medium">Method</th>
                <th className="py-2 text-right font-medium">Hit@1</th>
                <th className="py-2 text-right font-medium">Hit@3</th>
                <th className="py-2 text-right font-medium">MRR</th>
                <th className="py-2 text-right font-medium">Long-tail Hit@3</th>
                <th className="py-2 text-right font-medium">Hit@1 vs popularity (95% CI)</th>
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
                    className={`border-b border-white/[0.05] hover:bg-white/[0.02] ${
                      isEase ? "bg-[rgba(184,204,56,0.06)]" : ""
                    }`}
                  >
                    <td className="py-3 font-sans text-[#F7F6F2] whitespace-nowrap">{label}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit1, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit3, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.mrr, 4)}</td>
                    <td className="py-3 text-right">{formatFixed(m.hit3_longtail, 4)}</td>
                    <td className="py-3 text-right text-[#A4A7AE] whitespace-nowrap">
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

      <Card className="border-[rgba(184,204,56,0.28)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5 mb-3">
          <h3 className="text-sm font-medium text-[#F7F6F2]">
            Serving tradeoff (Decision D-022)
          </h3>
          <span className="text-xs text-[#D6E671]">Live: EASE · Offline leader: logistic</span>
        </div>
        <p className="text-sm font-light text-[#C9C6BE] leading-relaxed">
          Per-product <span className="font-mono-tabular text-[#F7F6F2]">logistic</span> regression
          edged <span className="font-mono-tabular text-[#F7F6F2]">EASE</span> on Hit@1 by{" "}
          <span className="font-mono-tabular text-[#B8CC38]">
            +{formatPct(logVsEase.diff_b_minus_a, 2)}
          </span>{" "}
          <span className="font-mono-tabular text-[#8A8F99]">
            {formatCi(logVsEase.ci_low, logVsEase.ci_high, 4)}
          </span>{" "}
          (Hit@3:{" "}
          <span className="font-mono-tabular">
            {logVsEaseHit3 ? formatCi(logVsEaseHit3.ci_low, logVsEaseHit3.ci_high, 4) : "—"}
          </span>
          ; long-tail Hit@3:{" "}
          <span className="font-mono-tabular">
            {logVsEaseLt ? formatCi(logVsEaseLt.ci_low, logVsEaseLt.ci_high, 4) : "—"}
          </span>
          ). Because logistic requires 43 Dutch postal-code sociodemographics impractical for a
          public form, the live API serves the holdings-only{" "}
          <span className="font-mono-tabular text-[#F7F6F2]">22×22</span> EASE matrix. Mutating
          forbidden attributes 44–64 leaves all features and outputs unchanged.
        </p>
      </Card>
    </div>
  );
}
