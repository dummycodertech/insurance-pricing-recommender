import { lazy, Suspense } from "react";
import { MotionConfig } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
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

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Layout>
          <Suspense
            fallback={
              <div className="surface-obsidian rounded-2xl p-6 text-xs font-mono-tabular text-[var(--ink-muted)]">
                Loading route...
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/recommender" element={<RecommenderPage />} />
              <Route path="/audit" element={<AuditPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </BrowserRouter>
    </MotionConfig>
  );
}
