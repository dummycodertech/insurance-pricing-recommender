import { useEffect, useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";
import { Badge, Card } from "../../components/Primitives";
import { fetchHealth, type HealthResponse } from "../../lib/api";
import { manifest, useResults, type GateCheck } from "../../lib/artifacts";
import { formatFixed, formatInt, formatPct } from "../../lib/format";

const LIMITATIONS: Array<{ title: string; body: string }> = [
  {
    title: "Simulated Customer Demand",
    body: "Choice probabilities P(choose B) = 1 / (1 + (price_B / price_A)^beta) and elasticity parameters (beta in {2, 5, 10, 20}, cheapest-wins) are invented assumptions, not fitted to observed quote-to-bind conversion data.",
  },
  {
    title: "Single Portfolio & No Time Split",
    body: "freMTPL2 contains no policy inception or claim occurrence dates, preventing an out-of-time validation split. Performance reflects one historical French portfolio and underwriting period.",
  },
  {
    title: "Missing Claim Amounts Block",
    body: "Policies with IDpol <= 25000 account for nearly all ClaimNb > 0 policies lacking matching severity rows. Primary metrics define claim count from matched severity rows, with a clean-block sensitivity run dropping IDpol <= 25000.",
  },
  {
    title: "Proxy & Fairness Risk (Not a Real Tariff)",
    body: "DrivAge and Region can act as proxies for protected or socioeconomic attributes, and regulatory constraints vary by jurisdiction. All outputs are research benchmarks, never a deployable insurance tariff.",
  },
  {
    title: "EASE vs. Logistic Serving Tradeoff (D-022)",
    body: "On CoIL 2000 offline CV, per-product logistic regression using 43 Dutch postal-code sociodemographics edged EASE on Hit@1. Because requesting 43 postal attributes in a public form is impractical, the live API serves the holdings-only 22x22 EASE matrix.",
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

function GateSection({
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
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-medium uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
          {title}
        </h4>
        <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
          {gates.filter((g) => g.passed).length}/{gates.length} passed
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              <th className="py-2 text-left font-medium">Check</th>
              <th className="py-2 text-left font-medium">Expected</th>
              <th className="py-2 text-right font-medium">Actual</th>
              <th className="py-2 text-right font-medium w-20">Status</th>
            </tr>
          </thead>
          <tbody className="font-mono-tabular">
            {gates.map((gate, idx) => (
              <tr
                key={`${gate.check}-${idx}`}
                className="border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors"
              >
                <td className="py-2.5 pr-3 font-sans text-[var(--ink-primary)]">{gate.check}</td>
                <td className="py-2.5 pr-3 text-[var(--ink-secondary)]">{String(gate.expected)}</td>
                <td className="py-2.5 pr-3 text-right text-[var(--ink-primary)]">
                  {formatGateActual(gate.actual)}
                </td>
                <td className="py-2.5 text-right">
                  <Badge tone={gate.passed ? "pass" : "loss"}>
                    {gate.passed ? "PASS" : "FAIL"}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footnote && (
        <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed pt-1">{footnote}</p>
      )}
    </div>
  );
}

export function AuditPage() {
  const { data: results, loading, error } = useResults();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthErr(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealthErr(err instanceof Error ? err.message : "API offline");
        }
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

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Neutral Obsidian Audit</Badge>
          <Badge tone="pass">Pure-NumPy Parity &lt; 1e-9</Badge>
        </div>
        <h1 className="font-display text-4xl sm:text-6xl text-[var(--ink-primary)]">
          Audit, Hygiene &amp; Limitations
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-secondary)] leading-relaxed">
          Every figure below reads directly from committed{" "}
          <code className="font-mono-tabular">results.json</code> and{" "}
          <code className="font-mono-tabular">manifest.json</code> artifacts, paired with live{" "}
          <code className="font-mono-tabular">GET /api/health</code> status.
        </p>
      </header>

      {loading && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--ink-muted)]">
            Loading committed results artifact...
          </p>
        </Card>
      )}

      {error && (
        <Card>
          <p className="text-xs font-mono-tabular text-[var(--status-loss)]">{error}</p>
        </Card>
      )}

      {/* >>> Dataset integrity cards */}
      {results && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* freMTPL2 IDpol <= 25000 block anomaly */}
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-[var(--ink-primary)]">
                freMTPL2 IDpol Block Anomaly
              </h2>
              <Badge tone="simulated">Published ClaimNb Broken</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono-tabular">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] font-sans uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <th className="py-2 text-left font-medium">Block</th>
                    <th className="py-2 text-right font-medium">Policies</th>
                    <th className="py-2 text-right font-medium">No-Amt ClaimNb&gt;0</th>
                    <th className="py-2 text-right font-medium">Pub. Freq</th>
                    <th className="py-2 text-right font-medium">Matched Freq</th>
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
                      <td className="py-2.5 text-[var(--ink-primary)]">IDpol &gt; 25000</td>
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
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Matched severity rows give{" "}
              <span className="font-mono-tabular text-[var(--ink-primary)]">
                {formatInt(results.phase1_data_audit.claim_anomalies.n_matched_claims)}
              </span>{" "}
              claims (total{" "}
              <span className="font-mono-tabular text-[var(--ink-primary)]">
                {formatTotalEur(results.phase1_data_audit.claim_anomalies.claim_amount_total_decimal)}
              </span>
              ,{" "}
              <span className="font-mono-tabular">
                {formatInt(results.phase1_data_audit.claim_anomalies.n_orphan_claim_rows)}
              </span>{" "}
              orphan claim rows excluded). Sensitivity runs drop the low-ID block entirely.
            </p>
          </Card>

          {/* Random-split exact-twin leakage diagnostic */}
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-[var(--ink-primary)]">
                Exact-Twin Split Leakage
              </h2>
              <Badge tone="pass">Group-ID Split Enforced</Badge>
            </div>
            {twin && (
              <>
                <div className="flex items-baseline gap-4">
                  <span className="font-mono-tabular text-4xl font-light text-[#F87171]">
                    {formatPct(twin.overall_share, 2)}
                  </span>
                  <span className="text-xs text-[var(--ink-secondary)]">
                    of CV rows would share an exact rating-factor twin in train under a random split
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {twin.per_fold_share.map((share, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/[0.08] bg-[var(--bg-surface-elevated)] p-2.5 text-center"
                    >
                      <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                        Fold {idx}
                      </div>
                      <div className="font-mono-tabular text-xs text-[var(--ink-primary)] mt-1">
                        {formatPct(share, 2)}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  Across {formatInt(twin.n_cv_rows)} CV policies ({formatInt(twin.n_cv_groups)}{" "}
                  unique SHA-256 groups). Actual 5-fold group split guarantees 0% group overlap.
                </p>
              </>
            )}
          </Card>

          {/* Short-exposure censoring / calibration bias */}
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-[var(--ink-primary)]">
                Exposure-Band Calibration Bias
              </h2>
              <Badge tone="neutral">Exposure = Weight Only</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono-tabular">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] font-sans uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <th className="py-2 text-left font-medium">Exposure Band</th>
                    <th className="py-2 text-right font-medium">Policies</th>
                    <th className="py-2 text-right font-medium">GLM P/A</th>
                    <th className="py-2 text-right font-medium">LGBM P/A</th>
                  </tr>
                </thead>
                <tbody>
                  {expGlm.map((row, idx) => (
                    <tr key={row.band} className="border-b border-white/[0.05]">
                      <td className="py-2 text-[var(--ink-primary)]">{row.band}</td>
                      <td className="py-2 text-right text-[var(--ink-secondary)]">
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
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Short-exposure policies carry higher observed frequency per unit exposure than
              full-year policies (P/A &lt; 1 on (0, 0.25]), yet Exposure stays strictly a weight and
              multiplier per Invariant 1.
            </p>
          </Card>

          {/* CoIL 2000 forbidden contribution leakage guard */}
          <Card className="flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-[var(--ink-primary)]">
                CoIL 2000 Leakage Guard
              </h2>
              <Badge tone="pass">Bit-for-Bit Invariant</Badge>
            </div>
            {p5 && (
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono-tabular text-4xl font-light text-[#4ADE80]">
                    {p5.dataset.n_forbidden_contribution_cols_dropped}
                  </span>
                  <span className="text-xs text-[var(--ink-secondary)]">
                    contribution columns (attributes 44–64) dropped unconditionally before modeling
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Dataset: {p5.dataset.name} (UCI id {p5.dataset.uci_id}).{" "}
                  {p5.dataset.credit}. {p5.dataset.licence_note}
                </p>
                <div className="flex items-center gap-2 text-xs text-[#4ADE80]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Mutating attributes 44–64 leaves all recommender features and predictions
                    identical.
                  </span>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* >>> Explicit 5-item limitations list */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl text-[var(--ink-primary)]">
            Explicit Limitations
          </h2>
          <Badge tone="rules">Honest Disclosure</Badge>
        </div>
        <ol className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LIMITATIONS.map((item, idx) => (
            <li
              key={item.title}
              className={`rounded-xl border border-white/[0.08] bg-[var(--bg-surface-elevated)] p-4 flex flex-col gap-1.5 ${
                idx === 4 ? "md:col-span-2" : ""
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
                <span className="font-mono-tabular text-[var(--ink-muted)]">0{idx + 1}</span>
                <span>{item.title}</span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{item.body}</p>
            </li>
          ))}
        </ol>
      </Card>

      {/* >>> Phase gate audit tables */}
      {results && (
        <Card className="flex flex-col gap-6">
          <div>
            <h2 className="font-display text-2xl text-[var(--ink-primary)]">
              Committed Phase Gates
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Generated directly from committed evaluation artifacts across Phases 2–5
            </p>
          </div>
          <GateSection title="Phase 2 · Motor Models" gates={results.phase2_models.gates} />
          <GateSection
            title="Phase 3 · SHAP Interactions & Gap Closed"
            gates={results.phase3_interactions.gates}
          />
          <GateSection
            title="Phase 4 · Simulated Market & Controls"
            gates={results.phase4_market.gates}
          />
          <GateSection
            title="Phase 5 · CoIL 2000 Recommender"
            gates={results.phase5_recommender.gates}
            footnote="Note: The Phase 5 offline gate checked logistic (43 sociodemographics) before Decision D-022 exported the holdings-only 22x22 EASE matrix for live API serving."
          />
        </Card>
      )}

      {/* >>> Committed manifest & live /api/health inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl text-[var(--ink-primary)]">
              Manifest Inspector
            </h2>
            <Badge tone="neutral">web/artifacts/manifest.json</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-y-2 text-xs font-mono-tabular">
            <dt className="font-sans text-[var(--ink-muted)]">bundle sha</dt>
            <dd className="text-right text-[var(--ink-primary)]">
              {manifest.git_sha.slice(0, 12)}
            </dd>
            <dt className="font-sans text-[var(--ink-muted)]">seed</dt>
            <dd className="text-right">{manifest.seed}</dd>
            <dt className="font-sans text-[var(--ink-muted)]">demand_label</dt>
            <dd className="text-right text-[var(--badge-simulated-ink)]">
              {manifest.demand_label}
            </dd>
            <dt className="font-sans text-[var(--ink-muted)]">pricing_n_policies</dt>
            <dd className="text-right">{formatInt(manifest.pricing_n_policies)}</dd>
            <dt className="font-sans text-[var(--ink-muted)]">pricing_market_scale_b</dt>
            <dd className="text-right">{formatFixed(manifest.pricing_market_scale_b, 6)}</dd>
            <dt className="font-sans text-[var(--ink-muted)]">recommender_n_customers</dt>
            <dd className="text-right">{formatInt(manifest.recommender_n_customers)}</dd>
            <dt className="font-sans text-[var(--ink-muted)]">recommender_served_api_model</dt>
            <dd className="text-right text-[var(--m2-accent)]">
              {manifest.recommender_served_api_model}
            </dd>
            <dt className="font-sans text-[var(--ink-muted)]">training deps in web/</dt>
            <dd className="text-right text-[#4ADE80]">0 (FastAPI + NumPy only)</dd>
          </dl>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
              Artifact SHA-256 Prefixes
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-[11px] font-mono-tabular">
              {Object.entries(manifest.artifact_sha256).map(([name, sha]) => (
                <div
                  key={name}
                  className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.02] px-2.5 py-1.5 border border-white/[0.05]"
                >
                  <span className="text-[var(--ink-secondary)] whitespace-nowrap">{name}</span>
                  <span className="text-[var(--ink-muted)] shrink-0">{sha.slice(0, 12)}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl text-[var(--ink-primary)] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--ink-secondary)]" />
              Live API Health
            </h2>
            <Badge tone={health ? "pass" : "simulated"}>
              {health ? "LIVE" : "STATIC FALLBACK"}
            </Badge>
          </div>
          {health ? (
            <pre className="rounded-xl border border-white/[0.08] bg-[var(--bg-surface-elevated)] p-4 text-[11px] font-mono-tabular text-[var(--ink-primary)] overflow-x-auto leading-relaxed">
              {JSON.stringify(health, null, 2)}
            </pre>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-[var(--bg-surface-elevated)] p-4 text-xs text-[var(--ink-secondary)] leading-relaxed">
              <code className="font-mono-tabular">GET /api/health</code> unreachable (
              {healthErr ?? "checking"}). Static manifest and benchmark results remain intact. Run{" "}
              <code className="font-mono-tabular">uvicorn api.index:app</code> inside{" "}
              <code className="font-mono-tabular">web/</code> to inspect the live payload.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
