import { motion, useReducedMotion } from "framer-motion";
import { ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../components/Primitives";

interface LaneNode {
  title: string;
  sub: string;
  to: string;
}

const LANE_A: LaneNode[] = [
  { title: "freMTPL2", sub: "678,013 FR policies", to: "/audit" },
  { title: "Group Split", sub: "SHA-256 · 0% twins", to: "/audit" },
  { title: "GLM + LGBM", sub: "+ 5 SHAP pairs", to: "/pricing" },
  { title: "Simulated Market", sub: "β=2..20 · controls", to: "/pricing" },
  { title: "/api/quote", sub: "pure-NumPy JSON", to: "/pricing" },
];

const LANE_B: LaneNode[] = [
  { title: "CoIL 2000", sub: "9,822 NL customers", to: "/audit" },
  { title: "Drop 44–64", sub: "no contrib. leakage", to: "/audit" },
  { title: "22×22 EASE", sub: "D-022 vs Logistic", to: "/recommender" },
  { title: "Cold-Start Rules", sub: "rules, not ML", to: "/recommender" },
  { title: "/api/recommend", sub: "holdings + needs", to: "/recommender" },
];

function PipelineLane({
  nodes,
  accent,
  label,
  badgeTone,
  pulseDuration,
  delayOffset,
}: {
  nodes: LaneNode[];
  accent: string;
  label: string;
  badgeTone: "ember" | "olive";
  pulseDuration: number;
  delayOffset: number;
}) {
  const reduced = useReducedMotion();

  return (
    <div className="relative rounded-2xl border border-white/[0.08] bg-[rgba(12,13,15,0.78)] p-4 sm:p-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Badge tone={badgeTone}>{label}</Badge>
        <span className="font-mono-tabular text-[10px] text-[var(--ink-muted)]">
          click any node to inspect
        </span>
      </div>

      {/* Traveling light pulse track (desktop horizontal) */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="hidden lg:block absolute top-1/2 left-4 right-4 -translate-y-1/2 h-px bg-white/[0.10] overflow-hidden pointer-events-none"
        >
          {!reduced && (
            <motion.div
              className="h-full w-28"
              style={{
                background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
              }}
              animate={{ x: ["-20%", "850%"] }}
              transition={{
                duration: pulseDuration,
                repeat: Infinity,
                ease: "linear",
                delay: delayOffset,
              }}
            />
          )}
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {nodes.map((node, idx) => (
            <Link
              key={node.title}
              to={node.to}
              className="group rounded-xl border border-white/[0.09] bg-[#0B0C0E] px-3 py-3 transition-all hover:border-white/[0.24] hover:-translate-y-0.5 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono-tabular text-[9px] text-[var(--ink-muted)]">
                  0{idx + 1}
                </span>
                <span
                  className="h-1.5 w-1.5 rounded-full opacity-70 group-hover:opacity-100 transition-opacity"
                  style={{ backgroundColor: accent }}
                />
              </div>
              <span className="text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap">
                {node.title}
              </span>
              <span className="font-mono-tabular text-[10px] text-[var(--ink-muted)]">
                {node.sub}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ArchitectureBlueprint() {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-mono-tabular uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Act 3 · Architecture &amp; Isolation Blueprint
          </span>
          <h2 className="font-display text-3xl sm:text-5xl text-[var(--ink-primary)] mt-1">
            Two Pipelines, One Enforced Wall
          </h2>
        </div>
        <Link
          to="/audit"
          className="text-xs font-mono-tabular text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-4 decoration-white/20"
        >
          Inspect CI &amp; data gates →
        </Link>
      </div>

      <div className="flex flex-col gap-3">
        <PipelineLane
          nodes={LANE_A}
          accent="#E86A2C"
          label="Lane A · French Motor Pricing (Ember)"
          badgeTone="ember"
          pulseDuration={4.2}
          delayOffset={0}
        />

        {/* CI Isolation Barrier */}
        <Link
          to="/audit"
          className="group flex flex-wrap items-center justify-center gap-2.5 rounded-full border border-dashed border-white/[0.18] bg-[rgba(14,15,17,0.85)] px-4 py-2 text-[10px] sm:text-[11px] font-mono-tabular uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:border-white/[0.34] hover:text-[var(--ink-primary)] transition-colors"
        >
          <ShieldAlert className="h-3.5 w-3.5 text-[#4ADE80]" />
          <span>CI Isolation Barrier · check_ui_isolation.mjs</span>
          <span className="hidden sm:inline text-[var(--ink-muted)]">
            0 cross-imports · 0 currency in recommender · 0 weight JSONs in dist/
          </span>
        </Link>

        <PipelineLane
          nodes={LANE_B}
          accent="#C5DA42"
          label="Lane B · Dutch Product Recommender (Olive)"
          badgeTone="olive"
          pulseDuration={4.8}
          delayOffset={1.2}
        />
      </div>
    </section>
  );
}
