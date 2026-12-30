import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { OverviewPage } from "../features/overview/OverviewPage";
import { Layout } from "./Layout";
import { NotFoundPage } from "./NotFoundPage";

const PricingPage = lazy(() =>
  import("../features/pricing/PricingPage").then((m) => ({ default: m.PricingPage })),
);
const RecommenderPage = lazy(() =>
  import("../features/recommender/RecommenderPage").then((m) => ({ default: m.RecommenderPage })),
);
const MethodPage = lazy(() =>
  import("../features/method/MethodPage").then((m) => ({ default: m.MethodPage })),
);

const ROUTE_TITLES: Record<string, string> = {
  "/": "Insurance Intelligence — Price the risk. Then test the price.",
  "/pricing": "Motor Pricing & Simulated Market — Insurance Intelligence",
  "/recommender": "Product Recommender — Insurance Intelligence",
  "/method": "Method & Verification — Insurance Intelligence",
};

function AnimatedRoutes() {
  const location = useLocation();

  useEffect(() => {
    document.title = ROUTE_TITLES[location.pathname] ?? "Page Not Found — Insurance Intelligence";
  }, [location.pathname]);

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <Suspense
          fallback={
            <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 text-xs text-[var(--text-2)]">
              Loading page...
            </div>
          }
        >
          <Routes location={location}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/recommender" element={<RecommenderPage />} />
            <Route path="/method" element={<MethodPage />} />
            <Route path="/audit" element={<Navigate to="/method" replace />} />
            <Route path="/methodology" element={<Navigate to="/method" replace />} />
            <Route path="*" element={<NotFoundPage />} />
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
