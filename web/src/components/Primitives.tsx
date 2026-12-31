import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useLocation } from "react-router-dom";
import type { QualityTier } from "../lib/quality";
import { rendererManager } from "../lib/rendererManager";
import { hashPhaseOffset, registerDomainWarpTarget } from "./fx/domainWarpRegistry";

// >>> Panel primitive (radius 16px, hairline border, token colors only)
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`panel-surface p-6 ${className}`}>{children}</div>;
}

// >>> Optical frosted-glass card matching DomainWarpCard material (zero extra WebGL context)
export type GlassTone = "amber" | "copper" | "olive" | "moss" | "slate" | "twilight" | "ocean";

const GLASS_GRADIENTS: Record<GlassTone, string> = {
  amber:
    "radial-gradient(92% 84% at 84% 12%, rgba(255, 241, 204, 0.88) 0%, rgba(231, 158, 5, 0.78) 28%, rgba(168, 86, 18, 0.62) 58%, #160A04 100%)",
  copper:
    "radial-gradient(92% 84% at 18% 12%, rgba(247, 214, 181, 0.72) 0%, rgba(214, 122, 47, 0.72) 32%, rgba(118, 48, 18, 0.62) 64%, #140905 100%)",
  olive:
    "radial-gradient(92% 84% at 84% 12%, rgba(238, 245, 190, 0.80) 0%, rgba(185, 204, 47, 0.70) 30%, rgba(76, 96, 22, 0.62) 62%, #0B1006 100%)",
  moss:
    "radial-gradient(92% 84% at 16% 14%, rgba(226, 240, 178, 0.66) 0%, rgba(142, 168, 38, 0.64) 34%, rgba(52, 74, 24, 0.60) 64%, #090E06 100%)",
  slate:
    "radial-gradient(92% 84% at 82% 14%, rgba(226, 234, 246, 0.62) 0%, rgba(154, 163, 181, 0.56) 32%, rgba(62, 74, 96, 0.58) 64%, #0B0E14 100%)",
  twilight:
    "radial-gradient(95% 88% at 50% 0%, rgba(176, 164, 232, 0.42) 0%, rgba(59, 42, 122, 0.54) 34%, rgba(22, 19, 38, 0.78) 68%, #090A0F 100%)",
  ocean:
    "radial-gradient(96% 88% at 18% 12%, rgba(185, 220, 235, 0.34) 0%, rgba(42, 72, 102, 0.56) 34%, rgba(13, 63, 71, 0.50) 64%, #070B12 100%)",
};

const GLASS_BORDERS: Record<GlassTone, string> = {
  amber:
    "linear-gradient(145deg, rgba(255, 241, 204, 0.42), rgba(231, 158, 5, 0.22) 45%, rgba(255, 255, 255, 0.08))",
  copper:
    "linear-gradient(145deg, rgba(247, 214, 181, 0.38), rgba(214, 122, 47, 0.22) 45%, rgba(255, 255, 255, 0.08))",
  olive:
    "linear-gradient(145deg, rgba(238, 245, 190, 0.42), rgba(185, 204, 47, 0.22) 45%, rgba(255, 255, 255, 0.08))",
  moss:
    "linear-gradient(145deg, rgba(226, 240, 178, 0.36), rgba(142, 168, 38, 0.20) 45%, rgba(255, 255, 255, 0.08))",
  slate:
    "linear-gradient(145deg, rgba(226, 234, 246, 0.34), rgba(154, 163, 181, 0.20) 45%, rgba(255, 255, 255, 0.08))",
  twilight:
    "linear-gradient(145deg, rgba(196, 186, 242, 0.34), rgba(92, 74, 168, 0.20) 45%, rgba(255, 255, 255, 0.08))",
  ocean:
    "linear-gradient(145deg, rgba(185, 220, 235, 0.36), rgba(42, 72, 102, 0.24) 45%, rgba(255, 255, 255, 0.08))",
};

const GLASS_SCRIMS: Record<"feature" | "workspace", string> = {
  feature:
    "linear-gradient(180deg, rgba(7, 8, 11, 0.46) 0%, rgba(7, 8, 11, 0.28) 38%, rgba(7, 8, 11, 0.72) 78%, rgba(7, 8, 11, 0.88) 100%)",
  workspace:
    "linear-gradient(180deg, rgba(7, 8, 11, 0.66) 0%, rgba(7, 8, 11, 0.56) 42%, rgba(7, 8, 11, 0.80) 82%, rgba(7, 8, 11, 0.90) 100%)",
};

export function GlassCard({
  tone,
  intensity = "workspace",
  children,
  className = "",
  innerClassName = "",
}: {
  tone: GlassTone;
  intensity?: "feature" | "workspace";
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  const reactId = useId();
  const { pathname } = useLocation();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tier, setTier] = useState<QualityTier>(() => rendererManager.getTier());
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const unsubTier = rendererManager.subscribeTier(setTier);
    const unsubStats = rendererManager.subscribeStats((s) => {
      if (s.activeRoute === pathname) {
        setContextLost(s.contextLost);
      }
    });
    return () => {
      unsubTier();
      unsubStats();
    };
  }, [pathname]);

  useEffect(() => {
    if (tier === "static" || contextLost) return;
    return registerDomainWarpTarget({
      id: reactId,
      tone,
      phaseOffset: hashPhaseOffset(reactId),
      radiusPx: 24,
      getElement: () => cardRef.current,
      getCanvas: () => canvasRef.current,
    });
  }, [reactId, tone, tier, contextLost]);

  const useFallback = tier === "static" || contextLost;

  return (
    <div
      ref={cardRef}
      className={`relative rounded-[24px] overflow-hidden isolate ${className}`}
      style={{
        background: GLASS_GRADIENTS[tone],
        boxShadow:
          "inset 0 1px 0 rgba(255, 255, 255, 0.26), 0 22px 50px rgba(0, 0, 0, 0.42)",
      }}
    >
      {!useFallback && (
        <canvas
          ref={canvasRef}
          width={160}
          height={120}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full z-0"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          backdropFilter: "blur(24px) saturate(135%)",
          WebkitBackdropFilter: "blur(24px) saturate(135%)",
          background: GLASS_SCRIMS[intensity],
        }}
      />
      <div className="frost-grain absolute inset-0 z-[2]" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3] rounded-[24px] p-px"
        style={{
          background: GLASS_BORDERS[tone],
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div className={`relative z-10 h-full ${innerClassName}`}>{children}</div>
    </div>
  );
}

// >>> Functional honesty chips only (min 12px text)
export type BadgeTone = "simulated" | "rules" | "amber" | "lime" | "pass" | "loss" | "neutral";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  simulated: "bg-[var(--amber-soft)] border-[var(--amber-border)] text-[var(--amber)]",
  rules: "bg-[var(--slate-soft)] border-[var(--slate-border)] text-[var(--text)]",
  amber: "bg-[var(--amber-soft)] border-[var(--amber-border)] text-[var(--amber)]",
  lime: "bg-[var(--lime-soft)] border-[var(--lime-border)] text-[var(--lime)]",
  pass: "bg-[var(--pass-soft)] border-[var(--pass-border)] text-[var(--pass)]",
  loss: "bg-[var(--loss-soft)] border-[var(--loss-border)] text-[var(--loss)]",
  neutral: "bg-transparent border-[var(--line-strong)] text-[var(--text-2)]",
};

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-[8px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap leading-snug ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

// >>> Clean custom-chevron select (radius 8px)
export function CleanSelect({
  id,
  value,
  onChange,
  options,
  focusClass = "focus:border-[var(--amber)]",
  className = "",
}: {
  id?: string;
  value: string | number;
  onChange: (value: string) => void;
  options: Array<{ value: string | number; label: string }>;
  focusClass?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full appearance-none control-surface pl-3 pr-8 py-2 text-xs text-[var(--text)] focus:outline-none transition-colors cursor-pointer ${focusClass}`}
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none h-3.5 w-3.5 text-[var(--text-2)] absolute right-3 top-1/2 -translate-y-1/2"
        strokeWidth={1.75}
      />
    </div>
  );
}
