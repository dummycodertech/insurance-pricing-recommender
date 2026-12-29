import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { NavLink, useLocation } from "react-router-dom";
import { fetchHealth, type HealthResponse } from "../lib/api";
import { manifest } from "../lib/artifacts";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/pricing", label: "Pricing", end: false },
  { to: "/recommender", label: "Recommender", end: false },
  { to: "/methodology", label: "Methodology", end: false },
];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [apiUnreachable, setApiUnreachable] = useState(false);

  // Silent health check — only surfaces a quiet notice if unreachable
  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setApiUnreachable(false);
        }
      })
      .catch(() => {
        if (active) {
          setApiUnreachable(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const bundleSha = (health?.git_sha ?? manifest.git_sha).slice(0, 7);
  const isOverview = pathname === "/";

  const isActiveRoute = (to: string, end: boolean) =>
    end ? pathname === to : pathname.startsWith(to);

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0B0D] text-[#ECEBE6]">
      {/* >>> Full-width institutional top bar */}
      <header className="sticky top-0 z-40 h-14 w-full bg-[#0A0B0D]/90 backdrop-blur-md border-b border-[#1F2329]">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <NavLink
            to="/"
            className="text-[13px] font-medium tracking-[-0.01em] text-[#ECEBE6] whitespace-nowrap shrink-0"
          >
            Insurance Pricing &amp; Ranking
          </NavLink>

          <nav
            aria-label="Primary navigation"
            className="flex h-full items-center gap-4 sm:gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.to, item.end);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={`relative flex h-full items-center text-[13px] whitespace-nowrap transition-colors ${
                    active ? "text-[#ECEBE6] font-medium" : "text-[#8A8F99] hover:text-[#ECEBE6]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="nav-underline"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-x-0 bottom-0 h-px bg-[#ECEBE6]"
                    />
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>

      {/* >>> Unobtrusive banner shown ONLY when backend health check fails */}
      {apiUnreachable && (
        <div className="border-b border-[#2A241A] bg-[#14120E] px-4 py-1.5 text-center text-[11px] text-[#D4943A]">
          API backend unreachable — live quote and ranking endpoints are offline; committed static
          results remain available.
        </div>
      )}

      {/* >>> Route stage (Overview handles full-bleed hero internally) */}
      <main
        className={
          isOverview
            ? "flex-1 w-full"
            : "flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 sm:py-12"
        }
      >
        {children}
      </main>

      {/* >>> Quiet bottom colophon */}
      <footer className="border-t border-[#1F2329] mt-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666C77]">
          <span className="font-mono-tabular">
            bundle {bundleSha} · freMTPL2 (FR) ⊥ CoIL 2000 (NL) · pure-NumPy FastAPI
          </span>
          <span>Research benchmark · non-production</span>
        </div>
      </footer>
    </div>
  );
}
