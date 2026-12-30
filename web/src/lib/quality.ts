// >>> Quality tier selection (high / low / static)
export type QualityTier = "high" | "low" | "static";

export interface TierConfig {
  tier: QualityTier;
  particleCount: number;
  godRays: boolean;
  holoBands: boolean;
  maxDpr: number;
}

export const TIER_CONFIGS: Record<QualityTier, TierConfig> = {
  high: {
    tier: "high",
    particleCount: 40000,
    godRays: true,
    holoBands: true,
    maxDpr: 1.5,
  },
  low: {
    tier: "low",
    particleCount: 12000,
    godRays: false,
    holoBands: false,
    maxDpr: 1.25,
  },
  static: {
    tier: "static",
    particleCount: 0,
    godRays: false,
    holoBands: false,
    maxDpr: 1,
  },
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function detectWebGL2Support(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const testCanvas = document.createElement("canvas");
    const gl = testCanvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function getInitialQualityTier(): QualityTier {
  if (prefersReducedMotion()) return "static";
  if (!detectWebGL2Support()) return "static";

  // Check optional URL override (?tier=low|high|static) for laptop verification
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("tier");
    if (param === "high" || param === "low" || param === "static") return param;
  }

  // Conservative hint for very low-core devices
  if (typeof navigator !== "undefined" && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) {
    return "low";
  }
  return "high";
}
