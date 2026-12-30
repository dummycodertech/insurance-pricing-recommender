// >>> Currency formatting (strictly scoped to Module 1: French motor pricing)
// Positive: "EUR 1.54M" / "EUR 116.53"  |  Negative: "-EUR 0.91M" / "-EUR 12.40"
export function formatEur(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const prefix = value < 0 ? "-EUR " : "EUR ";
  const abs = Math.abs(value);
  return `${prefix}${abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatEurMillions(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const m = Math.abs(value) / 1e6;
  const prefix = value < 0 ? "-EUR " : "EUR ";
  return `${prefix}${m.toFixed(digits)}M`;
}
