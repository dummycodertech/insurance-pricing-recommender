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
const MethodPage = lazy(() =>
  import("../features/method/MethodPage").then((m) => ({ default: m.MethodPage })),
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
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <Suspense
          fallback={
            <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 text-xs text-[#6F747D]">
              Loading...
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
