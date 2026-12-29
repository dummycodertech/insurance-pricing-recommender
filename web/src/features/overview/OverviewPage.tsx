import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../components/Primitives";
import { WaveField } from "../../components/WaveField";
import { manifest, useResults, type ResultsArtifact } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

// >>> Inline SVG mini curve: Insurer A (GLM) vs Insurer B (LightGBM) loss ratios
function MiniLossRatioPlot({ results }: { results: ResultsArtifact | null }) {
  const keys = ["beta_2", "beta_5", "beta_10", "beta_20", "cheapest_wins"] as const;
  const xLabels = ["β=2", "β=5", "β=10", "β=20", "Min"];
  const regimes = results?.phase4_market.primary_market_glm_vs_lgbm.regimes;

  if (!regimes) {
    return <div className="h-[140px] w-full bg-[#0D0F12] border border-[#1F2329] rounded-[3px]" />;
  }

  const ptsA = keys.map((k) => regimes[k]!.capped.insurer_a.loss_ratio * 100);
  const ptsB = keys.map((k) => regimes[k]!.capped.insurer_b.loss_ratio * 100);
  const yMin = 88;
  const yMax = 112;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const w = 420;
  const h = 148;

  const sx = (i: number) => padL + (i / (keys.length - 1)) * (w - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (h - padT - padB);
  const path = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");
  const y100 = sy(100);

  return (
    <div className="rounded-[3px] border border-[#1F2329] bg-[#0D0F12] p-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#8A8F99]">
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[1.5px] w-3 bg-[#8B95A5]" />
            GLM (A)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[1.5px] w-3 bg-[#C7633B]" />
            LightGBM (B)
          </span>
        </span>
        <span className="font-mono-tabular text-[#666C77]">100% breakeven</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[140px] w-full" role="img" aria-label="Loss ratio curve across demand elasticities">
        <line
          x1={padL}
          y1={y100}
          x2={w - padR}
          y2={y100}
          stroke="#3A404B"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <text
          x={padL - 6}
          y={y100 + 3}
          textAnchor="end"
          fill="#666C77"
          fontSize="9"
          fontFamily="IBM Plex Mono"
        >
          100%
        </text>
        <text
          x={padL - 6}
          y={sy(110) + 3}
          textAnchor="end"
          fill="#666C77"
          fontSize="9"
          fontFamily="IBM Plex Mono"
        >
          110%
        </text>
        <text
          x={padL - 6}
          y={sy(90) + 3}
          textAnchor="end"
          fill="#666C77"
          fontSize="9"
          fontFamily="IBM Plex Mono"
        >
          90%
        </text>

        <path d={path(ptsA)} fill="none" stroke="#8B95A5" strokeWidth="1.6" strokeDasharray="4 3" />
        <path d={path(ptsB)} fill="none" stroke="#C7633B" strokeWidth="1.8" />

        {ptsA.map((v, i) => (
          <circle key={`a-${i}`} cx={sx(i)} cy={sy(v)} r="2.6" fill="#8B95A5" />
        ))}
        {ptsB.map((v, i) => (
          <circle key={`b-${i}`} cx={sx(i)} cy={sy(v)} r="2.6" fill="#C7633B" />
        ))}

        {xLabels.map((lbl, i) => (
          <text
            key={lbl}
            x={sx(i)}
            y={h - 6}
            textAnchor="middle"
            fill={i === 1 ? "#ECEBE6" : "#666C77"}
            fontSize="9"
            fontFamily="IBM Plex Mono"
          >
            {lbl}
          </text>
        ))}
      </svg>
    </div>
  );
}

// >>> Inline SVG mini step-lift plot: CoIL 2000 Hit@1 progression
function MiniStepLiftPlot({ results }: { results: ResultsArtifact | null }) {
  const models = results?.phase5_recommender.full_coil2000_9822.models;
  const order = [
    { key: "popularity", label: "Pop" },
    { key: "truncated_svd", label: "SVD" },
    { key: "item_cosine", label: "Cosine" },
    { key: "ease", label: "EASE" },
    { key: "logistic", label: "Logistic" },
  ] as const;

  if (!models) {
    return <div className="h-[140px] w-full bg-[#0D0F12] border border-[#1F2329] rounded-[3px]" />;
  }

  const vals = order.map((o) => models[o.key]!.hit1 * 100);
  const yMin = 60;
  const yMax = 82;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const w = 420;
  const h = 148;
  const sx = (i: number) => padL + (i / (order.length - 1)) * (w - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (h - padT - padB);

  const stepPath = vals
    .map((v, i) => {
      if (i === 0) return `M${sx(0).toFixed(1)} ${sy(v).toFixed(1)}`;
      return `L${sx(i).toFixed(1)} ${sy(vals[i - 1]!).toFixed(1)} L${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="rounded-[3px] border border-[#1F2329] bg-[#0D0F12] p-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#8A8F99]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[1.5px] w-3 bg-[#689882]" />
          Hit@1 step progression (5-fold CV)
        </span>
        <span className="font-mono-tabular text-[#666C77]">served: EASE</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[140px] w-full" role="img" aria-label="CoIL 2000 Hit@1 progression across five models">
        {[65, 70, 75, 80].map((tick) => (
          <g key={tick}>
            <line
              x1={padL}
              y1={sy(tick)}
              x2={w - padR}
              y2={sy(tick)}
              stroke="#1E2228"
              strokeWidth="1"
            />
            <text
              x={padL - 6}
              y={sy(tick) + 3}
              textAnchor="end"
              fill="#666C77"
              fontSize="9"
              fontFamily="IBM Plex Mono"
            >
              {tick}%
            </text>
          </g>
        ))}

        <path d={stepPath} fill="none" stroke="#689882" strokeWidth="1.8" />
        {vals.map((v, i) => (
          <g key={order[i]!.key}>
            <circle
              cx={sx(i)}
              cy={sy(v)}
              r={order[i]!.key === "ease" ? "3.6" : "2.4"}
              fill={order[i]!.key === "ease" ? "#ECEBE6" : "#689882"}
              stroke={order[i]!.key === "ease" ? "#689882" : "none"}
              strokeWidth={order[i]!.key === "ease" ? "1.5" : "0"}
            />
            <text
              x={sx(i)}
              y={h - 6}
              textAnchor="middle"
              fill={order[i]!.key === "ease" ? "#ECEBE6" : "#666C77"}
              fontSize="9"
              fontFamily="IBM Plex Mono"
            >
              {order[i]!.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function OverviewPage() {
  const { data: results } = useResults();
  const heroRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 34]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.28]);

  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const lrEdge = b5 ? formatSignedPp(b5.lr_a_minus_lr_b, 2) : "—";
  const lrA = b5 ? formatFixed(b5.insurer_a.loss_ratio, 4) : "—";
  const lrB = b5 ? formatFixed(b5.insurer_b.loss_ratio, 4) : "—";

  const easeHit1 = results?.phase5_recommender.full_coil2000_9822.models.ease?.hit1;
  const popHit1 = results?.phase5_recommender.full_coil2000_9822.models.popularity?.hit1;
  const hit1Lift =
    easeHit1 !== undefined && popHit1 !== undefined ? formatSignedPp(easeHit1 - popHit1, 2) : "—";
  const gapClosed = results?.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point;

  return (
    <div className="flex flex-col">
      {/* >>> Section 1: Full-Viewport Hero Stage with 3D WaveField */}
      <section
        ref={heroRef}
        className="relative flex min-h-[calc(100vh-3.5rem)] w-full flex-col justify-between overflow-hidden"
      >
        <WaveField />

        <motion.div
          style={{ y: heroY, opacity: heroOpacity }}
          className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 sm:px-6 py-20 sm:py-28"
        >
          <div className="max-w-3xl">
            <h1 className="font-display text-4xl sm:text-6xl lg:text-[66px] font-normal text-[#ECEBE6] leading-[1.04]">
              Claim Cost Modeling &amp; Product Ranking.
            </h1>
            <p className="mt-6 max-w-2xl text-[15px] sm:text-base text-[#8A8F99] leading-relaxed">
              Two independent applied-ML systems served through one pure-NumPy FastAPI runtime:
              French motor pricing under simulated two-insurer competition (freMTPL2) and Dutch
              policy recommendation (CoIL 2000).
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 rounded-[3px] bg-[#ECEBE6] px-4 py-2.5 text-[13px] font-medium text-[#0A0B0D] hover:bg-white transition-colors"
              >
                Motor Pricing Workbench
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
              <Link
                to="/recommender"
                className="inline-flex items-center rounded-[3px] border border-[#2D333C] bg-[#0A0B0D]/60 px-4 py-2.5 text-[13px] font-medium text-[#ECEBE6] hover:border-[#689882] transition-colors"
              >
                Product Recommender
              </Link>
            </div>
          </div>
        </motion.div>

        {/* Quiet bottom metric strip separated by vertical 1px hairlines */}
        <div className="relative z-10 border-t border-[#1F2329] bg-[#0A0B0D]/80 backdrop-blur-sm">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-2 md:grid-cols-4">
            {[
              { value: formatInt(manifest.pricing_n_policies), label: "policies (freMTPL2)" },
              {
                value: gapClosed !== undefined ? formatPct(gapClosed, 2) : "—",
                label: "deviance gap closed",
              },
              { value: formatInt(manifest.recommender_n_customers), label: "customers (CoIL 2000)" },
              { value: "< 1e-9", label: "serving parity" },
            ].map((item, idx) => (
              <div
                key={item.label}
                className={`py-4 sm:py-5 ${
                  idx > 0 ? "md:border-l md:border-[#1F2329] md:pl-6" : ""
                } ${idx % 2 === 1 ? "border-l border-[#1F2329] pl-4 md:pl-6" : ""} ${
                  idx >= 2 ? "border-t border-[#1F2329] md:border-t-0" : ""
                }`}
              >
                <div className="font-mono-tabular text-lg sm:text-xl font-normal text-[#ECEBE6]">
                  {item.value}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8A8F99]">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* >>> Section 2: Empirical Summary Split (2 Matte Hairline Panels) */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-16 sm:pt-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Panel 01 */}
          <article className="surface-panel p-6 sm:p-7 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2329] pb-3">
              <h2 className="text-[13px] font-medium text-[#ECEBE6]">
                01 / French Motor Pricing (freMTPL2)
              </h2>
              <Badge tone="simulated">SIMULATED</Badge>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono-tabular text-3xl sm:text-4xl font-normal text-[#ECEBE6]">
                {lrEdge.replace("pp", " pp")}
              </span>
              <span className="text-xs text-[#8A8F99]">
                LR_A − LR_B at β = 5 (capped claims)
              </span>
            </div>

            <MiniLossRatioPlot results={results} />

            <p className="text-[13px] text-[#8A8F99] leading-relaxed">
              Insurer A (unpenalised GLM) reaches loss ratio{" "}
              <span className="font-mono-tabular text-[#ECEBE6]">{lrA}</span> under simulated price
              competition, while Insurer B (LightGBM) holds{" "}
              <span className="font-mono-tabular text-[#ECEBE6]">{lrB}</span>.
            </p>

            <div className="mt-auto pt-1">
              <Link
                to="/pricing"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#C7633B] hover:text-[#D98462] transition-colors"
              >
                Open Pricing Workbench
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          </article>

          {/* Panel 02 */}
          <article className="surface-panel p-6 sm:p-7 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2329] pb-3">
              <h2 className="text-[13px] font-medium text-[#ECEBE6]">
                02 / Dutch Policy Ranking (CoIL 2000)
              </h2>
              <Badge tone="sage">EASE</Badge>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono-tabular text-3xl sm:text-4xl font-normal text-[#ECEBE6]">
                {hit1Lift.replace("pp", " pp")}
              </span>
              <span className="text-xs text-[#8A8F99]">
                EASE Hit@1 lift over popularity
              </span>
            </div>

            <MiniStepLiftPlot results={results} />

            <p className="text-[13px] text-[#8A8F99] leading-relaxed">
              Holdings-only <span className="font-mono-tabular text-[#ECEBE6]">22×22</span> EASE
              reaches <span className="font-mono-tabular text-[#ECEBE6]">{easeHit1 !== undefined ? formatFixed(easeHit1, 4) : "—"}</span>{" "}
              Hit@1 versus <span className="font-mono-tabular text-[#ECEBE6]">{popHit1 !== undefined ? formatFixed(popHit1, 4) : "—"}</span>{" "}
              popularity, with contribution attributes 44–64 excluded.
            </p>

            <div className="mt-auto pt-1">
              <Link
                to="/recommender"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#689882] hover:text-[#8AB7A3] transition-colors"
              >
                Open Product Recommender
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          </article>
        </div>
      </section>

      {/* >>> Section 3: System Isolation Schematic (2-row specification table) */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-16 sm:pt-20">
        <div className="surface-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2329] px-5 sm:px-6 py-4">
            <h2 className="text-[14px] font-medium text-[#ECEBE6]">System Isolation Specification</h2>
            <Link
              to="/methodology"
              className="inline-flex items-center gap-1 text-xs text-[#8A8F99] hover:text-[#ECEBE6] transition-colors"
            >
              Read methodology
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#1F2329] text-[11px] font-medium text-[#666C77]">
                  <th className="px-5 sm:px-6 py-2.5 font-medium">System</th>
                  <th className="px-4 py-2.5 font-medium">Dataset</th>
                  <th className="px-4 py-2.5 font-medium">Validation</th>
                  <th className="px-4 py-2.5 font-medium">Served Model</th>
                  <th className="px-5 sm:px-6 py-2.5 text-right font-medium">Endpoint</th>
                </tr>
              </thead>
              <tbody>
                <tr className="hover:bg-white/[0.015] transition-colors">
                  <td className="px-5 sm:px-6 py-4 font-medium text-[#ECEBE6] whitespace-nowrap">
                    <span className="inline-block h-2 w-2 bg-[#C7633B] mr-2.5 align-middle" />
                    Motor Pricing
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    freMTPL2 (FR) · <span className="font-mono-tabular text-[#ECEBE6]">678,013</span> policies
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    5-fold SHA-256 group split
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    GLM vs. LightGBM (pure NumPy)
                  </td>
                  <td className="px-5 sm:px-6 py-4 text-right font-mono-tabular text-xs text-[#C7633B] whitespace-nowrap">
                    /api/quote
                  </td>
                </tr>
                <tr className="border-t border-[#1F2329]">
                  <td colSpan={5} className="bg-[#0D0F12] px-5 sm:px-6 py-2 text-[11px] text-[#666C77]">
                    No shared customers, datasets, imports, or features between systems. Enforced by{" "}
                    <code className="font-mono-tabular text-[#8A8F99]">check_ui_isolation.mjs</code>{" "}
                    and Python package isolation tests.
                  </td>
                </tr>
                <tr className="border-t border-[#1F2329] hover:bg-white/[0.015] transition-colors">
                  <td className="px-5 sm:px-6 py-4 font-medium text-[#ECEBE6] whitespace-nowrap">
                    <span className="inline-block h-2 w-2 bg-[#689882] mr-2.5 align-middle" />
                    Policy Ranking
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    CoIL 2000 (NL) · <span className="font-mono-tabular text-[#ECEBE6]">9,822</span> customers
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    5-fold × 10 hide seeds
                  </td>
                  <td className="px-4 py-4 text-[#8A8F99] whitespace-nowrap">
                    22×22 EASE / cold-start rules
                  </td>
                  <td className="px-5 sm:px-6 py-4 text-right font-mono-tabular text-xs text-[#689882] whitespace-nowrap">
                    /api/recommend
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
