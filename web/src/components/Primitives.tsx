import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

// >>> Matte architectural panel (sharp corners, 1px hairline)
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`surface-panel p-5 sm:p-6 ${className}`}>{children}</div>;
}

// >>> Flat square-cornered inline labels (functional tags only)
export type BadgeTone = "simulated" | "rules" | "ochre" | "sage" | "pass" | "loss" | "neutral";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  simulated:
    "bg-[var(--tag-simulated-bg)] border-[var(--tag-simulated-border)] text-[var(--tag-simulated-ink)]",
  rules:
    "bg-[var(--tag-rules-bg)] border-[var(--tag-rules-border)] text-[var(--tag-rules-ink)]",
  ochre: "bg-[var(--m1-accent-soft)] border-[rgba(199,99,59,0.45)] text-[#D98462]",
  sage: "bg-[var(--m2-accent-soft)] border-[rgba(104,152,130,0.45)] text-[#8AB7A3]",
  pass: "bg-[rgba(104,152,130,0.10)] border-[rgba(104,152,130,0.40)] text-[#8AB7A3]",
  loss: "bg-[rgba(184,92,84,0.10)] border-[rgba(184,92,84,0.40)] text-[#D48780]",
  neutral: "bg-transparent border-[var(--border-strong)] text-[var(--ink-secondary)]",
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
      className={`inline-flex items-center rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap leading-none ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

// >>> Clean select wrapper (replaces oversized native browser chevrons)
export function CleanSelect({
  id,
  value,
  onChange,
  options,
  focusClass = "focus:border-[#C7633B]",
  className = "",
}: {
  id?: string;
  value: string | number;
  onChange: (value: string) => void;
  options: Array<{ value: string | number; label: string }>;
  focusClass?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full appearance-none rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] pl-2.5 pr-8 py-2 text-xs text-[var(--ink-primary)] focus:outline-none transition-colors cursor-pointer ${focusClass}`}
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none h-3.5 w-3.5 text-[var(--ink-muted)] absolute right-2.5 top-1/2 -translate-y-1/2"
        strokeWidth={1.75}
      />
    </div>
  );
}

// >>> Matte Recharts tooltip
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
    <div className="rounded-[3px] border border-[var(--border-strong)] bg-[#0E1013] px-3 py-2 text-xs shadow-xl">
      {label !== undefined && (
        <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--ink-muted)]">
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
                  className="h-1.5 w-3 shrink-0"
                  style={{ backgroundColor: entry.color ?? "#ECEBE6" }}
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
