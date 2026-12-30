import { lazy, Suspense, useState } from "react";
import { motion } from "framer-motion";
import { ApiErrorBox, ApiSkeleton } from "../../components/ApiState";
import { Badge } from "../../components/Primitives";
import { useResults } from "../../lib/artifacts";
import { BenchmarkDisclosure } from "./BenchmarkDisclosure";
import { RecommenderStudio } from "./RecommenderStudio";

const WarpCanvasHost = lazy(() => import("../../components/fx/WarpCanvasHost"));

type RecommenderTab = "studio" | "benchmark";

const TABS: Array<{ key: RecommenderTab; label: string }> = [
  { key: "studio", label: "Holdings Studio" },
  { key: "benchmark", label: "Offline benchmark" },
];

export function RecommenderPage() {
  const [tab, setTab] = useState<RecommenderTab>("studio");
  const { data: results, loading, error } = useResults();

  return (
    <div className="flex flex-col">
      <Suspense fallback={null}>
        <WarpCanvasHost routeKey="/recommender" />
      </Suspense>
      <div className="relative w-full overflow-hidden -mt-[72px] pt-28 pb-8 border-b border-[var(--line)]">
        <motion.span
          layoutId="domain-header-recommender"
          transition={{ duration: 0.42, ease: [0.65, 0, 0.35, 1] }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--lime)]/65 z-20"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(60% 95% at 18% 0%, rgba(185, 204, 47, 0.12), rgba(59, 42, 122, 0.07) 52%, transparent 100%)",
          }}
        />
        <header className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-[var(--text-2)]">CoIL 2000 · Netherlands · UCI id 125</span>
            <Badge tone="lime">EASE</Badge>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[var(--text)]">
            Dutch product recommender
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-2)] leading-relaxed">
            Ranks unheld policy types from current household holdings with a{" "}
            <span className="font-mono-tabular text-[var(--text)]">22×22</span> EASE matrix, or
            falls back to cold-start rules (rules, not ML) when no policies are held.
          </p>

          <div
            role="tablist"
            aria-label="Recommender sections"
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
                      layoutId="rec-tab"
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-[6px] bg-[var(--lime)]"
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
        {tab === "studio" && <RecommenderStudio />}

        {tab === "benchmark" && loading && <ApiSkeleton rows={5} />}

        {tab === "benchmark" && error && (
          <ApiErrorBox title="Could not load committed results" detail={error} />
        )}

        {tab === "benchmark" && results && <BenchmarkDisclosure results={results} />}
      </div>
    </div>
  );
}
