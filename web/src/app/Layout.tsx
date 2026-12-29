import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Activity, ChevronDown } from "lucide-react";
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
  const isOverview = pathname === "/";

  const activePillStyle = isRecommender
    ? "bg-[rgba(197,218,66,0.16)] text-[#E6F099] border border-[rgba(197,218,66,0.35)]"
    : isPricing
      ? "bg-[rgba(232,106,44,0.16)] text-[#F7A47B] border border-[rgba(232,106,44,0.35)]"
      : "bg-white/[0.11] text-[#F4F4F1] border border-white/[0.14]";

  return (
    <div className="relative min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* >>> Route-scoped atmospheric halo (strictly behind top chrome / hero) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[480px] overflow-hidden z-0">
        {isOverview && (
          <>
            <div
              className="absolute -top-40 left-[8%] h-[420px] w-[520px] rounded-full blur-[120px] opacity-[0.22]"
              style={{ background: "radial-gradient(circle, var(--m1-glow-a), transparent 70%)" }}
            />
            <div
              className="absolute -top-40 right-[8%] h-[420px] w-[520px] rounded-full blur-[120px] opacity-[0.20]"
              style={{ background: "radial-gradient(circle, var(--m2-glow-a), transparent 70%)" }}
            />
          </>
        )}
        {isPricing && (
          <div
            className="absolute -top-48 left-1/2 -translate-x-1/2 h-[440px] w-[760px] rounded-full blur-[130px] opacity-[0.22]"
            style={{ background: "radial-gradient(circle, var(--m1-glow-a), var(--m1-glow-b) 55%, transparent 75%)" }}
          />
        )}
        {isRecommender && (
          <div
            className="absolute -top-48 left-1/2 -translate-x-1/2 h-[440px] w-[760px] rounded-full blur-[130px] opacity-[0.22]"
            style={{ background: "radial-gradient(circle, var(--m2-glow-a), var(--m2-glow-b) 55%, transparent 75%)" }}
          />
        )}
      </div>

      {/* >>> Floating pill navigation */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 sm:pt-5">
        <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <NavLink
            to="/"
            className="hidden sm:flex items-center gap-2 text-xs font-mono-tabular tracking-[0.06em] uppercase text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
          >
            <span
              className="h-2 w-2 rounded-full"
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
            className="surface-pill flex items-center gap-0.5 sm:gap-1 rounded-full p-1 max-w-full overflow-x-auto mx-auto sm:mx-0"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-2.5 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? activePillStyle
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border border-transparent"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* >>> Live GET /api/health pill + popover */}
          <div className="relative ml-auto sm:ml-0">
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
              <span className="hidden xs:inline sm:inline">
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
