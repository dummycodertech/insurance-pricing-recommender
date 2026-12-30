import { useState, type ReactNode } from "react";
import { CHART_THEME } from "./chartConfig";

// >>> Shared crosshair tooltip
export interface ChartTooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

export function ChartTooltip({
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
    <div className="rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-1)] px-3 py-2 text-xs shadow-2xl">
      {label !== undefined && (
        <div className="mb-1.5 font-medium text-[var(--text)]">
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
              <span className="flex items-center gap-2 text-[var(--text-2)]">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color ?? CHART_THEME.colors.observed }}
                />
                {name}
              </span>
              <span className="font-mono-tabular text-[var(--text)]">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// >>> Accessible chart + toggleable data table container
export function ChartWithTable({
  caption,
  headers,
  rows,
  children,
}: {
  caption: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <div className="w-full min-w-0">{children}</div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowTable((prev) => !prev)}
          aria-expanded={showTable}
          className="text-xs text-[var(--text-2)] hover:text-[var(--text)] underline underline-offset-4 decoration-white/20 cursor-pointer"
        >
          {showTable ? "Hide data table" : "View data as table"}
        </button>
      </div>
      {showTable && (
        <div className="overflow-x-auto border-t border-[var(--line)] pt-2">
          <table className="w-full text-xs">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--text-2)]">
                {headers.map((h, i) => (
                  <th
                    key={h}
                    className={`py-2 font-medium whitespace-nowrap ${i === 0 ? "text-left" : "text-right"}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono-tabular">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[var(--line)] last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`py-2 whitespace-nowrap ${
                        cIdx === 0 ? "text-left font-sans text-[var(--text)]" : "text-right text-[var(--text)]"
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
