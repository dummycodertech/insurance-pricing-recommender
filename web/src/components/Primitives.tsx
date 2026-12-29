import type { ReactNode } from "react";

// >>> Card primitive
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`surface-obsidian rounded-2xl p-5 sm:p-6 ${className}`}>{children}</div>
  );
}

// >>> Semantic & honesty badges
export type BadgeTone = "simulated" | "rules" | "ember" | "olive" | "pass" | "loss" | "neutral";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  simulated:
    "bg-[var(--badge-simulated-bg)] border-[var(--badge-simulated-border)] text-[var(--badge-simulated-ink)]",
  rules:
    "bg-[var(--badge-rules-bg)] border-[var(--badge-rules-border)] text-[var(--badge-rules-ink)]",
  ember:
    "bg-[var(--m1-accent-soft)] border-[rgba(232,106,44,0.45)] text-[#F7A47B]",
  olive:
    "bg-[var(--m2-accent-soft)] border-[rgba(197,218,66,0.42)] text-[#DCED74]",
  pass: "bg-[rgba(74,222,128,0.12)] border-[rgba(74,222,128,0.38)] text-[#4ADE80]",
  loss: "bg-[rgba(248,113,113,0.12)] border-[rgba(248,113,113,0.38)] text-[#F87171]",
  neutral: "bg-white/[0.04] border-white/[0.12] text-[var(--ink-secondary)]",
};

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.08em] whitespace-nowrap ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

// >>> Oversized light KPI tile with minimalist dot-matrix micro-visual
export function MetricTile({
  value,
  label,
  sublabel,
  accentColor = "rgba(244,244,241,0.55)",
  fillRatio = 0.72,
}: {
  value: string;
  label: string;
  sublabel: string;
  accentColor?: string;
  fillRatio?: number;
}) {
  const totalDots = 24;
  const activeCount = Math.max(1, Math.min(totalDots, Math.round(fillRatio * totalDots)));
  return (
    <div className="surface-obsidian rounded-2xl p-5 flex flex-col justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
          {label}
        </span>
        <span className="font-mono-tabular text-3xl sm:text-4xl font-light text-[var(--ink-primary)] tracking-tight">
          {value}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-12 gap-1" aria-hidden="true">
          {Array.from({ length: totalDots }).map((_, i) => (
            <span
              key={i}
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: i < activeCount ? accentColor : "rgba(255,255,255,0.08)",
              }}
            />
          ))}
        </div>
        <span className="text-xs text-[var(--ink-secondary)] leading-snug">{sublabel}</span>
      </div>
    </div>
  );
}

// >>> Smoked-glass Recharts tooltip
export interface ChartTooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

export function SmokedChartTooltip({
  active,
  payload,
  label,
  labelPrefix = "",
  valueFormatter,
}: {
  active?: boolean;
  payload?: ChartTooltipEntry[];
  label?: string | number;
  labelPrefix?: string;
  valueFormatter?: (value: number | string, name: string) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      className="rounded-xl px-3.5 py-2.5 text-xs shadow-2xl"
      style={{
        backgroundColor: "#0E0F11",
        border: "1px solid rgba(255,255,255,0.14)",
      }}
    >
      {label !== undefined && (
        <div className="mb-1.5 font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
          {labelPrefix}
          {label}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {payload.map((entry, idx) => {
          const name = String(entry.name ?? entry.dataKey ?? "");
          const rawVal = entry.value ?? "";
          const formatted = valueFormatter
            ? valueFormatter(rawVal, name)
            : typeof rawVal === "number"
              ? rawVal.toFixed(4)
              : String(rawVal);
          return (
            <div key={`${name}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color ?? "#F4F4F1" }}
                />
                {name}
              </span>
              <span className="font-mono-tabular text-[var(--ink-primary)]">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
