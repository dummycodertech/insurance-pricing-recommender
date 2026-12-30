// >>> Shared Overview WebGL2 scene registry
// Allows HeroScene (one live WebGL2 context on "/") to clip hero tasks (E1/E6)
// to the hero section AND render all mounted DomainWarpCard elements (E9)
// inside the exact same RenderLoop via gl.scissor + low-res FBO upscaling.

export type DomainWarpTone = "amber" | "olive";

export interface DomainWarpTarget {
  id: string;
  tone: DomainWarpTone;
  radiusPx: number;
  getElement: () => HTMLElement | null;
}

const targets = new Map<string, DomainWarpTarget>();
let heroElement: HTMLElement | null = null;

export function registerHeroElement(el: HTMLElement | null): void {
  heroElement = el;
}

export function getHeroElement(): HTMLElement | null {
  return heroElement;
}

export function registerDomainWarpTarget(target: DomainWarpTarget): () => void {
  targets.set(target.id, target);
  return () => {
    targets.delete(target.id);
  };
}

export function getDomainWarpTargets(): DomainWarpTarget[] {
  return [...targets.values()];
}
