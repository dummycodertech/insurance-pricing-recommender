import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { NavLink, useLocation } from "react-router-dom";
import { Activity, ChevronDown } from "lucide-react";
import { AmbientField } from "../components/AmbientField";
import { fetchHealth, type HealthResponse } from "../lib/api";
import { manifest } from "../lib/artifacts";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/pricing", label: "Pricing & Market", end: false },
  { to: "/recommender", label: "Recommender", end: false },
  { to: "/audit", label: "Audit & Limits", end: false },
];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPopoverOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [popoverOpen]);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealthError(err instanceof Error ? err.message : "API offline");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const bundleSha = (health?.git_sha ?? manifest.git_sha).slice(0, 7);
  const demandLabel = health?.demand_label ?? manifest.demand_label;
  const recModel = health?.recommender_model ?? manifest.recommender_served_api_model;

  const isPricing = pathname.startsWith("/pricing");
  const isRecommender = pathname.startsWith("/recommender");

  const activePillBg = isRecommender
    ? "bg-[rgba(197,218,66,0.16)] border border-[rgba(197,218,66,0.38)]"
    : isPricing
      ? "bg-[rgba(232,106,44,0.16)] border border-[rgba(232,106,44,0.38)]"
      : "bg-white/[0.11] border border-white/[0.16]";

  const activeText = isRecommender
    ? "text-[#E6F099]"
    : isPricing
      ? "text-[#F7A47B]"
      : "text-[#F4F4F1]";

  const isActiveRoute = (to: string, end: boolean) =>
    end ? pathname === to : pathname.startsWith(to);

  return (
    <div className="relative min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* >>> Living WebGL2 atmospheric field (mounted once outside AnimatePresence) */}
      <AmbientField pathname={pathname} />

      {/* >>> Floating pill navigation with full-width sticky fade scrim */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 sm:pt-4 pb-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 backdrop-blur-md"
          style={{
            background:
              "linear-gradient(180deg, rgba(7,8,8,0.86) 0%, rgba(7,8,8,0.58) 58%, rgba(7,8,8,0.0) 100%)",
            maskImage: "linear-gradient(180deg, black 55%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(180deg, black 55%, transparent 100%)",
          }}
        />
        <div className="relative z-10 mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <NavLink
            to="/"
            className="hidden sm:flex items-center gap-2 text-xs font-mono-tabular tracking-[0.06em] uppercase text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
          >
            <span
              className="h-2 w-2 rounded-full transition-colors duration-500"
              style={{
                background: isRecommender
                  ? "var(--m2-accent)"
                  : isPricing
                    ? "var(--m1-accent)"
                    : "var(--ink-primary)",
              }}
            />
            Actuarial Lab
          </NavLink>

          <nav
            aria-label="Primary navigation"
            className="surface-pill flex items-center gap-0.5 sm:gap-1 rounded-full p-1 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden mx-auto sm:mx-0"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.to, item.end);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={`relative rounded-full px-2.5 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                    active ? activeText : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="global-nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className={`absolute inset-0 rounded-full ${activePillBg}`}
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* >>> Live GET /api/health pill + popover */}
          <div className="relative ml-auto sm:ml-0" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setPopoverOpen((open) => !open)}
              className="surface-pill inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-mono-tabular text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              aria-expanded={popoverOpen}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: health
                    ? "var(--status-pass)"
                    : healthError
                      ? "var(--status-warn)"
                      : "var(--ink-muted)",
                }}
              />
              <span className="hidden sm:inline">
                {health ? "API Live" : healthError ? "Static Mode" : "Checking"}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {popoverOpen && (
              <div
                className="absolute right-0 mt-2 w-72 rounded-2xl p-4 text-xs shadow-2xl z-50"
                style={{
                  backgroundColor: "#0E0F11",
                  border: "1px solid rgba(255,255,255,0.14)",
                }}
              >
                <div className="flex items-center gap-2 mb-3 text-[var(--ink-primary)] font-medium">
                  <Activity className="h-3.5 w-3.5" />
                  <span>GET /api/health</span>
                </div>
                {health ? (
                  <dl className="grid grid-cols-2 gap-y-1.5 font-mono-tabular text-[11px]">
                    <dt className="text-[var(--ink-muted)]">status</dt>
                    <dd className="text-right text-[var(--status-pass)]">{health.status}</dd>
                    <dt className="text-[var(--ink-muted)]">bundle sha</dt>
                    <dd className="text-right text-[var(--ink-primary)]">{bundleSha}</dd>
                    <dt className="text-[var(--ink-muted)]">demand</dt>
                    <dd className="text-right text-[var(--badge-simulated-ink)]">
                      {health.demand_label}
                    </dd>
                    <dt className="text-[var(--ink-muted)]">recommender</dt>
                    <dd className="text-right text-[var(--m2-accent)]">
                      {health.recommender_model}
                    </dd>
                  </dl>
                ) : (
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    Live API unreachable ({healthError ?? "pending"}). Static artifact charts remain
                    available; start <code className="font-mono-tabular">uvicorn api.index:app</code>{" "}
                    for live quote and recommend calls.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* >>> Main route content */}
      <main className="relative z-10 flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 sm:py-12">
        {children}
      </main>

      {/* >>> Bottom traceability strip */}
      <footer className="relative z-10 border-t border-[var(--border-subtle)] mt-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[var(--ink-muted)]">
          <span>
            bundle sha: {bundleSha} · demand: {demandLabel} · recommender: {recModel} (22x22)
          </span>
          <span>isolation: freMTPL2 (FR) | CoIL 2000 (NL)</span>
        </div>
      </footer>
    </div>
  );
}
