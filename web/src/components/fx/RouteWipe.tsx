import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { prefersReducedMotion } from "../../lib/quality";

// >>> Route wipe transition (<= 500ms, never delays navigation)
// Domain-warped gradient wipe tinted in the destination route's hue.

function destinationGradient(pathname: string): string {
  if (pathname.startsWith("/pricing")) {
    return "radial-gradient(80% 100% at 50% 50%, rgba(231, 158, 5, 0.36) 0%, rgba(214, 122, 47, 0.24) 45%, rgba(7, 8, 11, 0.0) 80%)";
  }
  if (pathname.startsWith("/recommender")) {
    return "radial-gradient(80% 100% at 50% 50%, rgba(185, 204, 47, 0.34) 0%, rgba(91, 110, 28, 0.22) 45%, rgba(7, 8, 11, 0.0) 80%)";
  }
  return "radial-gradient(80% 100% at 50% 50%, rgba(154, 163, 181, 0.22) 0%, rgba(21, 23, 29, 0.16) 45%, rgba(7, 8, 11, 0.0) 80%)";
}

export function RouteWipe() {
  const { pathname } = useLocation();
  const prevRef = useRef(pathname);
  const [wipe, setWipe] = useState<{ key: number; bg: string } | null>(null);

  useEffect(() => {
    if (prevRef.current === pathname) return;
    prevRef.current = pathname;
    if (prefersReducedMotion()) return;

    const key = Date.now();
    setWipe({ key, bg: destinationGradient(pathname) });
    const timer = window.setTimeout(() => {
      setWipe((curr) => (curr?.key === key ? null : curr));
    }, 460);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  if (!wipe) return null;

  return (
    <div
      key={wipe.key}
      aria-hidden="true"
      className="animate-route-wipe fixed inset-0 z-40 pointer-events-none"
      style={{ background: wipe.bg }}
    />
  );
}
