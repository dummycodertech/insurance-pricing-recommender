import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { NavLink, useLocation } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/pricing", label: "Pricing", end: false },
  { to: "/recommender", label: "Recommender", end: false },
  { to: "/method", label: "Method", end: false },
];

export function Navbar() {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isPricing = pathname.startsWith("/pricing");
  const isRecommender = pathname.startsWith("/recommender");
  const activeBarColor = isRecommender ? "#B8CC38" : isPricing ? "#F59E0B" : "#F7F6F2";

  const isActive = (to: string, end: boolean) =>
    end ? pathname === to : pathname.startsWith(to);

  return (
    <header
      className={`sticky top-0 z-40 h-16 w-full transition-all duration-300 ${
        scrolled
          ? "bg-[#08090B]/78 backdrop-blur-xl border-b border-white/[0.08]"
          : "bg-gradient-to-b from-[#08090B]/80 via-[#08090B]/35 to-transparent border-b border-transparent"
      }`}
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <NavLink
          to="/"
          className="inline-flex items-center gap-2.5 text-[14px] font-medium tracking-[-0.015em] text-[#F7F6F2] whitespace-nowrap shrink-0"
        >
          {/* Minimal geometric double-slash / split emblem */}
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M7.2 2.5L3.4 15.5" stroke="#F59E0B" strokeWidth="1.9" strokeLinecap="round" />
            <path d="M14.6 2.5L10.8 15.5" stroke="#B8CC38" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
          <span>Insurance Intelligence</span>
        </NavLink>

        <nav
          aria-label="Primary navigation"
          className="flex h-full items-center gap-4 sm:gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.to, item.end);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={`relative flex h-full items-center text-[13px] whitespace-nowrap transition-colors ${
                  active
                    ? "text-[#F7F6F2] font-medium"
                    : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                    style={{
                      backgroundColor: activeBarColor,
                      boxShadow: `0 0 10px ${activeBarColor}`,
                    }}
                  />
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
