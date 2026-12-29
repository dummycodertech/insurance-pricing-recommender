import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, MetricTile } from "../../components/Primitives";
import { manifest, useResults } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

export function OverviewPage() {
  const { data: results } = useResults();

  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const lrEdge = b5 ? formatSignedPp(b5.lr_a_minus_lr_b, 2) : "—";
  const lrA = b5 ? formatFixed(b5.insurer_a.loss_ratio, 4) : "—";
  const lrB = b5 ? formatFixed(b5.insurer_b.loss_ratio, 4) : "—";
  const profAM = b5 ? `${(b5.insurer_a.underwriting_profit / 1e6).toFixed(2)}M` : "—";
  const profBM = b5 ? `+${(b5.insurer_b.underwriting_profit / 1e6).toFixed(2)}M` : "—";

  const easeHit1 = results?.phase5_recommender.full_coil2000_9822.models.ease?.hit1;
  const popHit1 = results?.phase5_recommender.full_coil2000_9822.models.popularity?.hit1;
  const hit1Lift =
    easeHit1 !== undefined && popHit1 !== undefined ? formatSignedPp(easeHit1 - popHit1, 2) : "—";

  const nGroups = results?.phase1_data_audit.split_summary
    ? Object.values(results.phase1_data_audit.split_summary).reduce((s, x) => s + x.n_groups, 0)
    : 0;
  const gapClosed = results?.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point;

  return (
    <div className="flex flex-col gap-10 sm:gap-14">
      {/* >>> Editorial Hero */}
      <section className="flex flex-col items-center text-center pt-4 sm:pt-8 gap-5">
        <Badge tone="neutral">Applied ML Benchmark · Pure-NumPy FastAPI Serving</Badge>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="font-display text-5xl sm:text-7xl font-normal max-w-4xl text-[var(--ink-primary)]"
        >
          Two Isolated Insurance Systems,{" "}
          <span className="italic text-[#E8D9CA]">Audited End to End.</span>
        </motion.h1>
        <p className="max-w-2xl text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed">
          French motor claim pricing and simulated price competition on{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">freMTPL2</code> — strictly
          separated from Dutch product recommendation on{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">CoIL 2000</code>. Different
          customers, countries, models, and routes.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/pricing"
            className="inline-flex items-center gap-2 rounded-full bg-[#F4F4F1] px-5 py-2.5 text-sm font-medium text-[#070808] hover:bg-white transition-colors"
          >
            Open Motor Pricing Lab
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/recommender"
            className="inline-flex items-center gap-2 rounded-full border border-[rgba(197,218,66,0.34)] bg-[rgba(197,218,66,0.10)] px-5 py-2.5 text-sm font-medium text-[#E6F099] hover:bg-[rgba(197,218,66,0.18)] transition-colors"
          >
            Open Product Recommender
          </Link>
        </div>
      </section>

      {/* >>> Dual Atmospheric Insight Cards (2 max, Overview only) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Link
          to="/pricing"
          className="group relative overflow-hidden rounded-3xl border border-white/[0.12] insight-mesh-ember p-7 sm:p-8 min-h-[290px] flex flex-col justify-between transition-transform duration-300 hover:-translate-y-0.5"
        >
          <div className="noise-grain absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <Badge tone="simulated">Module 1 · Simulated Demand</Badge>
            <ArrowRight className="h-4 w-4 text-[#F4F4F1]/80 transition-transform group-hover:translate-x-1" />
          </div>
          <div className="relative z-10 flex flex-col gap-3 pt-16">
            <h2 className="font-display text-4xl sm:text-[42px] text-[#F4F4F1]">
              {lrEdge} Loss-Ratio Edge at β = 5
            </h2>
            <p className="text-sm text-[#F4F4F1]/85 leading-relaxed max-w-md">
              LightGBM captures lower-risk segments (LR{" "}
              <span className="font-mono-tabular">{lrB}</span>,{" "}
              <span className="font-mono-tabular">{profBM}</span> EUR), pushing GLM underwater (LR{" "}
              <span className="font-mono-tabular">{lrA}</span>,{" "}
              <span className="font-mono-tabular">{profAM}</span> EUR) across out-of-fold{" "}
              <code className="font-mono-tabular">freMTPL2</code> policies.
            </p>
          </div>
        </Link>

        <Link
          to="/recommender"
          className="group relative overflow-hidden rounded-3xl border border-white/[0.12] insight-mesh-olive p-7 sm:p-8 min-h-[290px] flex flex-col justify-between transition-transform duration-300 hover:-translate-y-0.5"
        >
          <div className="noise-grain absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <Badge tone="olive">Module 2 · CoIL 2000</Badge>
            <ArrowRight className="h-4 w-4 text-[#F4F4F1]/80 transition-transform group-hover:translate-x-1" />
          </div>
          <div className="relative z-10 flex flex-col gap-3 pt-16">
            <h2 className="font-display text-4xl sm:text-[42px] text-[#F4F4F1]">
              {hit1Lift} Hit@1 Lift Over Popularity
            </h2>
            <p className="text-sm text-[#F4F4F1]/85 leading-relaxed max-w-md">
              Holdings-only <code className="font-mono-tabular">EASE</code> (
              <span className="font-mono-tabular">
                {easeHit1 !== undefined ? formatFixed(easeHit1, 4) : "—"}
              </span>{" "}
              vs{" "}
              <span className="font-mono-tabular">
                {popHit1 !== undefined ? formatFixed(popHit1, 4) : "—"}
              </span>
              ) with zero leakage from dropped contribution columns (44–64) and deterministic
              cold-start rules.
            </p>
          </div>
        </Link>
      </section>

      {/* >>> Smoked KPI Strip (4 tiles) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          value={formatInt(manifest.pricing_n_policies)}
          label="French Motor Policies"
          sublabel={
            nGroups > 0
              ? `${formatInt(nGroups)} unique rating-factor groups (zero cross-fold leakage)`
              : "Unique rating-factor groups (freMTPL2)"
          }
          accentColor="var(--m1-accent)"
          fillRatio={0.92}
        />
        <MetricTile
          value={gapClosed !== undefined ? formatPct(gapClosed, 2) : "—"}
          label="GLM Gap Closed"
          sublabel="Poisson deviance closed by 5 frozen SHAP BonusMalus interactions"
          accentColor="var(--m1-series-int)"
          fillRatio={gapClosed ?? 0.2}
        />
        <MetricTile
          value={formatInt(manifest.recommender_n_customers)}
          label="CoIL 2000 Customers"
          sublabel="Dutch benchmark evaluated via 5-fold CV x 10 hide seeds"
          accentColor="var(--m2-accent)"
          fillRatio={0.78}
        />
        <MetricTile
          value="< 1e-9"
          label="Serving Parity"
          sublabel="Pure-NumPy FastAPI inference vs. ML pipeline on 1,000 synthetic rows"
          accentColor="var(--status-pass)"
          fillRatio={1.0}
        />
      </section>
    </div>
  );
}
