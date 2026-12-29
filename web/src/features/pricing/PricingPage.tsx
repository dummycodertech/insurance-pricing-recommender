import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { useResults } from "../../lib/artifacts";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { QuoteWorkbench } from "./QuoteWorkbench";
import { SimulatedMarketLab } from "./SimulatedMarketLab";

type PricingTab = "quote" | "market" | "diagnostics";

const TABS: Array<{ key: PricingTab; label: string }> = [
  { key: "quote", label: "Live Quote" },
  { key: "market", label: "Simulated Market" },
  { key: "diagnostics", label: "Model Diagnostics" },
];

export function PricingPage() {
  const [tab, setTab] = useState<PricingTab>("quote");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="ember">Module 1 · France · freMTPL2</Badge>
          <Badge tone="simulated">Simulated Demand</Badge>
        </div>
        <h1 className="font-display text-4xl sm:text-6xl text-[var(--ink-primary)]">
          Motor Pricing &amp; Simulated Market
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-secondary)] leading-relaxed">
          Claims data is real French motor third-party liability experience (
          <code className="font-mono-tabular">freMTPL2</code>). Customer price elasticity and
          market choice probabilities are <strong className="text-[#FBBF24]">simulated</strong>.
        </p>

        <div className="pt-2 flex flex-wrap gap-1.5">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative rounded-full px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "text-[#070808]"
                    : "border border-white/[0.1] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="pricing-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[var(--m1-accent)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {tab === "quote" && <QuoteWorkbench />}

      {tab !== "quote" && loading && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--ink-muted)]">
            Loading committed results artifact...
          </p>
        </Card>
      )}

      {tab !== "quote" && error && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--status-loss)]">{error}</p>
        </Card>
      )}

      {tab === "market" && results && <SimulatedMarketLab results={results} />}
      {tab === "diagnostics" && results && <DiagnosticsPanel results={results} />}
    </div>
  );
}
