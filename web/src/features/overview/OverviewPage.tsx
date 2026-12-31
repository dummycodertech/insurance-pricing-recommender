import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import {
  hashPhaseOffset,
  registerDomainWarpTarget,
  registerHeroElement,
} from "../../components/fx/domainWarpRegistry";
import { LetterParallaxHeading } from "../../components/fx/LetterParallaxHeading";
import { MagneticButton } from "../../components/fx/MagneticButton";
import { useSpotlight } from "../../components/fx/useSpotlight";
import { useResults } from "../../lib/artifacts";
import { prefersReducedMotion } from "../../lib/quality";
import { rendererManager } from "../../lib/rendererManager";
import { CrocusSplitDeck } from "./CrocusSplitDeck";
import { HeroStageConsole, type StageTab } from "./HeroStageConsole";

const HeroScene = lazy(() => import("../../components/fx/HeroScene"));

const LANE_A = ["freMTPL2", "Group split", "GLM / LightGBM", "Simulated market", "Quote API"];
const LANE_B = ["CoIL 2000", "Leakage excluded", "22×22 EASE", "Cold-start rules", "Recommend API"];

// >>> Subtle animated domain-warp ocean layer blended into the hero gradient (zero extra WebGL context)
function HeroOceanWarp() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return registerDomainWarpTarget({
      id: "hero-ocean-warp",
      tone: "ocean",
      phaseOffset: hashPhaseOffset("hero-ocean-warp"),
      radiusPx: 0,
      getElement: () => wrapRef.current,
      getCanvas: () => canvasRef.current,
    });
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
      style={{
        WebkitMaskImage:
          "linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.78) 58%, transparent 94%)",
        maskImage:
          "linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.78) 58%, transparent 94%)",
      }}
    >
      <canvas
        ref={canvasRef}
        width={160}
        height={120}
        className="block h-full w-full opacity-[0.44]"
        style={{ filter: "blur(18px) saturate(125%)", transform: "scale(1.06)" }}
      />
      <div className="frost-grain absolute inset-0" />
    </div>
  );
}

function StaticHeroFallback() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
      <svg
        viewBox="0 0 1440 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-90"
      >
        <defs>
          <linearGradient id="staticAmber" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D67A2F" stopOpacity="0.1" />
            <stop offset="30%" stopColor="#E79E05" stopOpacity="0.85" />
            <stop offset="70%" stopColor="#F4F1EA" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#D67A2F" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="staticLime" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6C7C28" stopOpacity="0.1" />
            <stop offset="30%" stopColor="#B9CC2F" stopOpacity="0.85" />
            <stop offset="70%" stopColor="#E6F099" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#6C7C28" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path
          d="M 0 448 C 280 420, 520 468, 760 440 C 1020 416, 1240 456, 1440 438"
          fill="none"
          stroke="url(#staticAmber)"
          strokeWidth="3"
        />
        <path
          d="M 0 460 C 280 432, 520 480, 760 452 C 1020 428, 1240 468, 1440 450"
          fill="none"
          stroke="url(#staticAmber)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <path
          d="M 0 524 C 300 546, 540 500, 780 528 C 1040 554, 1260 510, 1440 526"
          fill="none"
          stroke="url(#staticLime)"
          strokeWidth="3"
        />
        <path
          d="M 0 536 C 300 558, 540 512, 780 540 C 1040 566, 1260 522, 1440 538"
          fill="none"
          stroke="url(#staticLime)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
      </svg>
    </div>
  );
}

const MOTOR_STEPS: ReadonlyArray<{ n: string; title: string; body: string }> = [
  {
    n: "1",
    title: "Each insurer sets a price",
    body: "A uses a GLM, the traditional actuarial model. B uses LightGBM, a machine-learning model that can find combinations of risk factors on its own.",
  },
  {
    n: "2",
    title: "Drivers choose",
    body: "Each driver gets both prices. The cheaper one wins a larger share of that policy; how much larger depends on price sensitivity. No random draws. This step is simulated.",
  },
  {
    n: "3",
    title: "Claims come in",
    body: "We divide the real capped claims of each insurer's won share by the premiums it collected. That is the loss ratio. Above 100%, claims exceed premiums.",
  },
];

const CHART_INTRO_RANKING = {
  heading: "Which policy should this household see next?",
  body: "A separate experiment with different customers. It looks at the policies a household already holds and ranks the ones it doesn't.",
};

export function OverviewPage() {
  const { data: results } = useResults();
  const [stageTab, setStageTab] = useState<StageTab>("motor");
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const chartIntroRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const heroButtonsRef = useRef<HTMLDivElement | null>(null);
  const consoleWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef(0);
  const [heroFallback, setHeroFallback] = useState(() => rendererManager.getTier() === "static");
  const spotlight = useSpotlight();

  const handleFallbackChange = useCallback((useFb: boolean) => {
    setHeroFallback(useFb);
  }, []);

  // Register hero container so shared WebGL2 context clips E1/E6 strictly to hero
  useEffect(() => {
    registerHeroElement(heroSectionRef.current);
    return () => registerHeroElement(null);
  }, []);

  // >>> GSAP ScrollTrigger (lazy-loaded so entry JS stays lean; scroll-linked only)
  useEffect(() => {
    const section = heroSectionRef.current;
    const consoleEl = consoleWrapRef.current;
    const copyEl = heroCopyRef.current;
    const buttonsEl = heroButtonsRef.current;
    if (!section || !consoleEl) return;

    if (prefersReducedMotion()) {
      scrollProgressRef.current = 0;
      consoleEl.style.transform = "none";
      if (copyEl) copyEl.style.opacity = "1";
      if (buttonsEl) buttonsEl.style.opacity = "1";
      return;
    }

    let cancelled = false;
    let revert: (() => void) | null = null;

    Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ default: gsap }, { ScrollTrigger }]) => {
        if (cancelled || !heroSectionRef.current || !consoleWrapRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        const ctx = gsap.context(() => {
          // Scrub E1 curl-noise wave -> two isolated ribbons slowly so the swirl reads clearly
          ScrollTrigger.create({
            trigger: section,
            start: "top top",
            end: "+=1050",
            scrub: 0.75,
            onUpdate: (self) => {
              scrollProgressRef.current = self.progress;
              rendererManager.requestFrame();
            },
          });

          // Fade hero copy and buttons together as curl swirl opens
          const fadeTargets = [copyEl, buttonsEl].filter(
            (n): n is HTMLDivElement => n !== null,
          );
          if (fadeTargets.length > 0) {
            gsap.fromTo(
              fadeTargets,
              { opacity: 1, y: 0 },
              {
                opacity: 0,
                y: -36,
                ease: "none",
                scrollTrigger: {
                  trigger: section,
                  start: "top top",
                  end: "+=440",
                  scrub: 0.75,
                },
              },
            );
          }
        }, section);

        revert = () => ctx.revert();
      },
    );

    return () => {
      cancelled = true;
      revert?.();
    };
  }, []);

  return (
    <div className="flex flex-col pb-8 min-w-0">
      {/* Shared transparent WebGL2 canvas on "/" at z-[5] (god rays + particle wave) */}
      <Suspense fallback={null}>
        <HeroScene
          scrollProgressRef={scrollProgressRef}
          onFallbackChange={handleFallbackChange}
        />
      </Suspense>

      {/* Hero: NO z-index stacking context so z-0 bg sits BELOW z-[5] rays & wave */}
      <section
        ref={heroSectionRef}
        className="relative w-full min-h-[min(138svh,1260px)] overflow-x-clip -mt-[72px]"
      >
        {/* Layer 0: hero background gradient (steel to ink navy, fading cleanly to --page-base) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            background:
              "linear-gradient(180deg, transparent 72%, var(--page-base) 100%), linear-gradient(140deg, var(--hero-steel) 0%, var(--hero-blue) 38%, var(--hero-aqua) 74%, var(--page-base) 100%)",
          }}
        />

        {/* Layer 0b: subtle animated ocean domain-warp currents beneath rays & particle wave */}
        <HeroOceanWarp />

        {/* Fallback SVG ribbons when WebGL is static/unavailable */}
        {heroFallback && (
          <div className="pointer-events-none absolute inset-0 z-[5]">
            <StaticHeroFallback />
          </div>
        )}

        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-28 sm:pt-32 pb-12 flex flex-col items-center min-w-0">
          {/* Layer 4: original cream hero text (above rays & particle wave z-[5]) */}
          <div ref={heroCopyRef} className="relative z-10 flex flex-col items-center text-center max-w-4xl">
            <h1
              className="font-display font-semibold text-[var(--text)] leading-[1.04]"
              style={{ fontSize: "clamp(40px, 6.5vw, 88px)" }}
            >
              Price the risk. Then test the price.
            </h1>

            <p className="mt-6 max-w-xl text-base text-[#C3CEDB] leading-relaxed [text-wrap:balance]">
              A LightGBM motor pricing model competes against a GLM in a simulated two-insurer
              market. A separate recommender ranks unheld policies from what a household already
              has.
            </p>
          </div>

          {/* Layer 5: buttons (above headline & wave) */}
          <div
            ref={heroButtonsRef}
            className="relative z-30 mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            <MagneticButton>
              {(labelStyle) => (
                <Link
                  to="/pricing"
                  className="inline-flex items-center rounded-[8px] bg-[var(--text)] px-6 py-3 text-sm font-medium text-[var(--bg)] hover:bg-white transition-colors"
                >
                  <motion.span style={labelStyle} className="inline-flex items-center gap-2">
                    Launch Pricing Lab
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </motion.span>
                </Link>
              )}
            </MagneticButton>
            <Link
              to="/recommender"
              className="inline-flex items-center rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-1)]/80 px-6 py-3 text-sm font-medium text-[var(--text)] hover:border-[var(--lime)] transition-colors"
            >
              Open Recommender
            </Link>
          </div>

          {/* Chart section intro + flat panel (aligned left/right, NO background box) */}
          <div className="relative z-30 mt-28 sm:mt-48 w-full min-w-0">
            <div
              ref={chartIntroRef}
              className="mb-8 w-full text-left"
              style={{ textShadow: "0 1px 14px rgba(7, 8, 11, 0.95)" }}
            >
              {stageTab === "motor" ? (
                <>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text)] leading-tight">
                    Same drivers, two ways to price them
                  </h2>
                  <p className="mt-3 max-w-3xl text-[15px] text-[#E6ECF3] leading-relaxed">
                    Two insurers quote the same French drivers. What differs is the model that sets
                    each price. Drivers pick one, and we check whose prices cover its claims.
                  </p>
                  <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                    {MOTOR_STEPS.map((step) => (
                      <div key={step.n} className="border-t border-white/[0.22] pt-3">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono-tabular text-xs text-[#C3CEDB]">{step.n}.</span>
                          <h3 className="text-sm font-medium text-[var(--text)]">{step.title}</h3>
                        </div>
                        <p className="mt-1.5 text-sm text-[#D0DAE5] leading-relaxed">{step.body}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text)] leading-tight">
                    {CHART_INTRO_RANKING.heading}
                  </h2>
                  <p className="mt-3 max-w-3xl text-[15px] text-[#E6ECF3] leading-relaxed">
                    {CHART_INTRO_RANKING.body}
                  </p>
                </>
              )}
            </div>

            <div ref={consoleWrapRef} className="w-full min-w-0">
              <HeroStageConsole results={results} tab={stageTab} onTabChange={setStageTab} />
            </div>
          </div>
        </div>
      </section>

      {/* Section headline: E8 Letter Parallax (used ONCE; aligns dead center) */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20 sm:pt-24">
        <LetterParallaxHeading
          text="Two systems. No shared customers."
          className="font-display text-3xl sm:text-5xl font-semibold text-[var(--text)] text-center"
        />
      </div>

      {/* Bento (E9 DomainWarpCard) + stat tiles + real double-lift chart */}
      <div className="relative z-10">
        <CrocusSplitDeck results={results} />
      </div>

      {/* Architecture flow (E7 spotlight hover: highlights stage + whole track, dims other track to 30%) */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20">
        <div className="border-t border-[var(--line)] pt-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-medium text-[var(--text)]">System architecture</h2>
              <span className="text-xs text-[var(--text-2)]">
                Hover or focus a stage to isolate its track
              </span>
            </div>
            <Link
              to="/method"
              className="inline-flex items-center gap-1.5 text-sm text-[var(--text-2)] hover:text-[var(--text)] transition-colors"
            >
              Read method
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="flex flex-col gap-4" onPointerLeave={spotlight.clear}>
            <div
              className={`relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 transition-opacity duration-200 ${spotlight.activeGroup && spotlight.activeGroup !== "lane-a"
                ? "opacity-30"
                : "opacity-100"
                }`}
            >
              {/* Traveling data pulse connecting Track A stages (GPU transform only) */}
              <div
                aria-hidden="true"
                className="pointer-events-none hidden lg:block absolute inset-x-0 top-1/2 -translate-y-1/2 h-px overflow-hidden z-0"
              >
                <div className="absolute inset-0 bg-[var(--amber)]/20" />
                <div
                  className="animate-track-pulse h-[2px] w-1/5 -translate-y-[0.5px] rounded-full"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, var(--amber), #FFF1CC, transparent)",
                  }}
                />
              </div>
              {LANE_A.map((step, i) => {
                const id = `lane-a-${i}`;
                const focused = spotlight.isHighlighted(id);
                return (
                  <Link
                    key={step}
                    to={i <= 1 ? "/method" : "/pricing"}
                    {...spotlight.bindHandlers(id, "lane-a")}
                    onPointerUp={(e) => {
                      if (e.pointerType === "touch") {
                        spotlight.toggle(id, "lane-a");
                      }
                    }}
                    className={`relative z-10 rounded-[8px] border bg-[var(--surface-1)] px-4 py-3 text-sm text-[var(--text)] transition-colors duration-200 flex items-center justify-between gap-2 ${focused
                      ? "border-[var(--amber)]"
                      : "border-[var(--line)] hover:border-[var(--amber)]"
                      }`}
                  >
                    <span>{step}</span>
                    <span className="h-2 w-2 rounded-full bg-[var(--amber)] shrink-0" />
                  </Link>
                );
              })}
            </div>

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-[var(--line-strong)]" />
              <span className="text-xs text-[var(--text-2)] text-center">
                Separate datasets, countries, and modules
              </span>
              <div className="h-px flex-1 bg-[var(--line-strong)]" />
            </div>

            <div
              className={`relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 transition-opacity duration-200 ${spotlight.activeGroup && spotlight.activeGroup !== "lane-b"
                ? "opacity-30"
                : "opacity-100"
                }`}
            >
              {/* Traveling data pulse connecting Track B stages (GPU transform only) */}
              <div
                aria-hidden="true"
                className="pointer-events-none hidden lg:block absolute inset-x-0 top-1/2 -translate-y-1/2 h-px overflow-hidden z-0"
              >
                <div className="absolute inset-0 bg-[var(--lime)]/20" />
                <div
                  className="animate-track-pulse h-[2px] w-1/5 -translate-y-[0.5px] rounded-full"
                  style={{
                    animationDelay: "1.4s",
                    background:
                      "linear-gradient(90deg, transparent, var(--lime), #EEF5BE, transparent)",
                  }}
                />
              </div>
              {LANE_B.map((step, i) => {
                const id = `lane-b-${i}`;
                const focused = spotlight.isHighlighted(id);
                return (
                  <Link
                    key={step}
                    to={i <= 1 ? "/method" : "/recommender"}
                    {...spotlight.bindHandlers(id, "lane-b")}
                    onPointerUp={(e) => {
                      if (e.pointerType === "touch") {
                        spotlight.toggle(id, "lane-b");
                      }
                    }}
                    className={`relative z-10 rounded-[8px] border bg-[var(--surface-1)] px-4 py-3 text-sm text-[var(--text)] transition-colors duration-200 flex items-center justify-between gap-2 ${focused
                      ? "border-[var(--lime)]"
                      : "border-[var(--line)] hover:border-[var(--lime)]"
                      }`}
                  >
                    <span>{step}</span>
                    <span className="h-2 w-2 rounded-full bg-[var(--lime)] shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
