import { useState, type MouseEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";

export type LiquidGlassTone = "amber" | "olive";

const PALETTES: Record<
  LiquidGlassTone,
  {
    baseBg: string;
    orbA: string;
    orbB: string;
    orbC: string;
    spot: string;
  }
> = {
  amber: {
    baseBg: "#120906",
    orbA: "radial-gradient(circle, #FFF0CE 0%, #F59E0B 48%, rgba(217,91,22,0) 76%)",
    orbB: "radial-gradient(circle, #E05A17 0%, #8C2A12 50%, rgba(18,9,6,0) 78%)",
    orbC: "radial-gradient(circle, #D97706 0%, #4C150C 52%, rgba(18,9,6,0) 80%)",
    spot: "rgba(255, 240, 206, 0.22)",
  },
  olive: {
    baseBg: "#0D1008",
    orbA: "radial-gradient(circle, #F1F6CC 0%, #B8CC38 46%, rgba(60,74,18,0) 76%)",
    orbB: "radial-gradient(circle, #90A82B 0%, #2C3910 52%, rgba(13,16,8,0) 78%)",
    orbC: "radial-gradient(circle, #E8C56E 0%, #3E4718 50%, rgba(13,16,8,0) 80%)",
    spot: "rgba(241, 246, 204, 0.20)",
  },
};

export function LiquidGlassCard({
  to,
  tone,
  label,
  statement,
  footerMeta,
}: {
  to: string;
  tone: LiquidGlassTone;
  label: string;
  statement: ReactNode;
  footerMeta: string;
}) {
  const [spot, setSpot] = useState({ x: 50, y: 38, hovered: false });
  const p = PALETTES[tone];

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSpot({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
      hovered: true,
    });
  };

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      onMouseMove={onMove}
      onMouseLeave={() => setSpot((prev) => ({ ...prev, hovered: false }))}
      className="group relative min-h-[380px] rounded-[32px] overflow-hidden liquid-glass-bevel"
      style={{ backgroundColor: p.baseBg }}
    >
      {/* Painterly fluid light field (3 heavily blurred slow-drifting orbs) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-10 h-[340px] w-[300px] rounded-full blur-[55px] animate-orb-a opacity-90"
        style={{ background: p.orbA }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[18%] -left-16 h-[320px] w-[300px] rounded-full blur-[55px] animate-orb-b opacity-85"
        style={{ background: p.orbB }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-14 left-[22%] h-[280px] w-[320px] rounded-full blur-[55px] animate-orb-c opacity-75"
        style={{ background: p.orbC }}
      />

      {/* Pointer-tracking optical refraction highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.hovered ? 1 : 0.25,
          background: `radial-gradient(280px circle at ${spot.x}% ${spot.y}%, ${p.spot}, transparent 72%)`,
        }}
      />

      {/* Readability gradient pool at bottom + subtle top darkening */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,8,7,0.40) 0%, rgba(10,8,7,0.08) 38%, rgba(8,7,6,0.72) 100%)",
        }}
      />

      {/* Refractive SVG noise frost */}
      <div className="frost-grain absolute inset-0" aria-hidden="true" />

      {/* Specular rim brightening on hover */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[32px] border border-white/[0.16] group-hover:border-white/[0.34] transition-colors duration-300"
      />

      <Link
        to={to}
        className="relative z-10 flex h-full min-h-[380px] flex-col justify-between p-7 sm:p-8"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-[#FFF8EC]/90 tracking-[-0.01em]">
            {label}
          </span>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.24] bg-black/20 text-[#FFF8EC] backdrop-blur-md transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="flex flex-col gap-3 pt-20">
          <p className="text-2xl md:text-[26px] font-light leading-[1.24] tracking-[-0.015em] text-[#FFFBF4]">
            {statement}
          </p>
          <span className="text-xs text-[#FFF8EC]/70">{footerMeta}</span>
        </div>
      </Link>
    </motion.div>
  );
}
