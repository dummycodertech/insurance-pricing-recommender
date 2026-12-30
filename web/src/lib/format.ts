export function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatFixed(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function formatSigned(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}`;
}

export function formatPct(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatSignedPp(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const pp = value * 100;
  const sign = pp >= 0 ? "+" : "";
  return `${sign}${pp.toFixed(digits)} pp`;
}

export function formatCi(low: number, high: number, digits = 4): string {
  return `[${formatSigned(low, digits)}, ${formatSigned(high, digits)}]`;
}

export function formatCiRaw(low: number, high: number, digits = 4): string {
  return `[${formatFixed(low, digits)}, ${formatFixed(high, digits)}]`;
}
