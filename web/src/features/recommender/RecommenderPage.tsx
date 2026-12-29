import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { VolumetricWaves } from "../../components/VolumetricWaves";
import { useResults } from "../../lib/artifacts";
import { BenchmarkDisclosure } from "./BenchmarkDisclosure";
import { RecommenderStudio } from "./RecommenderStudio";

type RecommenderTab = "studio" | "benchmark";

const TABS: Array<{ key: RecommenderTab; label: string }> = [
  { key: "studio", label: "Holdings Studio" },
  { key: "benchmark", label: "Offline Benchmark & D-022" },
];

export function RecommenderPage() {
  const [tab, setTab] = useState<RecommenderTab>("studio");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col">
      {/* Subtle smoked-olive VolumetricWaves crest behind page header */}
      <div className="relative w-full overflow-hidden -mt-16 pt-24 pb-8">
        <div className="absolute inset-x-0 top-0 h-56 pointer-events-none">
          <VolumetricWaves variant="recommender" />
        </div>
        <header className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-[#D6E671]">CoIL 2000 · Netherlands · UCI id 125</span>
            <Badge tone="olive">EASE</Badge>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F7F6F2]">
            Dutch Product Recommender
          </h1>
          <p className="max-w-2xl text-sm font-light text-[#C9C6BE] leading-relaxed">
            Ranks unheld policy types from current holdings via a{" "}
            <span className="font-mono-tabular text-[#F7F6F2]">22×22</span> EASE matrix, or falls
            back to deterministic cold-start rules (rules, not ML) when no holdings are selected.
          </p>

          <div className="pt-3 inline-flex self-start items-center gap-1 rounded-full border border-white/[0.12] bg-[#0C0E0A]/80 p-1 backdrop-blur-xl">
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
                      layoutId="rec-tab"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-[#B8CC38]"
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
        {tab === "studio" && <RecommenderStudio />}

        {tab === "benchmark" && loading && (
          <Card>
            <p className="text-xs text-[#6F747D]">Loading committed results artifact...</p>
          </Card>
        )}

        {tab === "benchmark" && error && (
          <Card>
            <p className="text-xs text-[#EEA197]">{error}</p>
          </Card>
        )}

        {tab === "benchmark" && results && <BenchmarkDisclosure results={results} />}
      </div>
    </div>
  );
}
