import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center flex flex-col items-center gap-4">
      <span className="font-mono-tabular text-sm text-[var(--text-2)]">404</span>
      <h1 className="font-display text-4xl font-semibold text-[var(--text)]">Page not found</h1>
      <p className="text-sm text-[var(--text-2)]">
        That route does not exist. Return to the Overview or open one of the two workbenches.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="rounded-[8px] bg-[var(--text)] px-4 py-2 text-sm font-medium text-[var(--bg)] hover:bg-white transition-colors"
        >
          Overview
        </Link>
        <Link
          to="/pricing"
          className="rounded-[8px] border border-[var(--line-strong)] px-4 py-2 text-sm text-[var(--text)] hover:border-[var(--amber)] transition-colors"
        >
          Pricing
        </Link>
        <Link
          to="/recommender"
          className="rounded-[8px] border border-[var(--line-strong)] px-4 py-2 text-sm text-[var(--text)] hover:border-[var(--lime)] transition-colors"
        >
          Recommender
        </Link>
      </div>
    </div>
  );
}
