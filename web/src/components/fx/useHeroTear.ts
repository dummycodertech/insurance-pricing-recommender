import { useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "../../lib/quality";

// >>> Cursor torn-paper rip constants (hero only)
export const TEAR_WIDTH = 170;
export const TEAR_HEIGHT = 80;
export const TEAR_COLOR = "#FF5A36";

export const SHADOW_PAD_X = 160;
export const SHADOW_PAD_Y = 110;
export const SHADOW_W = SHADOW_PAD_X * 2;
export const SHADOW_H = SHADOW_PAD_Y * 2;

const TILT_RAD = (-4 * Math.PI) / 180; // ~4 deg, rising to the right on screen
const COS_T = Math.cos(TILT_RAD);
const SIN_T = Math.sin(TILT_RAD);
const OPEN_MS = 220;
const CLOSE_MS = 200;

// >>> Deterministic 1D linear-interpolated value noise keyed to page x
function hash1D(i: number, seed: number): number {
  let n = Math.imul(i ^ seed, 374761393) + Math.imul(seed, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return ((n >>> 0) / 4294967295) * 2 - 1; // [-1, 1]
}

function octaveNoise(x: number, period: number, seed: number): number {
  const s = x / period;
  const i0 = Math.floor(s);
  const t = s - i0;
  const v0 = hash1D(i0, seed);
  const v1 = hash1D(i0 + 1, seed);
  return v0 + (v1 - v0) * t;
}

function edgeNoise(pageX: number, seed: number): number {
  return (
    octaveNoise(pageX, 48, seed) * 4.5 +
    octaveNoise(pageX, 18, seed + 101) * 3.0 +
    octaveNoise(pageX, 8, seed + 211) * 2.0 +
    octaveNoise(pageX, 2, seed + 307) * 1.0
  );
}

interface TearGeometry {
  clipPolygon: string;
  localSvgPath: string;
}

function buildTearGeometry(
  cx: number,
  cy: number,
  pageOffsetX: number,
  openScale: number,
  grow: number,
  includeLocalPath: boolean,
): TearGeometry {
  const halfW = (TEAR_WIDTH * (0.76 + 0.24 * openScale)) / 2 + grow;
  const halfHBase = (TEAR_HEIGHT * openScale) / 2 + grow;
  const step = 2;
  const samples = Math.max(12, Math.round((halfW * 2) / step));

  const topPts: string[] = [];
  const botPts: string[] = [];
  const localTop: string[] = [];
  const localBot: string[] = [];

  for (let i = 0; i <= samples; i++) {
    const u = (i / samples) * 2 - 1; // [-1, 1]
    const dx = u * halfW;
    const oneMinus = Math.max(0, 1 - u * u);
    const halfH = halfHBase * Math.pow(oneMinus, 0.6);
    const noiseFade = Math.pow(oneMinus, 0.4) * Math.min(1, openScale * 1.2);
    const pageX = pageOffsetX + cx + dx;

    const topN = edgeNoise(pageX, 17) * noiseFade;
    const botN = edgeNoise(pageX, 89) * noiseFade;

    const dyTop = -halfH + topN;
    const dyBot = halfH + botN;

    const tRx = dx * COS_T - dyTop * SIN_T;
    const tRy = dx * SIN_T + dyTop * COS_T;
    const bRx = dx * COS_T - dyBot * SIN_T;
    const bRy = dx * SIN_T + dyBot * COS_T;

    topPts.push(`${(cx + tRx).toFixed(1)}px ${(cy + tRy).toFixed(1)}px`);
    botPts.push(`${(cx + bRx).toFixed(1)}px ${(cy + bRy).toFixed(1)}px`);

    if (includeLocalPath) {
      localTop.push(`${(SHADOW_PAD_X + tRx).toFixed(1)},${(SHADOW_PAD_Y + tRy + 5).toFixed(1)}`);
      localBot.push(`${(SHADOW_PAD_X + bRx).toFixed(1)},${(SHADOW_PAD_Y + bRy + 5).toFixed(1)}`);
    }
  }

  botPts.reverse();
  const clipPolygon = `polygon(${topPts.join(",")},${botPts.join(",")})`;

  let localSvgPath = "";
  if (includeLocalPath) {
    localBot.reverse();
    const hole = `M ${localTop.join(" L ")} L ${localBot.join(" L ")} Z`;
    const outer = `M -20 -20 H ${SHADOW_W + 20} V ${SHADOW_H + 20} H -20 Z`;
    localSvgPath = `${outer} ${hole}`;
  }

  return { clipPolygon, localSvgPath };
}

// >>> Hook driving HeroTear layers imperatively at 60fps (zero React re-renders)
export function useHeroTear(heroRef: RefObject<HTMLElement | null>) {
  const fringeOuterRef = useRef<HTMLDivElement | null>(null);
  const fringeInnerRef = useRef<HTMLDivElement | null>(null);
  const revealLayerRef = useRef<HTMLDivElement | null>(null);
  const shadowSvgRef = useRef<SVGSVGElement | null>(null);
  const shadowPathRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const fineMedia = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!fineMedia.matches) return;

    let reduced = prefersReducedMotion();
    const reducedMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onReducedChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
    };
    reducedMedia.addEventListener("change", onReducedChange);

    let active = false;
    let inView = true;
    let rafId = 0;
    let lastTs = 0;

    let targetX = 0;
    let targetY = 0;
    let currX = 0;
    let currY = 0;
    let open = 0;
    let heroPageLeft = 0;
    let initializedPos = false;

    const hideLayers = () => {
      const outer = fringeOuterRef.current;
      const inner = fringeInnerRef.current;
      const reveal = revealLayerRef.current;
      if (outer) outer.style.visibility = "hidden";
      if (inner) inner.style.visibility = "hidden";
      if (reveal) reveal.style.visibility = "hidden";
    };

    const paint = () => {
      const outer = fringeOuterRef.current;
      const inner = fringeInnerRef.current;
      const reveal = revealLayerRef.current;
      const shadowSvg = shadowSvgRef.current;
      const shadowPath = shadowPathRef.current;
      if (!outer || !inner || !reveal) return;

      if (open <= 0.001) {
        hideLayers();
        return;
      }

      const s = 1 - Math.pow(1 - Math.min(1, open), 2.2);

      const gOuter = buildTearGeometry(currX, currY, heroPageLeft, s, 5, false);
      const gInner = buildTearGeometry(currX, currY, heroPageLeft, s, 2.5, false);
      const gMain = buildTearGeometry(currX, currY, heroPageLeft, s, 0, true);

      outer.style.visibility = "visible";
      outer.style.clipPath = gOuter.clipPolygon;

      inner.style.visibility = "visible";
      inner.style.clipPath = gInner.clipPolygon;

      reveal.style.visibility = "visible";
      reveal.style.clipPath = gMain.clipPolygon;

      if (shadowSvg && shadowPath) {
        shadowSvg.style.transform = `translate3d(${(currX - SHADOW_PAD_X).toFixed(1)}px, ${(currY - SHADOW_PAD_Y).toFixed(1)}px, 0)`;
        shadowPath.setAttribute("d", gMain.localSvgPath);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTs = 0;
    };

    const tick = (ts: number) => {
      rafId = 0;
      if (!inView || document.hidden) {
        open = 0;
        active = false;
        hideLayers();
        return;
      }

      const dt = lastTs ? Math.min(64, Math.max(0, ts - lastTs)) : 16.67;
      lastTs = ts;

      if (reduced) {
        currX = targetX;
        currY = targetY;
        open = active ? 1 : 0;
      } else {
        const k = 1 - Math.exp(-dt / 70);
        currX += (targetX - currX) * k;
        currY += (targetY - currY) * k;
        if (active) {
          open = Math.min(1, open + dt / OPEN_MS);
        } else {
          open = Math.max(0, open - dt / CLOSE_MS);
        }
      }

      paint();

      const stillSettling =
        active ||
        open > 0.001 ||
        (!reduced && (Math.abs(targetX - currX) > 0.25 || Math.abs(targetY - currY) > 0.25));

      if (stillSettling && (active || open > 0.001)) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTs = 0;
        if (open <= 0.001) hideLayers();
      }
    };

    const startLoop = () => {
      if (reduced) {
        currX = targetX;
        currY = targetY;
        open = active ? 1 : 0;
        paint();
        return;
      }
      if (!rafId && inView && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const updateTargetFromEvent = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return false;
      const rect = hero.getBoundingClientRect();
      heroPageLeft = rect.left + window.scrollX;
      targetX = e.clientX - rect.left;
      targetY = e.clientY - rect.top;
      if (!initializedPos || open <= 0.001) {
        currX = targetX;
        currY = targetY;
        initializedPos = true;
      }
      return true;
    };

    const onEnter = (e: PointerEvent) => {
      if (!updateTargetFromEvent(e)) return;
      active = true;
      startLoop();
    };

    const onMove = (e: PointerEvent) => {
      if (!updateTargetFromEvent(e)) return;
      active = true;
      startLoop();
    };

    const onLeave = () => {
      active = false;
      startLoop();
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        if (!inView) {
          active = false;
          open = 0;
          stopLoop();
          hideLayers();
        }
      },
      { threshold: 0 },
    );
    io.observe(hero);

    const onVisibility = () => {
      if (document.hidden) {
        active = false;
        open = 0;
        stopLoop();
        hideLayers();
      }
    };

    hero.addEventListener("pointerenter", onEnter, { passive: true });
    hero.addEventListener("pointermove", onMove, { passive: true });
    hero.addEventListener("pointerleave", onLeave, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    hideLayers();

    return () => {
      stopLoop();
      io.disconnect();
      reducedMedia.removeEventListener("change", onReducedChange);
      hero.removeEventListener("pointerenter", onEnter);
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [heroRef]);

  return {
    fringeOuterRef,
    fringeInnerRef,
    revealLayerRef,
    shadowSvgRef,
    shadowPathRef,
  };
}
