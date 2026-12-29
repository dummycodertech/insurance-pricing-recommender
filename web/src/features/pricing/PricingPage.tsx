import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { VolumetricWaves } from "../../components/VolumetricWaves";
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
      {/* Subtle molten-amber VolumetricWaves crest behind page header */}
      <div className="relative w-full overflow-hidden -mt-16 pt-24 pb-8">
        <div className="absolute inset-x-0 top-0 h-56 pointer-events-none">
          <VolumetricWaves variant="pricing" />
        </div>
        <header className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-[#F6B274]">freMTPL2 · France</span>
            <Badge tone="simulated">Simulated</Badge>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F7F6F2]">
            Motor Pricing &amp; Simulated Market
          </h1>
          <p className="max-w-2xl text-sm font-light text-[#C9C6BE] leading-relaxed">
            Claims data is real French motor third-party liability experience (freMTPL2). Customer
            price elasticity and market choice probabilities are simulated.
          </p>

          <div className="pt-3 inline-flex self-start items-center gap-1 rounded-full border border-white/[0.12] bg-[#0D0F13]/80 p-1 backdrop-blur-xl">
            {TABS.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`relative rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active ? "text-[#0A0B0D]" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pricing-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-[#F59E0B]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </header>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-2 flex flex-col gap-6">
        {tab === "quote" && <QuoteWorkbench />}

        {tab !== "quote" && loading && (
          <Card>
            <p className="text-xs text-[#6F747D]">Loading committed results artifact...</p>
          </Card>
        )}

        {tab !== "quote" && error && (
          <Card>
            <p className="text-xs text-[#EEA197]">{error}</p>
          </Card>
        )}

        {tab === "market" && results && <SimulatedMarketLab results={results} />}
        {tab === "diagnostics" && results && <DiagnosticsPanel results={results} />}
      </div>
    </div>
  );
}
