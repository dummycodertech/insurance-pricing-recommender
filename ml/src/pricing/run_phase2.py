"""End-to-end Phase 2 runner: discovery tuning, 5-fold group CV, CIs, calibration, sensitivity."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import mlflow
import numpy as np
import pandas as pd

from pricing import audit, config, data_load, glm, lgbm_model, metrics, run_phase1, splits, targets

OOF_PRIMARY_PARQUET = "oof_predictions_phase2.parquet"
OOF_SENSITIVITY_PARQUET = "oof_predictions_phase2_sensitivity.parquet"
PHASE2_REPORT_JSON = "phase2_models.json"
MLFLOW_EXPERIMENT_NAME = "fremtpl2_phase2_models"

MODEL_NAMES: tuple[str, ...] = ("constant", "glm", "lgbm", "lgbm_freq_glm_sev")
COMPARISON_PAIRS: tuple[tuple[str, str], ...] = (
    ("constant", "glm"),
    ("constant", "lgbm"),
    ("constant", "lgbm_freq_glm_sev"),
    ("glm", "lgbm"),
    ("glm", "lgbm_freq_glm_sev"),
    ("lgbm_freq_glm_sev", "lgbm"),
)


# >>> 5-fold group CV engine (strictly train-only fits, caps, loadings, and categories)
def run_cv_models(
    cv_policies: pd.DataFrame,
    claims_df: pd.DataFrame,
    *,
    best_freq_params: dict[str, Any],
    best_sev_params: dict[str, Any],
    seed: int = config.SEED,
    n_folds: int = config.N_FOLDS,
    max_glm_iter: int = 2000,
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Fit constant, GLM, and LightGBM out-of-fold over the CV pool using frozen params."""
    splits.assert_no_group_overlap(
        cv_policies[[config.IDPOL_COL, "group_id", "split_role", "fold"]]
    )
    if not (cv_policies["split_role"] == splits.CV_ROLE).all():
        raise AssertionError(
            "CV runner received non-CV rows (discovery slice must never be scored)"
        )

    n_rows = len(cv_policies)
    oof: dict[str, np.ndarray] = {
        "pred_freq_constant": np.empty(n_rows, dtype=np.float64),
        "pred_sev_capped_constant": np.empty(n_rows, dtype=np.float64),
        "pred_freq_glm": np.empty(n_rows, dtype=np.float64),
        "pred_sev_capped_glm": np.empty(n_rows, dtype=np.float64),
        "pred_freq_lgbm": np.empty(n_rows, dtype=np.float64),
        "pred_sev_capped_lgbm": np.empty(n_rows, dtype=np.float64),
        "fold_cap_amount": np.empty(n_rows, dtype=np.float64),
        "fold_excess_per_claim": np.empty(n_rows, dtype=np.float64),
        "fold_loading_factor": np.empty(n_rows, dtype=np.float64),
        "actual_capped_loss": np.empty(n_rows, dtype=np.float64),
        "actual_uncapped_loss": np.empty(n_rows, dtype=np.float64),
    }
    fold_diagnostics: list[dict[str, Any]] = []
    fold_values = cv_policies["fold"].to_numpy(dtype=np.int64)

    for fold_id in range(n_folds):
        val_mask = fold_values == fold_id
        train_mask = ~val_mask
        train_df = cv_policies.loc[train_mask].reset_index(drop=True)
        val_df = cv_policies.loc[val_mask].reset_index(drop=True)

        # Verify zero group leakage for this fold.
        tr_groups = set(train_df["group_id"].astype(str).unique().tolist())
        va_groups = set(val_df["group_id"].astype(str).unique().tolist())
        if not tr_groups.isdisjoint(va_groups):
            raise AssertionError(f"Group leakage detected in fold {fold_id}")

        # >>> Train-only targets, caps, and loadings
        y_tr_f, w_tr_f = targets.build_frequency_arrays(train_df)
        train_claims = targets.filter_claims_for_policies(claims_df, train_df)
        cap_spec = targets.fit_severity_cap_and_loading(train_claims)
        tr_losses = targets.aggregate_policy_losses(train_df, claims_df, cap_spec.cap_amount)
        va_losses = targets.aggregate_policy_losses(val_df, claims_df, cap_spec.cap_amount)

        tr_claim_mask = tr_losses["claim_count"].to_numpy(dtype=np.int64) > 0
        sev_tr_df = train_df.loc[tr_claim_mask].reset_index(drop=True)
        y_tr_s = tr_losses.loc[tr_claim_mask, "avg_capped_claim"].to_numpy(dtype=np.float64)
        w_tr_s = tr_losses.loc[tr_claim_mask, "claim_count"].to_numpy(dtype=np.float64)

        # >>> Constant baseline (train-only weighted means)
        const_freq = float(np.dot(w_tr_f, y_tr_f) / w_tr_f.sum())
        const_sev = float(np.dot(w_tr_s, y_tr_s) / w_tr_s.sum())
        oof["pred_freq_constant"][val_mask] = const_freq
        oof["pred_sev_capped_constant"][val_mask] = const_sev

        # >>> Unpenalised GLM (alpha=0.0, explicit log links)
        glm_freq = glm.fit_glm_frequency(train_df, y_tr_f, w_tr_f, max_iter=max_glm_iter)
        glm_sev = glm.fit_glm_severity(sev_tr_df, y_tr_s, w_tr_s, max_iter=max_glm_iter)
        oof["pred_freq_glm"][val_mask] = glm_freq.predict(val_df)
        oof["pred_sev_capped_glm"][val_mask] = glm_sev.predict(val_df)

        # >>> LightGBM (frozen discovery hparams; rounds chosen by 10% group holdout inside fold)
        lgbm_freq, freq_rounds = lgbm_model.fit_lgbm_with_fold_holdout(
            train_df,
            y_tr_f,
            w_tr_f,
            objective="poisson",
            params=best_freq_params,
            seed=seed,
        )
        lgbm_sev, sev_rounds = lgbm_model.fit_lgbm_with_fold_holdout(
            sev_tr_df,
            y_tr_s,
            w_tr_s,
            objective="gamma",
            params=best_sev_params,
            seed=seed,
        )
        oof["pred_freq_lgbm"][val_mask] = lgbm_freq.predict(val_df)
        oof["pred_sev_capped_lgbm"][val_mask] = lgbm_sev.predict(val_df)

        probe_df = train_df.iloc[: min(200, len(train_df))]
        mono_freq_ok = lgbm_model.check_bonus_malus_monotonicity(lgbm_freq, probe_df)
        mono_sev_ok = lgbm_model.check_bonus_malus_monotonicity(lgbm_sev, probe_df)

        # >>> Record fold cap/loading and realized losses
        oof["fold_cap_amount"][val_mask] = cap_spec.cap_amount
        oof["fold_excess_per_claim"][val_mask] = cap_spec.excess_per_claim
        oof["fold_loading_factor"][val_mask] = cap_spec.loading_factor
        oof["actual_capped_loss"][val_mask] = va_losses["capped_loss"].to_numpy(dtype=np.float64)
        oof["actual_uncapped_loss"][val_mask] = va_losses["uncapped_loss"].to_numpy(
            dtype=np.float64
        )

        fold_diagnostics.append(
            {
                "fold": fold_id,
                "n_train_rows": int(len(train_df)),
                "n_val_rows": int(len(val_df)),
                "n_train_sev_policies": int(len(sev_tr_df)),
                "cap_spec": cap_spec.to_dict(),
                "glm_freq_converged": glm_freq.converged,
                "glm_freq_n_iter": glm_freq.n_iter,
                "glm_sev_converged": glm_sev.converged,
                "glm_sev_n_iter": glm_sev.n_iter,
                "lgbm_freq_n_estimators": int(freq_rounds),
                "lgbm_sev_n_estimators": int(sev_rounds),
                "lgbm_freq_monotone_ok": mono_freq_ok,
                "lgbm_sev_monotone_ok": mono_sev_ok,
            }
        )

    keep_cols = [
        config.IDPOL_COL,
        "group_id",
        "fold",
        "exposure_capped",
        "claim_count",
        "claim_count_freq_target",
        "DrivAge",
        "Area",
        "in_low_id_block",
    ]
    oof_df = cv_policies[keep_cols].copy().reset_index(drop=True)
    for col, arr in oof.items():
        oof_df[col] = arr
    return oof_df, fold_diagnostics


# >>> Out-of-fold evaluation, CIs, and calibration
def _model_preds(oof_df: pd.DataFrame, model_name: str) -> tuple[np.ndarray, np.ndarray]:
    if model_name == "constant":
        return (
            oof_df["pred_freq_constant"].to_numpy(dtype=np.float64),
            oof_df["pred_sev_capped_constant"].to_numpy(dtype=np.float64),
        )
    if model_name == "glm":
        return (
            oof_df["pred_freq_glm"].to_numpy(dtype=np.float64),
            oof_df["pred_sev_capped_glm"].to_numpy(dtype=np.float64),
        )
    if model_name == "lgbm":
        return (
            oof_df["pred_freq_lgbm"].to_numpy(dtype=np.float64),
            oof_df["pred_sev_capped_lgbm"].to_numpy(dtype=np.float64),
        )
    if model_name == "lgbm_freq_glm_sev":
        return (
            oof_df["pred_freq_lgbm"].to_numpy(dtype=np.float64),
            oof_df["pred_sev_capped_glm"].to_numpy(dtype=np.float64),
        )
    raise ValueError(f"Unknown model name: {model_name}")


def evaluate_oof_predictions(
    oof_df: pd.DataFrame,
    *,
    n_boot: int = 1000,
    seed: int = config.SEED,
) -> dict[str, Any]:
    """Compute OOF metrics, paired cluster-bootstrap CIs, and calibration tables."""
    exp = oof_df["exposure_capped"].to_numpy(dtype=np.float64)
    cnt = oof_df["claim_count"].to_numpy(dtype=np.float64)
    cnt_freq = oof_df["claim_count_freq_target"].to_numpy(dtype=np.float64)
    y_freq = cnt_freq / exp
    groups = oof_df["group_id"]

    act_cap = oof_df["actual_capped_loss"].to_numpy(dtype=np.float64)
    act_uncap = oof_df["actual_uncapped_loss"].to_numpy(dtype=np.float64)
    excess = oof_df["fold_excess_per_claim"].to_numpy(dtype=np.float64)

    claim_mask = cnt > 0.0
    y_sev_cap = act_cap[claim_mask] / cnt[claim_mask]
    w_sev = cnt[claim_mask]
    groups_sev = oof_df.loc[claim_mask, "group_id"]

    y_pp_cap = act_cap / exp
    y_pp_uncap = act_uncap / exp

    model_metrics: dict[str, dict[str, float]] = {}
    calibration: dict[str, dict[str, list[dict[str, Any]]]] = {}
    cached_preds: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = {}

    for name in MODEL_NAMES:
        pf, ps_cap = _model_preds(oof_df, name)
        ps_loaded = ps_cap + excess
        pp_cap = pf * ps_cap
        pp_loaded = pf * ps_loaded
        cached_preds[name] = (pf, ps_cap, pp_cap, pp_loaded)

        pred_claim_total = float(np.sum(exp * pf))
        act_claim_freq_total = float(np.sum(cnt_freq))
        act_claim_uncap_total = float(np.sum(cnt))

        pred_cap_sev_total = float(np.sum(cnt * ps_cap))
        act_cap_total = float(np.sum(act_cap))
        pred_loaded_sev_total = float(np.sum(cnt * ps_loaded))
        pred_loaded_pp_total = float(np.sum(exp * pp_loaded))
        act_uncap_total = float(np.sum(act_uncap))

        model_metrics[name] = {
            "poisson_deviance": metrics.poisson_deviance(y_freq, pf, exp),
            "gamma_deviance_capped": metrics.gamma_deviance(y_sev_cap, ps_cap[claim_mask], w_sev),
            "pure_premium_gini_capped": metrics.weighted_gini(y_pp_cap, pp_cap, exp),
            "pure_premium_gini_uncapped": metrics.weighted_gini(y_pp_uncap, pp_loaded, exp),
            "pred_claim_count_total": pred_claim_total,
            "actual_claim_count_freq_target_total": act_claim_freq_total,
            "actual_claim_count_uncapped_total": act_claim_uncap_total,
            "claim_count_p_over_a_freq_target": metrics.totals_ratio(
                pred_claim_total, act_claim_freq_total
            ),
            "claim_count_p_over_a_uncapped": metrics.totals_ratio(
                pred_claim_total, act_claim_uncap_total
            ),
            "pred_capped_sev_total": pred_cap_sev_total,
            "actual_capped_loss_total": act_cap_total,
            "capped_sev_p_over_a": metrics.totals_ratio(pred_cap_sev_total, act_cap_total),
            "pred_loaded_sev_total": pred_loaded_sev_total,
            "pred_loaded_pp_total": pred_loaded_pp_total,
            "actual_uncapped_loss_total": act_uncap_total,
            "uncapped_sev_p_over_a": metrics.totals_ratio(pred_loaded_sev_total, act_uncap_total),
            "uncapped_pp_p_over_a": metrics.totals_ratio(pred_loaded_pp_total, act_uncap_total),
        }

        if name != "constant":
            calibration[name] = metrics.calibration_breakdowns(
                oof_df, pf, ps_cap, act_cap, act_uncap
            )

    pairwise_cis: dict[str, dict[str, dict[str, float]]] = {}
    for model_a, model_b in COMPARISON_PAIRS:
        pf_a, ps_a, pp_cap_a, pp_uncap_a = cached_preds[model_a]
        pf_b, ps_b, pp_cap_b, pp_uncap_b = cached_preds[model_b]
        key = f"{model_b}_minus_{model_a}"
        pairwise_cis[key] = {
            "poisson_deviance": metrics.paired_cluster_bootstrap_deviance_diff(
                y_freq, pf_a, pf_b, exp, groups, family="poisson", n_boot=n_boot, seed=seed
            ),
            "gamma_deviance_capped": metrics.paired_cluster_bootstrap_deviance_diff(
                y_sev_cap,
                ps_a[claim_mask],
                ps_b[claim_mask],
                w_sev,
                groups_sev,
                family="gamma",
                n_boot=n_boot,
                seed=seed,
            ),
            "pure_premium_gini_capped": metrics.paired_cluster_bootstrap_gini_diff(
                y_pp_cap, pp_cap_a, pp_cap_b, exp, groups, n_boot=n_boot, seed=seed
            ),
            "pure_premium_gini_uncapped": metrics.paired_cluster_bootstrap_gini_diff(
                y_pp_uncap, pp_uncap_a, pp_uncap_b, exp, groups, n_boot=n_boot, seed=seed
            ),
        }

    return {
        "n_scored_policies": int(len(oof_df)),
        "n_scored_groups": int(oof_df["group_id"].nunique()),
        "n_scored_claim_policies": int(claim_mask.sum()),
        "models": model_metrics,
        "pairwise_cluster_bootstrap_cis": pairwise_cis,
        "calibration": calibration,
    }


# >>> Gate helper
def compute_phase2_gates(
    primary_eval: dict[str, Any],
    fold_diags: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    models = primary_eval["models"]
    const = models["constant"]
    checks: list[dict[str, Any]] = []
    for name in ("glm", "lgbm"):
        m = models[name]
        cnt_ratio = m["claim_count_p_over_a_freq_target"]
        sev_ratio = m["capped_sev_p_over_a"]
        checks.append(
            {
                "check": f"{name} claim count P/A (freq target)",
                "expected": "0.98 - 1.02",
                "actual": round(cnt_ratio, 6),
                "passed": 0.98 <= cnt_ratio <= 1.02,
            }
        )
        checks.append(
            {
                "check": f"{name} capped severity total P/A",
                "expected": "0.95 - 1.05",
                "actual": round(sev_ratio, 6),
                "passed": 0.95 <= sev_ratio <= 1.05,
            }
        )
        checks.append(
            {
                "check": f"{name} Poisson deviance < constant",
                "expected": f"< {const['poisson_deviance']:.6f}",
                "actual": round(m["poisson_deviance"], 6),
                "passed": m["poisson_deviance"] < const["poisson_deviance"],
            }
        )
        checks.append(
            {
                "check": f"{name} Gamma deviance < constant",
                "expected": f"< {const['gamma_deviance_capped']:.6f}",
                "actual": round(m["gamma_deviance_capped"], 6),
                "passed": m["gamma_deviance_capped"] < const["gamma_deviance_capped"],
            }
        )
        checks.append(
            {
                "check": f"{name} capped pure-premium Gini > constant",
                "expected": f"> {const['pure_premium_gini_capped']:.6f}",
                "actual": round(m["pure_premium_gini_capped"], 6),
                "passed": m["pure_premium_gini_capped"] > const["pure_premium_gini_capped"],
            }
        )

    all_glm_conv = all(d["glm_freq_converged"] and d["glm_sev_converged"] for d in fold_diags)
    all_mono = all(d["lgbm_freq_monotone_ok"] and d["lgbm_sev_monotone_ok"] for d in fold_diags)
    checks.append(
        {
            "check": "All GLM folds converged",
            "expected": True,
            "actual": all_glm_conv,
            "passed": all_glm_conv,
        }
    )
    checks.append(
        {
            "check": "All LightGBM folds monotone in BonusMalus",
            "expected": True,
            "actual": all_mono,
            "passed": all_mono,
        }
    )
    return checks


# >>> End-to-end runner
def run_phase2(
    processed_dir: Path = config.DATA_PROCESSED_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    mlflow_db_path: Path | None = None,
    n_boot: int = 1000,
    seed: int = config.SEED,
    freq_grid: tuple[dict[str, Any], ...] = lgbm_model.FREQ_TUNING_GRID,
    sev_grid: tuple[dict[str, Any], ...] = lgbm_model.SEV_TUNING_GRID,
    max_estimators: int = 2000,
    early_stopping_rounds: int = 50,
    log_mlflow: bool = True,
) -> dict[str, Any]:
    policies = pd.read_parquet(processed_dir / run_phase1.POLICIES_PARQUET)
    claims_df = pd.read_parquet(processed_dir / run_phase1.CLAIMS_PARQUET)
    split_df = pd.read_parquet(processed_dir / run_phase1.SPLITS_PARQUET)

    full = policies.merge(
        split_df[[config.IDPOL_COL, "split_role", "fold"]],
        on=config.IDPOL_COL,
        how="inner",
        validate="one_to_one",
    )
    if len(full) != len(policies):
        raise AssertionError("Split merge changed policy row count")

    disc_policies = full.loc[full["split_role"] == splits.DISCOVERY_ROLE].reset_index(drop=True)
    cv_policies = full.loc[full["split_role"] == splits.CV_ROLE].reset_index(drop=True)

    # >>> Tune LightGBM on discovery slice only
    tuning = lgbm_model.tune_lgbm_on_discovery(
        disc_policies,
        claims_df,
        seed=seed,
        freq_grid=freq_grid,
        sev_grid=sev_grid,
        max_estimators=max_estimators,
        early_stopping_rounds=early_stopping_rounds,
    )

    # >>> Primary 5-fold CV
    oof_primary, fold_diags_primary = run_cv_models(
        cv_policies,
        claims_df,
        best_freq_params=tuning["best_freq_params"],
        best_sev_params=tuning["best_sev_params"],
        seed=seed,
    )
    eval_primary = evaluate_oof_predictions(oof_primary, n_boot=n_boot, seed=seed)
    gates = compute_phase2_gates(eval_primary, fold_diags_primary)

    # >>> Sensitivity 5-fold CV (drop IDpol <= 25000 block)
    cv_sens = cv_policies.loc[~cv_policies["in_low_id_block"]].reset_index(drop=True)
    oof_sens, fold_diags_sens = run_cv_models(
        cv_sens,
        claims_df,
        best_freq_params=tuning["best_freq_params"],
        best_sev_params=tuning["best_sev_params"],
        seed=seed,
    )
    eval_sens = evaluate_oof_predictions(oof_sens, n_boot=n_boot, seed=seed)

    oof_primary.to_parquet(processed_dir / OOF_PRIMARY_PARQUET, index=False)
    oof_sens.to_parquet(processed_dir / OOF_SENSITIVITY_PARQUET, index=False)

    report: dict[str, Any] = {
        "phase": 2,
        "provenance": {
            "git_sha": audit.get_git_sha(),
            "seed": int(seed),
            "n_boot": int(n_boot),
            "policies_content_hash": data_load.dataframe_content_hash(
                policies, sort_cols=[config.IDPOL_COL]
            ),
            "claims_content_hash": data_load.dataframe_content_hash(
                claims_df, sort_cols=[config.IDPOL_COL, config.CLAIM_AMOUNT_COL]
            ),
            "splits_content_hash": data_load.dataframe_content_hash(
                split_df, sort_cols=[config.IDPOL_COL]
            ),
        },
        "discovery_tuning": tuning,
        "primary": {
            "fold_diagnostics": fold_diags_primary,
            "evaluation": eval_primary,
        },
        "sensitivity_drop_low_id_block": {
            "description": f"Dropped IDpol <= {config.LOW_ID_BLOCK_MAX} block before CV fit/eval",
            "fold_diagnostics": fold_diags_sens,
            "evaluation": eval_sens,
        },
        "gates": gates,
    }

    audit.write_audit_json(report, reports_dir / PHASE2_REPORT_JSON)

    if log_mlflow:
        db_file = (config.REPO_ROOT / "mlflow.db") if mlflow_db_path is None else mlflow_db_path
        mlflow.set_tracking_uri(f"sqlite:///{db_file.resolve().as_posix()}")
        mlflow.set_experiment(MLFLOW_EXPERIMENT_NAME)
        with mlflow.start_run(run_name=f"phase2_seed_{seed}"):
            mlflow.log_params(
                {
                    "seed": seed,
                    "n_boot": n_boot,
                    "lgbm_freq_params": json.dumps(tuning["best_freq_params"], sort_keys=True),
                    "lgbm_sev_params": json.dumps(tuning["best_sev_params"], sort_keys=True),
                }
            )
            for name in MODEL_NAMES:
                m = eval_primary["models"][name]
                mlflow.log_metrics(
                    {
                        f"{name}_poisson_deviance": m["poisson_deviance"],
                        f"{name}_gamma_deviance_capped": m["gamma_deviance_capped"],
                        f"{name}_gini_capped": m["pure_premium_gini_capped"],
                        f"{name}_claim_count_poa": m["claim_count_p_over_a_freq_target"],
                        f"{name}_capped_sev_poa": m["capped_sev_p_over_a"],
                    }
                )
            mlflow.log_artifact(str(reports_dir / PHASE2_REPORT_JSON))

    return report


def print_gate_table(report: dict[str, Any]) -> None:
    print("| Check | Expected | Actual | Status |")
    print("| --- | --- | --- | --- |")
    for item in report["gates"]:
        status = "PASS" if item["passed"] else "FAIL"
        print(f"| {item['check']} | {item['expected']} | {item['actual']} | {status} |")


def main() -> None:
    report = run_phase2()
    print_gate_table(report)


if __name__ == "__main__":
    main()
