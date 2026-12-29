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
      if (!controller.signal.aborted) setQuote(res);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setError(`HTTP ${err.status}: ${err.detail}`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to reach quote endpoint");
      }
      setQuote(null);
    } finally {
      if (abortRef.current === controller) setLoading(false);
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
      return "Score both insurers to decompose the relative price spread into frequency and severity.";
    }
    const fDiff = Math.abs(Math.log(freqRatio));
    const sDiff = Math.abs(Math.log(sevRatio));
    const fDir = freqRatio < 1 ? "lower" : "higher";
    const sDir = sevRatio < 1 ? "lower" : "higher";
    if (fDiff >= sDiff * 1.4) {
      return `Frequency drives this spread: LightGBM predicts ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir} claim frequency than GLM (severity ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir}).`;
    }
    if (sDiff >= fDiff * 1.4) {
      return `Severity drives this spread: LightGBM predicts ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir} average claim size than GLM (frequency ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir}).`;
    }
    return `Frequency (${freqRatio.toFixed(2)}x) and severity (${sevRatio.toFixed(2)}x) contribute comparably to the LightGBM / GLM price spread.`;
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left rail: tactile smoked-glass input panel */}
      <Card className="lg:col-span-5 flex flex-col gap-5">
        <div className="border-b border-white/[0.08] pb-3.5">
          <h2 className="text-base font-medium text-[#F7F6F2]">Risk profile</h2>
          <p className="text-xs text-[#8A8F99] mt-0.5">
            Validated against schema.json (IDpol and Exposure excluded).
          </p>
        </div>

        {/* Active preset pills */}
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
                className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[rgba(245,158,11,0.55)] bg-[rgba(245,158,11,0.14)] text-[#FFF2D6]"
                    : "border-white/[0.10] bg-white/[0.03] text-[#A4A7AE] hover:text-[#F7F6F2] hover:border-white/[0.22]"
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        {/* Amber range sliders */}
        <div className="flex flex-col gap-4">
          {NUMERIC_FIELDS.map(({ key, label }) => {
            const range = numRanges[key];
            const min = range ? Math.floor(range.min) : 0;
            const max = range ? Math.ceil(range.max) : 100;
            const val = payload[key];
            return (
              <div key={key} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`q-${key}`} className="text-xs text-[#C9C6BE]">
                    {label}{" "}
                    <span className="font-mono-tabular text-[10px] text-[#6F747D]">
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
                    className="w-24 rounded-lg border border-white/[0.12] bg-[#14171D] px-2.5 py-1 text-right text-xs font-mono-tabular text-[#F7F6F2] focus:border-[#F59E0B] focus:outline-none"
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
                  className="slider-amber w-full"
                  aria-label={label}
                />
              </div>
            );
          })}
        </div>

        {/* Clean custom-chevron selects */}
        <div className="grid grid-cols-2 gap-3">
          {CAT_FIELDS.map(({ key, label }) => (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={`q-${key}`} className="text-[11px] text-[#A4A7AE]">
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
                focusClass="focus:border-[#F59E0B]"
              />
            </div>
          ))}
        </div>

        <div className="mt-1 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void runQuote(payload)}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#F7F6F2] px-5 py-2.5 text-sm font-medium text-[#0A0B0D] hover:bg-white disabled:opacity-60 transition cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Scoring..." : "Score both insurers"}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={autoScore}
            onClick={() => setAutoScore((v) => !v)}
            title="Auto-score 300ms after editing inputs (cancels stale requests)"
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              autoScore
                ? "border-[rgba(245,158,11,0.5)] bg-[rgba(245,158,11,0.14)] text-[#FFF2D6]"
                : "border-white/[0.12] bg-white/[0.03] text-[#8A8F99] hover:text-[#F7F6F2]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${autoScore ? "bg-[#F59E0B]" : "bg-[#6F747D]"}`}
            />
            Auto
          </button>
        </div>
      </Card>

      {/* Right column: equal-height frosted insurer cards + choice + signal decomposition */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-[rgba(224,122,110,0.4)] bg-[rgba(224,122,110,0.1)] p-4 text-xs text-[#EEA197]">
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
            <div className="flex items-start justify-between gap-2 min-h-[48px] border-b border-white/[0.08] pb-3">
              <div>
                <div className="text-[11px] text-[#9AA3B2]">Insurer A</div>
                <h3 className="text-base font-medium text-[#F7F6F2] whitespace-nowrap">
                  Unpenalised GLM
                </h3>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-[#9AA3B2] mt-1.5 shrink-0" />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs text-[#8A8F99]">Annual premium (10% margin)</span>
              <span className="text-4xl font-light text-[#F7F6F2] font-sans tabular-nums tracking-tight">
                {quote ? (
                  <AnimatedNumber value={quote.insurer_a_glm.annual_premium} format={formatEur} />
                ) : (
                  "—"
                )}
              </span>
              <span className="text-[11px] opacity-0 select-none" aria-hidden="true">
                spacer
              </span>
            </div>

            <dl className="border-t border-white/[0.08] pt-3.5 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[#A4A7AE]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatFixed(quote.insurer_a_glm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[#A4A7AE]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatEur(quote.insurer_a_glm.severity) : "—"}
              </dd>
              <dt className="text-[#A4A7AE]">Pure premium</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatEur(quote.insurer_a_glm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>

          {/* Insurer B: LightGBM */}
          <Card className="flex flex-col justify-between gap-5 border-[rgba(229,122,46,0.38)]">
            <div className="flex items-start justify-between gap-2 min-h-[48px] border-b border-white/[0.08] pb-3">
              <div>
                <div className="text-[11px] text-[#F6B274]">Insurer B</div>
                <h3 className="text-base font-medium text-[#F7F6F2] whitespace-nowrap">
                  LightGBM (Pure NumPy)
                </h3>
              </div>
              <Badge tone="simulated">Simulated</Badge>
            </div>

            <div className="flex flex-col gap-1">
              <span
                className="text-xs text-[#8A8F99]"
                title={`Revenue-neutral scale_b = ${(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(6)}`}
              >
                Market-scaled premium
              </span>
              <span className="text-4xl font-light text-[#FFF2D6] font-sans tabular-nums tracking-tight">
                {quote ? <AnimatedNumber value={priceB} format={formatEur} /> : "—"}
              </span>
              <span className="text-[11px] font-mono-tabular text-[#8A8F99]">
                unscaled {quote ? formatEur(quote.insurer_b_lgbm.annual_premium) : "—"} · scale{" "}
                {(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(4)}
              </span>
            </div>

            <dl className="border-t border-white/[0.08] pt-3.5 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[#A4A7AE]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatFixed(quote.insurer_b_lgbm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[#A4A7AE]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatEur(quote.insurer_b_lgbm.severity) : "—"}
              </dd>
              <dt className="text-[#A4A7AE]">Pure premium</dt>
              <dd className="text-right font-mono-tabular text-[#F7F6F2]">
                {quote ? formatEur(quote.insurer_b_lgbm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>
        </div>

        {/* Simulated Choice Probability */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-medium text-[#F7F6F2]">Simulated Choice Probability</h3>
              <Badge tone="simulated">Simulated</Badge>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-white/[0.10] bg-white/[0.03] p-1">
              {BETA_OPTIONS.map((b) => {
                const active = beta === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBeta(b)}
                    className={`relative rounded-full px-3 py-1 text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                      active ? "text-[#0A0B0D] font-medium" : "text-[#A4A7AE] hover:text-[#F7F6F2]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="quote-beta"
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 rounded-full bg-[#F59E0B]"
                      />
                    )}
                    <span className="relative z-10">β={b}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-xs text-[#8A8F99]">Price ratio (B / A)</div>
              <div className="text-3xl font-light text-[#F7F6F2] font-sans tabular-nums mt-0.5">
                {ratio !== null ? (
                  <AnimatedNumber value={ratio} format={(n) => `${n.toFixed(4)}x`} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8A8F99]">P(choose A) at β={beta}</div>
              <div className="text-3xl font-light text-[#9AA3B2] font-sans tabular-nums mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={1 - probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8A8F99]">P(choose B) at β={beta}</div>
              <div className="text-3xl font-light text-[#F59E0B] font-sans tabular-nums mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08] flex">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? (1 - probB) * 100 : 50}%`,
                backgroundColor: "#9AA3B2",
              }}
            />
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? probB * 100 : 50}%`,
                backgroundColor: "#E57A2E",
              }}
            />
          </div>
          <p className="text-xs text-[#6F747D] leading-relaxed">
            Computed from market-scaled premiums via{" "}
            <code className="font-mono-tabular">1 / (1 + (price_B / price_A)^β)</code>. Customer
            price elasticity is simulated, not estimated from observed quotes.
          </p>
        </Card>

        {/* Signal Decomposition */}
        <Card className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-[#F7F6F2]">Signal decomposition (B / A)</h3>
            <span className="font-mono-tabular text-[11px] text-[#6F747D]">1.00x = parity</span>
          </div>

          {[
            { label: "Frequency ratio (LightGBM / GLM)", val: freqRatio, color: "#E57A2E" },
            { label: "Severity ratio (LightGBM / GLM)", val: sevRatio, color: "#F3C27A" },
          ].map((row) => {
            const pct =
              row.val !== null ? Math.max(3, Math.min(100, ((row.val - 0.4) / 1.4) * 100)) : 0;
            const parityPct = ((1.0 - 0.4) / 1.4) * 100;
            return (
              <div key={row.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A4A7AE]">{row.label}</span>
                  <span className="font-mono-tabular text-[#F7F6F2]">
                    {row.val !== null ? `${row.val.toFixed(4)}x` : "—"}
                  </span>
                </div>
                <div className="relative h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px bg-white/45 z-10"
                    style={{ left: `${parityPct}%` }}
                  />
                  <motion.div
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                </div>
              </div>
            );
          })}

          <p className="text-xs text-[#A4A7AE] leading-relaxed pt-0.5">{signalSummary}</p>
        </Card>
      </div>
    </div>
  );
}
