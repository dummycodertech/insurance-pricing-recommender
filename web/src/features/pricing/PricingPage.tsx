import { useState } from "react";
import { motion } from "framer-motion";
import { ApiErrorBox, ApiSkeleton } from "../../components/ApiState";
import { Badge } from "../../components/Primitives";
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
    <div className="flex flex-col">
      <div className="relative w-full overflow-hidden -mt-[72px] pt-28 pb-8 border-b border-[var(--line)]">
        <motion.span
          layoutId="domain-header-pricing"
          transition={{ duration: 0.42, ease: [0.65, 0, 0.35, 1] }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--amber)]/65 z-20"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(60% 95% at 18% 0%, rgba(231, 158, 5, 0.14), rgba(59, 42, 122, 0.08) 52%, transparent 100%)",
          }}
        />
        <header className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-[var(--text-2)]">freMTPL2 · France</span>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[var(--text)]">
            Motor pricing &amp; simulated market
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-2)] leading-relaxed">
            Claims data comes from French motor third-party liability experience (freMTPL2).
            Customer price elasticity is assumed, not observed.
          </p>

          <div
            role="tablist"
            aria-label="Pricing sections"
            className="mt-3 inline-flex w-fit self-start flex-wrap items-center gap-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-1)]/90 p-1"
          >
            {TABS.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`relative inline-flex items-center justify-center rounded-[6px] px-4 py-2 text-xs font-medium leading-none whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-[var(--text)] focus-visible:outline-offset-2 ${
                    active ? "text-[var(--bg)]" : "text-[var(--text-2)] hover:text-[var(--text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pricing-tab"
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-[6px] bg-[var(--amber)]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </header>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-8 flex flex-col gap-8">
        {tab === "quote" && <QuoteWorkbench />}

        {tab !== "quote" && loading && <ApiSkeleton rows={5} />}

        {tab !== "quote" && error && (
          <ApiErrorBox title="Could not load committed results" detail={error} />
        )}

        {tab === "market" && results && <SimulatedMarketLab results={results} />}
        {tab === "diagnostics" && results && <DiagnosticsPanel results={results} />}
      </div>
    </div>
  );
}
