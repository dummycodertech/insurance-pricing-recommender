import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge, Card, CleanSelect } from "../../components/Primitives";
import { ApiError, fetchQuote, type QuotePayload, type QuoteResponse } from "../../lib/api";
import { manifest, schema } from "../../lib/artifacts";
import { formatFixed, formatPct } from "../../lib/format";
import { formatEur } from "./format";
import { QUOTE_PRESETS } from "./presets";

const NUMERIC_FIELDS = [
  { key: "DrivAge", label: "Driver age" },
  { key: "BonusMalus", label: "Bonus-malus" },
  { key: "VehPower", label: "Vehicle power" },
  { key: "VehAge", label: "Vehicle age" },
  { key: "Density", label: "Density (pop / km²)" },
] as const;

const CAT_FIELDS = [
  { key: "VehBrand", label: "Vehicle brand" },
  { key: "VehGas", label: "Fuel type" },
  { key: "Area", label: "Area band" },
  { key: "Region", label: "Region" },
] as const;

const BETA_OPTIONS = [2, 5, 10, 20] as const;

function simulatedChoiceProbB(priceA: number, priceB: number, beta: number): number {
  const logRatio = Math.log(priceB) - Math.log(priceA);
  const expVal = Math.max(-500, Math.min(500, beta * logRatio));
  return 1 / (1 + Math.exp(expVal));
}

function payloadKey(p: QuotePayload): string {
  return JSON.stringify(p);
}

export function QuoteWorkbench() {
  const [payload, setPayload] = useState<QuotePayload>(QUOTE_PRESETS[2]!.payload);
  const [beta, setBeta] = useState<number>(5);
  const [autoScore, setAutoScore] = useState<boolean>(true);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const didMountRef = useRef(false);

  const runQuote = useCallback(async (input: QuotePayload) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchQuote(input, controller.signal);
      if (!controller.signal.aborted) {
        setQuote(res);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setError(`HTTP ${err.status}: ${err.detail}`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to reach POST /api/quote");
      }
      setQuote(null);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void runQuote(QUOTE_PRESETS[2]!.payload);
    return () => abortRef.current?.abort();
  }, [runQuote]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!autoScore) return;
    const timer = window.setTimeout(() => {
      void runQuote(payload);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [payload, autoScore, runQuote]);

  const numRanges = schema.pricing.numeric_ranges;
  const catOptions = schema.pricing.categories;

  const activeKey = payloadKey(payload);
  const priceA = quote?.insurer_a_glm.annual_premium ?? 0;
  const priceB =
    quote?.insurer_b_lgbm.annual_premium_market_scaled ?? quote?.insurer_b_lgbm.annual_premium ?? 0;
  const ratio = priceA > 0 && priceB > 0 ? priceB / priceA : null;
  const probB = priceA > 0 && priceB > 0 ? simulatedChoiceProbB(priceA, priceB, beta) : null;

  const freqA = quote?.insurer_a_glm.frequency ?? 0;
  const freqB = quote?.insurer_b_lgbm.frequency ?? 0;
  const sevA = quote?.insurer_a_glm.severity ?? 0;
  const sevB = quote?.insurer_b_lgbm.severity ?? 0;
  const freqRatio = freqA > 0 && freqB > 0 ? freqB / freqA : null;
  const sevRatio = sevA > 0 && sevB > 0 ? sevB / sevA : null;

  const signalSummary = (() => {
    if (freqRatio === null || sevRatio === null) {
      return "Score both insurers to decompose the relative spread into frequency and severity.";
    }
    const fDiff = Math.abs(Math.log(freqRatio));
    const sDiff = Math.abs(Math.log(sevRatio));
    const fDir = freqRatio < 1 ? "lower" : "higher";
    const sDir = sevRatio < 1 ? "lower" : "higher";
    if (fDiff >= sDiff * 1.4) {
      return `Frequency drives the spread: LightGBM predicts ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir} claim frequency than GLM (severity ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir}).`;
    }
    if (sDiff >= fDiff * 1.4) {
      return `Severity drives the spread: LightGBM predicts ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir} average claim size than GLM (frequency ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir}).`;
    }
    return `Frequency (${freqRatio.toFixed(2)}x) and severity (${sevRatio.toFixed(2)}x) contribute comparably to the price ratio.`;
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* >>> Left rail: schema-driven inputs */}
      <Card className="lg:col-span-5 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-2 border-b border-[#1F2329] pb-3.5">
          <div>
            <h2 className="text-sm font-medium text-[#ECEBE6]">Risk Profile</h2>
            <p className="text-xs text-[#666C77] mt-0.5">
              Validated against schema.json; IDpol and Exposure excluded.
            </p>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#666C77]">/api/quote</span>
        </div>

        {/* Presets (sharp rectangular hairline buttons) */}
        <div className="flex flex-wrap gap-1.5">
          {QUOTE_PRESETS.map((preset) => {
            const active = payloadKey(preset.payload) === activeKey;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setPayload(preset.payload);
                  if (!autoScore) void runQuote(preset.payload);
                }}
                title={preset.summary}
                className={`rounded-[3px] border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                  active
                    ? "border-[#C7633B] bg-[rgba(199,99,59,0.12)] text-[#ECEBE6] font-medium"
                    : "border-[#1F2329] bg-[#0D0F12] text-[#8A8F99] hover:border-[#2D333C] hover:text-[#ECEBE6]"
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        {/* Numeric sliders */}
        <div className="flex flex-col gap-4">
          {NUMERIC_FIELDS.map(({ key, label }) => {
            const range = numRanges[key];
            const min = range ? Math.floor(range.min) : 0;
            const max = range ? Math.ceil(range.max) : 100;
            const val = payload[key];
            return (
              <div key={key} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`q-${key}`} className="text-xs text-[#8A8F99]">
                    {label}{" "}
                    <span className="font-mono-tabular text-[10px] text-[#666C77]">
                      [{min}–{max}]
                    </span>
                  </label>
                  <input
                    id={`q-${key}`}
                    type="number"
                    min={min}
                    max={max}
                    value={val}
                    onChange={(e) =>
                      setPayload((prev) => ({
                        ...prev,
                        [key]: Number(e.target.value),
                      }))
                    }
                    className="w-24 rounded-[3px] border border-[#2D333C] bg-[#15181C] px-2 py-1 text-right text-xs font-mono-tabular text-[#ECEBE6] focus:border-[#C7633B] focus:outline-none"
                  />
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={Math.max(min, Math.min(max, Number.isFinite(val) ? val : min))}
                  onChange={(e) =>
                    setPayload((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value),
                    }))
                  }
                  className="slider-ochre w-full"
                  aria-label={label}
                />
              </div>
            );
          })}
        </div>

        {/* Categorical selects with crisp 14px Lucide chevron */}
        <div className="grid grid-cols-2 gap-3">
          {CAT_FIELDS.map(({ key, label }) => (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={`q-${key}`} className="text-[11px] text-[#8A8F99]">
                {label}
              </label>
              <CleanSelect
                id={`q-${key}`}
                value={payload[key]}
                onChange={(val) =>
                  setPayload((prev) => ({
                    ...prev,
                    [key]: val,
                  }))
                }
                options={(catOptions[key] ?? []).map((lvl) => ({ value: lvl, label: lvl }))}
                focusClass="focus:border-[#C7633B]"
                className="font-mono-tabular"
              />
            </div>
          ))}
        </div>

        <div className="mt-1 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void runQuote(payload)}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-[3px] bg-[#ECEBE6] px-4 py-2 text-[13px] font-medium text-[#0A0B0D] hover:bg-white disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={1.75} />
            {loading ? "Scoring..." : "Score Both Insurers"}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={autoScore}
            onClick={() => setAutoScore((v) => !v)}
            title="Re-score 300ms after editing inputs (cancels stale requests)"
            className={`inline-flex items-center gap-2 rounded-[3px] border px-3 py-2 text-[11px] transition-colors cursor-pointer shrink-0 ${
              autoScore
                ? "border-[#C7633B] bg-[rgba(199,99,59,0.10)] text-[#ECEBE6]"
                : "border-[#2D333C] bg-[#0D0F12] text-[#666C77] hover:text-[#8A8F99]"
            }`}
          >
            <span className={`h-1.5 w-1.5 ${autoScore ? "bg-[#C7633B]" : "bg-[#666C77]"}`} />
            Auto
          </button>
        </div>
      </Card>

      {/* >>> Right panel: equal-height comparison cards + choice + decomposition */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        {error && (
          <div className="flex items-start gap-2.5 rounded-[3px] border border-[#6E3631] bg-[#1A100F] p-3.5 text-xs text-[#D48780]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium">Quote request failed</div>
              <div className="font-mono-tabular mt-0.5">{error}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
          {/* Insurer A: GLM */}
          <Card className="flex flex-col justify-between gap-5">
            <div className="flex items-start justify-between gap-2 min-h-[44px] border-b border-[#1F2329] pb-3">
              <div>
                <div className="text-[11px] text-[#8A8F99]">Insurer A</div>
                <h3 className="text-[15px] font-medium text-[#ECEBE6] whitespace-nowrap">
                  Unpenalised GLM
                </h3>
              </div>
              <span className="h-2 w-2 mt-1.5 bg-[#8B95A5] shrink-0" />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[#666C77]">Annual premium (10% margin)</span>
              <span className="font-mono-tabular text-3xl font-normal text-[#ECEBE6]">
                {quote ? <AnimatedNumber value={quote.insurer_a_glm.annual_premium} format={formatEur} /> : "—"}
              </span>
              <span className="text-[11px] font-mono-tabular opacity-0 select-none" aria-hidden="true">
                spacer
              </span>
            </div>

            <dl className="border-t border-[#1F2329] pt-3 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[#8A8F99]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatFixed(quote.insurer_a_glm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[#8A8F99]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatEur(quote.insurer_a_glm.severity) : "—"}
              </dd>
              <dt className="text-[#8A8F99]">Pure premium</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatEur(quote.insurer_a_glm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>

          {/* Insurer B: LightGBM */}
          <Card className="flex flex-col justify-between gap-5 border-[rgba(199,99,59,0.42)]">
            <div className="flex items-start justify-between gap-2 min-h-[44px] border-b border-[#1F2329] pb-3">
              <div>
                <div className="text-[11px] text-[#C7633B]">Insurer B</div>
                <h3 className="text-[15px] font-medium text-[#ECEBE6] whitespace-nowrap">
                  LightGBM (Pure NumPy)
                </h3>
              </div>
              <Badge tone="simulated">SIMULATED</Badge>
            </div>

            <div className="flex flex-col gap-1">
              <span
                className="text-[11px] text-[#666C77]"
                title={`Revenue-neutral scale_b = ${(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(6)}`}
              >
                Market-scaled premium
              </span>
              <span className="font-mono-tabular text-3xl font-normal text-[#D98462]">
                {quote ? <AnimatedNumber value={priceB} format={formatEur} /> : "—"}
              </span>
              <span className="text-[11px] font-mono-tabular text-[#666C77]">
                unscaled {quote ? formatEur(quote.insurer_b_lgbm.annual_premium) : "—"} · scale{" "}
                {(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(4)}
              </span>
            </div>

            <dl className="border-t border-[#1F2329] pt-3 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[#8A8F99]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatFixed(quote.insurer_b_lgbm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[#8A8F99]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatEur(quote.insurer_b_lgbm.severity) : "—"}
              </dd>
              <dt className="text-[#8A8F99]">Pure premium</dt>
              <dd className="text-right font-mono-tabular text-[#ECEBE6]">
                {quote ? formatEur(quote.insurer_b_lgbm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>
        </div>

        {/* Simulated Choice Probability */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2329] pb-3">
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-medium text-[#ECEBE6]">Simulated Choice Probability</h3>
              <Badge tone="simulated">SIMULATED</Badge>
            </div>
            <div className="flex items-center gap-4">
              {BETA_OPTIONS.map((b) => {
                const active = beta === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBeta(b)}
                    className={`relative pb-1 text-xs font-mono-tabular transition-colors cursor-pointer ${
                      active ? "text-[#ECEBE6] font-medium" : "text-[#666C77] hover:text-[#ECEBE6]"
                    }`}
                  >
                    β={b}
                    {active && (
                      <motion.span
                        layoutId="quote-beta-underline"
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#C7633B]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-[11px] text-[#666C77]">Price ratio (B / A)</div>
              <div className="font-mono-tabular text-2xl text-[#ECEBE6] mt-0.5">
                {ratio !== null ? (
                  <AnimatedNumber value={ratio} format={(n) => `${n.toFixed(4)}x`} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#666C77]">P(choose A) at β={beta}</div>
              <div className="font-mono-tabular text-2xl text-[#8B95A5] mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={1 - probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#666C77]">P(choose B) at β={beta}</div>
              <div className="font-mono-tabular text-2xl text-[#C7633B] mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
          </div>

          <div className="h-2 w-full bg-[#1C2026] flex overflow-hidden rounded-[2px]">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? (1 - probB) * 100 : 50}%`,
                backgroundColor: "#8B95A5",
              }}
            />
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? probB * 100 : 50}%`,
                backgroundColor: "#C7633B",
              }}
            />
          </div>

          <p className="text-[11px] text-[#666C77] leading-relaxed">
            Computed from market-scaled premiums via{" "}
            <code className="font-mono-tabular">1 / (1 + (price_B / price_A)^β)</code>. Elasticity β
            is simulated, not estimated from observed conversion data.
          </p>
        </Card>

        {/* Signal Decomposition */}
        <Card className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#1F2329] pb-2.5">
            <h3 className="text-sm font-medium text-[#ECEBE6]">Signal Decomposition (B / A)</h3>
            <span className="font-mono-tabular text-[11px] text-[#666C77]">1.00x = parity</span>
          </div>

          {[
            { label: "Frequency ratio (LGBM / GLM)", val: freqRatio, color: "#C7633B" },
            { label: "Severity ratio (LGBM / GLM)", val: sevRatio, color: "#D4943A" },
          ].map((row) => {
            const pct =
              row.val !== null ? Math.max(3, Math.min(100, ((row.val - 0.4) / 1.4) * 100)) : 0;
            const parityPct = ((1.0 - 0.4) / 1.4) * 100;
            return (
              <div key={row.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8A8F99]">{row.label}</span>
                  <span className="font-mono-tabular text-[#ECEBE6]">
                    {row.val !== null ? `${row.val.toFixed(4)}x` : "—"}
                  </span>
                </div>
                <div className="relative h-2 w-full rounded-[2px] bg-[#1C2026] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px bg-[#ECEBE6]/45 z-10"
                    style={{ left: `${parityPct}%` }}
                  />
                  <motion.div
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full"
                    style={{ backgroundColor: row.color }}
                  />
                </div>
              </div>
            );
          })}

          <p className="text-xs text-[#8A8F99] leading-relaxed pt-0.5">{signalSummary}</p>
        </Card>
      </div>
    </div>
  );
}
