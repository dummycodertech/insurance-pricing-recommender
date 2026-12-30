import { AlertTriangle, RotateCw } from "lucide-react";

// >>> Shared API panel states: loading skeleton, cold-start, empty, error with retry
export function ApiSkeleton({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`flex flex-col gap-3 animate-pulse ${className}`}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full rounded-[8px] bg-white/[0.06]" />
      ))}
    </div>
  );
}

export function ColdStartNotice({ message = "Waking the model server..." }: { message?: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-[8px] border border-[var(--amber-border)] bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--text)]"
    >
      <RotateCw className="h-3.5 w-3.5 animate-spin text-[var(--amber)] shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function ApiErrorBox({
  title,
  detail,
  onRetry,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-[8px] border border-[var(--loss-border)] bg-[var(--loss-soft)] p-4 text-xs"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--loss)]" />
        <div>
          <div className="font-medium text-[var(--text)]">{title}</div>
          <div className="mt-0.5 font-mono-tabular text-[var(--text-2)]">{detail}</div>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--text)] transition-colors cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function ApiEmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-[8px] border border-[var(--line)] bg-[var(--surface-2)]/50 px-4 py-6 text-center text-xs text-[var(--text-2)]">
      {message}
    </div>
  );
}
