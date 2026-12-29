"""Discovery-only SHAP interaction search using one-hot LightGBM for exact TreeSHAP."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd
import shap

from pricing import (
    audit,
    claims,
    config,
    lgbm_model,
    metrics,
    run_phase1,
    run_phase2,
    splits,
    targets,
)

SHAP_SAMPLE_SIZE: int = 5_000
SHAP_REPORT_JSON: str = "phase3_shap_interactions.json"


# >>> One-hot LightGBM diagnostic wrapper (avoids shap 0.54.1 categorical bitset bug)
def fit_onehot_lgbm_frequency(
    train_df: pd.DataFrame,
    y_freq: np.ndarray,
    w_freq: np.ndarray,
    params: dict[str, Any],
    *,
    seed: int = config.SEED,
) -> tuple[lgb.LGBMRegressor, dict[str, list[str]], list[str]]:
    """Fit deterministic Poisson LightGBM on one-hot numeric features for exact TreeSHAP."""
    features = claims.select_model_features(train_df)
    categories: dict[str, list[str]] = {}
    cols: dict[str, np.ndarray] = {}
    for col in config.FEATURE_COLS:
        if col in config.CATEGORICAL_COLS:
            levels = sorted(features[col].astype(str).unique().tolist())
            categories[col] = levels
            vals = features[col].astype(str).to_numpy(dtype=object)
            for lvl in levels:
                cols[f"{col}__{lvl}"] = (vals == lvl).astype(np.float64)
        else:
            cols[col] = features[col].to_numpy(dtype=np.float64)
    x_ohe = pd.DataFrame(cols, index=features.index)
    col_names = list(x_ohe.columns)
    mono = [1 if name == "BonusMalus" else 0 for name in col_names]
    model = lgb.LGBMRegressor(
        objective="poisson",
        monotone_constraints=mono,
        deterministic=True,
        force_col_wise=True,
        n_jobs=1,
        random_state=seed,
        verbosity=-1,
        subsample=1.0,
        subsample_freq=0,
        **params,
    )
    model.fit(x_ohe, y_freq, sample_weight=w_freq)
    return model, categories, col_names


def transform_onehot_for_shap(
    sample_df: pd.DataFrame,
    categories: dict[str, list[str]],
    col_names: list[str],
) -> np.ndarray:
    """Encode sample rows into the frozen one-hot float64 matrix."""
    features = claims.select_model_features(sample_df)
    cols: dict[str, np.ndarray] = {}
    for col in config.FEATURE_COLS:
        if col in config.CATEGORICAL_COLS:
            levels = categories[col]
            known = set(levels)
            vals = features[col].astype(str).to_numpy(dtype=object)
            unseen = sorted({str(v) for v in vals.tolist()} - known)
            if unseen:
                raise ValueError(f"Unseen category levels in '{col}': {unseen}")
            for lvl in levels:
                cols[f"{col}__{lvl}"] = (vals == lvl).astype(np.float64)
        else:
            cols[col] = features[col].to_numpy(dtype=np.float64)
    return np.column_stack([cols[name] for name in col_names]).astype(np.float64)


def _group_feature_indices(col_names: list[str]) -> dict[str, list[int]]:
    groups: dict[str, list[int]] = {feat: [] for feat in config.FEATURE_COLS}
    for idx, name in enumerate(col_names):
        base = name.split("__", 1)[0]
        if base not in groups:
            raise ValueError(f"Unexpected one-hot column name: {name}")
        groups[base].append(idx)
    return groups


# >>> SHAP interaction computation and pair ranking
def compute_shap_interaction_ranking(
    model: lgb.LGBMRegressor,
    x_mat: np.ndarray,
    col_names: list[str],
    *,
    recon_atol: float = 1e-6,
) -> dict[str, Any]:
    """Compute exact TreeSHAP interactions on numeric splits and aggregate to base features."""
    raw_score = np.asarray(model.booster_.predict(x_mat, raw_score=True), dtype=np.float64)

    explainer = shap.TreeExplainer(model.booster_)
    inter = np.asarray(explainer.shap_interaction_values(x_mat), dtype=np.float64)
    if inter.ndim != 3 or inter.shape[0] != len(x_mat):
        raise AssertionError(f"Unexpected SHAP interaction shape: {inter.shape}")
    if not np.isfinite(inter).all():
        raise AssertionError("Non-finite values in SHAP interaction matrix")

    expected_value = float(np.asarray(explainer.expected_value).ravel()[0])
    reconstructed = expected_value + inter.sum(axis=(1, 2))
    max_recon_err = float(np.max(np.abs(reconstructed - raw_score)))
    if max_recon_err > recon_atol:
        raise AssertionError(
            f"SHAP interaction reconstruction error too large: {max_recon_err} > {recon_atol}"
        )

    max_asym = float(np.max(np.abs(inter - np.swapaxes(inter, 1, 2))))

    # Aggregate signed SHAP interaction values per row back to the 9 base rating factors.
    feature_names = list(config.FEATURE_COLS)
    idx_groups = _group_feature_indices(col_names)
    n_rows = len(x_mat)
    n_feat = len(feature_names)
    grouped = np.zeros((n_rows, n_feat, n_feat), dtype=np.float64)
    for fi, fa in enumerate(feature_names):
        ia = idx_groups[fa]
        sub_a = inter[:, ia, :]
        for fj, fb in enumerate(feature_names):
            ib = idx_groups[fb]
            grouped[:, fi, fj] = sub_a[:, :, ib].sum(axis=(1, 2))

    grouped_recon_err = float(np.max(np.abs(expected_value + grouped.sum(axis=(1, 2)) - raw_score)))
    if grouped_recon_err > recon_atol:
        raise AssertionError(f"Grouped SHAP additivity error: {grouped_recon_err}")

    abs_mean = np.mean(np.abs(grouped), axis=0)
    main_effects = [
        {"feature": feat, "mean_abs_main_shap": float(abs_mean[idx, idx])}
        for idx, feat in enumerate(feature_names)
    ]
    main_effects.sort(key=lambda row: row["mean_abs_main_shap"], reverse=True)

    pairs: list[dict[str, Any]] = []
    for i in range(n_feat):
        for j in range(i + 1, n_feat):
            off_diag = float(abs_mean[i, j])
            pairs.append(
                {
                    "feature_a": feature_names[i],
                    "feature_b": feature_names[j],
                    "pair": [feature_names[i], feature_names[j]],
                    "mean_abs_interaction": off_diag,
                    "mean_abs_symmetric_total": float(2.0 * off_diag),
                }
            )
    pairs.sort(key=lambda row: row["mean_abs_interaction"], reverse=True)

    return {
        "n_sample_rows": int(n_rows),
        "n_onehot_features": int(len(col_names)),
        "expected_value_raw": expected_value,
        "max_reconstruction_error": max_recon_err,
        "max_grouped_additivity_error": grouped_recon_err,
        "max_symmetry_error": max_asym,
        "main_effects": main_effects,
        "ranked_pairs": pairs,
    }


# >>> Discovery-slice runner (never touches CV folds)
def run_discovery_shap(
    processed_dir: Path = config.DATA_PROCESSED_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    *,
    sample_size: int = SHAP_SAMPLE_SIZE,
    seed: int = config.SEED,
) -> dict[str, Any]:
    """Fit frozen LightGBM frequency on discovery slice and compute SHAP interactions."""
    phase2_path = reports_dir / run_phase2.PHASE2_REPORT_JSON
    phase2_report = json.loads(phase2_path.read_text(encoding="utf-8"))
    best_freq_params = phase2_report["discovery_tuning"]["best_freq_params"]

    policies = pd.read_parquet(processed_dir / run_phase1.POLICIES_PARQUET)
    split_df = pd.read_parquet(processed_dir / run_phase1.SPLITS_PARQUET)
    full = policies.merge(
        split_df[[config.IDPOL_COL, "split_role", "fold"]],
        on=config.IDPOL_COL,
        how="inner",
        validate="one_to_one",
    )
    disc = (
        full.loc[full["split_role"] == splits.DISCOVERY_ROLE]
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )
    if len(disc) < sample_size:
        raise ValueError(f"Discovery slice has {len(disc)} rows < sample_size={sample_size}")

    y_f, w_f = targets.build_frequency_arrays(disc)
    native_fitted = lgbm_model.fit_lgbm_model(
        disc,
        y_f,
        w_f,
        objective="poisson",
        params=best_freq_params,
        seed=seed,
    )
    native_disc_dev = metrics.poisson_deviance(y_f, native_fitted.predict(disc), w_f)

    ohe_model, categories, col_names = fit_onehot_lgbm_frequency(
        disc,
        y_f,
        w_f,
        best_freq_params,
        seed=seed,
    )
    x_disc_ohe = transform_onehot_for_shap(disc, categories, col_names)
    ohe_disc_dev = metrics.poisson_deviance(y_f, np.asarray(ohe_model.predict(x_disc_ohe)), w_f)

    rng = np.random.default_rng(seed)
    idx = np.sort(rng.choice(len(disc), size=sample_size, replace=False))
    x_sample_ohe = transform_onehot_for_shap(
        disc.iloc[idx].reset_index(drop=True), categories, col_names
    )

    ranking = compute_shap_interaction_ranking(ohe_model, x_sample_ohe, col_names)
    report: dict[str, Any] = {
        "phase": 3,
        "stage": "shap_discovery",
        "provenance": {
            "git_sha": audit.get_git_sha(),
            "seed": int(seed),
            "sample_size": int(sample_size),
            "n_discovery_rows": int(len(disc)),
            "lgbm_freq_params": best_freq_params,
            "encoding_note": (
                "One-hot LightGBM probe used to avoid shap 0.54.1 categorical bitset "
                "reconstruction bug in shap_interaction_values."
            ),
            "native_cat_discovery_deviance": native_disc_dev,
            "onehot_discovery_deviance": ohe_disc_dev,
        },
        "shap": ranking,
    }
    audit.write_audit_json(report, reports_dir / SHAP_REPORT_JSON)
    return report


def main() -> None:
    report = run_discovery_shap()
    print(
        f"SHAP discovery done: n={report['shap']['n_sample_rows']}, "
        f"max_recon_err={report['shap']['max_reconstruction_error']:.2e}"
    )
    print("| Rank | Pair | mean(|phi_ij|) | 2*mean(|phi_ij|) |")
    print("| --- | --- | ---: | ---: |")
    for rank, row in enumerate(report["shap"]["ranked_pairs"][:12], start=1):
        print(
            f"| {rank} | {row['feature_a']} x {row['feature_b']} | "
            f"{row['mean_abs_interaction']:.6f} | {row['mean_abs_symmetric_total']:.6f} |"
        )


if __name__ == "__main__":
    main()
