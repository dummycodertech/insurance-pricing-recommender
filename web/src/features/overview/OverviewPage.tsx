import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { VolumetricWaves } from "../../components/VolumetricWaves";
import { useResults } from "../../lib/artifacts";
import { CrocusSplitDeck } from "./CrocusSplitDeck";
import { HeroStageConsole } from "./HeroStageConsole";

const LANE_A = ["freMTPL2", "Group split", "GLM / LightGBM", "Simulated market", "Quote API"];
const LANE_B = ["CoIL 2000", "Leakage excluded", "22×22 EASE", "Cold-start rules", "Recommend API"];

export function OverviewPage() {
  const { data: results } = useResults();

  return (
    <div className="flex flex-col pb-8 min-w-0">
      {/* Hero (100svh; existing VolumetricWaves left untouched until Phase 2 E1/E6) */}
      <section className="relative w-full min-h-[100svh] overflow-hidden -mt-[72px] pt-28 sm:pt-32 pb-12">
        <VolumetricWaves variant="hero" />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col items-center min-w-0">
          <div className="flex flex-col items-center text-center max-w-4xl">
            <h1
              className="font-display font-semibold text-[var(--text)] leading-[1.04]"
              style={{ fontSize: "clamp(40px, 6.5vw, 88px)" }}
            >
              Price the risk. Then test the price.
            </h1>

            <p className="mt-6 max-w-xl text-base text-[var(--text-2)] leading-relaxed [text-wrap:balance]">
              A LightGBM motor pricing model competes against a GLM in a simulated two-insurer
              market. A separate recommender ranks unheld policies from what a household already
              has.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 rounded-[8px] bg-[var(--text)] px-6 py-3 text-sm font-medium text-[var(--bg)] hover:bg-white transition-colors"
              >
                Launch Pricing Lab
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
              <Link
                to="/recommender"
                className="inline-flex items-center rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-1)]/80 px-6 py-3 text-sm font-medium text-[var(--text)] hover:border-[var(--lime)] transition-colors"
              >
                Open Recommender
              </Link>
            </div>
          </div>

          <div className="mt-12 sm:mt-16 w-full min-w-0">
            <HeroStageConsole results={results} />
          </div>
        </div>
      </section>

      {/* Section headline (prepared for Phase 3 E8 Letter Parallax) */}
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20 sm:pt-24">
        <h2
          aria-label="Two systems. No shared customers."
          className="font-display text-3xl sm:text-5xl font-semibold text-[var(--text)] text-center"
        >
          Two systems. No shared customers.
        </h2>
      </div>

      {/* Bento + stat tiles + real double-lift chart */}
      <CrocusSplitDeck results={results} />

      {/* Architecture flow */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20">
        <div className="border-t border-[var(--line)] pt-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-medium text-[var(--text)]">System architecture</h2>
            <Link
              to="/method"
              className="inline-flex items-center gap-1.5 text-sm text-[var(--text-2)] hover:text-[var(--text)] transition-colors"
            >
              Read method
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {LANE_A.map((step, i) => (
                <Link
                  key={step}
                  to={i <= 1 ? "/method" : "/pricing"}
                  className="rounded-[8px] border border-[var(--line)] bg-[var(--surface-1)] px-4 py-3 text-sm text-[var(--text)] hover:border-[var(--amber)] transition-colors flex items-center justify-between gap-2"
                >
                  <span>{step}</span>
                  <span className="h-2 w-2 rounded-full bg-[var(--amber)] shrink-0" />
                </Link>
              ))}
            </div>

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-[var(--line-strong)]" />
              <span className="text-xs text-[var(--text-2)] text-center">
                Separate datasets, countries, and modules
              </span>
              <div className="h-px flex-1 bg-[var(--line-strong)]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {LANE_B.map((step, i) => (
                <Link
                  key={step}
                  to={i <= 1 ? "/method" : "/recommender"}
                  className="rounded-[8px] border border-[var(--line)] bg-[var(--surface-1)] px-4 py-3 text-sm text-[var(--text)] hover:border-[var(--lime)] transition-colors flex items-center justify-between gap-2"
                >
                  <span>{step}</span>
                  <span className="h-2 w-2 rounded-full bg-[var(--lime)] shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
