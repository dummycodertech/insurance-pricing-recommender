import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { VolumetricWaves } from "../../components/VolumetricWaves";
import { useResults } from "../../lib/artifacts";
import { CrocusSplitDeck } from "./CrocusSplitDeck";
import { HeroStageConsole } from "./HeroStageConsole";

const LANE_A = ["freMTPL2", "Group Split", "GLM / LGBM + 5 SHAP", "Simulated Market", "/api/quote"];
const LANE_B = ["CoIL 2000", "Drop 44–64", "22×22 EASE + 13 Rules", "Cold-Start Guard", "/api/recommend"];

export function OverviewPage() {
  const { data: results } = useResults();
  const heroRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const stageY = useTransform(scrollYProgress, [0, 0.7], [28, 0]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.55], [1, 0.45]);

  return (
    <div className="flex flex-col pb-8">
      {/* >>> Stage 1 — TokenEra x Volumetric Waves Monumental Hero */}
      <section
        ref={heroRef}
        className="relative w-full min-h-[96vh] overflow-hidden -mt-16 pt-28 sm:pt-36 pb-12"
      >
        <VolumetricWaves variant="hero" />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 flex flex-col items-center">
          <motion.div
            style={{ opacity: copyOpacity }}
            className="flex flex-col items-center text-center max-w-4xl"
          >
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-5xl md:text-7xl font-semibold tracking-tight leading-[1.03] text-[#F7F6F2]"
            >
              Motor Claim Pricing &amp; Policy Ranking.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="mt-6 max-w-2xl text-base sm:text-lg font-light text-[#C9C6BE] leading-relaxed"
            >
              Two strictly isolated applied-ML systems served through one pure-NumPy FastAPI
              runtime: freMTPL2 French motor pricing under simulated competition and CoIL 2000 Dutch
              product ranking.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
            >
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 rounded-full bg-[#F7F6F2] px-7 py-3.5 text-sm font-medium text-[#0A0B0D] hover:bg-white transition-colors"
              >
                Launch Pricing Lab
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
              <Link
                to="/recommender"
                className="inline-flex items-center rounded-full border border-white/[0.20] bg-[#0F1115]/55 px-7 py-3.5 text-sm font-medium text-[#F7F6F2] backdrop-blur-xl hover:border-[#B8CC38]/60 hover:bg-[#14170D]/70 transition-colors"
              >
                Open Recommender
              </Link>
            </motion.div>
          </motion.div>

          {/* Overlapping interactive dashboard stage with scroll-linked lift */}
          <motion.div style={{ y: stageY }} className="mt-14 sm:mt-16 w-full">
            <HeroStageConsole results={results} />
          </motion.div>
        </div>
      </section>

      {/* >>> Stage 2 — Signature Crocus Atmospheric Split Deck */}
      <CrocusSplitDeck results={results} />

      {/* >>> Stage 3 — Clean Architectural Isolation Spec */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-20 sm:pt-24">
        <div className="glass-panel rounded-[28px] p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-medium text-[#F7F6F2] tracking-[-0.015em]">
              System Isolation Architecture
            </h2>
            <Link
              to="/method"
              className="inline-flex items-center gap-1.5 text-xs text-[#A4A7AE] hover:text-[#F7F6F2] transition-colors"
            >
              Read technical method
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {LANE_A.map((step, i) => (
                <Link
                  key={step}
                  to={i <= 1 ? "/method" : "/pricing"}
                  className="rounded-xl border border-white/[0.08] bg-[#14100E]/75 px-3.5 py-3 text-xs text-[#F7F6F2] hover:border-[#E57A2E]/60 transition-colors flex items-center justify-between gap-2"
                >
                  <span>{step}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#E57A2E] shrink-0" />
                </Link>
              ))}
            </div>

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-white/[0.12]" />
              <span className="text-[11px] text-[#8A8F99] whitespace-nowrap">
                Zero shared customers · Zero cross-imports · CI enforced
              </span>
              <div className="h-px flex-1 bg-white/[0.12]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {LANE_B.map((step, i) => (
                <Link
                  key={step}
                  to={i <= 1 ? "/method" : "/recommender"}
                  className="rounded-xl border border-white/[0.08] bg-[#10130C]/75 px-3.5 py-3 text-xs text-[#F7F6F2] hover:border-[#B8CC38]/60 transition-colors flex items-center justify-between gap-2"
                >
                  <span>{step}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#B8CC38] shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
