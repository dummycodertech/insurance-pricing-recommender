import { Badge, Card } from "../../components/Primitives";
import type { ResultsArtifact } from "../../lib/artifacts";
import { formatCi, formatFixed, formatInt, formatPct } from "../../lib/format";

const ORDER: Array<{ key: string; label: string }> = [
  { key: "popularity", label: "Popularity" },
  { key: "truncated_svd", label: "Truncated SVD (r=1)" },
  { key: "item_cosine", label: "Item cosine" },
  { key: "ease", label: "EASE (served live)" },
  { key: "logistic", label: "Logistic (43 sociodem.)" },
];

export function BenchmarkDisclosure({ results }: { results: ResultsArtifact }) {
  const p5 = results.phase5_recommender;
  const ev = p5.full_coil2000_9822;
  const logVsEase = p5.serving_decision.logistic_minus_ease_hit1;
  const logVsEaseHit3 = ev.paired_bootstrap_logistic_minus_ease.hit3;
  const logVsEaseLt = ev.paired_bootstrap_logistic_minus_ease.hit3_longtail;

  const liftRows = ORDER.slice(1).map(({ key, label }) => {
    const ci = ev.paired_bootstrap_vs_popularity[`${key}_minus_popularity`]?.hit1;
    return {
      key,
      label,
      diff: ci?.diff_b_minus_a ?? 0,
      low: ci?.ci_low ?? 0,
      high: ci?.ci_high ?? 0,
    };
  });

  const maxLift = 0.16;
  const xTickVals = [0, 0.04, 0.08, 0.12, 0.16];

  return (
    <div className="flex flex-col gap-6">
      {/* >>> Horizontal Hit@1 lift plot with 95% CI error whiskers */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5 border-b border-[#1F2329] pb-3">
          <div>
            <h3 className="text-sm font-medium text-[#ECEBE6]">
              Hit@1 Lift vs. Popularity (95% Paired Bootstrap CI)
            </h3>
            <p className="text-xs text-[#666C77] mt-0.5">
              <span className="font-mono-tabular">{formatInt(p5.dataset.n_total_customers)}</span>{" "}
              customers ·{" "}
              <span className="font-mono-tabular">{formatInt(ev.n_eligible_customers)}</span>{" "}
              eligible (2+ held) · 5-fold CV × 10 hide seeds
            </p>
          </div>
          <Badge tone="pass">NO LEAKAGE GATE</Badge>
        </div>

        <div className="flex flex-col gap-3">
          {liftRows.map((row) => {
            const pctLow = Math.max(0, Math.min(100, (row.low / maxLift) * 100));
            const pctHigh = Math.max(0, Math.min(100, (row.high / maxLift) * 100));
            const pctPt = Math.max(0, Math.min(100, (row.diff / maxLift) * 100));
            const isEase = row.key === "ease";
            return (
              <div
                key={row.key}
                className="grid grid-cols-1 sm:grid-cols-[12rem_1fr_10.5rem] items-center gap-3 text-xs"
              >
                <span className={isEase ? "text-[#ECEBE6] font-medium" : "text-[#8A8F99]"}>
                  {row.label}
                </span>
                <div className="relative h-5 flex items-center">
                  <div className="w-full h-px bg-[#1F2329]" />
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-px bg-[#3A404B]"
                  />
                  {/* CI whisker */}
                  <div
                    className="absolute h-[2px]"
                    style={{
                      left: `${pctLow}%`,
                      width: `${Math.max(1, pctHigh - pctLow)}%`,
                      backgroundColor: isEase ? "#689882" : "#525866",
                    }}
                  />
                  <div
                    className="absolute h-2.5 w-px"
                    style={{
                      left: `${pctLow}%`,
                      backgroundColor: isEase ? "#689882" : "#525866",
                    }}
                  />
                  <div
                    className="absolute h-2.5 w-px"
                    style={{
                      left: `${pctHigh}%`,
                      backgroundColor: isEase ? "#689882" : "#525866",
                    }}
                  />
                  {/* Point estimate */}
                  <div
                    className="absolute h-2.5 w-2.5 -translate-x-1/2 rounded-[1px]"
                    style={{
                      left: `${pctPt}%`,
                      backgroundColor: isEase ? "#ECEBE6" : "#689882",
                      border: isEase ? "1.5px solid #689882" : "none",
                    }}
                  />
                </div>
                <span className="font-mono-tabular text-[11px] text-[#8A8F99] sm:text-right whitespace-nowrap">
                  +{formatFixed(row.diff, 4)}{" "}
                  <span className="text-[#666C77]">
                    [{formatFixed(row.low, 3)}, {formatFixed(row.high, 3)}]
                  </span>
                </span>
              </div>
            );
          })}

          {/* Axis ticks */}
          <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr_10.5rem] gap-3 pt-1">
            <span />
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#666C77]">
              {xTickVals.map((t) => (
                <span key={t}>+{(t * 100).toFixed(0)}pp</span>
              ))}
            </div>
            <span />
          </div>
        </div>
      </Card>

      {/* >>> Multi-metric table with muted thin horizontal bars */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-[#1F2329] pb-3">
          <h3 className="text-sm font-medium text-[#ECEBE6]">Offline CV Metrics (All Five Methods)</h3>
          <div className="flex flex-wrap items-center gap-4 text-[10px] text-[#8A8F99]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#689882]" /> Hit@1
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#4A5D54]" /> Hit@3
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#C9C6BE]" /> MRR
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#525866]" /> Long-tail Hit@3
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#1F2329] text-[11px] text-[#666C77]">
                <th className="py-2 text-left font-medium">Method</th>
                <th className="py-2 text-right font-medium w-28">Hit@1</th>
                <th className="py-2 text-right font-medium w-28">Hit@3</th>
                <th className="py-2 text-right font-medium w-28">MRR</th>
                <th className="py-2 text-right font-medium w-32">Long-tail Hit@3</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {ORDER.map(({ key, label }) => {
                const m = ev.models[key]!;
                const isEase = key === "ease";
                return (
                  <tr
                    key={key}
                    className={`border-b border-[#1A1E24] hover:bg-white/[0.015] ${
                      isEase ? "bg-[rgba(104,152,130,0.05)]" : ""
                    }`}
                  >
                    <td className="py-3 pr-4 font-sans text-[#ECEBE6] whitespace-nowrap">
                      {label}
                    </td>
                    {[
                      { val: m.hit1, color: "#689882" },
                      { val: m.hit3, color: "#4A5D54" },
                      { val: m.mrr, color: "#C9C6BE" },
                      { val: m.hit3_longtail, color: "#525866" },
                    ].map((cell, i) => (
                      <td key={i} className="py-3 pl-3 text-right">
                        <div className="text-[#ECEBE6]">{formatFixed(cell.val, 4)}</div>
                        <div className="mt-1 h-[3px] w-full bg-[#1C2026]">
                          <div
                            className="h-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, cell.val * 100))}%`,
                              backgroundColor: cell.color,
                            }}
                          />
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* >>> Technical Note: Decision D-022 */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2329] pb-2.5 mb-3">
          <h3 className="text-sm font-medium text-[#ECEBE6]">
            Serving Selection Note (Decision D-022)
          </h3>
          <span className="font-mono-tabular text-[11px] text-[#666C77]">
            live: EASE · offline leader: logistic
          </span>
        </div>
        <p className="text-[13px] text-[#8A8F99] leading-relaxed">
          Per-product <span className="font-mono-tabular text-[#ECEBE6]">logistic</span> regression
          edged <span className="font-mono-tabular text-[#ECEBE6]">EASE</span> on Hit@1 by{" "}
          <span className="font-mono-tabular text-[#ECEBE6]">
            +{formatPct(logVsEase.diff_b_minus_a, 2)}
          </span>{" "}
          <span className="font-mono-tabular text-[#666C77]">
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
          ). Because logistic requires 43 Dutch postal-code sociodemographics unsuitable for a
          public input form, the live API serves the holdings-only{" "}
          <span className="font-mono-tabular text-[#ECEBE6]">22×22</span> EASE matrix. Mutating
          forbidden attributes 44–64 leaves all features and outputs unchanged.
        </p>
      </Card>
    </div>
  );
}
