import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { QualityTier } from "../../lib/quality";
import { rendererManager } from "../../lib/rendererManager";
import {
  hashPhaseOffset,
  registerDomainWarpTarget,
  type DomainWarpTone,
} from "./domainWarpRegistry";

// >>> E9 Domain-Warped Feature Card
// When WebGL2 is active, registers its DOM element with HeroScene's shared
// WebGL2 context (one loop, one context per route). Falls back to a vivid
// static CSS gradient on static tier, reduced motion, or context loss.

const STATIC_GRADIENTS: Record<DomainWarpTone, string> = {
  amber:
    "radial-gradient(90% 80% at 78% 18%, #FFF1CC 0%, #E79E05 34%, #D67A2F 62%, #180A04 100%)",
  copper:
    "radial-gradient(92% 84% at 18% 12%, #F7D6B5 0%, #D67A2F 32%, #763012 64%, #140905 100%)",
  olive:
    "radial-gradient(90% 80% at 78% 18%, #EEF5BE 0%, #B9CC2F 34%, #5B6E1C 64%, #0B1006 100%)",
  moss:
    "radial-gradient(92% 84% at 16% 14%, #E2F0B2 0%, #8EA826 34%, #344A18 64%, #090E06 100%)",
  slate:
    "radial-gradient(92% 84% at 82% 14%, #E2EAF6 0%, #9AA3B5 32%, #3E4A60 64%, #0B0E14 100%)",
  twilight:
    "radial-gradient(95% 88% at 50% 0%, #CFC6F5 0%, #3B2A7A 34%, #161326 68%, #090A0F 100%)",
  ocean:
    "radial-gradient(95% 88% at 22% 14%, #B9DCEB 0%, #2A4866 32%, #0D3F47 64%, #070B12 100%)",
};

export interface DomainWarpCardProps {
  to: string;
  tone: DomainWarpTone;
  label: string;
  statement: ReactNode;
  footerMeta: string;
}

export function DomainWarpCard({
  to,
  tone,
  label,
  statement,
  footerMeta,
}: DomainWarpCardProps) {
  const reactId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const unsubTier = rendererManager.subscribeTier(setTier);
    const unsubStats = rendererManager.subscribeStats((s) => {
      if (s.activeRoute === "/") {
        setContextLost(s.contextLost);
      }
    });
    return () => {
      unsubTier();
      unsubStats();
    };
  }, []);

  useEffect(() => {
    if (tier === "static" || contextLost) return;
    return registerDomainWarpTarget({
      id: reactId,
      tone,
      phaseOffset: hashPhaseOffset(reactId),
      radiusPx: 28,
      getElement: () => cardRef.current,
      getCanvas: () => canvasRef.current,
    });
  }, [reactId, tone, tier, contextLost]);

  const useFallback = tier === "static" || contextLost;

  return (
    <motion.div
      ref={cardRef}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="group relative min-h-[360px] rounded-[28px] overflow-hidden isolate"
      style={{
        background: STATIC_GRADIENTS[tone],
        boxShadow:
          "inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 24px 56px rgba(0, 0, 0, 0.45)",
      }}
    >
      {/* In-DOM 160x120 canvas fed by HeroScene's single WebGL2 context (0px scroll lag) */}
      {!useFallback && (
        <canvas
          ref={canvasRef}
          width={160}
          height={120}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full z-0"
        />
      )}

      {/* Contrast scrim + optical frost: guarantees >= 4.5:1 even at brightest liquid caustic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          backdropFilter: "blur(24px) saturate(140%)",
          WebkitBackdropFilter: "blur(24px) saturate(140%)",
          background:
            "linear-gradient(180deg, rgba(7, 8, 11, 0.44) 0%, rgba(7, 8, 11, 0.14) 36%, rgba(7, 8, 11, 0.72) 74%, rgba(7, 8, 11, 0.88) 100%)",
        }}
      />

      {/* Fine 3% optical frost grain */}
      <div className="frost-grain absolute inset-0 z-[2]" aria-hidden="true" />

      {/* Subtle gradient border */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3] rounded-[28px] p-px"
        style={{
          background:
            tone === "amber"
              ? "linear-gradient(145deg, rgba(255, 241, 204, 0.42), rgba(231, 158, 5, 0.18) 45%, rgba(255, 255, 255, 0.08))"
              : "linear-gradient(145deg, rgba(238, 245, 190, 0.42), rgba(185, 204, 47, 0.18) 45%, rgba(255, 255, 255, 0.08))",
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />

      <Link
        to={to}
        className="relative z-10 flex h-full min-h-[360px] flex-col justify-between p-7 sm:p-8"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-[#F4F1EA]">{label}</span>
            {/* Shared-element accent bar expanding into destination header (clear of rounded corners) */}
            <motion.span
              layoutId={tone === "amber" ? "domain-header-pricing" : "domain-header-recommender"}
              transition={{ duration: 0.42, ease: [0.65, 0, 0.35, 1] }}
              aria-hidden="true"
              className="block h-[2px] w-10 rounded-full"
              style={{ backgroundColor: tone === "amber" ? "var(--amber)" : "var(--lime)" }}
            />
          </div>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.26] bg-black/25 text-[#F4F1EA] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0">
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="flex flex-col gap-3 pt-12">
          <p className="text-[22px] font-normal leading-[1.32] text-[#F4F1EA] [text-wrap:balance]">
            {statement}
          </p>
          <span className="text-xs text-[#E4E0D8]/85">{footerMeta}</span>
        </div>
      </Link>
    </motion.div>
  );
}
