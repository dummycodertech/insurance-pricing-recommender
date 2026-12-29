import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

// >>> Frosted obsidian glass card (24px architectural curve, crisp inner sheen)
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`glass-panel rounded-[24px] p-5 sm:p-6 ${className}`}>{children}</div>
  );
}

// >>> Restrained functional honesty tags ONLY (no decorative pill soup)
export type BadgeTone = "simulated" | "rules" | "amber" | "olive" | "pass" | "loss" | "neutral";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  simulated:
    "bg-[var(--sim-bg)] border-[var(--sim-border)] text-[var(--sim-ink)]",
  rules:
    "bg-[var(--rules-bg)] border-[var(--rules-border)] text-[var(--rules-ink)]",
  amber:
    "bg-[var(--m1-accent-soft)] border-[rgba(229,122,46,0.42)] text-[#F6B274]",
  olive:
    "bg-[var(--m2-accent-soft)] border-[rgba(184,204,56,0.42)] text-[#D6E671]",
  pass: "bg-[rgba(116,198,157,0.12)] border-[rgba(116,198,157,0.36)] text-[#8ED6B3]",
  loss: "bg-[rgba(224,122,110,0.12)] border-[rgba(224,122,110,0.36)] text-[#EEA197]",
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
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap leading-snug ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

// >>> Clean custom-chevron select (replaces oversized native arrows)
export function CleanSelect({
  id,
  value,
  onChange,
  options,
  focusClass = "focus:border-[#E57A2E]",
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
        className={`w-full appearance-none rounded-xl border border-white/[0.14] bg-[#14171D] pl-3 pr-8 py-2 text-xs text-[#F7F6F2] focus:outline-none transition-colors cursor-pointer ${focusClass}`}
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none h-3.5 w-3.5 text-[#8A8F99] absolute right-3 top-1/2 -translate-y-1/2"
        strokeWidth={1.75}
      />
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
    <div className="rounded-xl border border-white/[0.14] bg-[#101216]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md">
      {label !== undefined && (
        <div className="mb-1.5 text-[11px] font-medium text-[#A4A7AE]">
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
              <span className="flex items-center gap-1.5 text-[#A4A7AE]">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color ?? "#F7F6F2" }}
                />
                {name}
              </span>
              <span className="font-mono-tabular text-[#F7F6F2]">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
