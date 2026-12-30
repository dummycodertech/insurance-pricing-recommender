import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { QualityTier } from "../../lib/quality";
import { rendererManager } from "../../lib/rendererManager";
import { registerDomainWarpTarget, type DomainWarpTone } from "./domainWarpRegistry";

// >>> E9 Domain-Warped Feature Card
// When WebGL2 is active, registers its DOM element with HeroScene's shared
// WebGL2 context (one loop, one context per route). Falls back to a vivid
// static CSS gradient on static tier, reduced motion, or context loss.

const STATIC_GRADIENTS: Record<DomainWarpTone, string> = {
  amber:
    "radial-gradient(90% 80% at 78% 18%, #FFF1CC 0%, #E79E05 34%, #D67A2F 62%, #180A04 100%)",
  olive:
    "radial-gradient(90% 80% at 78% 18%, #EEF5BE 0%, #B9CC2F 34%, #5B6E1C 64%, #0B1006 100%)",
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
      radiusPx: 28,
      getElement: () => cardRef.current,
    });
  }, [reactId, tone, tier, contextLost]);

  const useFallback = tier === "static" || contextLost;

  return (
    <motion.div
      ref={cardRef}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="group relative min-h-[360px] rounded-[28px] overflow-hidden"
      style={{
        background: useFallback ? STATIC_GRADIENTS[tone] : "transparent",
        backdropFilter: "blur(24px) saturate(140%)",
        WebkitBackdropFilter: "blur(24px) saturate(140%)",
        boxShadow:
          "inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 24px 56px rgba(0, 0, 0, 0.45)",
      }}
    >
      {/* Contrast scrim: guarantees >= 4.5:1 even at brightest liquid caustic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(7, 8, 11, 0.44) 0%, rgba(7, 8, 11, 0.14) 36%, rgba(7, 8, 11, 0.72) 74%, rgba(7, 8, 11, 0.88) 100%)",
        }}
      />

      {/* Fine 3% optical frost grain */}
      <div className="frost-grain absolute inset-0" aria-hidden="true" />

      {/* Subtle gradient border */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[28px] p-px"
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

      {/* Shared-element accent ribbon expanding into destination route header */}
      <motion.span
        layoutId={tone === "amber" ? "domain-header-pricing" : "domain-header-recommender"}
        transition={{ duration: 0.42, ease: [0.65, 0, 0.35, 1] }}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20"
        style={{ backgroundColor: tone === "amber" ? "var(--amber)" : "var(--lime)" }}
      />

      <Link
        to={to}
        className="relative z-10 flex h-full min-h-[360px] flex-col justify-between p-7 sm:p-8"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-[#F4F1EA]">{label}</span>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.26] bg-black/25 text-[#F4F1EA] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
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
