"""Refit serving models on full datasets with frozen settings and export web/artifacts/."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from pricing import audit as pricing_audit
from pricing import config as p_cfg
from pricing import data_load as p_data
from pricing import glm, lgbm_model, market, run_phase1, run_phase2, targets
from recommender import config as r_cfg
from recommender import data_load as r_data
from recommender import models as r_models
from recommender import rules as r_rules

SERVING_EASE_LAMBDA: float = 100.0  # Exact median of Phase 5 5-fold CV: [30, 100, 100, 300, 1000].


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _write_json(obj: Any, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(obj, indent=2, sort_keys=True, allow_nan=False) + "\n", encoding="utf-8"
    )


# >>> Pricing serving refit (all 678,013 freMTPL2 policies, frozen Phase 2 settings)
def export_pricing_artifacts(artifacts_dir: Path, reports_dir: Path) -> dict[str, Any]:
    phase2_report = json.loads(
        (reports_dir / run_phase2.PHASE2_REPORT_JSON).read_text(encoding="utf-8")
    )
    best_freq_params = phase2_report["discovery_tuning"]["best_freq_params"]
    best_sev_params = phase2_report["discovery_tuning"]["best_sev_params"]

    policies = pd.read_parquet(p_cfg.DATA_PROCESSED_DIR / run_phase1.POLICIES_PARQUET)
    claims_df = pd.read_parquet(p_cfg.DATA_PROCESSED_DIR / run_phase1.CLAIMS_PARQUET)

    y_f, w_f = targets.build_frequency_arrays(policies)
    cap_spec = targets.fit_severity_cap_and_loading(claims_df)
    losses = targets.aggregate_policy_losses(policies, claims_df, cap_spec.cap_amount)
    claim_mask = losses["claim_count"].to_numpy(dtype=np.int64) > 0
    sev_df = policies.loc[claim_mask].reset_index(drop=True)
    y_s = losses.loc[claim_mask, "avg_capped_claim"].to_numpy(dtype=np.float64)
    w_s = losses.loc[claim_mask, "claim_count"].to_numpy(dtype=np.float64)

    print(
        f"Fitting serving GLMs on all {len(policies)} policies / {len(sev_df)} claim policies...",
        flush=True,
    )
    glm_freq = glm.fit_glm_frequency(policies, y_f, w_f)
    glm_sev = glm.fit_glm_severity(sev_df, y_s, w_s)
    if not (glm_freq.converged and glm_sev.converged):
        raise RuntimeError("Serving GLM failed to converge")

    print(
        "Fitting serving LightGBM models (10% group holdout rounds, frozen hparams)...",
        flush=True,
    )
    lgb_freq, freq_rounds = lgbm_model.fit_lgbm_with_fold_holdout(
        policies,
        y_f,
        w_f,
        objective="poisson",
        params=best_freq_params,
        seed=p_cfg.SEED,
    )
    lgb_sev, sev_rounds = lgbm_model.fit_lgbm_with_fold_holdout(
        sev_df,
        y_s,
        w_s,
        objective="gamma",
        params=best_sev_params,
        seed=p_cfg.SEED,
    )
    export_freq_params = {**best_freq_params, "n_estimators": int(freq_rounds)}
    export_sev_params = {**best_sev_params, "n_estimators": int(sev_rounds)}

    cost_glm = glm_freq.predict(policies) * glm_sev.predict(policies)
    cost_lgb = lgb_freq.predict(policies) * lgb_sev.predict(policies)
    _, scale_b = market.scale_b_to_match_a(cost_glm, cost_lgb, w_f)

    # Export GLM coefficients + preprocessor specs
    _write_json(
        {
            "demand_label": "simulated",
            "margin": market.MARGIN,
            "claims_basis": "capped_99_5",
            "severity_cap_spec": cap_spec.to_dict(),
            "frequency": glm_freq.to_artifact_dict(),
            "severity": glm_sev.to_artifact_dict(),
        },
        artifacts_dir / "glm_models.json",
    )

    # Export LightGBM JSON tree dumps + exact metadata/category maps
    freq_dump = lgb_freq.model.booster_.dump_model()
    sev_dump = lgb_sev.model.booster_.dump_model()
    _write_json(freq_dump, artifacts_dir / "lgbm_freq.json")
    _write_json(sev_dump, artifacts_dir / "lgbm_sev.json")
    _write_json(
        {
            "demand_label": "simulated",
            "margin": market.MARGIN,
            "market_scale_b_over_all_policies": scale_b,
            "claims_basis": "capped_99_5",
            "severity_cap_spec": cap_spec.to_dict(),
            "feature_names": list(p_cfg.FEATURE_COLS),
            "categorical_cols": list(p_cfg.CATEGORICAL_COLS),
            "freq_categories": lgb_freq.encoder.categories_,
            "sev_categories": lgb_sev.encoder.categories_,
            "freq_params": export_freq_params,
            "sev_params": export_sev_params,
            "freq_n_trees": int(len(freq_dump["tree_info"])),
            "sev_n_trees": int(len(sev_dump["tree_info"])),
        },
        artifacts_dir / "lgbm_meta.json",
    )

    # Build strict input schema from observed freMTPL2 domain (no raw rows).
    pricing_schema = {
        "numeric_ranges": {
            col: {
                "min": float(policies[col].min()),
                "max": float(policies[col].max()),
                "type": "int",
            }
            for col in p_cfg.NUMERIC_COLS
        },
        "categories": {
            col: sorted(policies[col].astype(str).unique().tolist())
            for col in p_cfg.CATEGORICAL_COLS
        },
        "margin": market.MARGIN,
        "demand_label": "simulated",
        "excluded_features": ["IDpol", "Exposure"],
    }
    return {
        "schema": pricing_schema,
        "hashes": {
            "policies": p_data.dataframe_content_hash(policies, sort_cols=[p_cfg.IDPOL_COL]),
            "claims": p_data.dataframe_content_hash(
                claims_df, sort_cols=[p_cfg.IDPOL_COL, p_cfg.CLAIM_AMOUNT_COL]
            ),
        },
        "n_policies": int(len(policies)),
        "n_claim_policies": int(len(sev_df)),
        "scale_b": float(scale_b),
    }


# >>> Recommender serving refit (all 9,822 CoIL 2000 customers, frozen EASE lambda=100.0)
def export_recommender_artifacts(artifacts_dir: Path, reports_dir: Path) -> dict[str, Any]:
    phase5_report = json.loads(
        (reports_dir / "phase5_recommender.json").read_text(encoding="utf-8")
    )
    _, combined = r_data.load_coil2000_raw(auto_download=False)
    socio_all, items_all = r_data.extract_safe_features(combined)

    print(
        f"Fitting serving EASE (lambda={SERVING_EASE_LAMBDA}) on all {len(items_all)} customers...",
        flush=True,
    )
    ease_model = r_models.EaseModel.fit(items_all, reg_lambda=SERVING_EASE_LAMBDA)
    prevalence = [float(items_all[:, j].mean()) for j in range(len(r_cfg.PRODUCT_COLS))]

    _write_json(
        {
            "model_name": "ease",
            "source": "model",
            "reg_lambda": SERVING_EASE_LAMBDA,
            "n_customers": int(len(items_all)),
            "product_codes": list(r_cfg.PRODUCT_COLS),
            "product_labels": r_cfg.PRODUCT_LABELS,
            "prevalence": prevalence,
            "weight_matrix": ease_model.weight_matrix.tolist(),
            "offline_cv_note": (
                "Exported EASE (22x22 matrix): logistic regression needs demographic inputs a "
                "visitor cannot supply. Offline with all 43 CoIL 2000 sociodemographics, "
                "logistic reached Hit@1 0.7731 (+0.0075 [+0.0038, +0.0111] vs EASE; Hit@3 and "
                "long-tail CIs include 0)."
            ),
            "logistic_minus_ease_hit1_cv": phase5_report["serving_decision"][
                "logistic_minus_ease_hit1"
            ],
        },
        artifacts_dir / "recommender_matrix.json",
    )

    rules_export = r_rules.export_rules_table()
    rules_export["prevalence_by_product"] = {
        code: prev for code, prev in zip(r_cfg.PRODUCT_COLS, prevalence, strict=True)
    }
    _write_json(rules_export, artifacts_dir / "recommender_rules.json")

    recommender_schema = {
        "product_codes": list(r_cfg.PRODUCT_COLS),
        "product_labels": r_cfg.PRODUCT_LABELS,
        "needs_keys": sorted(r_rules.NEEDS_QUESTIONNAIRE.keys()),
        "needs_prompts": {k: v["prompt"] for k, v in r_rules.NEEDS_QUESTIONNAIRE.items()},
        "max_top_k": len(r_cfg.PRODUCT_COLS),
        "cold_start_label": "rules, not ML",
        "isolation_note": "Different customers, countries, and products from pricing. Never join.",
    }
    return {
        "schema": recommender_schema,
        "hashes": {
            "items": r_data.content_hash_df(
                pd.DataFrame(items_all, columns=list(r_cfg.PRODUCT_COLS))
            ),
            "sociodem": r_data.content_hash_df(socio_all),
        },
        "n_customers": int(len(items_all)),
    }


# >>> Combined results rollup, schema, and manifest
def main() -> None:
    artifacts_dir = p_cfg.WEB_ARTIFACTS_DIR
    reports_dir = p_cfg.REPORTS_DIR
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    p_meta = export_pricing_artifacts(artifacts_dir, reports_dir)
    r_meta = export_recommender_artifacts(artifacts_dir, reports_dir)

    p1 = json.loads((reports_dir / "phase1_data_audit.json").read_text(encoding="utf-8"))
    p2 = json.loads((reports_dir / "phase2_models.json").read_text(encoding="utf-8"))
    p3_shap = json.loads(
        (reports_dir / "phase3_shap_interactions.json").read_text(encoding="utf-8")
    )
    p3 = json.loads((reports_dir / "phase3_interactions.json").read_text(encoding="utf-8"))
    p4 = json.loads((reports_dir / "phase4_market.json").read_text(encoding="utf-8"))
    p5 = json.loads((reports_dir / "phase5_recommender.json").read_text(encoding="utf-8"))

    _write_json(
        {
            "demand_label": "simulated",
            "isolation_note": (
                "Pricing (freMTPL2, France) and recommender (CoIL 2000, Netherlands) are separate "
                "datasets and modules. Never join them or display premiums beside recommendations."
            ),
            "phase1_data_audit": p1,
            "phase2_models": {
                "discovery_tuning": p2["discovery_tuning"],
                "primary_evaluation": p2["primary"]["evaluation"],
                "sensitivity_drop_low_id_block": p2["sensitivity_drop_low_id_block"]["evaluation"],
                "gates": p2["gates"],
            },
            "phase3_interactions": {
                "shap_top10": p3_shap["shap"]["ranked_pairs"][:10],
                "frozen_interaction_pairs": p3["frozen_interaction_pairs"],
                "gap_closed_poisson_deviance": p3["gap_closed_poisson_deviance"],
                "pure_premium_gini_capped": p3["pure_premium_gini_capped"],
                "double_lift_deciles": p3["double_lift_deciles"],
                "calibration": p3["calibration"],
                "gates": p3["gates"],
            },
            "phase4_market": {
                "demand_label": "simulated",
                "primary_metric_definition": p4["primary_metric_definition"],
                "primary_market_glm_vs_lgbm": p4["primary_market_glm_vs_lgbm"],
                "secondary_markets": p4["secondary_markets"],
                "model_training_noise_5_seeds": p4["model_training_noise_5_seeds"],
                "controls_summary": {
                    "identical_scale_b": p4["controls"]["identical_glm_vs_glm"]["scale_b"],
                    "identical_beta5": p4["controls"]["identical_glm_vs_glm"]["regimes"]["beta_5"][
                        "capped"
                    ],
                    "aa_beta5": [
                        {
                            "pair": f"{r['insurer_a']} vs {r['insurer_b']}",
                            "lr_a_minus_lr_b": r["regimes"]["beta_5"]["capped"]["lr_a_minus_lr_b"],
                            "ci": r["regimes"]["beta_5"]["capped"]["lr_a_minus_lr_b_ci"],
                            "share_b_exposure": r["regimes"]["beta_5"]["capped"]["insurer_b"][
                                "exposure_share"
                            ],
                        }
                        for r in p4["controls"]["aa_lgbm_seed_pairs"]
                    ],
                    "noise_placebo_summary": p4["controls"]["noise_placebo_summary"],
                },
                "gates": p4["gates"],
            },
            "phase5_recommender": {
                "dataset": p5["dataset"],
                "ticdata_sanity_check": p5["ticdata_sanity_check"]["evaluation"],
                "full_coil2000_9822": p5["full_coil2000_9822"]["evaluation"],
                "serving_decision": p5["serving_decision"],
                "exported_api_model": "ease",
                "gates": p5["gates"],
            },
        },
        artifacts_dir / "results.json",
    )

    _write_json(
        {
            "pricing": p_meta["schema"],
            "recommender": r_meta["schema"],
        },
        artifacts_dir / "schema.json",
    )

    artifact_files = (
        "glm_models.json",
        "lgbm_freq.json",
        "lgbm_sev.json",
        "lgbm_meta.json",
        "recommender_matrix.json",
        "recommender_rules.json",
        "results.json",
        "schema.json",
    )
    manifest = {
        "git_sha": pricing_audit.get_git_sha(),
        "seed": p_cfg.SEED,
        "demand_label": "simulated",
        "pricing_data_hashes": p_meta["hashes"],
        "pricing_n_policies": p_meta["n_policies"],
        "pricing_n_claim_policies": p_meta["n_claim_policies"],
        "pricing_market_scale_b": p_meta["scale_b"],
        "recommender_data_hashes": r_meta["hashes"],
        "recommender_n_customers": r_meta["n_customers"],
        "recommender_n_products": len(r_cfg.PRODUCT_COLS),
        "recommender_served_api_model": "ease",
        "recommender_ease_lambda": SERVING_EASE_LAMBDA,
        "artifact_sha256": {fname: _sha256_file(artifacts_dir / fname) for fname in artifact_files},
    }
    _write_json(manifest, artifacts_dir / "manifest.json")
    print("Exported all artifacts to web/artifacts/ successfully.", flush=True)


if __name__ == "__main__":
    main()
