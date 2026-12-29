import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { motion, useInView } from "framer-motion";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { CountUpNumber } from "../../components/AnimatedNumber";
import { Badge } from "../../components/Primitives";
import { manifest, useResults } from "../../lib/artifacts";
import { formatFixed, formatInt, formatSignedPp } from "../../lib/format";
import { ArchitectureBlueprint } from "./ArchitectureBlueprint";
import { TelemetryPreview } from "./TelemetryPreview";

const INVARIANTS = [
  "No Exposure or IDpol features",
  "SHA-256 group-safe splits",
  "Train-only fitting & caps",
  "Single matched-row claim def.",
  "PRICING ⊥ RECOMMENDER wall",
];

// >>> Pointer-tracking specular Insight Card
function SpotlightInsightCard({
  to,
  meshClass,
  spotColor,
  sparkPath,
  sparkColor,
  badgeTone,
  badgeLabel,
  metricValue,
  metricSub,
  headline,
  description,
}: {
  to: string;
  meshClass: string;
  spotColor: string;
  sparkPath: string;
  sparkColor: string;
  badgeTone: "simulated" | "olive";
  badgeLabel: string;
  metricValue: string;
  metricSub: string;
  headline: string;
  description: ReactNode;
}) {
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false });

  const onMove = (e: MouseEvent<HTMLAnchorElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  return (
    <Link
      to={to}
      onMouseMove={onMove}
      onMouseLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
      className="group relative overflow-hidden rounded-3xl border border-white/[0.12] p-7 sm:p-8 min-h-[320px] flex flex-col justify-between transition-transform duration-300 hover:-translate-y-0.5 bg-[#0E0F11]"
    >
      {/* Slow-drifting internal gradient layer */}
      <div
        aria-hidden="true"
        className={`absolute -inset-[12%] ${meshClass} mesh-drift pointer-events-none`}
      />
      <div className="noise-grain absolute inset-0" aria-hidden="true" />
      {/* Pointer-tracking specular border/surface spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${spot.x}% ${spot.y}%, ${spotColor}, transparent 70%)`,
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <Badge tone={badgeTone}>{badgeLabel}</Badge>
        <ArrowRight className="h-4 w-4 text-[#F4F4F1]/85 transition-transform group-hover:translate-x-1" />
      </div>

      {/* Self-drawing SVG sparkline on scroll */}
      <div className="relative z-10 mt-6 mb-2 h-14 w-full opacity-90">
        <svg viewBox="0 0 300 56" className="h-full w-full overflow-visible" fill="none">
          <motion.path
            d={sparkPath}
            stroke={sparkColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            whileInView={{ pathLength: 1, opacity: 1 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: 1.2, ease: "easeOut" }}
          />
        </svg>
      </div>

      <div className="relative z-10 flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="font-mono-tabular text-4xl sm:text-5xl font-light text-[#F4F4F1] tracking-tight">
            {metricValue}
          </span>
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#F4F4F1]/75">
            {metricSub}
          </span>
        </div>
        <h3 className="font-display text-2xl sm:text-3xl text-[#F4F4F1]">{headline}</h3>
        <p className="text-sm text-[#F4F4F1]/85 leading-relaxed max-w-md">{description}</p>
      </div>
    </Link>
  );
}

// >>> Animated dot-matrix KPI tile (Act 4)
function AnimatedKpiTile({
  value,
  format,
  staticText,
  label,
  sublabel,
  accentColor,
  fillRatio,
}: {
  value?: number;
  format?: (n: number) => string;
  staticText?: string;
  label: string;
  sublabel: string;
  accentColor: string;
  fillRatio: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const totalDots = 24;
  const activeCount = Math.max(1, Math.min(totalDots, Math.round(fillRatio * totalDots)));

  return (
    <div
      ref={ref}
      className="surface-obsidian rounded-2xl p-5 flex flex-col justify-between gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
          {label}
        </span>
        <span className="font-mono-tabular text-3xl sm:text-4xl font-light text-[var(--ink-primary)] tracking-tight">
          {staticText !== undefined
            ? staticText
            : value !== undefined && format
              ? <CountUpNumber value={value} format={format} />
              : "—"}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-12 gap-1" aria-hidden="true">
          {Array.from({ length: totalDots }).map((_, i) => (
            <motion.span
              key={i}
              initial={{ opacity: 0.15, scale: 0.7 }}
              animate={inView ? { opacity: 1, scale: 1 } : { opacity: 0.15, scale: 0.7 }}
              transition={{ duration: 0.28, delay: i * 0.015 }}
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: i < activeCount ? accentColor : "rgba(255,255,255,0.08)",
              }}
            />
          ))}
        </div>
        <span className="text-xs text-[var(--ink-secondary)] leading-snug">{sublabel}</span>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { data: results } = useResults();

  const b5 = results?.phase4_market.primary_market_glm_vs_lgbm.regimes.beta_5?.capped;
  const lrEdge = b5 ? formatSignedPp(b5.lr_a_minus_lr_b, 2) : "—";
  const lrA = b5 ? formatFixed(b5.insurer_a.loss_ratio, 4) : "—";
  const lrB = b5 ? formatFixed(b5.insurer_b.loss_ratio, 4) : "—";
  const profAM = b5
    ? `${b5.insurer_a.underwriting_profit >= 0 ? "+" : ""}${(b5.insurer_a.underwriting_profit / 1e6).toFixed(2)}M`
    : "—";
  const profBM = b5
    ? `${b5.insurer_b.underwriting_profit >= 0 ? "+" : ""}${(b5.insurer_b.underwriting_profit / 1e6).toFixed(2)}M`
    : "—";

  const easeHit1 = results?.phase5_recommender.full_coil2000_9822.models.ease?.hit1;
  const popHit1 = results?.phase5_recommender.full_coil2000_9822.models.popularity?.hit1;
  const hit1Lift =
    easeHit1 !== undefined && popHit1 !== undefined ? formatSignedPp(easeHit1 - popHit1, 2) : "—";

  const nGroups = results?.phase1_data_audit.split_summary
    ? Object.values(results.phase1_data_audit.split_summary).reduce((s, x) => s + x.n_groups, 0)
    : 0;
  const gapClosed = results?.phase3_interactions.gap_closed_poisson_deviance.gap_closed.point;

  // Build real normalized sparkline SVG paths from committed artifacts
  const marketSparkPath = (() => {
    const regimes = ["beta_2", "beta_5", "beta_10", "beta_20", "cheapest_wins"] as const;
    const pts = regimes
      .map((k) => results?.phase4_market.primary_market_glm_vs_lgbm.regimes[k]?.capped.lr_a_minus_lr_b)
      .filter((v): v is number => v !== undefined);
    if (pts.length < 2) return "M0 44 L75 34 L150 24 L225 18 L300 12";
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(max - min, 0.01);
    return pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * 300;
        const y = 48 - ((v - min) / span) * 38;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  })();

  const recSparkPath = (() => {
    const keys = ["popularity", "truncated_svd", "item_cosine", "ease", "logistic"] as const;
    const pts = keys
      .map((k) => results?.phase5_recommender.full_coil2000_9822.models[k]?.hit1)
      .filter((v): v is number => v !== undefined);
    if (pts.length < 2) return "M0 48 L75 44 L150 24 L225 14 L300 10";
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(max - min, 0.01);
    return pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * 300;
        const y = 48 - ((v - min) / span) * 38;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  })();

  return (
    <div className="flex flex-col gap-14 sm:gap-20">
      {/* >>> Act 1 — Cinematic Hero + Live Dual-Engine Telemetry Preview */}
      <section className="flex flex-col items-center text-center pt-4 sm:pt-8 gap-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <Badge tone="neutral">Applied ML Benchmark · Pure-NumPy FastAPI Serving</Badge>
        </motion.div>

        <h1 className="font-display text-5xl sm:text-7xl font-normal max-w-4xl text-[var(--ink-primary)] flex flex-col items-center">
          <span className="overflow-hidden block">
            <motion.span
              className="block"
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: "0%", opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              Two Isolated Insurance Systems,
            </motion.span>
          </span>
          <span className="overflow-hidden block">
            <motion.span
              className="block italic text-[#E8D9CA]"
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: "0%", opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            >
              Audited End to End.
            </motion.span>
          </span>
        </h1>

        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.18 }}
          className="max-w-2xl text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed"
        >
          French motor claim pricing and simulated price competition on{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">freMTPL2</code> — strictly
          separated from Dutch product recommendation on{" "}
          <code className="font-mono-tabular text-[var(--ink-primary)]">CoIL 2000</code>. Different
          customers, countries, models, and routes.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.26 }}
          className="flex flex-wrap items-center justify-center gap-3 pt-1"
        >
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
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="w-full pt-4 text-left"
        >
          <TelemetryPreview results={results} />
        </motion.div>
      </section>

      {/* >>> Act 2 — Upgraded Atmospheric Insight Cards */}
      <section className="flex flex-col gap-4">
        <div>
          <span className="text-[11px] font-mono-tabular uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Act 2 · Headline Findings
          </span>
          <h2 className="font-display text-3xl sm:text-5xl text-[var(--ink-primary)] mt-1">
            Measured Signal Under Honesty Controls
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SpotlightInsightCard
            to="/pricing"
            meshClass="insight-mesh-ember"
            spotColor="rgba(232,106,44,0.20)"
            sparkPath={marketSparkPath}
            sparkColor="#F7A47B"
            badgeTone="simulated"
            badgeLabel="Module 1 · Simulated Demand"
            metricValue={lrEdge}
            metricSub="LR_A − LR_B at β = 5"
            headline="Loss-Ratio Edge Across Elasticities"
            description={
              <>
                LightGBM captures lower-risk segments (LR{" "}
                <span className="font-mono-tabular">{lrB}</span>,{" "}
                <span className="font-mono-tabular">{profBM}</span> EUR), pushing GLM underwater (LR{" "}
                <span className="font-mono-tabular">{lrA}</span>,{" "}
                <span className="font-mono-tabular">{profAM}</span> EUR) across out-of-fold{" "}
                <code className="font-mono-tabular">freMTPL2</code> policies.
              </>
            }
          />

          <SpotlightInsightCard
            to="/recommender"
            meshClass="insight-mesh-olive"
            spotColor="rgba(197,218,66,0.18)"
            sparkPath={recSparkPath}
            sparkColor="#DCED74"
            badgeTone="olive"
            badgeLabel="Module 2 · CoIL 2000"
            metricValue={hit1Lift}
            metricSub="Hit@1 lift vs popularity"
            headline="Holdings-Only Ranking Without Leakage"
            description={
              <>
                <code className="font-mono-tabular">EASE</code> (
                <span className="font-mono-tabular">
                  {easeHit1 !== undefined ? formatFixed(easeHit1, 4) : "—"}
                </span>{" "}
                vs{" "}
                <span className="font-mono-tabular">
                  {popHit1 !== undefined ? formatFixed(popHit1, 4) : "—"}
                </span>
                ) with contribution columns (44–64) dropped unconditionally and deterministic
                cold-start rules.
              </>
            }
          />
        </div>
      </section>

      {/* >>> Act 3 — Interactive Dual-Lane Architecture & Isolation Blueprint */}
      <ArchitectureBlueprint />

      {/* >>> Act 4 — Animated KPI Rail & Verified 5-Invariant Strip */}
      <section className="flex flex-col gap-5">
        <div>
          <span className="text-[11px] font-mono-tabular uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Act 4 · Scale &amp; Verification Invariants
          </span>
          <h2 className="font-display text-3xl sm:text-5xl text-[var(--ink-primary)] mt-1">
            Reproducible From Raw Parquet to Pure NumPy
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <AnimatedKpiTile
            value={manifest.pricing_n_policies}
            format={(n) => formatInt(n)}
            label="French Motor Policies"
            sublabel={
              nGroups > 0
                ? `${formatInt(nGroups)} unique rating-factor groups (zero cross-fold leakage)`
                : "Unique rating-factor groups (freMTPL2)"
            }
            accentColor="var(--m1-accent)"
            fillRatio={0.92}
          />
          <AnimatedKpiTile
            value={gapClosed !== undefined ? gapClosed * 100 : undefined}
            format={(n) => `${n.toFixed(2)}%`}
            label="GLM Gap Closed"
            sublabel="Poisson deviance closed by 5 frozen SHAP BonusMalus interactions"
            accentColor="var(--m1-series-int)"
            fillRatio={gapClosed ?? 0.2}
          />
          <AnimatedKpiTile
            value={manifest.recommender_n_customers}
            format={(n) => formatInt(n)}
            label="CoIL 2000 Customers"
            sublabel="Dutch benchmark evaluated via 5-fold CV x 10 hide seeds"
            accentColor="var(--m2-accent)"
            fillRatio={0.78}
          />
          <AnimatedKpiTile
            staticText="< 1e-9"
            label="Serving Parity"
            sublabel="Pure-NumPy FastAPI inference vs. ML pipeline on 1,000 synthetic rows"
            accentColor="var(--status-pass)"
            fillRatio={1.0}
          />
        </div>

        <Link
          to="/audit"
          className="group surface-obsidian rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 hover:border-white/[0.20] transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {INVARIANTS.map((inv) => (
              <span
                key={inv}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[var(--ink-secondary)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#4ADE80] shrink-0" />
                {inv}
              </span>
            ))}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono-tabular text-[var(--ink-primary)] group-hover:translate-x-0.5 transition-transform">
            Audit Log
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </section>
    </div>
  );
}
