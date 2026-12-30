import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Info, RefreshCw, Search } from "lucide-react";
import {
  ApiEmptyState,
  ApiErrorBox,
  ApiSkeleton,
  ColdStartNotice,
} from "../../components/ApiState";
import { MagneticButton } from "../../components/fx/MagneticButton";
import { useSpotlight } from "../../components/fx/useSpotlight";
import { Badge, CleanSelect, GlassCard } from "../../components/Primitives";
import { ApiError, fetchRecommend, type RecommendResponse } from "../../lib/api";
import { manifest, schema } from "../../lib/artifacts";
import { formatFixed } from "../../lib/format";
import { PRODUCT_GROUPS, RECOMMENDER_PRESETS } from "./presets";

export function RecommenderStudio() {
  const [holdings, setHoldings] = useState<string[]>(RECOMMENDER_PRESETS[1]!.holdings);
  const [needs, setNeeds] = useState<string[]>(RECOMMENDER_PRESETS[1]!.needs);
  const [topK, setTopK] = useState<number>(6);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scoreTipOpen, setScoreTipOpen] = useState(false);
  const coldTimerRef = useRef<number | null>(null);
  const rowSpotlight = useSpotlight();

  const productLabels = schema.recommender.product_labels;
  const needsKeys = schema.recommender.needs_keys;
  const needsPrompts = schema.recommender.needs_prompts;

  const runRecommend = useCallback(
    async (nextHoldings: string[], nextNeeds: string[], nextTopK: number) => {
      if (coldTimerRef.current !== null) window.clearTimeout(coldTimerRef.current);
      setLoading(true);
      setColdStart(false);
      setError(null);
      coldTimerRef.current = window.setTimeout(() => setColdStart(true), 2500);
      try {
        const res = await fetchRecommend({
          holdings: nextHoldings,
          needs: nextNeeds,
          top_k: nextTopK,
        });
        setResult(res);
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          setError(`HTTP ${err.status}: ${err.detail}`);
        } else {
          setError(err instanceof Error ? err.message : "Failed to reach recommend endpoint");
        }
      } finally {
        if (coldTimerRef.current !== null) {
          window.clearTimeout(coldTimerRef.current);
          coldTimerRef.current = null;
        }
        setLoading(false);
        setColdStart(false);
      }
    },
    [],
  );

  useEffect(() => {
    void runRecommend(RECOMMENDER_PRESETS[1]!.holdings, RECOMMENDER_PRESETS[1]!.needs, 6);
    return () => {
      if (coldTimerRef.current !== null) window.clearTimeout(coldTimerRef.current);
    };
  }, [runRecommend]);

  const toggleHolding = (code: string) => {
    setHoldings((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const toggleNeed = (need: string) => {
    setNeeds((prev) =>
      prev.includes(need) ? prev.filter((item) => item !== need) : [...prev, need],
    );
  };

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PRODUCT_GROUPS.map((group) => ({
      ...group,
      codes: group.codes.filter((code) => {
        if (!q) return true;
        const label = (productLabels[code] ?? "").toLowerCase();
        return code.toLowerCase().includes(q) || label.includes(q);
      }),
    })).filter((g) => g.codes.length > 0);
  }, [search, productLabels]);

  const maxScore = useMemo(() => {
    if (!result || result.recommendations.length === 0) return 1;
    const positive = result.recommendations.map((r) => Math.max(0, r.score));
    return Math.max(...positive, 1e-6);
  }, [result]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: ALL 22 policies visible (no clipped scroll box) */}
      <GlassCard
        tone="olive"
        intensity="workspace"
        className="lg:col-span-6"
        innerClassName="p-6 flex flex-col gap-5"
      >
        <div className="border-b border-white/[0.12] pb-3">
          <h2 className="text-base font-medium text-[#F4F1EA]">Household holdings</h2>
          <p className="text-xs text-[#E4E0D8]/85 mt-1">
            Contribution fields are excluded to prevent leakage.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {RECOMMENDER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setHoldings(preset.holdings);
                setNeeds(preset.needs);
                void runRecommend(preset.holdings, preset.needs, topK);
              }}
              title={preset.summary}
              className="rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text-2)] hover:border-[var(--lime)] hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text)]">
              Currently held policies (
              <span className="font-mono-tabular">{holdings.length}</span> selected)
            </span>
            {holdings.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHoldings([]);
                  void runRecommend([], needs, topK);
                }}
                className="text-xs text-[var(--lime)] hover:underline underline-offset-2 cursor-pointer"
              >
                Clear holdings for needs rules
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--text-2)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Filter ${manifest.recommender_n_products} policy types...`}
              aria-label="Filter policy types"
              className="w-full control-surface pl-8 pr-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-2)] focus:border-[var(--lime)] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-3">
            {filteredGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[var(--text-2)]">{group.label}</span>
                <div className="flex flex-wrap gap-1.5">
                  {group.codes.map((code) => {
                    const selected = holdings.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleHolding(code)}
                        title={productLabels[code] ?? code}
                        className={`rounded-[8px] border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                          selected
                            ? "border-[var(--lime)] bg-[var(--lime-soft)] text-[var(--text)] font-medium"
                            : "border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--line-strong)] hover:text-[var(--text)]"
                        }`}
                      >
                        {productLabels[code]?.replace(" insurance", "") ?? code}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Hide needs chips until holdings are empty */}
        {holdings.length === 0 && (
          <div
            key="needs-panel"
            className="animate-row-enter border-t border-[var(--line)] pt-4 flex flex-col gap-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--text)]">
                Stated needs (<span className="font-mono-tabular">{needs.length}</span>)
              </span>
              <Badge tone="rules">rules, not ML</Badge>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {needsKeys.map((need) => {
                const active = needs.includes(need);
                return (
                  <button
                    key={need}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleNeed(need)}
                    title={needsPrompts[need] ?? need}
                    className={`rounded-[8px] border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? "border-[var(--slate-border)] bg-[var(--slate-soft)] text-[var(--text)]"
                        : "border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]"
                    }`}
                  >
                    {need}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[var(--text-2)]">
              With no policies held, stated needs are filtered by hand-written rules and ordered
              by training prevalence (rules, not ML).
            </p>
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <label htmlFor="rec-topk" className="text-xs text-[var(--text-2)] shrink-0">
            Top K
          </label>
          <CleanSelect
            id="rec-topk"
            value={topK}
            onChange={(val) => setTopK(Number(val))}
            options={[3, 5, 6, 8, 10].map((k) => ({ value: k, label: String(k) }))}
            focusClass="focus:border-[var(--lime)]"
            className="w-20"
          />
          <MagneticButton className="flex-1">
            {(labelStyle) => (
              <button
                type="button"
                onClick={() => void runRecommend(holdings, needs, topK)}
                disabled={loading}
                className="w-full inline-flex items-center justify-center rounded-[8px] bg-[var(--lime)] px-4 py-2.5 text-sm font-medium text-[var(--bg)] hover:brightness-105 disabled:opacity-60 transition cursor-pointer"
              >
                <motion.span style={labelStyle} className="inline-flex items-center gap-2">
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  {loading ? "Ranking..." : "Get recommendations"}
                </motion.span>
              </button>
            )}
          </MagneticButton>
        </div>
      </GlassCard>

      {/* Right: ranked suggestions (single source badge in header, not per row) */}
      <div className="lg:col-span-6 flex flex-col gap-4">
        {coldStart && <ColdStartNotice />}

        {error && (
          <ApiErrorBox
            title="Recommendation request failed"
            detail={error}
            onRetry={() => void runRecommend(holdings, needs, topK)}
          />
        )}

        <GlassCard tone="moss" intensity="workspace" innerClassName="p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.12] pb-3">
            <div>
              <h2 className="text-base font-medium text-[#F4F1EA]">Ranked suggestions</h2>
              <p className="text-xs text-[#E4E0D8]/85 mt-1">
                Only policies the household does not hold.
              </p>
            </div>
            {result?.source === "model" && <Badge tone="lime">Model · EASE</Badge>}
            {result?.source === "rules" && <Badge tone="rules">rules, not ML</Badge>}
          </div>

          {!result && loading ? (
            <ApiSkeleton rows={6} className="min-h-[396px]" />
          ) : result && result.recommendations.length > 0 ? (
            <div className={`overflow-x-auto transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}>
              <div className="min-w-[380px]">
                <div className="grid grid-cols-[2rem_1fr_5.5rem_5.5rem] items-center gap-3 border-b border-[var(--line)] pb-2 text-xs text-[var(--text-2)]">
                  <span>#</span>
                  <span>Product</span>
                  <span>Code</span>
                  <div className="flex items-center justify-end gap-1 relative">
                    <span>{result.source === "model" ? "Score" : "Share"}</span>
                    <button
                      type="button"
                      onClick={() => setScoreTipOpen((v) => !v)}
                      onMouseEnter={() => setScoreTipOpen(true)}
                      onMouseLeave={() => setScoreTipOpen(false)}
                      aria-label="Explain score"
                      className="text-[var(--text-2)] hover:text-[var(--lime)] cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                    {scoreTipOpen && (
                      <div
                        role="tooltip"
                        className="absolute right-0 bottom-6 z-30 w-60 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-2)] p-2.5 text-left text-xs text-[var(--text)] shadow-2xl"
                      >
                        {result.source === "model"
                          ? "Relative ranking weight from the EASE co-occurrence matrix. Not a calibrated probability."
                          : "Historical training share of customers holding this policy type."}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  key={result.source}
                  className="flex flex-col pb-2"
                  onPointerLeave={rowSpotlight.clear}
                >
                  {result.recommendations.map((item, idx) => {
                    const pct = Math.max(
                      0,
                      Math.min(100, (Math.max(0, item.score) / maxScore) * 100),
                    );
                    const dimmed = rowSpotlight.isDimmed(item.product_code);
                    const highlighted = rowSpotlight.isHighlighted(item.product_code);
                    return (
                      <motion.div
                        key={item.product_code}
                        layout="position"
                        transition={{ layout: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } }}
                        className={`transition-opacity duration-200 ${dimmed ? "opacity-30" : "opacity-100"}`}
                      >
                        <div
                          tabIndex={0}
                          style={{ animationDelay: `${Math.min(idx * 40, 280)}ms` }}
                          {...rowSpotlight.bindHandlers(item.product_code)}
                          onPointerUp={(e) => {
                            if (e.pointerType === "touch") rowSpotlight.toggle(item.product_code);
                          }}
                          className={`animate-row-enter grid grid-cols-[2rem_1fr_5.5rem_5.5rem] items-center gap-3 border-b border-[var(--line)] last:border-b-0 py-3 text-xs rounded-[4px] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--lime)] transition-colors ${
                            highlighted ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
                          }`}
                        >
                          <span className="font-mono-tabular text-[var(--text-2)]">{idx + 1}</span>
                          <div className="min-w-0">
                            <div className="text-[var(--text)] font-medium leading-snug">
                              {item.product_name}
                            </div>
                            <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className="h-full min-w-[3px] rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor:
                                    item.source === "model" ? "var(--lime)" : "var(--slate)",
                                }}
                              />
                            </div>
                          </div>
                          <span className="font-mono-tabular text-[var(--text-2)]">
                            {item.product_code}
                          </span>
                          <span className="text-right font-mono-tabular text-[var(--text)]">
                            {formatFixed(item.score, 4)}
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            !error && (
              <ApiEmptyState message="Select held policies or stated needs, then request recommendations." />
            )
          )}

          <p className="border-t border-white/[0.12] pt-3 text-xs text-[#E4E0D8]/80 leading-relaxed">
            Credit: UCI Machine Learning Repository and Sentient Machine Research (CoIL 2000,
            non-commercial use only).
          </p>
        </GlassCard>
      </div>
    </div>
  );
}
