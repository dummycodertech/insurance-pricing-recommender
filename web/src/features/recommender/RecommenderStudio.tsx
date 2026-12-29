import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, Search } from "lucide-react";
import { Badge, Card } from "../../components/Primitives";
import { ApiError, fetchRecommend, type RecommendResponse } from "../../lib/api";
import { schema } from "../../lib/artifacts";
import { formatFixed } from "../../lib/format";
import { PRODUCT_GROUPS, RECOMMENDER_PRESETS } from "./presets";

export function RecommenderStudio() {
  const [holdings, setHoldings] = useState<string[]>(RECOMMENDER_PRESETS[1]!.holdings);
  const [needs, setNeeds] = useState<string[]>(RECOMMENDER_PRESETS[1]!.needs);
  const [topK, setTopK] = useState<number>(6);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productLabels = schema.recommender.product_labels;
  const needsKeys = schema.recommender.needs_keys;
  const needsPrompts = schema.recommender.needs_prompts;

  const runRecommend = useCallback(
    async (nextHoldings: string[], nextNeeds: string[], nextTopK: number) => {
      setLoading(true);
      setError(null);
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
          setError(err instanceof Error ? err.message : "Failed to reach POST /api/recommend");
        }
        setResult(null);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void runRecommend(RECOMMENDER_PRESETS[1]!.holdings, RECOMMENDER_PRESETS[1]!.needs, 6);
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* >>> Left panel: two-mode holdings + needs input */}
      <Card className="lg:col-span-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-[var(--ink-primary)]">
              Holdings &amp; Needs Input
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              22 CoIL 2000 policy types · zero contribution attributes (44–64 dropped)
            </p>
          </div>
          <Badge tone="olive">POST /api/recommend</Badge>
        </div>

        {/* Presets */}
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
              className="rounded-full border border-white/[0.12] bg-white/[0.03] px-3 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--m2-accent)] hover:text-[#E6F099] transition-colors cursor-pointer"
              title={preset.summary}
            >
              {preset.name}
            </button>
          ))}
        </div>

        {/* Searchable 22-product pill grid */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Currently Held Policies ({holdings.length} selected)
            </span>
            {holdings.length > 0 && (
              <button
                type="button"
                onClick={() => setHoldings([])}
                className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                Clear holdings
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter 22 policy types..."
              className="w-full rounded-lg border border-white/[0.1] bg-[var(--bg-surface-elevated)] pl-8 pr-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--m2-accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-3 max-h-[260px] overflow-y-auto pr-1">
            {filteredGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1.5">
                <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  {group.label}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {group.codes.map((code) => {
                    const selected = holdings.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => toggleHolding(code)}
                        title={productLabels[code] ?? code}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                          selected
                            ? "border-[rgba(197,218,66,0.55)] bg-[var(--m2-accent-soft)] text-[#E6F099]"
                            : "border-white/[0.1] bg-white/[0.02] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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

        {/* 13 Stated Needs checkboxes */}
        <div className="border-t border-[var(--border-subtle)] pt-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">
              Stated Needs ({needs.length} selected)
            </span>
            {holdings.length === 0 && (
              <Badge tone="rules">0 holdings -&gt; rules, not ML</Badge>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {needsKeys.map((need) => {
              const active = needs.includes(need);
              return (
                <button
                  key={need}
                  type="button"
                  onClick={() => toggleNeed(need)}
                  title={needsPrompts[need] ?? need}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--badge-rules-border)] bg-[var(--badge-rules-bg)] text-[#F4F4F1]"
                      : "border-white/[0.08] text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                  }`}
                >
                  {need}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            0 holdings selected falls back to deterministic cold-start rules (rules, not ML),
            ordered by training prevalence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs text-[var(--ink-secondary)] flex items-center gap-2">
            Top K
            <select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="rounded-lg border border-white/[0.12] bg-[var(--bg-surface-elevated)] px-2 py-1 text-xs font-mono-tabular text-[var(--ink-primary)]"
            >
              {[3, 5, 6, 8, 10].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void runRecommend(holdings, needs, topK)}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--m2-accent)] px-5 py-2.5 text-sm font-medium text-[#070808] hover:brightness-110 disabled:opacity-60 transition cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Ranking..." : "Get Recommendations"}
          </button>
        </div>
      </Card>

      {/* >>> Right panel: ranked output matte table */}
      <Card className="lg:col-span-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-[var(--ink-primary)]">
              Ranked Suggestions
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Unheld products only; source tag driven directly by API response
            </p>
          </div>
          {result?.source === "model" && <Badge tone="olive">MODEL: EASE (22x22)</Badge>}
          {result?.source === "rules" && <Badge tone="rules">RULES, NOT ML (COLD-START)</Badge>}
        </div>

        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.1)] p-4 text-xs text-[#FCA5A5]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-[#F87171]">Recommendation request failed</div>
              <div className="font-mono-tabular mt-0.5">{error}</div>
            </div>
          </div>
        )}

        {result && result.recommendations.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  <th className="py-2.5 text-left font-medium w-8">#</th>
                  <th className="py-2.5 text-left font-medium">Product</th>
                  <th className="py-2.5 text-left font-medium">Code</th>
                  <th className="py-2.5 text-right font-medium">
                    {result.source === "model" ? "EASE Score" : "Prevalence"}
                  </th>
                  <th className="py-2.5 text-right font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {result.recommendations.map((item, idx) => {
                  const pct = Math.max(0, Math.min(100, (Math.max(0, item.score) / maxScore) * 100));
                  return (
                    <tr
                      key={item.product_code}
                      className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3.5 font-mono-tabular text-[var(--ink-muted)]">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 pr-3">
                        <div className="text-[var(--ink-primary)] font-medium">
                          {item.product_name}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full max-w-[180px] rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                item.source === "model" ? "var(--m2-accent)" : "#94A3B8",
                            }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 font-mono-tabular text-[11px] text-[var(--ink-secondary)]">
                        {item.product_code}
                      </td>
                      <td className="py-3.5 text-right font-mono-tabular text-[var(--ink-primary)]">
                        {formatFixed(item.score, 4)}
                      </td>
                      <td className="py-3.5 text-right">
                        <Badge tone={item.source === "model" ? "olive" : "rules"}>
                          {item.label}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          !error && (
            <p className="text-xs text-[var(--ink-muted)]">
              {loading ? "Fetching recommendations..." : "Select holdings or needs to rank products."}
            </p>
          )
        )}

        <p className="mt-auto border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--ink-muted)] leading-relaxed">
          Dataset credit: UCI Machine Learning Repository and Sentient Machine Research (CoIL 2000,
          non-commercial use only). Completely separate population and catalog from motor modeling.
        </p>
      </Card>
    </div>
  );
}
