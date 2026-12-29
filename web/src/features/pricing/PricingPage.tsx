import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { useResults } from "../../lib/artifacts";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { QuoteWorkbench } from "./QuoteWorkbench";
import { SimulatedMarketLab } from "./SimulatedMarketLab";

type PricingTab = "quote" | "market" | "diagnostics";

const TABS: Array<{ key: PricingTab; label: string }> = [
  { key: "quote", label: "Quote Workbench" },
  { key: "market", label: "Simulated Market" },
  { key: "diagnostics", label: "Model Diagnostics" },
];

export function PricingPage() {
  const [tab, setTab] = useState<PricingTab>("quote");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-[#8A8F99]">Module 01 · freMTPL2 (France)</span>
          <Badge tone="simulated">SIMULATED</Badge>
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-normal text-[#ECEBE6]">
          Motor Pricing &amp; Simulated Market
        </h1>
        <p className="max-w-2xl text-sm text-[#8A8F99] leading-relaxed">
          Claim counts and amounts come from French motor third-party liability experience
          (freMTPL2). Customer price elasticity and insurer choice probabilities are simulated.
        </p>

        <div className="mt-2 flex gap-6 border-b border-[#1F2329] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative pb-2.5 text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                  active ? "text-[#ECEBE6] font-medium" : "text-[#8A8F99] hover:text-[#ECEBE6]"
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="pricing-tab-underline"
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#C7633B]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {tab === "quote" && <QuoteWorkbench />}

      {tab !== "quote" && loading && (
        <Card>
          <p className="text-xs text-[#666C77]">Loading committed results artifact...</p>
        </Card>
      )}

      {tab !== "quote" && error && (
        <Card>
          <p className="text-xs text-[#D48780]">{error}</p>
        </Card>
      )}

      {tab === "market" && results && <SimulatedMarketLab results={results} />}
      {tab === "diagnostics" && results && <DiagnosticsPanel results={results} />}
    </div>
  );
}
