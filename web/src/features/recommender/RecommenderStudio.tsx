import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, RefreshCw, Search } from "lucide-react";
import { Badge, Card, CleanSelect } from "../../components/Primitives";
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
      {/* >>> Left panel: holdings + needs input */}
      <Card className="lg:col-span-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-2 border-b border-[#1F2329] pb-3.5">
          <div>
            <h2 className="text-sm font-medium text-[#ECEBE6]">Holdings &amp; Needs Input</h2>
            <p className="text-xs text-[#666C77] mt-0.5">
              22 CoIL 2000 policy types; attributes 44–64 excluded.
            </p>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#666C77]">/api/recommend</span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-1.5">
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
              className="rounded-[3px] border border-[#1F2329] bg-[#0D0F12] px-2.5 py-1 text-[11px] text-[#8A8F99] hover:border-[#689882] hover:text-[#ECEBE6] transition-colors cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>

        {/* Searchable 22-product selector */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#8A8F99]">
              Currently held policies (<span className="font-mono-tabular text-[#ECEBE6]">{holdings.length}</span>)
            </span>
            {holdings.length > 0 && (
              <button
                type="button"
                onClick={() => setHoldings([])}
                className="text-[11px] text-[#666C77] hover:text-[#ECEBE6] cursor-pointer"
              >
                Clear holdings
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#666C77] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter 22 policy types..."
              className="w-full rounded-[3px] border border-[#2D333C] bg-[#15181C] pl-8 pr-3 py-1.5 text-xs text-[#ECEBE6] placeholder:text-[#666C77] focus:border-[#689882] focus:outline-none"
            />
          </div>

          <div className="scroll-fade-bottom flex flex-col gap-3 max-h-[260px] overflow-y-auto pr-1.5 pb-4">
            {filteredGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#666C77]">{group.label}</span>
                <div className="flex flex-wrap gap-1.5">
                  {group.codes.map((code) => {
                    const selected = holdings.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => toggleHolding(code)}
                        title={productLabels[code] ?? code}
                        className={`rounded-[3px] border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                          selected
                            ? "border-[#689882] bg-[rgba(104,152,130,0.14)] text-[#ECEBE6]"
                            : "border-[#1F2329] bg-[#0D0F12] text-[#8A8F99] hover:border-[#2D333C] hover:text-[#ECEBE6]"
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

        {/* Stated Needs */}
        <div className="border-t border-[#1F2329] pt-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#8A8F99]">
              Stated needs (<span className="font-mono-tabular text-[#ECEBE6]">{needs.length}</span>)
            </span>
            {holdings.length === 0 ? (
              <Badge tone="rules">RULES, NOT ML</Badge>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setHoldings([]);
                  void runRecommend([], needs, topK);
                }}
                className="text-[11px] text-[#689882] hover:underline underline-offset-2 cursor-pointer"
              >
                Clear holdings to test cold-start needs
              </button>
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
                  className={`rounded-[3px] border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                    active
                      ? "border-[#8A8F99] bg-[#1C2026] text-[#ECEBE6]"
                      : "border-[#1F2329] bg-[#0D0F12] text-[#666C77] hover:text-[#8A8F99]"
                  }`}
                >
                  {need}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#666C77]">
            With 0 holdings selected, stated needs route through the hand-written rules table
            ordered by prevalence (rules, not ML).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="rec-topk" className="text-xs text-[#8A8F99] shrink-0">
            Top K
          </label>
          <CleanSelect
            id="rec-topk"
            value={topK}
            onChange={(val) => setTopK(Number(val))}
            options={[3, 5, 6, 8, 10].map((k) => ({ value: k, label: String(k) }))}
            focusClass="focus:border-[#689882]"
            className="w-20 font-mono-tabular"
          />
          <button
            type="button"
            onClick={() => void runRecommend(holdings, needs, topK)}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-[3px] bg-[#ECEBE6] px-4 py-2 text-[13px] font-medium text-[#0A0B0D] hover:bg-white disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={1.75} />
            {loading ? "Ranking..." : "Get Recommendations"}
          </button>
        </div>
      </Card>

      {/* >>> Right panel: ranked output table with smooth layout reordering */}
      <Card className="lg:col-span-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#1F2329] pb-3.5">
          <div>
            <h2 className="text-sm font-medium text-[#ECEBE6]">Ranked Suggestions</h2>
            <p className="text-xs text-[#666C77] mt-0.5">
              Unheld products only; tag driven by API response source.
            </p>
          </div>
          <AnimatePresence mode="wait">
            {result?.source === "model" && (
              <motion.div
                key="mode-ease"
                initial={{ opacity: 0, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 3 }}
                transition={{ duration: 0.16 }}
              >
                <Badge tone="sage">EASE (22×22)</Badge>
              </motion.div>
            )}
            {result?.source === "rules" && (
              <motion.div
                key="mode-rules"
                initial={{ opacity: 0, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 3 }}
                transition={{ duration: 0.16 }}
              >
                <Badge tone="rules">RULES, NOT ML</Badge>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-[3px] border border-[#6E3631] bg-[#1A100F] p-3.5 text-xs text-[#D48780]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium">Recommendation request failed</div>
              <div className="font-mono-tabular mt-0.5">{error}</div>
            </div>
          </div>
        )}

        {result && result.recommendations.length > 0 ? (
          <div className="overflow-x-auto">
            <div className="min-w-[440px]">
              <div className="grid grid-cols-[1.75rem_1fr_5.5rem_4.75rem_6.5rem] items-center gap-2 border-b border-[#1F2329] pb-2 text-[11px] text-[#666C77]">
                <span>#</span>
                <span>Product</span>
                <span>Code</span>
                <span className="text-right">
                  {result.source === "model" ? "Score" : "Prev."}
                </span>
                <span className="text-right">Source</span>
              </div>
              <div className="flex flex-col">
                {result.recommendations.map((item, idx) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, (Math.max(0, item.score) / maxScore) * 100),
                  );
                  return (
                    <motion.div
                      layout
                      key={item.product_code}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="grid grid-cols-[1.75rem_1fr_5.5rem_4.75rem_6.5rem] items-center gap-2 border-b border-[#1A1E24] py-3 text-xs hover:bg-white/[0.015] transition-colors"
                    >
                      <span className="font-mono-tabular text-[#666C77]">{idx + 1}</span>
                      <div className="pr-2 min-w-0">
                        <div className="text-[#ECEBE6] font-medium leading-snug">
                          {item.product_name}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-[1px] bg-[#1C2026] overflow-hidden">
                          <motion.div
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                            className="h-full min-w-[3px]"
                            style={{
                              backgroundColor: item.source === "model" ? "#689882" : "#8A8F99",
                            }}
                          />
                        </div>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#8A8F99]">
                        {item.product_code}
                      </span>
                      <span className="text-right font-mono-tabular text-[#ECEBE6]">
                        {formatFixed(item.score, 4)}
                      </span>
                      <span className="text-right">
                        <Badge tone={item.source === "model" ? "sage" : "rules"}>
                          {item.label}
                        </Badge>
                      </span>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          !error && (
            <p className="text-xs text-[#666C77]">
              {loading ? "Fetching recommendations..." : "Select holdings or needs to rank products."}
            </p>
          )
        )}

        <p className="mt-auto border-t border-[#1F2329] pt-3 text-[11px] text-[#666C77] leading-relaxed">
          Source: UCI Machine Learning Repository and Sentient Machine Research (CoIL 2000,
          non-commercial use only). Independent population and catalog.
        </p>
      </Card>
    </div>
  );
}
