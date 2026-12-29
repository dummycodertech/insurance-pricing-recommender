import { lazy, Suspense } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { OverviewPage } from "../features/overview/OverviewPage";
import { Layout } from "./Layout";

const PricingPage = lazy(() =>
  import("../features/pricing/PricingPage").then((m) => ({ default: m.PricingPage })),
);
const RecommenderPage = lazy(() =>
  import("../features/recommender/RecommenderPage").then((m) => ({ default: m.RecommenderPage })),
);
const AuditPage = lazy(() =>
  import("../features/audit/AuditPage").then((m) => ({ default: m.AuditPage })),
);

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        <Suspense
          fallback={
            <div className="surface-obsidian rounded-2xl p-6 text-xs font-mono-tabular text-[var(--ink-muted)]">
              Loading route...
            </div>
          }
        >
          <Routes location={location}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/recommender" element={<RecommenderPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Layout>
          <AnimatedRoutes />
        </Layout>
      </BrowserRouter>
    </MotionConfig>
  );
}
