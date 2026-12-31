import { lazy, Suspense, useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ApiErrorBox, ApiSkeleton } from "../../components/ApiState";
import { Badge } from "../../components/Primitives";
import { fetchHealth, type HealthResponse } from "../../lib/api";
import { manifest, useResults, type GateCheck } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct, formatSignedPp } from "../../lib/format";

const PipelinePlanes = lazy(() =>
  import("../../components/fx/PipelinePlanes").then((m) => ({ default: m.PipelinePlanes })),
);

const SECTIONS = [
  { id: "pipeline", label: "00 Pipeline stages" },
  { id: "data-integrity", label: "01 Data integrity" },
  { id: "controls", label: "02 Controls & isolation" },
  { id: "scope", label: "03 Scope & tradeoffs" },
  { id: "appendix", label: "04 Verification appendix" },
];

function formatGateActual(value: GateCheck["actual"]): string {
  if (typeof value === "number") {
    return Number.isInteger(value) ? formatInt(value) : formatFixed(value, 6);
  }
  return String(value);
}

function formatTotalEur(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return `EUR ${raw}`;
  const prefix = num < 0 ? "-EUR " : "EUR ";
  return `${prefix}${Math.abs(num).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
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
      <div className="flex items-center justify-between border-b border-[var(--line)] pb-1.5">
        <span className="text-xs font-medium text-[var(--text)]">{title}</span>
        <span className="font-mono-tabular text-xs text-[var(--text-2)]">
          {gates.filter((g) => g.passed).length}/{gates.length} passed
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[var(--text-2)]">
              <th className="py-1.5 text-left font-medium">Check</th>
              <th className="py-1.5 text-left font-medium">Expected</th>
              <th className="py-1.5 text-right font-medium">Actual</th>
              <th className="py-1.5 text-right font-medium w-20">Status</th>
            </tr>
          </thead>
          <tbody className="font-mono-tabular">
            {gates.map((gate, idx) => (
              <tr key={`${gate.check}-${idx}`} className="border-t border-[var(--line)]">
                <td className="py-2 pr-3 font-sans text-[var(--text)]">{gate.check}</td>
                <td className="py-2 pr-3 text-[var(--text-2)]">{String(gate.expected)}</td>
                <td className="py-2 pr-3 text-right text-[var(--text)]">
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
      {footnote && <p className="text-xs text-[var(--text-2)] leading-relaxed">{footnote}</p>}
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
  const hit1Gap = p5?.serving_decision.logistic_minus_ease_hit1.diff_b_minus_a;
  const audit = results?.audit_summary;
  const prc = audit?.post_results_change;
  const sc = audit?.scorecard;
  const i8 = audit?.reproducibility_i8;
  const lgbmDeciles =
    results?.phase2_models.scorecard_diagnostics?.lgbm_equal_exposure_risk_deciles ?? [];
  const modelVersion = (health?.git_sha ?? manifest.git_sha).slice(0, 7);

  const allGates = results
    ? [
        ...results.phase2_models.gates,
        ...results.phase3_interactions.gates,
        ...results.phase4_market.gates,
        ...results.phase5_recommender.gates,
      ]
    : [];
  const totalPassed = allGates.filter((g) => g.passed).length;

  const techNotes = [
    {
      n: "01",
      title: "Simulated demand assumptions",
      body: "Choice probabilities follow P(choose B) = 1 / (1 + (price_B / price_A)^beta) across beta in {2, 5, 10, 20} plus cheapest-wins. Elasticities are assumed, not fitted to observed quote conversion data.",
    },
    {
      n: "02",
      title: "Single underwriting period",
      body: "freMTPL2 omits policy inception and claim occurrence dates, so no out-of-time validation split is possible. Metrics reflect cross-validated performance inside one historical French portfolio.",
    },
    {
      n: "03",
      title: "Missing claim amounts block",
      body: "Policies with IDpol <= 25000 account for nearly all ClaimNb > 0 rows lacking matching severity records. Primary models define claim count from matched severity rows, with a sensitivity run excluding IDpol <= 25000.",
    },
    {
      n: "04",
      title: "Proxy and fairness considerations",
      body: "DrivAge and Region can correlate with protected or socioeconomic attributes. Outputs are research benchmarks, not a deployable or regulated insurance tariff.",
    },
    {
      n: "05",
      title: "Why the live model is not the top scorer",
      body:
        hit1Gap !== undefined
          ? `Per-product logistic regression with 43 Dutch postal-code sociodemographics edged EASE on offline Hit@1 by ${formatSignedPp(hit1Gap, 2)}. Because collecting 43 postal fields in a public form is impractical, the live API serves the holdings-only 22×22 EASE matrix.`
          : "Because logistic regression requires 43 Dutch postal-code sociodemographics impractical for a public form, the live API serves the holdings-only 22×22 EASE matrix.",
    },
    {
      n: "06",
      title: "Inference runtime and numerical parity",
      body: "Inference runs without training libraries (FastAPI and NumPy only). An automated test suite checks parity between training outputs and pure-NumPy serving on 1,000 synthetic rows to within 1e-9 maximum absolute difference.",
    },
    ...(prc
      ? [
          {
            n: "07",
            title: `Post-results change (${prc.decision_id}): LightGBM round selection`,
            body: `After seeing the earlier result (commit ${prc.earlier_commit}), LightGBM boosting-round selection changed from fixed discovery-slice counts (${prc.earlier_fixed_rounds.freq} freq / ${prc.earlier_fixed_rounds.sev} sev) to early stopping on a 10% group holdout inside each training fold (${prc.new_fold_early_stopping_rounds.freq.join(", ")} freq; ${prc.new_fold_early_stopping_rounds.sev.join(", ")} sev). Targets, splits, seeds, hyperparameters, and the frozen Phase 3 interaction pairs did not change. Under simulated demand, the beta=5 capped market loss-ratio gap moved from ${(prc.earlier_beta5_capped_lr_a_minus_lr_b * 100).toFixed(1)} to ${(prc.new_beta5_capped_lr_a_minus_lr_b * 100).toFixed(1)} points (${(prc.earlier_beta5_capped_lr_a_minus_lr_b * 100).toFixed(2)} pp earlier result vs ${(prc.new_beta5_capped_lr_a_minus_lr_b * 100).toFixed(2)} pp current), and Poisson deviance gap closed moved from ${formatPct(prc.earlier_gap_closed, 2)} (earlier result) to ${formatPct(prc.new_gap_closed, 2)} (current).`,
          },
        ]
      : []),
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[13rem_1fr] gap-10">
      <aside className="hidden lg:block">
        <div className="sticky top-24 flex flex-col gap-2 border-l border-[var(--line)] pl-4">
          <span className="text-xs text-[var(--text-2)] mb-1">Contents</span>
          {SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className="text-xs text-[var(--text-2)] hover:text-[var(--text)] py-1 transition-colors"
            >
              {sec.label}
            </a>
          ))}
        </div>
      </aside>

      <div className="flex flex-col gap-12 min-w-0">
        <header className="flex flex-col gap-3 border-b border-[var(--line)] pb-8">
          <span className="text-xs text-[var(--text-2)]">Technical note</span>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[var(--text)]">
            Method &amp; verification
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-2)] leading-relaxed">
            Data anomalies, leakage controls, scope assumptions, and reproducible artifact checks
            across both independent systems.
          </p>
        </header>

        {/* E5 3D canvas-texture pipeline planes (schema + aggregates only, zero rows) */}
        <section id="pipeline" className="scroll-mt-24 flex flex-col gap-4 min-h-[1080px]">
          <h2 className="text-xl font-medium text-[var(--text)]">Pipeline stages</h2>
          <Suspense fallback={<div className="min-h-[1020px] rounded-[16px] border border-[var(--line)] bg-[var(--surface-1)]/40" />}>
            <PipelinePlanes results={results} />
          </Suspense>
        </section>

        {loading && <ApiSkeleton rows={8} className="min-h-[520px]" />}
        {error && <ApiErrorBox title="Could not load committed results" detail={error} />}

        {/* 01 Data integrity (tables sit directly on background with hairline rules) */}
        {results && (
          <section id="data-integrity" className="scroll-mt-24 flex flex-col gap-8">
            <h2 className="text-xl font-medium text-[var(--text)]">01 Data integrity</h2>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-medium text-[var(--text)]">
                  freMTPL2 IDpol &lt;= 25000 reporting anomaly
                </h3>
                <span className="font-mono-tabular text-xs text-[var(--text-2)]">
                  Matched total:{" "}
                  {formatTotalEur(results.phase1_data_audit.claim_anomalies.claim_amount_total_decimal)}
                </span>
              </div>
              <div className="overflow-x-auto border-t border-[var(--line)]">
                <table className="w-full text-xs font-mono-tabular">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--text-2)] font-sans">
                      <th className="py-2.5 text-left font-medium">Block</th>
                      <th className="py-2.5 text-right font-medium">Policies</th>
                      <th className="py-2.5 text-right font-medium">No-amt ClaimNb&gt;0</th>
                      <th className="py-2.5 text-right font-medium">Published freq.</th>
                      <th className="py-2.5 text-right font-medium">Matched freq.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lowBlock && (
                      <tr className="border-b border-[var(--line)]">
                        <td className="py-2.5 text-[var(--amber)]">IDpol &lt;= 25000</td>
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
                      <tr className="border-b border-[var(--line)]">
                        <td className="py-2.5 text-[var(--text)]">IDpol &gt; 25000</td>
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
              <p className="text-xs text-[var(--text-2)] leading-relaxed">
                Matched severity rows give{" "}
                <span className="font-mono-tabular text-[var(--text)]">
                  {formatInt(results.phase1_data_audit.claim_anomalies.n_matched_claims)}
                </span>{" "}
                claims (
                <span className="font-mono-tabular">
                  {formatInt(results.phase1_data_audit.claim_anomalies.n_orphan_claim_rows)}
                </span>{" "}
                orphan claim rows excluded). Sensitivity runs exclude IDpol &lt;= 25000.
              </p>
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-medium text-[var(--text)]">
                  Exposure-band calibration bias
                </h3>
                <span className="text-xs text-[var(--text-2)]">Exposure used strictly as weight</span>
              </div>
              <div className="overflow-x-auto border-t border-[var(--line)]">
                <table className="w-full text-xs font-mono-tabular">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--text-2)] font-sans">
                      <th className="py-2.5 text-left font-medium">Exposure band</th>
                      <th className="py-2.5 text-right font-medium">Policies</th>
                      <th className="py-2.5 text-right font-medium">GLM P/A</th>
                      <th className="py-2.5 text-right font-medium">LightGBM P/A</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expGlm.map((row, idx) => (
                      <tr key={row.band} className="border-b border-[var(--line)]">
                        <td className="py-2.5 text-[var(--text)]">{row.band}</td>
                        <td className="py-2.5 text-right text-[var(--text-2)]">
                          {formatInt(row.n_policies)}
                        </td>
                        <td className="py-2.5 text-right">
                          {row.freq_p_over_a !== null ? formatFixed(row.freq_p_over_a, 3) : "—"}
                        </td>
                        <td className="py-2.5 text-right">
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
              <p className="text-xs text-[var(--text-2)] leading-relaxed">
                Short-exposure policies carry higher observed frequency per unit exposure than
                full-year policies (P/A &lt; 1 on (0, 0.25]). Exposure remains strictly a weight and
                multiplier.
              </p>
            </div>
          </section>
        )}

        {/* 02 Controls & isolation */}
        {results && (
          <section id="controls" className="scroll-mt-24 flex flex-col gap-5 border-t border-[var(--line)] pt-8">
            <h2 className="text-xl font-medium text-[var(--text)]">02 Controls &amp; isolation</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="flex flex-col gap-3">
                <h3 className="text-base font-medium text-[var(--text)]">
                  Random-split exact-twin leakage
                </h3>
                {twin && (
                  <>
                    <div className="text-4xl font-light text-[var(--text)] tabular-nums">
                      {formatPct(twin.overall_share, 2)}
                    </div>
                    <p className="text-xs text-[var(--text-2)] leading-relaxed">
                      Share of CV rows that would have an exact rating-factor twin in training under
                      a random row split across{" "}
                      <span className="font-mono-tabular text-[var(--text)]">
                        {formatInt(twin.n_cv_rows)}
                      </span>{" "}
                      policies ({formatInt(twin.n_cv_groups)} groups). The 5-fold group split
                      guarantees 0% overlap.
                    </p>
                    <div className="grid grid-cols-5 gap-2 pt-1 text-center font-mono-tabular text-xs">
                      {twin.per_fold_share.map((s, i) => (
                        <div key={i} className="border-t border-[var(--line-strong)] pt-2">
                          <div className="text-[var(--text-2)]">F{i}</div>
                          <div className="text-[var(--text)] mt-0.5">{formatPct(s, 1)}</div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="text-base font-medium text-[var(--text)]">
                  CoIL 2000 leakage guard
                </h3>
                {p5 && (
                  <>
                    <div className="text-4xl font-light text-[var(--lime)] tabular-nums">
                      {p5.dataset.n_forbidden_contribution_cols_dropped} excluded
                    </div>
                    <p className="text-xs text-[var(--text-2)] leading-relaxed">
                      Premium-contribution fields are excluded to prevent leakage. Mutation tests
                      verify that altering those attributes leaves features and rankings identical.
                    </p>
                    <p className="text-xs text-[var(--text-2)]">
                      {p5.dataset.name} (UCI id {p5.dataset.uci_id}). {p5.dataset.credit}.{" "}
                      {p5.dataset.licence_note}
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {/* 03 Scope & tradeoffs */}
        <section id="scope" className="scroll-mt-24 flex flex-col gap-5 border-t border-[var(--line)] pt-8">
          <h2 className="text-xl font-medium text-[var(--text)]">03 Scope &amp; tradeoffs</h2>
          <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
            {techNotes.map((note) => (
              <div key={note.n} className="grid grid-cols-1 sm:grid-cols-[2.5rem_1fr] gap-2 py-4">
                <span className="font-mono-tabular text-xs text-[var(--text-2)]">{note.n}</span>
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-medium text-[var(--text)]">{note.title}</h3>
                  <p className="text-xs text-[var(--text-2)] leading-relaxed">{note.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 04 Verification appendix (scorecard summary visible by default; raw gates collapsed) */}
        <section id="appendix" className="scroll-mt-24 flex flex-col gap-6 border-t border-[var(--line)] pt-8">
          <h2 className="text-xl font-medium text-[var(--text)]">04 Verification appendix</h2>

          {audit && sc && i8 && (
            <div className="flex flex-col gap-4 border-t border-b border-[var(--line)] py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-2)]">DS scorecard</span>
                    <Badge tone={sc.fail > 0 ? "loss" : "pass"}>
                      {sc.pass} pass, {sc.fail} fail
                    </Badge>
                  </div>
                  {sc.failing_check && (
                    <p className="text-xs text-[var(--text-2)] leading-relaxed">
                      One failing check (#{sc.failing_check.id}):{" "}
                      <span className="text-[var(--text)]">{sc.failing_check.label}</span> — decile{" "}
                      <span className="font-mono-tabular text-[var(--loss)]">
                        {sc.failing_check.decile} ={" "}
                        {formatFixed(sc.failing_check.actual_over_predicted, 4)}
                      </span>{" "}
                      (target{" "}
                      <span className="font-mono-tabular">
                        {formatFixed(sc.target_range_decile[0], 2)} to{" "}
                        {formatFixed(sc.target_range_decile[1], 2)}
                      </span>
                      ; {sc.failing_check.n_deciles_in_range}/{sc.failing_check.n_deciles_total}{" "}
                      deciles inside range).
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-2)]">Reproducibility (I8)</span>
                    <Badge tone={i8.status === "PASS" ? "pass" : "loss"}>
                      {i8.status === "PASS" ? "Pass" : i8.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-2)] leading-relaxed">
                    Second pipeline run matched with{" "}
                    <span className="font-mono-tabular text-[var(--text)]">
                      {i8.non_ignored_diffs}
                    </span>{" "}
                    non-ignored diffs (only ignored field differing:{" "}
                    <span className="font-mono-tabular text-[var(--text)]">
                      {i8.ignored_fields_differed.join(", ")}
                    </span>
                    ).
                  </p>
                </div>
              </div>

              {lgbmDeciles.length > 0 && (
                <div className="overflow-x-auto border-t border-[var(--line)] pt-3">
                  <div className="text-xs text-[var(--text-2)] mb-2">
                    LightGBM equal-exposure predicted-risk deciles (actual / predicted, target{" "}
                    <span className="font-mono-tabular">
                      {formatFixed(sc.target_range_decile[0], 2)}–
                      {formatFixed(sc.target_range_decile[1], 2)}
                    </span>
                    )
                  </div>
                  <table className="w-full text-xs font-mono-tabular">
                    <thead>
                      <tr className="border-b border-[var(--line)] text-[var(--text-2)] font-sans">
                        <th className="py-1.5 text-left font-medium">Decile</th>
                        <th className="py-1.5 text-right font-medium">Policies</th>
                        <th className="py-1.5 text-right font-medium">Actual / Pred</th>
                        <th className="py-1.5 text-right font-medium w-20">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lgbmDeciles.map((d) => (
                        <tr
                          key={d.decile}
                          className={`border-b border-[var(--line)] last:border-b-0 ${
                            d.passed_095_105 ? "" : "bg-[var(--loss-soft)]"
                          }`}
                        >
                          <td className="py-1.5 text-[var(--text)]">D{String(d.decile).padStart(2, "0")}</td>
                          <td className="py-1.5 text-right text-[var(--text-2)]">
                            {formatInt(d.n_policies)}
                          </td>
                          <td
                            className={`py-1.5 text-right ${
                              d.passed_095_105 ? "text-[var(--text)]" : "text-[var(--loss)]"
                            }`}
                          >
                            {formatFixed(d.actual_over_predicted, 4)}
                          </td>
                          <td className="py-1.5 text-right">
                            <Badge tone={d.passed_095_105 ? "pass" : "loss"}>
                              {d.passed_095_105 ? "Pass" : "Fail"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {results && (
            <div className="border-b border-[var(--line)]">
              <button
                type="button"
                onClick={() => setGatesOpen((v) => !v)}
                aria-expanded={gatesOpen}
                className="flex w-full items-center justify-between gap-3 py-4 text-left hover:text-white transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-medium text-[var(--text)]">Verification suite</span>
                  <span className="font-mono-tabular text-xs text-[var(--pass)]">
                    {totalPassed}/{allGates.length} checks passed
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                  {gatesOpen ? "Collapse" : "View raw gates"}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${gatesOpen ? "rotate-180" : ""}`}
                  />
                </span>
              </button>
              {gatesOpen && (
                <div className="pb-6 pt-2 flex flex-col gap-6">
                  <GateGroup title="Phase 2 · Motor models" gates={results.phase2_models.gates} />
                  <GateGroup
                    title="Phase 3 · SHAP interactions"
                    gates={results.phase3_interactions.gates}
                  />
                  <GateGroup
                    title="Phase 4 · Simulated market & controls"
                    gates={results.phase4_market.gates}
                  />
                  <GateGroup
                    title="Phase 5 · CoIL 2000 recommender"
                    gates={results.phase5_recommender.gates}
                    footnote="Live API serves holdings-only 22×22 EASE (D-022); offline_cv_winner in phase5_recommender.json records logistic regression (43 sociodemographics)."
                  />
                </div>
              )}
            </div>
          )}

          <div className="border-b border-[var(--line)]">
            <button
              type="button"
              onClick={() => setManifestOpen((v) => !v)}
              aria-expanded={manifestOpen}
              className="flex w-full items-center justify-between gap-3 py-4 text-left hover:text-white transition-colors cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-[var(--text)]">
                  Manifest &amp; runtime health
                </span>
                <span className="font-mono-tabular text-xs text-[var(--text-2)]">
                  Model version {modelVersion}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                {manifestOpen ? "Collapse" : "View raw JSON"}
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${manifestOpen ? "rotate-180" : ""}`}
                />
              </span>
            </button>
            {manifestOpen && (
              <div className="pb-6 pt-2 grid grid-cols-1 gap-6">
                <div>
                  <div className="text-xs font-medium text-[var(--text)] mb-2">
                    Artifact SHA-256 prefixes
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 font-mono-tabular text-xs">
                    {Object.entries(manifest.artifact_sha256).map(([name, sha]) => (
                      <div
                        key={name}
                        className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-1.5"
                      >
                        <span className="text-[var(--text)] whitespace-nowrap">{name}</span>
                        <span className="text-[var(--text-2)] shrink-0">{sha.slice(0, 12)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-[var(--text)] mb-2">GET /api/health</div>
                  <pre className="rounded-[8px] border border-[var(--line)] bg-[var(--surface-1)] p-3 font-mono-tabular text-xs text-[var(--text-2)] overflow-x-auto">
                    {health
                      ? JSON.stringify(health, null, 2)
                      : "Model server unreachable at time of request."}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
