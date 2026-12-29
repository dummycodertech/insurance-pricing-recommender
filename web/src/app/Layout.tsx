import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { fetchHealth, type HealthResponse } from "../lib/api";
import { manifest } from "../lib/artifacts";
import { Navbar } from "./Navbar";

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [offline, setOffline] = useState(false);

  // Silent mount health check — alerts quietly only when offline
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

  const bundleSha = (health?.git_sha ?? manifest.git_sha).slice(0, 7);
  const isOverview = pathname === "/";
  const isFullHeaderWave = pathname.startsWith("/pricing") || pathname.startsWith("/recommender");

  return (
    <div className="min-h-screen flex flex-col bg-[#08090B] text-[#F7F6F2]">
      <Navbar />

      {offline && (
        <div className="relative z-30 border-b border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.08)] px-4 py-1.5 text-center text-xs text-[#FCD34D]">
          Live API backend unreachable — committed artifact visualizations remain available.
        </div>
      )}

      <main
        className={
          isOverview || isFullHeaderWave
            ? "flex-1 w-full"
            : "flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 sm:py-12"
        }
      >
        {children}
      </main>

      <footer className="border-t border-white/[0.08] mt-16 bg-[#08090B]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6F747D]">
          <span>freMTPL2 (France) and CoIL 2000 (Netherlands) remain strictly isolated.</span>
          <span className="font-mono-tabular">bundle {bundleSha} · pure-NumPy FastAPI</span>
        </div>
      </footer>
    </div>
  );
}
