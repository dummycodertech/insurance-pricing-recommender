// >>> Shared Recharts theme constants and helpers (kept separate for React Fast Refresh)
export const CHART_THEME = {
  grid: "rgba(255, 255, 255, 0.08)",
  axisLine: "rgba(255, 255, 255, 0.16)",
  tickColor: "#A9A69F",
  tickStyle: {
    fill: "#A9A69F",
    fontSize: 12,
    fontFamily: "IBM Plex Mono, ui-monospace, monospace",
  },
  axisLabelStyle: {
    fill: "#A9A69F",
    fontSize: 12,
    fontFamily: "Plus Jakarta Sans, sans-serif",
  },
  legendStyle: {
    fontSize: 12,
    fontFamily: "Plus Jakarta Sans, sans-serif",
    color: "#A9A69F",
    paddingTop: 8,
  },
  crosshair: { stroke: "rgba(244, 241, 234, 0.28)", strokeDasharray: "3 3" },
  colors: {
    observed: "#F4F1EA",
    amber: "#E79E05",
    ember: "#D67A2F",
    lime: "#B9CC2F",
    limeMuted: "#6C7C28",
    slate: "#9AA3B5",
    slateMuted: "#5C6573",
    loss: "#E5675C",
    lossArea: "rgba(229, 103, 92, 0.10)",
    pass: "#6FBF8B",
  },
} as const;

export function orderedLegendSorter(order: readonly string[]) {
  return (item: { value?: string | number }) => {
    const idx = order.indexOf(String(item.value ?? ""));
    return idx === -1 ? order.length : idx;
  };
}
