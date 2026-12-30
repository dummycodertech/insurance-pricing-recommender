import { useId, type ReactNode, type RefObject } from "react";
import { SHADOW_H, SHADOW_W, TEAR_COLOR } from "./useHeroTear";

// >>> Fibre fringes layer (sits BELOW original hero text, ABOVE wave)
export function HeroTearFringes({
  fringeOuterRef,
  fringeInnerRef,
}: {
  fringeOuterRef: RefObject<HTMLDivElement | null>;
  fringeInnerRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      <div
        ref={fringeOuterRef}
        style={{ visibility: "hidden", backgroundColor: "rgba(96, 52, 70, 0.55)" }}
        className="absolute inset-0 will-change-[clip-path]"
      />
      <div
        ref={fringeInnerRef}
        style={{ visibility: "hidden", backgroundColor: "rgba(178, 70, 60, 0.75)" }}
        className="absolute inset-0 will-change-[clip-path]"
      />
    </div>
  );
}

// >>> Reveal layer (sits ABOVE original text, BELOW buttons & nav)
export function HeroTearReveal({
  revealLayerRef,
  shadowSvgRef,
  shadowPathRef,
  children,
}: {
  revealLayerRef: RefObject<HTMLDivElement | null>;
  shadowSvgRef: RefObject<SVGSVGElement | null>;
  shadowPathRef: RefObject<SVGPathElement | null>;
  children: ReactNode;
}) {
  const blurId = useId().replace(/:/g, "");

  return (
    <div
      ref={revealLayerRef}
      aria-hidden="true"
      style={{ visibility: "hidden", backgroundColor: TEAR_COLOR }}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden will-change-[clip-path]"
    >
      {/* Soft inner shadow (offset-y 5px, blur 14px -> stdDeviation 7, rgba(45,4,8,.75)) */}
      <svg
        ref={shadowSvgRef}
        width={SHADOW_W}
        height={SHADOW_H}
        viewBox={`0 0 ${SHADOW_W} ${SHADOW_H}`}
        className="pointer-events-none absolute left-0 top-0 overflow-visible will-change-transform"
        aria-hidden="true"
      >
        <defs>
          <filter id={`tear-in-${blurId}`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>
        <path
          ref={shadowPathRef}
          fill="rgba(45, 4, 8, 0.75)"
          fillRule="evenodd"
          filter={`url(#tear-in-${blurId})`}
        />
      </svg>

      {/* Aligned dark ink copy of headline & hero paragraph (#0A0F18) */}
      {children}
    </div>
  );
}
