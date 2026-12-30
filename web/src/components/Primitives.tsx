import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

// >>> Panel primitive (radius 16px, hairline border, token colors only)
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`panel-surface p-6 ${className}`}>{children}</div>;
}

// >>> Functional honesty chips only (min 12px text)
export type BadgeTone = "simulated" | "rules" | "amber" | "lime" | "pass" | "loss" | "neutral";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  simulated: "bg-[var(--amber-soft)] border-[var(--amber-border)] text-[var(--amber)]",
  rules: "bg-[var(--slate-soft)] border-[var(--slate-border)] text-[var(--text)]",
  amber: "bg-[var(--amber-soft)] border-[var(--amber-border)] text-[var(--amber)]",
  lime: "bg-[var(--lime-soft)] border-[var(--lime-border)] text-[var(--lime)]",
  pass: "bg-[var(--pass-soft)] border-[var(--pass-border)] text-[var(--pass)]",
  loss: "bg-[var(--loss-soft)] border-[var(--loss-border)] text-[var(--loss)]",
  neutral: "bg-transparent border-[var(--line-strong)] text-[var(--text-2)]",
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
      className={`inline-flex items-center rounded-[8px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap leading-snug ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

// >>> Clean custom-chevron select (radius 8px)
export function CleanSelect({
  id,
  value,
  onChange,
  options,
  focusClass = "focus:border-[var(--amber)]",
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
        className={`w-full appearance-none control-surface pl-3 pr-8 py-2 text-xs text-[var(--text)] focus:outline-none transition-colors cursor-pointer ${focusClass}`}
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none h-3.5 w-3.5 text-[var(--text-2)] absolute right-3 top-1/2 -translate-y-1/2"
        strokeWidth={1.75}
      />
    </div>
  );
}
