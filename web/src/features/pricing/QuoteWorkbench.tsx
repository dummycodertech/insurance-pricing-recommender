import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Info, RefreshCw } from "lucide-react";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { ApiErrorBox, ColdStartNotice } from "../../components/ApiState";
import { MagneticButton } from "../../components/fx/MagneticButton";
import { Badge, CleanSelect, GlassCard } from "../../components/Primitives";
import { ApiError, fetchQuote, type QuotePayload, type QuoteResponse } from "../../lib/api";
import { manifest, schema } from "../../lib/artifacts";
import { formatFixed, formatPct } from "../../lib/format";
import { formatEur } from "./format";
import { QUOTE_PRESETS } from "./presets";

const HoloCar = lazy(() => import("../../components/fx/HoloCar"));

const NUMERIC_FIELDS = [
  { key: "DrivAge", label: "Driver age", log: false },
  { key: "BonusMalus", label: "Bonus-malus", log: false },
  { key: "VehPower", label: "Vehicle power", log: false },
  { key: "VehAge", label: "Vehicle age", log: false },
  { key: "Density", label: "Density (pop / km²)", log: true },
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

function toLogSlider(value: number, min: number, max: number): number {
  const safeMin = Math.max(1, min);
  const safeVal = Math.max(safeMin, Math.min(max, value));
  return Math.round(((Math.log(safeVal) - Math.log(safeMin)) / (Math.log(max) - Math.log(safeMin))) * 1000);
}

function fromLogSlider(pos: number, min: number, max: number): number {
  const safeMin = Math.max(1, min);
  const frac = Math.max(0, Math.min(1, pos / 1000));
  return Math.round(Math.exp(Math.log(safeMin) + frac * (Math.log(max) - Math.log(safeMin))));
}

export function QuoteWorkbench() {
  const [payload, setPayload] = useState<QuotePayload>(QUOTE_PRESETS[2]!.payload);
  const [beta, setBeta] = useState<number>(5);
  const [autoScore, setAutoScore] = useState<boolean>(true);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteRev, setQuoteRev] = useState(0);
  const [loading, setLoading] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bmTipOpen, setBmTipOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const coldTimerRef = useRef<number | null>(null);
  const didMountRef = useRef(false);

  const runQuote = useCallback(async (input: QuotePayload) => {
    abortRef.current?.abort();
    if (coldTimerRef.current !== null) window.clearTimeout(coldTimerRef.current);

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setColdStart(false);
    setError(null);
    coldTimerRef.current = window.setTimeout(() => {
      if (abortRef.current === controller) setColdStart(true);
    }, 2500);

    try {
      const res = await fetchQuote(input, controller.signal);
      if (!controller.signal.aborted) {
        setQuote(res);
        setQuoteRev((r) => r + 1);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setError(`HTTP ${err.status}: ${err.detail}`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to reach quote endpoint");
      }
    } finally {
      if (abortRef.current === controller) {
        if (coldTimerRef.current !== null) {
          window.clearTimeout(coldTimerRef.current);
          coldTimerRef.current = null;
        }
        setLoading(false);
        setColdStart(false);
      }
    }
  }, []);

  useEffect(() => {
    void runQuote(QUOTE_PRESETS[2]!.payload);
    return () => {
      abortRef.current?.abort();
      if (coldTimerRef.current !== null) window.clearTimeout(coldTimerRef.current);
    };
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
  const priceGap = priceB - priceA;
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
      return "Score both insurers to separate the price difference into frequency and severity.";
    }
    const fDiff = Math.abs(Math.log(freqRatio));
    const sDiff = Math.abs(Math.log(sevRatio));
    const fDir = freqRatio < 1 ? "lower" : "higher";
    const sDir = sevRatio < 1 ? "lower" : "higher";
    if (fDiff >= sDiff * 1.4) {
      return `Frequency drives this gap: LightGBM estimates ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir} claim frequency than GLM (severity ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir}).`;
    }
    if (sDiff >= fDiff * 1.4) {
      return `Severity drives this gap: LightGBM estimates ${(Math.abs(sevRatio - 1) * 100).toFixed(1)}% ${sDir} average claim size than GLM (frequency ${(Math.abs(freqRatio - 1) * 100).toFixed(1)}% ${fDir}).`;
    }
    return `Frequency (${freqRatio.toFixed(2)}x) and severity (${sevRatio.toFixed(2)}x) contribute comparably to the price gap.`;
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left inputs (sticky on desktop) */}
      <GlassCard
        tone="amber"
        intensity="workspace"
        className="lg:col-span-5 lg:sticky lg:top-24"
        innerClassName="p-6 flex flex-col gap-5"
      >
        <div className="border-b border-white/[0.12] pb-3">
          <h2 className="text-base font-medium text-[#F4F1EA]">Risk profile</h2>
          <p className="text-xs text-[#E4E0D8]/85 mt-1">
            Nine rating factors. Change any to re-quote.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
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
                className={`rounded-[8px] border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--text)]"
                    : "border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-4">
          {NUMERIC_FIELDS.map(({ key, label, log }) => {
            const range = numRanges[key];
            const min = range ? Math.floor(range.min) : 0;
            const max = range ? Math.ceil(range.max) : 100;
            const val = payload[key];
            const isBm = key === "BonusMalus";

            return (
              <div key={key} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 relative">
                    <label htmlFor={`q-${key}`} className="text-xs text-[var(--text)]">
                      {label}{" "}
                      <span className="font-mono-tabular text-[var(--text-2)]">
                        ({min}–{max})
                      </span>
                    </label>
                    {isBm && (
                      <button
                        type="button"
                        onClick={() => setBmTipOpen((v) => !v)}
                        onMouseEnter={() => setBmTipOpen(true)}
                        onMouseLeave={() => setBmTipOpen(false)}
                        aria-label="Explain bonus-malus"
                        className="text-[var(--text-2)] hover:text-[var(--amber)] cursor-pointer"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isBm && bmTipOpen && (
                      <div
                        role="tooltip"
                        className="absolute left-0 bottom-6 z-30 w-64 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-2)] p-2.5 text-xs text-[var(--text)] shadow-2xl"
                      >
                        French no-claims factor: 100 is baseline, 50 is the maximum discount after
                        claim-free years, and higher values penalise recent at-fault claims.
                      </div>
                    )}
                  </div>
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
                    className="w-20 sm:w-24 control-surface px-2.5 py-1 text-right text-xs font-mono-tabular text-[var(--text)] focus:border-[var(--amber)] focus:outline-none shrink-0"
                  />
                </div>
                <input
                  type="range"
                  min={log ? 0 : min}
                  max={log ? 1000 : max}
                  value={
                    log
                      ? toLogSlider(val, min, max)
                      : Math.max(min, Math.min(max, Number.isFinite(val) ? val : min))
                  }
                  onChange={(e) =>
                    setPayload((prev) => ({
                      ...prev,
                      [key]: log ? fromLogSlider(Number(e.target.value), min, max) : Number(e.target.value),
                    }))
                  }
                  className="slider-amber w-full"
                  aria-label={label}
                />
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {CAT_FIELDS.map(({ key, label }) => (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={`q-${key}`} className="text-xs text-[var(--text-2)]">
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
                focusClass="focus:border-[var(--amber)]"
              />
            </div>
          ))}
        </div>

        <div className="mt-1 flex items-center gap-2">
          <MagneticButton className="flex-1">
            {(labelStyle) => (
              <button
                type="button"
                onClick={() => void runQuote(payload)}
                disabled={loading}
                className="w-full inline-flex items-center justify-center rounded-[8px] bg-[var(--text)] px-4 py-2.5 text-sm font-medium text-[var(--bg)] hover:bg-white disabled:opacity-60 transition-colors cursor-pointer"
              >
                <motion.span style={labelStyle} className="inline-flex items-center gap-2">
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  {loading ? "Scoring..." : "Score both insurers"}
                </motion.span>
              </button>
            )}
          </MagneticButton>
          <button
            type="button"
            role="switch"
            aria-checked={autoScore}
            onClick={() => setAutoScore((v) => !v)}
            title="Automatically re-quote 300ms after edits"
            className={`inline-flex items-center gap-2 rounded-[8px] border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              autoScore
                ? "border-[var(--amber-border)] bg-[var(--amber-soft)] text-[var(--text)]"
                : "border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--text-2)]"
            }`}
          >
            Auto
          </button>
        </div>
      </GlassCard>

      {/* Right results */}
      <div className="lg:col-span-7 flex flex-col gap-6">
        {coldStart && <ColdStartNotice />}

        {error && (
          <ApiErrorBox
            title="Quote request failed"
            detail={error}
            onRetry={() => void runQuote(payload)}
          />
        )}

        {!quote && loading ? (
          <div className="flex flex-col gap-6 min-h-[820px]" aria-label="Loading quote results" role="status">
            <div className="panel-surface p-4 h-[260px] animate-pulse bg-white/[0.03]" />
            <div className="panel-surface p-6 h-[120px] animate-pulse bg-white/[0.03]" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="panel-surface p-6 h-[220px] animate-pulse bg-white/[0.03]" />
              <div className="panel-surface p-6 h-[220px] animate-pulse bg-white/[0.03]" />
            </div>
            <div className="panel-surface p-6 h-[170px] animate-pulse bg-white/[0.03]" />
          </div>
        ) : (
          <div className={`flex flex-col gap-6 transition-opacity duration-200 ${loading ? "opacity-60" : "opacity-100"}`}>
            {/* E2 Holographic CC0 sedan GLB above the two premiums */}
            <Suspense
              fallback={
                <div className="panel-surface p-4 h-[260px] flex flex-col gap-3">
                  <div className="h-[168px] w-full rounded-[12px] bg-[#0B0D12]" />
                </div>
              }
            >
              <HoloCar freqRatio={freqRatio} />
            </Suspense>

            {/* Largest number: Price gap (B - A) */}
            <GlassCard
              tone="amber"
              intensity="feature"
              innerClassName="p-6 flex flex-wrap items-end justify-between gap-4"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#E4E0D8]/90">
                    Price gap (LightGBM minus GLM)
                  </span>
                  <Badge tone="simulated">Simulated</Badge>
                </div>
                <div
                  key={`gap-${quoteRev}`}
                  className={`text-4xl sm:text-5xl font-light text-[#FFF1CC] tabular-nums tracking-tight ${quoteRev > 1 ? "animate-quote-flash" : ""}`}
                >
                  {quote ? (
                    <AnimatedNumber value={priceGap} format={(n) => formatEur(n, 2)} />
                  ) : (
                    "—"
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[#E4E0D8]/85">Price ratio (B / A)</div>
                <div
                  key={`ratio-${quoteRev}`}
                  className={`font-mono-tabular text-xl text-[#FFF1CC] ${quoteRev > 1 ? "animate-quote-flash" : ""}`}
                >
                  {ratio !== null ? `${ratio.toFixed(4)}x` : "—"}
                </div>
              </div>
            </GlassCard>

            {/* Two insurer quotes (slate baseline A vs amber LightGBM B) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              <GlassCard
                tone="slate"
                intensity="workspace"
                className="h-full"
                innerClassName="p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex items-start justify-between gap-2 border-b border-white/[0.12] pb-3">
                  <div>
                    <div className="text-xs text-[#D5DCE8]">Insurer A</div>
                    <h3 className="text-base font-medium text-[#F4F1EA]">Unpenalised GLM</h3>
                  </div>
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--slate)] mt-1.5" />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs text-[#E4E0D8]/85">Annual premium (10% margin)</span>
                  <span
                    key={`premA-${quoteRev}`}
                    className={`text-[26px] xl:text-[28px] font-light text-[#F4F1EA] tabular-nums whitespace-nowrap leading-tight ${quoteRev > 1 ? "animate-quote-flash" : ""}`}
                  >
                    {quote ? (
                      <AnimatedNumber value={quote.insurer_a_glm.annual_premium} format={formatEur} />
                    ) : (
                      "—"
                    )}
                  </span>
                </div>

                <dl className="border-t border-white/[0.12] pt-3 grid grid-cols-2 gap-y-2 text-xs">
                  <dt className="text-[#E4E0D8]/80">Frequency</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatFixed(quote.insurer_a_glm.frequency, 4) : "—"}
                  </dd>
                  <dt className="text-[#E4E0D8]/80">Severity (capped)</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatEur(quote.insurer_a_glm.severity) : "—"}
                  </dd>
                  <dt className="text-[#E4E0D8]/80">Pure premium</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatEur(quote.insurer_a_glm.expected_annual_cost) : "—"}
                  </dd>
                </dl>
              </GlassCard>

              <GlassCard
                tone="amber"
                intensity="workspace"
                className="h-full"
                innerClassName="p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex items-start justify-between gap-2 border-b border-white/[0.12] pb-3">
                  <div>
                    <div className="text-xs text-[#FFF1CC]">Insurer B</div>
                    <h3 className="text-base font-medium text-[#F4F1EA]">LightGBM</h3>
                  </div>
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--amber)] mt-1.5" />
                </div>

                <div className="flex flex-col gap-1">
                  <span
                    className="text-xs text-[#E4E0D8]/85"
                    title={`Revenue-neutral scale factor ${(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(6)}`}
                  >
                    Market-scaled premium
                  </span>
                  <span
                    key={`premB-${quoteRev}`}
                    className={`text-[26px] xl:text-[28px] font-light text-[#FFF1CC] tabular-nums whitespace-nowrap leading-tight ${quoteRev > 1 ? "animate-quote-flash" : ""}`}
                  >
                    {quote ? <AnimatedNumber value={priceB} format={formatEur} /> : "—"}
                  </span>
                  <span className="text-xs font-mono-tabular text-[#E4E0D8]/75">
                    unscaled {quote ? formatEur(quote.insurer_b_lgbm.annual_premium) : "—"}
                  </span>
                </div>

                <dl className="border-t border-white/[0.12] pt-3 grid grid-cols-2 gap-y-2 text-xs">
                  <dt className="text-[#E4E0D8]/80">Frequency</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatFixed(quote.insurer_b_lgbm.frequency, 4) : "—"}
                  </dd>
                  <dt className="text-[#E4E0D8]/80">Severity (capped)</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatEur(quote.insurer_b_lgbm.severity) : "—"}
                  </dd>
                  <dt className="text-[#E4E0D8]/80">Pure premium</dt>
                  <dd className="text-right font-mono-tabular text-[#F4F1EA]">
                    {quote ? formatEur(quote.insurer_b_lgbm.expected_annual_cost) : "—"}
                  </dd>
                </dl>
              </GlassCard>
            </div>

            {/* Simulated Choice Probability */}
            <GlassCard tone="copper" intensity="workspace" innerClassName="p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-[var(--text)]">
                    Simulated Choice Probability
                  </h3>
                  <Badge tone="simulated">Simulated</Badge>
                </div>
                <div className="flex items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] p-1">
                  {BETA_OPTIONS.map((b) => {
                    const active = beta === b;
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBeta(b)}
                        className={`relative rounded-[6px] px-2.5 py-1 text-xs font-mono-tabular transition-colors cursor-pointer ${
                          active ? "text-[var(--bg)] font-medium" : "text-[var(--text-2)] hover:text-[var(--text)]"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="quote-beta"
                            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute inset-0 rounded-[6px] bg-[var(--amber)]"
                          />
                        )}
                        <span className="relative z-10">β={b}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <div className="text-xs text-[#E4E0D8]/85">P(choose A) at β={beta}</div>
                  <div className="text-[26px] font-light text-[#E4EBF5] tabular-nums leading-tight">
                    {probB !== null ? (
                      <AnimatedNumber value={1 - probB} format={(n) => formatPct(n, 1)} />
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#E4E0D8]/85">P(choose B) at β={beta}</div>
                  <div className="text-[26px] font-light text-[#FFF1CC] tabular-nums leading-tight">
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
                    backgroundColor: "var(--slate)",
                  }}
                />
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${probB !== null ? probB * 100 : 50}%`,
                    backgroundColor: "var(--amber)",
                  }}
                />
              </div>

              <p className="text-xs text-[#E4E0D8]/85 leading-relaxed">
                Formula:{" "}
                <code className="font-mono-tabular text-[#F4F1EA]">
                  P(choose B) = 1 / (1 + (price_B / price_A)^β)
                </code>
                . Price elasticity is assumed, not observed.
              </p>
            </GlassCard>

            {/* Signal decomposition */}
            <GlassCard tone="amber" intensity="workspace" innerClassName="p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#F4F1EA]">
                  Signal decomposition (B / A)
                </h3>
                <span className="font-mono-tabular text-xs text-[#E4E0D8]/85">1.00x = parity</span>
              </div>

              {[
                { label: "Frequency ratio (LightGBM / GLM)", val: freqRatio, color: "var(--amber)" },
                { label: "Severity ratio (LightGBM / GLM)", val: sevRatio, color: "var(--ember)" },
              ].map((row) => {
                const pct =
                  row.val !== null ? Math.max(3, Math.min(100, ((row.val - 0.4) / 1.4) * 100)) : 0;
                const parityPct = ((1.0 - 0.4) / 1.4) * 100;
                return (
                  <div key={row.label} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#E4E0D8]/85">{row.label}</span>
                      <span className="font-mono-tabular text-[#F4F1EA]">
                        {row.val !== null ? `${row.val.toFixed(4)}x` : "—"}
                      </span>
                    </div>
                    <div className="relative h-2 w-full rounded-full bg-white/[0.10] overflow-hidden">
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 w-px bg-white/50 z-10"
                        style={{ left: `${parityPct}%` }}
                      />
                      <motion.div
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                    </div>
                  </div>
                );
              })}

              <p className="text-xs text-[#E4E0D8]/85 leading-relaxed">{signalSummary}</p>
            </GlassCard>
          </div>
        )}
      </div>
    </div>
  );
}
