// Currency formatting is strictly scoped to Module 1 (French motor pricing).
export function formatEur(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} EUR`;
}

export function formatEurMillions(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const m = value / 1e6;
  const sign = m > 0 ? "+" : "";
  return `${sign}${m.toFixed(digits)}M EUR`;
}
