import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/pricing", label: "Pricing", end: false },
  { to: "/recommender", label: "Recommender", end: false },
  { to: "/method", label: "Method", end: false },
];

// >>> Original SVG mark: two parallel lines that never cross (isolation rule)
function ParallelMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M2 7H18" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" />
      <path d="M2 13H18" stroke="var(--lime)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Navbar() {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  const isPricing = pathname.startsWith("/pricing");
  const isRecommender = pathname.startsWith("/recommender");
  const activeColor = isRecommender ? "var(--lime)" : isPricing ? "var(--amber)" : "var(--text)";

  const isActive = (to: string, end: boolean) =>
    end ? pathname === to : pathname.startsWith(to);

  return (
    <header className="sticky top-0 z-40 px-4 sm:px-6 pt-3 pb-2 pointer-events-none">
      <div
        className={`pointer-events-auto mx-auto flex items-center justify-between gap-4 rounded-full border border-[var(--line-strong)] bg-[var(--surface-1)]/88 backdrop-blur-xl transition-all duration-200 ${
          scrolled ? "max-w-3xl px-4 py-2 shadow-2xl" : "max-w-6xl px-5 py-2.5"
        }`}
      >
        <NavLink
          to="/"
          className="inline-flex items-center gap-2.5 text-sm font-medium text-[var(--text)] whitespace-nowrap shrink-0"
        >
          <ParallelMark />
          <span>Insurance Intelligence</span>
        </NavLink>

        {/* Desktop navigation */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.to, item.end);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={`relative rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
                  active ? "text-[var(--text)] font-medium" : "text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="nav-underline"
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-3.5 bottom-0.5 h-[2px] rounded-full"
                    style={{ backgroundColor: activeColor }}
                  />
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setSheetOpen((open) => !open)}
          aria-expanded={sheetOpen}
          aria-controls="mobile-nav-sheet"
          aria-label={sheetOpen ? "Close menu" : "Open menu"}
          className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--text)] cursor-pointer shrink-0"
        >
          {sheetOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Mobile sheet menu */}
      <AnimatePresence>
        {sheetOpen && (
          <motion.nav
            id="mobile-nav-sheet"
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto md:hidden mx-auto mt-2 max-w-sm rounded-[16px] border border-[var(--line-strong)] bg-[var(--surface-1)]/96 p-2 backdrop-blur-xl shadow-2xl"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.to, item.end);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={`rounded-[8px] px-4 py-2.5 text-sm transition-colors ${
                      active
                        ? "bg-[var(--surface-2)] text-[var(--text)] font-medium"
                        : "text-[var(--text-2)] hover:text-[var(--text)]"
                    }`}
                    style={active ? { borderLeft: `2px solid ${activeColor}` } : undefined}
                  >
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
