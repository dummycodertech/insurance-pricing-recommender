import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { useResults } from "../../lib/artifacts";
import { BenchmarkDisclosure } from "./BenchmarkDisclosure";
import { RecommenderStudio } from "./RecommenderStudio";

type RecommenderTab = "studio" | "benchmark";

const TABS: Array<{ key: RecommenderTab; label: string }> = [
  { key: "studio", label: "Interactive Studio" },
  { key: "benchmark", label: "Offline Benchmark & D-022" },
];

export function RecommenderPage() {
  const [tab, setTab] = useState<RecommenderTab>("studio");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-[#8A8F99]">Module 02 · CoIL 2000 (Netherlands)</span>
          <Badge tone="rules">UCI ID 125 · NON-COMMERCIAL</Badge>
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-normal text-[#ECEBE6]">
          Dutch Product Recommender
        </h1>
        <p className="max-w-2xl text-sm text-[#8A8F99] leading-relaxed">
          Ranks unheld policy types from current holdings using a{" "}
          <span className="font-mono-tabular text-[#ECEBE6]">22×22</span> EASE matrix, or falls
          back to deterministic cold-start rules (<strong className="text-[#C9C6BE]">rules, not ML</strong>)
          when no holdings are selected.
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
                    layoutId="rec-tab-underline"
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#689882]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {tab === "studio" && <RecommenderStudio />}

      {tab === "benchmark" && loading && (
        <Card>
          <p className="text-xs text-[#666C77]">Loading committed results artifact...</p>
        </Card>
      )}

      {tab === "benchmark" && error && (
        <Card>
          <p className="text-xs text-[#D48780]">{error}</p>
        </Card>
      )}

      {tab === "benchmark" && results && <BenchmarkDisclosure results={results} />}
    </div>
  );
}
