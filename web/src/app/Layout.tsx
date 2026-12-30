import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { fetchHealth, type HealthResponse } from "../lib/api";
import { manifest } from "../lib/artifacts";
import { AsciiPreloader } from "../components/fx/AsciiPreloader";
import { RouteWipe } from "../components/fx/RouteWipe";
import { FpsDebugOverlay } from "../components/FpsDebugOverlay";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [offline, setOffline] = useState(false);

  // Silent mount health check — warns unobtrusively only when offline
  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setOffline(false);
        }
      })
      .catch(() => {
        if (active) setOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const modelVersion = (health?.git_sha ?? manifest.git_sha).slice(0, 7);
  const isOverview = pathname === "/";
  const isModuleHeader = pathname.startsWith("/pricing") || pathname.startsWith("/recommender");

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <Navbar />

      {offline && (
        <div
          role="status"
          className="border-b border-[var(--amber-border)] bg-[var(--amber-soft)] px-4 py-2 text-center text-xs text-[var(--text)]"
        >
          Model server unreachable — live quote and recommendation forms are offline; committed
          results remain viewable.
        </div>
      )}

      <main
        className={
          isOverview || isModuleHeader
            ? "flex-1 w-full min-w-0"
            : "flex-1 mx-auto w-full max-w-6xl min-w-0 px-4 sm:px-6 py-10 sm:py-12"
        }
      >
        {children}
      </main>

      <Footer modelVersion={modelVersion} />
      <RouteWipe />
      <AsciiPreloader />
      <FpsDebugOverlay />
    </div>
  );
}
