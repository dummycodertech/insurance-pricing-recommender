import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Info, RefreshCw } from "lucide-react";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { Badge, Card } from "../../components/Primitives";
import { ApiError, fetchQuote, type QuotePayload, type QuoteResponse } from "../../lib/api";
import { manifest, schema } from "../../lib/artifacts";
import { formatFixed, formatPct } from "../../lib/format";
import { formatEur } from "./format";
import { QUOTE_PRESETS } from "./presets";

const NUMERIC_FIELDS = [
  { key: "DrivAge", label: "Driver Age" },
  { key: "BonusMalus", label: "Bonus-Malus" },
  { key: "VehPower", label: "Vehicle Power" },
  { key: "VehAge", label: "Vehicle Age" },
  { key: "Density", label: "Density (pop / km²)" },
] as const;

const CAT_FIELDS = [
  { key: "VehBrand", label: "Vehicle Brand" },
  { key: "VehGas", label: "Fuel Type" },
  { key: "Area", label: "Area Band" },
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
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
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
    return () => {
      abortRef.current?.abort();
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
    const direction = freqRatio < 1 ? "lower" : "higher";
    const sDir = sevRatio < 1 ? "lower" : "higher";
    if (fDiff >= sDiff * 1.4) {
      return `Frequency drives this spread: LightGBM predicts ${((Math.abs(freqRatio - 1)) * 100).toFixed(1)}% ${direction} claim frequency than GLM (severity is ${((Math.abs(sevRatio - 1)) * 100).toFixed(1)}% ${sDir}).`;
    }
    if (sDiff >= fDiff * 1.4) {
      return `Severity drives this spread: LightGBM predicts ${((Math.abs(sevRatio - 1)) * 100).toFixed(1)}% ${sDir} average claim size than GLM (frequency is ${((Math.abs(freqRatio - 1)) * 100).toFixed(1)}% ${direction}).`;
    }
    return `Both frequency (${freqRatio.toFixed(2)}x) and severity (${sevRatio.toFixed(2)}x) contribute comparably to the LightGBM / GLM price spread.`;
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* >>> Left rail: schema-driven risk input form */}
      <Card className="lg:col-span-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-[var(--ink-primary)]">Risk Profile</h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Validated strictly against <code className="font-mono-tabular">schema.json</code>{" "}
              (no <code className="font-mono-tabular">IDpol</code> or{" "}
              <code className="font-mono-tabular">Exposure</code> features)
            </p>
          </div>
          <Badge tone="ember">POST /api/quote</Badge>
        </div>

        {/* One-click presets */}
        <div className="flex flex-wrap gap-2">
          {QUOTE_PRESETS.map((preset) => {
            const isActive = payloadKey(preset.payload) === activeKey;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setPayload(preset.payload);
                  if (!autoScore) {
                    void runQuote(preset.payload);
                  }
                }}
                className={`rounded-full border px-3 py-1 text-[11px] transition-colors cursor-pointer ${
                  isActive
                    ? "border-[rgba(232,106,44,0.65)] bg-[var(--m1-accent-soft)] text-[#F7A47B] font-medium"
                    : "border-white/[0.12] bg-white/[0.03] text-[var(--ink-secondary)] hover:border-[var(--m1-accent)] hover:text-[var(--ink-primary)]"
                }`}
                title={preset.summary}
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
                  <label
                    htmlFor={`q-${key}`}
                    className="text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    {label}{" "}
                    <span className="font-mono-tabular text-[10px] text-[var(--ink-muted)]">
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
                    className="w-24 rounded-lg border border-white/[0.12] bg-[var(--bg-surface-elevated)] px-2 py-1 text-right text-xs font-mono-tabular text-[var(--ink-primary)] focus:border-[var(--m1-accent)] focus:outline-none"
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
                  className="slider-ember w-full"
                  aria-label={label}
                />
              </div>
            );
          })}
        </div>

        {/* Categorical selects */}
        <div className="grid grid-cols-2 gap-3">
          {CAT_FIELDS.map(({ key, label }) => (
            <div key={key} className="flex flex-col gap-1">
              <label
                htmlFor={`q-${key}`}
                className="text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                {label}
              </label>
              <select
                id={`q-${key}`}
                value={payload[key]}
                onChange={(e) =>
                  setPayload((prev) => ({
                    ...prev,
                    [key]: e.target.value,
                  }))
                }
                className="rounded-lg border border-white/[0.12] bg-[var(--bg-surface-elevated)] px-2.5 py-2 text-xs font-mono-tabular text-[var(--ink-primary)] focus:border-[var(--m1-accent)] focus:outline-none"
              >
                {(catOptions[key] ?? []).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="mt-1 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void runQuote(payload)}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--m1-accent)] px-5 py-2.5 text-sm font-medium text-[#070808] hover:brightness-110 disabled:opacity-60 transition cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Scoring..." : "Score Both Insurers"}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={autoScore}
            onClick={() => setAutoScore((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[11px] font-mono-tabular transition-colors cursor-pointer shrink-0 ${
              autoScore
                ? "border-[rgba(232,106,44,0.5)] bg-[var(--m1-accent-soft)] text-[#F7A47B]"
                : "border-white/[0.12] bg-white/[0.02] text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
            }`}
            title="Automatically re-score 300ms after editing inputs (cancels stale requests)"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${autoScore ? "bg-[var(--m1-accent)]" : "bg-[var(--ink-muted)]"}`}
            />
            Auto
          </button>
        </div>
      </Card>

      {/* >>> Right panel: dual insurer comparison + simulated choice */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.1)] p-4 text-xs text-[#FCA5A5]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-[#F87171]">Quote request failed</div>
              <div className="font-mono-tabular mt-0.5">{error}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
          {/* Insurer A: GLM */}
          <Card className="flex flex-col justify-between gap-5">
            <div className="flex items-start justify-between gap-2 min-h-[52px]">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Insurer A
                </div>
                <h3 className="font-display text-xl xl:text-2xl text-[var(--ink-primary)] mt-0.5 whitespace-nowrap">
                  Unpenalised GLM
                </h3>
              </div>
              <span
                className="h-2.5 w-2.5 rounded-full mt-1 shrink-0"
                style={{ backgroundColor: "var(--m1-series-glm)" }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">
                Annual Premium (10% margin)
              </span>
              <span className="font-mono-tabular text-3xl font-light text-[var(--ink-primary)]">
                {quote ? <AnimatedNumber value={quote.insurer_a_glm.annual_premium} format={formatEur} /> : "—"}
              </span>
              <span className="text-[11px] font-mono-tabular text-[var(--ink-muted)] select-none opacity-0" aria-hidden="true">
                baseline spacer
              </span>
            </div>

            <dl className="border-t border-[var(--border-subtle)] pt-3 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[var(--ink-secondary)]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatFixed(quote.insurer_a_glm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[var(--ink-secondary)]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatEur(quote.insurer_a_glm.severity) : "—"}
              </dd>
              <dt className="text-[var(--ink-secondary)]">Pure Premium</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatEur(quote.insurer_a_glm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>

          {/* Insurer B: LightGBM */}
          <Card className="flex flex-col justify-between gap-5 border-[rgba(232,106,44,0.32)]">
            <div className="flex items-start justify-between gap-2 min-h-[52px]">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--m1-accent)]">
                  Insurer B
                </div>
                <h3 className="font-display text-xl xl:text-2xl text-[var(--ink-primary)] mt-0.5 whitespace-nowrap">
                  LightGBM (Pure NumPy)
                </h3>
              </div>
              <Badge tone="simulated">Simulated</Badge>
            </div>

            <div className="flex flex-col gap-1">
              <span
                className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]"
                title={`Revenue-neutral scale_b = ${(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(6)}`}
              >
                Market-Scaled Premium
                <Info className="h-3 w-3 opacity-70" />
              </span>
              <span className="font-mono-tabular text-3xl font-light text-[#F7A47B]">
                {quote ? <AnimatedNumber value={priceB} format={formatEur} /> : "—"}
              </span>
              <span className="text-[11px] font-mono-tabular text-[var(--ink-muted)]">
                unscaled: {quote ? formatEur(quote.insurer_b_lgbm.annual_premium) : "—"} · scale_b:{" "}
                {(quote?.market_scale_b ?? manifest.pricing_market_scale_b).toFixed(4)}
              </span>
            </div>

            <dl className="border-t border-[var(--border-subtle)] pt-3 grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-[var(--ink-secondary)]">Frequency</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatFixed(quote.insurer_b_lgbm.frequency, 4) : "—"}
              </dd>
              <dt className="text-[var(--ink-secondary)]">Severity (capped)</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatEur(quote.insurer_b_lgbm.severity) : "—"}
              </dd>
              <dt className="text-[var(--ink-secondary)]">Pure Premium</dt>
              <dd className="text-right font-mono-tabular text-[var(--ink-primary)]">
                {quote ? formatEur(quote.insurer_b_lgbm.expected_annual_cost) : "—"}
              </dd>
            </dl>
          </Card>
        </div>

        {/* Simulated Choice Probability strip (Price Ratio · P(Choose A) · P(Choose B)) */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-medium text-[var(--ink-primary)]">
                Simulated Choice Probability
              </span>
              <Badge tone="simulated">Simulated</Badge>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-white/[0.1] bg-[var(--bg-surface-elevated)] p-1">
              {BETA_OPTIONS.map((b) => {
                const active = beta === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBeta(b)}
                    className={`relative rounded-full px-2.5 py-1 text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                      active
                        ? "text-[#070808] font-medium"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="quote-beta-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-[var(--m1-accent)]"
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
              <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Price Ratio (B / A)
              </div>
              <div className="font-mono-tabular text-2xl font-light text-[var(--ink-primary)] mt-0.5">
                {ratio !== null ? (
                  <AnimatedNumber value={ratio} format={(n) => `${n.toFixed(4)}x`} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                P(choose A) at β={beta}
              </div>
              <div className="font-mono-tabular text-2xl font-light text-[var(--m1-series-glm)] mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={1 - probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                P(choose B) at β={beta}
              </div>
              <div className="font-mono-tabular text-2xl font-light text-[var(--m1-accent)] mt-0.5">
                {probB !== null ? (
                  <AnimatedNumber value={probB} format={(n) => formatPct(n, 1)} />
                ) : (
                  "—"
                )}
              </div>
            </div>
          </div>

          {/* Choice split bar matching left=A, right=B */}
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[rgba(148,163,184,0.22)] flex">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? (1 - probB) * 100 : 50}%`,
                backgroundColor: "var(--m1-series-glm)",
              }}
            />
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${probB !== null ? probB * 100 : 50}%`,
                backgroundColor: "var(--m1-series-lgbm)",
              }}
            />
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
            Computed from market-scaled premiums using{" "}
            <code className="font-mono-tabular">1 / (1 + (price_B / price_A)^β)</code>. Customer
            price elasticity is simulated, not estimated from observed quotes.
          </p>
        </Card>

        {/* >>> Signal Decomposition Card */}
        <Card className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[var(--ink-primary)]">
              Signal Decomposition (B / A)
            </span>
            <span className="text-[10px] font-mono-tabular uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              1.00x = parity
            </span>
          </div>

          {[
            { label: "Frequency Ratio (LGBM / GLM)", val: freqRatio, color: "#E86A2C" },
            { label: "Severity Ratio (LGBM / GLM)", val: sevRatio, color: "#F5B971" },
          ].map((row) => {
            // Map ratio [0.4, 1.8] linearly onto [0%, 100%]; 1.00x sits at ~42.9%
            const pct = row.val !== null ? Math.max(4, Math.min(100, ((row.val - 0.4) / 1.4) * 100)) : 0;
            const parityPct = ((1.0 - 0.4) / 1.4) * 100;
            return (
              <div key={row.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-secondary)]">{row.label}</span>
                  <span className="font-mono-tabular text-[var(--ink-primary)]">
                    {row.val !== null ? `${row.val.toFixed(4)}x` : "—"}
                  </span>
                </div>
                <div className="relative h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px bg-white/[0.45] z-10"
                    style={{ left: `${parityPct}%` }}
                  />
                  <motion.div
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                </div>
              </div>
            );
          })}

          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed pt-1">
            {signalSummary}
          </p>
        </Card>
      </div>
    </div>
  );
}
