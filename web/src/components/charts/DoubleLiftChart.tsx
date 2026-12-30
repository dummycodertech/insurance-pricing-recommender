import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DoubleLiftRow } from "../../lib/artifacts";
import { CHART_THEME, orderedLegendSorter } from "../chartConfig";
import { ChartTooltip, ChartWithTable } from "../ChartTheme";

const FULL_ORDER = ["Observed (capped PP)", "GLM", "GLM + 5 int", "LightGBM"] as const;

export function DoubleLiftChart({
  data,
  variant = "full",
  showGlmInt = true,
}: {
  data: DoubleLiftRow[];
  variant?: "compact" | "full";
  showGlmInt?: boolean;
}) {
  const isCompact = variant === "compact";
  const height = isCompact ? 220 : 320;
  const order = showGlmInt && !isCompact
    ? FULL_ORDER
    : (["Observed (capped PP)", "GLM", "LightGBM"] as const);

  const tableRows = data.map((d) => [
    `D${d.decile}`,
    d.mean_actual_capped_pp.toFixed(2),
    d.mean_pred_glm_pp.toFixed(2),
    ...(showGlmInt && !isCompact ? [d.mean_pred_glm_int_pp.toFixed(2)] : []),
    d.mean_pred_lgbm_pp.toFixed(2),
  ]);

  const tableHeaders = [
    "Decile",
    "Observed",
    "GLM",
    ...(showGlmInt && !isCompact ? ["GLM + 5 int"] : []),
    "LightGBM",
  ];

  const chart = (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{
            top: 12,
            right: isCompact ? 12 : 24,
            left: isCompact ? 0 : 12,
            bottom: isCompact ? 4 : 26,
          }}
        >
          <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
          <XAxis
            dataKey="decile"
            tickFormatter={(v: number) => `D${v}`}
            tick={CHART_THEME.tickStyle}
            axisLine={{ stroke: CHART_THEME.axisLine }}
            tickLine={false}
            label={
              isCompact
                ? undefined
                : {
                    value: "LightGBM / GLM predicted ratio decile",
                    position: "insideBottom",
                    offset: -12,
                    style: CHART_THEME.axisLabelStyle,
                  }
            }
          />
          <YAxis
            domain={[0, 260]}
            tick={CHART_THEME.tickStyle}
            axisLine={false}
            tickLine={false}
            width={isCompact ? 42 : 56}
            label={
              isCompact
                ? undefined
                : {
                    value: "EUR / policy-yr",
                    angle: -90,
                    position: "insideLeft",
                    offset: 4,
                    style: { ...CHART_THEME.axisLabelStyle, textAnchor: "middle" },
                  }
            }
          />
          <Tooltip
            cursor={CHART_THEME.crosshair}
            content={
              <ChartTooltip
                labelPrefix="Decile "
                valueFormatter={(v) => `EUR ${Number(v).toFixed(2)}`}
              />
            }
          />
          <Legend
            wrapperStyle={{ ...CHART_THEME.legendStyle, paddingTop: isCompact ? 6 : 18 }}
            iconType="plainline"
            itemSorter={orderedLegendSorter(order)}
          />
          <Line
            type="monotone"
            dataKey="mean_actual_capped_pp"
            name="Observed (capped PP)"
            stroke={CHART_THEME.colors.observed}
            strokeWidth={2}
            animationDuration={350}
            dot={{ r: isCompact ? 2.5 : 3.5, fill: CHART_THEME.colors.observed }}
          />
          <Line
            type="monotone"
            dataKey="mean_pred_glm_pp"
            name="GLM"
            stroke={CHART_THEME.colors.slate}
            strokeWidth={1.8}
            strokeDasharray="5 4"
            animationDuration={350}
            dot={{ r: isCompact ? 2 : 3, fill: CHART_THEME.colors.slate }}
          />
          {showGlmInt && !isCompact && (
            <Line
              type="monotone"
              dataKey="mean_pred_glm_int_pp"
              name="GLM + 5 int"
              stroke={CHART_THEME.colors.ember}
              strokeWidth={1.8}
              strokeDasharray="6 4"
              animationDuration={350}
              dot={{ r: 3, fill: CHART_THEME.colors.ember }}
            />
          )}
          <Line
            type="monotone"
            dataKey="mean_pred_lgbm_pp"
            name="LightGBM"
            stroke={CHART_THEME.colors.amber}
            strokeWidth={2.2}
            animationDuration={350}
            dot={{ r: isCompact ? 2.5 : 3.5, fill: CHART_THEME.colors.amber }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );

  if (isCompact) return chart;

  return (
    <ChartWithTable
      caption="Double-lift decile values: observed capped pure premium versus GLM, GLM with 5 interactions, and LightGBM"
      headers={tableHeaders}
      rows={tableRows}
    >
      {chart}
    </ChartWithTable>
  );
}
