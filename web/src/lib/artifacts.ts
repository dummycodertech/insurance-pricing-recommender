import { useEffect, useState } from "react";
import manifestJson from "../../artifacts/manifest.json";
import schemaJson from "../../artifacts/schema.json";

// >>> Manifest & Schema (small static metadata: ~5.8 KB combined)
export interface ManifestArtifact {
  git_sha: string;
  seed: number;
  demand_label: string;
  pricing_n_policies: number;
  pricing_n_claim_policies: number;
  pricing_market_scale_b: number;
  recommender_n_customers: number;
  recommender_n_products: number;
  recommender_ease_lambda: number;
  recommender_served_api_model: string;
  pricing_data_hashes: Record<string, string>;
  recommender_data_hashes: Record<string, string>;
  artifact_sha256: Record<string, string>;
}

export interface SchemaArtifact {
  pricing: {
    numeric_ranges: Record<string, { min: number; max: number; type: string }>;
    categories: Record<string, string[]>;
    margin: number;
    demand_label: string;
    excluded_features: string[];
  };
  recommender: {
    product_codes: string[];
    product_labels: Record<string, string>;
    needs_keys: string[];
    needs_prompts: Record<string, string>;
    max_top_k: number;
    cold_start_label: string;
    isolation_note: string;
  };
}

export const manifest: ManifestArtifact = manifestJson;
export const schema: SchemaArtifact = schemaJson;

// >>> Lazy-loaded Results bundle (results.json: 263 KB raw / 34 KB gzipped)
export interface CiRange {
  ci_low: number;
  ci_high: number;
}

export interface InsurerMetrics {
  policy_share: number;
  exposure_share: number;
  written_exposure: number;
  written_premium: number;
  expected_claims: number;
  claims: number;
  loss_ratio: number;
  underwriting_profit: number;
  actual_over_expected: number;
}

export interface MarketBasisResult {
  insurer_a: InsurerMetrics;
  insurer_b: InsurerMetrics;
  lr_a_minus_lr_b: number;
  profit_b_minus_profit_a: number;
  lr_a_minus_lr_b_ci?: CiRange;
}

export interface MarketRun {
  demand_label: string;
  insurer_a: string;
  insurer_b: string;
  margin: number;
  scale_b: number;
  log_price_ratio_std: number;
  n_policies: number;
  n_clusters: number;
  n_boot: number;
  regimes: Record<
    string,
    {
      simulated_demand: boolean;
      capped: MarketBasisResult;
      uncapped_same_prices: MarketBasisResult;
    }
  >;
}

export interface CalibrationRow {
  band: string;
  n_policies: number;
  exposure_sum: number;
  actual_claim_count_freq_target: number;
  pred_claim_count: number;
  freq_p_over_a: number | null;
  sev_capped_p_over_a: number | null;
  pp_capped_p_over_a: number | null;
}

export interface DoubleLiftRow {
  decile: number;
  n_policies: number;
  exposure_sum: number;
  ratio_min: number;
  ratio_median: number;
  ratio_max: number;
  mean_actual_capped_pp: number;
  mean_pred_glm_pp: number;
  mean_pred_glm_int_pp: number;
  mean_pred_lgbm_pp: number;
  glm_pp_p_over_a_capped: number | null;
  lgbm_pp_p_over_a_capped: number | null;
}

export interface ModelMetricRow {
  poisson_deviance: number;
  gamma_deviance_capped: number;
  pure_premium_gini_capped: number;
  pure_premium_gini_uncapped: number;
  claim_count_p_over_a_freq_target: number;
  capped_sev_p_over_a: number;
  uncapped_pp_p_over_a: number;
}

export interface GateCheck {
  check: string;
  expected: string | number | boolean;
  actual: string | number | boolean;
  passed: boolean;
}

export interface RecommenderModelMetrics {
  hit1: number;
  hit3: number;
  mrr: number;
  hit3_longtail: number;
}

export interface DiffCi {
  diff_b_minus_a: number;
  ci_low: number;
  ci_high: number;
}

export interface LgbmRiskDecileRow {
  decile: number;
  n_policies: number;
  exposure_sum: number;
  actual_claim_count: number;
  pred_claim_count: number;
  actual_over_predicted: number;
  predicted_over_actual: number;
  passed_095_105: boolean;
}

export interface AuditSummary {
  decision_id: string;
  scorecard: {
    pass: number;
    fail: number;
    missing: number;
    target_range_decile: [number, number];
    failing_check: {
      id: number;
      label: string;
      decile: number;
      actual_over_predicted: number;
      n_deciles_in_range: number;
      n_deciles_total: number;
    } | null;
  };
  reproducibility_i8: {
    status: string;
    non_ignored_diffs: number;
    ignored_fields_differed: string[];
  };
  post_results_change: {
    decision_id: string;
    earlier_commit: string;
    earlier_fixed_rounds: { freq: number; sev: number };
    new_fold_early_stopping_rounds: { freq: number[]; sev: number[] };
    earlier_beta5_capped_lr_a_minus_lr_b: number;
    new_beta5_capped_lr_a_minus_lr_b: number;
    earlier_gap_closed: number;
    new_gap_closed: number;
  };
}

export interface ResultsArtifact {
  demand_label: string;
  isolation_note: string;
  audit_summary?: AuditSummary;
  phase1_data_audit: {
    raw_counts: Record<string, number>;
    block_comparison: Record<
      string,
      {
        n_policies: number;
        n_groups: number;
        n_policies_claimnb_pos_no_amount: number;
        claim_nb_published_sum: number;
        claim_count_sum: number;
        claim_count_freq_target_sum: number;
        claim_amount_total_decimal: string;
        matched_frequency_per_exposure: number;
        published_frequency_per_exposure: number;
      }
    >;
    claim_anomalies: {
      claim_amount_min: string;
      claim_amount_p50: number;
      claim_amount_p95: number;
      claim_amount_p99: number;
      claim_amount_p995: number;
      claim_amount_max: string;
      claim_amount_total_decimal: string;
      n_matched_claims: number;
      n_orphan_claim_rows: number;
      n_policies_claim_count_gt_4: number;
      raw_float_minus_decimal_total: number;
    };
    random_twin_leakage: {
      overall_share: number;
      mean_share: number;
      n_cv_rows: number;
      n_cv_groups: number;
      per_fold_share: number[];
    };
    split_summary: Record<
      string,
      {
        n_policies: number;
        n_groups: number;
        exposure_capped_sum: number;
        claim_count_sum: number;
        claim_count_freq_target_sum: number;
      }
    >;
  };
  phase2_models: {
    discovery_tuning: {
      n_inner_train_rows: number;
      n_inner_val_rows: number;
      best_freq_params: Record<string, number>;
      best_sev_params: Record<string, number>;
    };
    fold_best_iterations?: {
      freq: number[];
      sev: number[];
    };
    relative_gain_ci?: {
      d2_glm: number;
      d2_lgbm: number;
      dev_constant: number;
      dev_glm: number;
      dev_lgbm: number;
      relative_gain_pct: { point: number; ci_low: number; ci_high: number };
      relative_gain_fraction: { point: number; ci_low: number; ci_high: number };
      n_boot: number;
      n_clusters: number;
      seed: number;
    };
    scorecard_diagnostics?: {
      frequency_gini: Record<string, number>;
      lgbm_equal_exposure_risk_deciles: LgbmRiskDecileRow[];
      lgbm_decile_pass_count: number;
      lgbm_decile_fail_count: number;
      lgbm_decile_first_fail: LgbmRiskDecileRow | null;
    };
    primary_evaluation: {
      n_scored_policies: number;
      n_scored_groups: number;
      n_scored_claim_policies: number;
      models: Record<string, ModelMetricRow>;
      pairwise_cluster_bootstrap_cis: Record<string, Record<string, DiffCi>>;
      calibration: Record<string, Record<string, CalibrationRow[]>>;
    };
    sensitivity_drop_low_id_block: {
      n_scored_policies: number;
      models: Record<string, ModelMetricRow>;
    };
    gates: GateCheck[];
  };
  phase3_interactions: {
    shap_top10: Array<{
      feature_a: string;
      feature_b: string;
      mean_abs_interaction: number;
      mean_abs_symmetric_total: number;
    }>;
    frozen_interaction_pairs: Array<[string, string]>;
    gap_closed_poisson_deviance: {
      dev_glm: number;
      dev_glm_int: number;
      dev_lgbm: number;
      gap_closed: { point: number; ci_low: number; ci_high: number };
      glm_minus_glm_int: { point: number; ci_low: number; ci_high: number };
      glm_minus_lgbm: { point: number; ci_low: number; ci_high: number };
      glm_int_minus_lgbm: { point: number; ci_low: number; ci_high: number };
    };
    pure_premium_gini_capped: {
      point: Record<string, number>;
      diffs_vs_glm: Record<string, DiffCi>;
    };
    double_lift_deciles: DoubleLiftRow[];
    calibration: Record<string, Record<string, CalibrationRow[]>>;
    gates: GateCheck[];
  };
  phase4_market: {
    demand_label: string;
    primary_market_glm_vs_lgbm: MarketRun;
    secondary_markets: {
      glm_vs_lgbm_freq_glm_sev: MarketRun;
      glm_int_vs_lgbm: MarketRun;
      glm_loaded_vs_lgbm_loaded: MarketRun;
      sensitivity_drop_low_id_block: MarketRun;
    };
    model_training_noise_5_seeds: {
      seeds: number[];
      max_abs_freq_pred_diff_vs_seed42: number;
      max_abs_sev_pred_diff_vs_seed42: number;
      beta5_capped_lr_diff_summary: {
        min: number;
        max: number;
        mean: number;
        std: number;
      };
      per_seed: Array<{
        seed: number;
        primary_beta5_lr_a_minus_lr_b: number;
        beta5_share_b_exposure: number;
      }>;
    };
    controls_summary: {
      identical_scale_b: number;
      identical_beta5: MarketBasisResult;
      aa_beta5: Array<{
        pair: string;
        lr_a_minus_lr_b: number;
        ci: CiRange;
        share_b_exposure: number;
      }>;
      noise_placebo_summary: {
        n_seeds: number;
        sigma_log_ratio: number;
        beta5_lr_a_minus_lr_b_points: number[];
        beta5_lr_a_minus_lr_b_ci_lows: number[];
        mean_lr_a_minus_lr_b_by_regime: Record<string, number>;
        all_failed_to_beat_glm: boolean;
      };
    };
    gates: GateCheck[];
  };
  phase5_recommender: {
    dataset: {
      name: string;
      uci_id: number;
      credit: string;
      licence_note: string;
      n_total_customers: number;
      n_products: number;
      n_forbidden_contribution_cols_dropped: number;
    };
    exported_api_model: string;
    full_coil2000_9822: {
      n_eligible_customers: number;
      n_longtail_customer_trials: number;
      models: Record<string, RecommenderModelMetrics>;
      paired_bootstrap_vs_popularity: Record<string, Record<string, DiffCi>>;
      paired_bootstrap_logistic_minus_ease: Record<string, DiffCi>;
    };
    serving_decision: {
      rule: string;
      logistic_minus_ease_hit1: DiffCi;
      offline_cv_winner?: string;
      served_model: string;
      cold_start_label: string;
    };
    gates: GateCheck[];
  };
}

let cachedResults: ResultsArtifact | null = null;
let inflightResults: Promise<ResultsArtifact> | null = null;

export function loadResults(): Promise<ResultsArtifact> {
  if (cachedResults) {
    return Promise.resolve(cachedResults);
  }
  if (!inflightResults) {
    inflightResults = import("../../artifacts/results.json").then((mod) => {
      cachedResults = mod.default as unknown as ResultsArtifact;
      return cachedResults;
    });
  }
  return inflightResults;
}

export function useResults(): {
  data: ResultsArtifact | null;
  error: string | null;
  loading: boolean;
} {
  const [data, setData] = useState<ResultsArtifact | null>(cachedResults);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cachedResults) return;
    let active = true;
    loadResults()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load results.json");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return { data, error, loading: data === null && error === null };
}
