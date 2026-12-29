import { useState } from "react";
import { motion } from "framer-motion";
import { Badge, Card } from "../../components/Primitives";
import { useResults } from "../../lib/artifacts";
import { BenchmarkDisclosure } from "./BenchmarkDisclosure";
import { RecommenderStudio } from "./RecommenderStudio";

type RecommenderTab = "studio" | "benchmark";

const TABS: Array<{ key: RecommenderTab; label: string }> = [
  { key: "studio", label: "Interactive Studio" },
  { key: "benchmark", label: "Benchmark & D-022" },
];

export function RecommenderPage() {
  const [tab, setTab] = useState<RecommenderTab>("studio");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="olive">Module 2 · Netherlands · CoIL 2000</Badge>
          <Badge tone="rules">UCI id 125 · Non-commercial</Badge>
        </div>
        <h1 className="font-display text-4xl sm:text-6xl text-[var(--ink-primary)]">
          Dutch Product Recommender
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-secondary)] leading-relaxed">
          Suggests unheld policy types from current holdings via a{" "}
          <code className="font-mono-tabular">22x22</code>{" "}
          <code className="font-mono-tabular">EASE</code> matrix, or falls back to deterministic
          cold-start rules (<strong className="text-[#CBD5E1]">rules, not ML</strong>) when no
          holdings are selected. Isolated dataset, country, and catalog.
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
                    layoutId="rec-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[var(--m2-accent)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {tab === "studio" && <RecommenderStudio />}

      {tab === "benchmark" && loading && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--ink-muted)]">
            Loading committed results artifact...
          </p>
        </Card>
      )}

      {tab === "benchmark" && error && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--status-loss)]">{error}</p>
        </Card>
      )}

      {tab === "benchmark" && results && <BenchmarkDisclosure results={results} />}
    </div>
  );
}
