import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Badge, Card } from "../../components/Primitives";
import { fetchHealth, type HealthResponse } from "../../lib/api";
import { manifest, useResults, type GateCheck } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct } from "../../lib/format";

const SECTIONS = [
  { id: "data-integrity", label: "01 Data Integrity" },
  { id: "controls", label: "02 Controls & Isolation" },
  { id: "scope", label: "03 Scope & Tradeoffs" },
  { id: "appendix", label: "04 Verification Appendix" },
];

const TECH_NOTES = [
  {
    n: "01",
    title: "Simulated demand assumptions",
    body: "Choice probabilities follow 1 / (1 + (price_B / price_A)^beta) across beta in {2, 5, 10, 20} plus cheapest-wins. Elasticities are assumed parameters rather than estimates fitted to observed quote-to-bind conversion data.",
  },
  {
    n: "02",
    title: "Single underwriting period",
    body: "freMTPL2 omits policy inception and claim occurrence dates, precluding an out-of-time validation split. Reported metrics summarize cross-validated performance within one historical French portfolio.",
  },
  {
    n: "03",
    title: "Missing claim amounts block",
    body: "Policies with IDpol <= 25000 account for nearly all ClaimNb > 0 rows lacking matching severity records. Primary models define claim count from matched severity rows, with a clean-block sensitivity run excluding IDpol <= 25000.",
  },
  {
    n: "04",
    title: "Proxy and fairness considerations",
    body: "DrivAge and Region can correlate with protected or socioeconomic attributes. These models are research benchmarks for comparative pricing evaluation, not a deployable or regulated insurance tariff.",
  },
  {
    n: "05",
    title: "Recommender serving selection (D-022)",
    body: "Per-product logistic regression with 43 Dutch postal-code sociodemographics slightly exceeded EASE on offline Hit@1 (+0.75 pp). Because collecting 43 postal attributes in a public form is impractical, the live API serves the holdings-only 22×22 EASE matrix.",
  },
];

function formatGateActual(value: GateCheck["actual"]): string {
  if (typeof value === "number") {
    return Number.isInteger(value) ? formatInt(value) : formatFixed(value, 6);
  }
  return String(value);
}

function formatTotalEur(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return `${raw} EUR`;
  return `${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR`;
}

function GateGroup({
  title,
  gates,
  footnote,
}: {
  title: string;
  gates: GateCheck[];
  footnote?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
        <span className="text-xs font-medium text-[#F7F6F2]">{title}</span>
        <span className="font-mono-tabular text-[11px] text-[#6F747D]">
          {gates.filter((g) => g.passed).length}/{gates.length} passed
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[11px] text-[#6F747D]">
              <th className="py-1.5 text-left font-medium">Check</th>
              <th className="py-1.5 text-left font-medium">Expected</th>
              <th className="py-1.5 text-right font-medium">Actual</th>
              <th className="py-1.5 text-right font-medium w-20">Status</th>
            </tr>
          </thead>
          <tbody className="font-mono-tabular">
            {gates.map((gate, idx) => (
              <tr key={`${gate.check}-${idx}`} className="border-t border-white/[0.05]">
                <td className="py-2 pr-3 font-sans text-[#F7F6F2]">{gate.check}</td>
                <td className="py-2 pr-3 text-[#A4A7AE]">{String(gate.expected)}</td>
                <td className="py-2 pr-3 text-right text-[#F7F6F2]">
                  {formatGateActual(gate.actual)}
                </td>
                <td className="py-2 text-right">
                  <Badge tone={gate.passed ? "pass" : "loss"}>
                    {gate.passed ? "Pass" : "Fail"}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footnote && <p className="text-[11px] text-[#6F747D] leading-relaxed">{footnote}</p>}
    </div>
  );
}

export function MethodPage() {
  const { data: results, loading, error } = useResults();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [gatesOpen, setGatesOpen] = useState(false);
  const [manifestOpen, setManifestOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const lowBlock = results?.phase1_data_audit.block_comparison.idpol_le_25000;
  const highBlock = results?.phase1_data_audit.block_comparison.idpol_gt_25000;
  const twin = results?.phase1_data_audit.random_twin_leakage;
  const expGlm = results?.phase2_models.primary_evaluation.calibration.glm?.exposure_band ?? [];
  const expLgbm = results?.phase2_models.primary_evaluation.calibration.lgbm?.exposure_band ?? [];
  const p5 = results?.phase5_recommender;

  const allGates = results
    ? [
        ...results.phase2_models.gates,
        ...results.phase3_interactions.gates,
        ...results.phase4_market.gates,
        ...results.phase5_recommender.gates,
      ]
    : [];
  const totalPassed = allGates.filter((g) => g.passed).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[13rem_1fr] gap-10">
      {/* Calm deep graphite atmosphere — zero moving waves behind long-form reading */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 flex flex-col gap-2 border-l border-white/[0.10] pl-4">
          <span className="text-[11px] text-[#6F747D] mb-1">Technical Method</span>
          {SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className="text-xs text-[#A4A7AE] hover:text-[#F7F6F2] py-1 transition-colors"
            >
              {sec.label}
            </a>
          ))}
        </div>
      </aside>

      <div className="flex flex-col gap-12 min-w-0">
        <header className="flex flex-col gap-3 border-b border-white/[0.08] pb-8">
          <span className="text-xs text-[#8A8F99]">Research Technical Note</span>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F7F6F2]">
            Method &amp; Verification
          </h1>
          <p className="max-w-2xl text-sm font-light text-[#C9C6BE] leading-relaxed">
            Data anomalies, leakage controls, scope assumptions, and reproducible artifact checks
            across both independent systems.
          </p>
        </header>

        {loading && <p className="text-xs text-[#6F747D]">Loading committed results artifact...</p>}
        {error && <p className="text-xs text-[#EEA197]">{error}</p>}

        {/* 01 Data Integrity */}
        {results && (
          <section id="data-integrity" className="scroll-mt-24 flex flex-col gap-5">
            <h2 className="text-lg font-medium text-[#F7F6F2]">01 Data Integrity</h2>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#F7F6F2]">
                  freMTPL2 IDpol &lt;= 25000 reporting anomaly
                </h3>
                <span className="font-mono-tabular text-[11px] text-[#8A8F99]">
                  matched total: {formatTotalEur(results.phase1_data_audit.claim_anomalies.claim_amount_total_decimal)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono-tabular">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] font-sans text-[#6F747D]">
                      <th className="py-2 text-left font-medium">Block</th>
                      <th className="py-2 text-right font-medium">Policies</th>
                      <th className="py-2 text-right font-medium">No-amt ClaimNb&gt;0</th>
                      <th className="py-2 text-right font-medium">Published freq.</th>
                      <th className="py-2 text-right font-medium">Matched freq.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lowBlock && (
                      <tr className="border-b border-white/[0.05]">
                        <td className="py-2.5 text-[#FBBF24]">IDpol &lt;= 25000</td>
                        <td className="py-2.5 text-right">{formatInt(lowBlock.n_policies)}</td>
                        <td className="py-2.5 text-right">
                          {formatInt(lowBlock.n_policies_claimnb_pos_no_amount)}
                        </td>
                        <td className="py-2.5 text-right">
                          {formatFixed(lowBlock.published_frequency_per_exposure, 4)}
                        </td>
                        <td className="py-2.5 text-right">
                          {formatFixed(lowBlock.matched_frequency_per_exposure, 4)}
                        </td>
                      </tr>
                    )}
                    {highBlock && (
                      <tr className="border-b border-white/[0.05]">
                        <td className="py-2.5 text-[#F7F6F2]">IDpol &gt; 25000</td>
                        <td className="py-2.5 text-right">{formatInt(highBlock.n_policies)}</td>
                        <td className="py-2.5 text-right">
                          {formatInt(highBlock.n_policies_claimnb_pos_no_amount)}
                        </td>
                        <td className="py-2.5 text-right">
                          {formatFixed(highBlock.published_frequency_per_exposure, 4)}
                        </td>
                        <td className="py-2.5 text-right">
                          {formatFixed(highBlock.matched_frequency_per_exposure, 4)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-[#A4A7AE] leading-relaxed">
                Aggregating matched severity rows yields{" "}
                <span className="font-mono-tabular text-[#F7F6F2]">
                  {formatInt(results.phase1_data_audit.claim_anomalies.n_matched_claims)}
                </span>{" "}
                claims (<span className="font-mono-tabular">{formatInt(results.phase1_data_audit.claim_anomalies.n_orphan_claim_rows)}</span>{" "}
                orphan claim rows excluded). Sensitivity runs exclude IDpol &lt;= 25000.
              </p>
            </Card>

            <Card className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#F7F6F2]">
                  Exposure-band calibration bias
                </h3>
                <span className="text-[11px] text-[#6F747D]">Exposure used strictly as weight</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono-tabular">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] font-sans text-[#6F747D]">
                      <th className="py-2 text-left font-medium">Exposure band</th>
                      <th className="py-2 text-right font-medium">Policies</th>
                      <th className="py-2 text-right font-medium">GLM P/A</th>
                      <th className="py-2 text-right font-medium">LightGBM P/A</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expGlm.map((row, idx) => (
                      <tr key={row.band} className="border-b border-white/[0.05]">
                        <td className="py-2 text-[#F7F6F2]">{row.band}</td>
                        <td className="py-2 text-right text-[#A4A7AE]">
                          {formatInt(row.n_policies)}
                        </td>
                        <td className="py-2 text-right">
                          {row.freq_p_over_a !== null ? formatFixed(row.freq_p_over_a, 3) : "—"}
                        </td>
                        <td className="py-2 text-right">
                          {expLgbm[idx]?.freq_p_over_a !== null &&
                          expLgbm[idx]?.freq_p_over_a !== undefined
                            ? formatFixed(expLgbm[idx].freq_p_over_a, 3)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-[#A4A7AE] leading-relaxed">
                Short-exposure policies carry higher observed frequency per unit exposure than
                full-year policies (P/A &lt; 1 on (0, 0.25]). Exposure remains strictly a weight and
                multiplier per Invariant 1.
              </p>
            </Card>
          </section>
        )}

        {/* 02 Controls & Isolation */}
        {results && (
          <section id="controls" className="scroll-mt-24 flex flex-col gap-5">
            <h2 className="text-lg font-medium text-[#F7F6F2]">02 Controls &amp; Isolation</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card className="flex flex-col gap-3">
                <h3 className="text-sm font-medium text-[#F7F6F2]">
                  Random-split exact-twin leakage
                </h3>
                {twin && (
                  <>
                    <div className="text-4xl font-extralight text-[#F7F6F2] font-sans tabular-nums">
                      {formatPct(twin.overall_share, 2)}
                    </div>
                    <p className="text-xs text-[#A4A7AE] leading-relaxed">
                      Share of CV rows that would have an exact rating-factor twin in train under a
                      random row split across{" "}
                      <span className="font-mono-tabular text-[#F7F6F2]">
                        {formatInt(twin.n_cv_rows)}
                      </span>{" "}
                      policies ({formatInt(twin.n_cv_groups)} groups). The 5-fold group split
                      guarantees 0% overlap.
                    </p>
                    <div className="grid grid-cols-5 gap-1.5 pt-1 text-center font-mono-tabular text-[11px]">
                      {twin.per_fold_share.map((s, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-white/[0.08] bg-white/[0.02] py-1.5"
                        >
                          <div className="text-[10px] text-[#6F747D]">F{i}</div>
                          <div className="text-[#F7F6F2]">{formatPct(s, 1)}</div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Card>

              <Card className="flex flex-col gap-3">
                <h3 className="text-sm font-medium text-[#F7F6F2]">
                  CoIL 2000 contribution-column guard
                </h3>
                {p5 && (
                  <>
                    <div className="text-4xl font-extralight text-[#B8CC38] font-sans tabular-nums">
                      {p5.dataset.n_forbidden_contribution_cols_dropped} dropped
                    </div>
                    <p className="text-xs text-[#A4A7AE] leading-relaxed">
                      Attributes 44–64 (policy contribution amounts) directly reveal held products
                      and are dropped unconditionally prior to modeling. Mutation tests verify
                      identical features and predictions.
                    </p>
                    <p className="text-[11px] text-[#6F747D] mt-auto">
                      {p5.dataset.name} (UCI id {p5.dataset.uci_id}). {p5.dataset.credit}.
                    </p>
                  </>
                )}
              </Card>
            </div>
          </section>
        )}

        {/* 03 Scope & Tradeoffs */}
        <section id="scope" className="scroll-mt-24 flex flex-col gap-5">
          <h2 className="text-lg font-medium text-[#F7F6F2]">03 Scope &amp; Tradeoffs</h2>
          <Card className="p-0 divide-y divide-white/[0.08]">
            {TECH_NOTES.map((note) => (
              <div key={note.n} className="grid grid-cols-1 sm:grid-cols-[2.5rem_1fr] gap-2 p-5">
                <span className="font-mono-tabular text-xs text-[#6F747D]">{note.n}</span>
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-medium text-[#F7F6F2]">{note.title}</h3>
                  <p className="text-xs text-[#A4A7AE] leading-relaxed">{note.body}</p>
                </div>
              </div>
            ))}
          </Card>
        </section>

        {/* 04 Verification Appendix (collapsed by default) */}
        <section id="appendix" className="scroll-mt-24 flex flex-col gap-4">
          <h2 className="text-lg font-medium text-[#F7F6F2]">04 Verification Appendix</h2>

          {results && (
            <Card className="p-0 overflow-hidden">
              <button
                type="button"
                onClick={() => setGatesOpen((v) => !v)}
                aria-expanded={gatesOpen}
                className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-medium text-[#F7F6F2]">Verification Suite</span>
                  <span className="font-mono-tabular text-xs text-[#74C69D]">
                    {totalPassed}/{allGates.length} checks passed
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#A4A7AE]">
                  {gatesOpen ? "Collapse raw gates" : "Expand raw artifacts"}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${gatesOpen ? "rotate-180" : ""}`}
                  />
                </span>
              </button>
              {gatesOpen && (
                <div className="border-t border-white/[0.08] p-6 flex flex-col gap-6">
                  <GateGroup title="Phase 2 · Motor Models" gates={results.phase2_models.gates} />
                  <GateGroup
                    title="Phase 3 · SHAP Interactions & Gap Closed"
                    gates={results.phase3_interactions.gates}
                  />
                  <GateGroup
                    title="Phase 4 · Simulated Market & Controls"
                    gates={results.phase4_market.gates}
                  />
                  <GateGroup
                    title="Phase 5 · CoIL 2000 Recommender"
                    gates={results.phase5_recommender.gates}
                    footnote="The Phase 5 offline gate checked logistic (43 sociodemographics) before Decision D-022 exported the holdings-only 22x22 EASE matrix for live serving."
                  />
                </div>
              )}
            </Card>
          )}

          <Card className="p-0 overflow-hidden">
            <button
              type="button"
              onClick={() => setManifestOpen((v) => !v)}
              aria-expanded={manifestOpen}
              className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-[#F7F6F2]">
                  Manifest &amp; Runtime Health Inspector
                </span>
                <span className="font-mono-tabular text-xs text-[#6F747D]">
                  bundle {manifest.git_sha.slice(0, 7)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#A4A7AE]">
                {manifestOpen ? "Collapse JSON" : "Expand raw JSON"}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${manifestOpen ? "rotate-180" : ""}`}
                />
              </span>
            </button>
            {manifestOpen && (
              <div className="border-t border-white/[0.08] p-6 grid grid-cols-1 gap-6">
                <div>
                  <div className="text-xs font-medium text-[#F7F6F2] mb-2">
                    web/artifacts/manifest.json (SHA-256 prefixes)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 font-mono-tabular text-[11px]">
                    {Object.entries(manifest.artifact_sha256).map(([name, sha]) => (
                      <div
                        key={name}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-1.5"
                      >
                        <span className="text-[#F7F6F2] whitespace-nowrap">{name}</span>
                        <span className="text-[#6F747D] shrink-0">{sha.slice(0, 12)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-[#F7F6F2] mb-2">GET /api/health</div>
                  <pre className="rounded-xl border border-white/[0.06] bg-black/30 p-3.5 font-mono-tabular text-[11px] text-[#A4A7AE] overflow-x-auto">
                    {health
                      ? JSON.stringify(health, null, 2)
                      : "Backend unreachable at time of request."}
                  </pre>
                </div>
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
