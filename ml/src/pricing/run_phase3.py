"""Phase 3 runner: refit GLM with frozen interactions, compute gap closed + CI, build OOF charts."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from pricing import (
    audit,
    config,
    data_load,
    glm,
    interactions,
    metrics,
    run_phase1,
    run_phase2,
    splits,
    targets,
)

# Frozen in docs/DECISIONS.md (D-018) and commit d6df641 before this module was created.
FROZEN_INTERACTION_PAIRS: tuple[tuple[str, str], ...] = (
    ("BonusMalus", "DrivAge"),
    ("BonusMalus", "VehBrand"),
    ("BonusMalus", "Density"),
    ("BonusMalus", "VehAge"),
    ("BonusMalus", "Region"),
)

OOF_PHASE3_PARQUET: str = "oof_predictions_phase3.parquet"
PHASE3_REPORT_JSON: str = "phase3_interactions.json"
CHARTS_SUBDIR: str = "charts"


# >>> Verify frozen pair list matches discovery SHAP artifact
def verify_frozen_pairs_match_discovery(
    shap_report: dict[str, Any],
    frozen_pairs: tuple[tuple[str, str], ...] = FROZEN_INTERACTION_PAIRS,
) -> None:
    top_k = [
        tuple(sorted((row["feature_a"], row["feature_b"])))
        for row in shap_report["shap"]["ranked_pairs"][: len(frozen_pairs)]
    ]
    frozen_norm = [tuple(sorted(pair)) for pair in frozen_pairs]
    if frozen_norm != top_k:
        raise AssertionError(
            f"FROZEN_INTERACTION_PAIRS {frozen_norm} do not match top-{len(frozen_pairs)} "
            f"discovery SHAP pairs {top_k}"
        )


# >>> Per-fold GLM-with-interactions refit (strictly on CV pool)
def refit_glm_with_interactions(
    cv_policies: pd.DataFrame,
    *,
    interaction_pairs: tuple[tuple[str, str], ...] = FROZEN_INTERACTION_PAIRS,
    n_folds: int = config.N_FOLDS,
    max_iter: int = 2000,
) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Fit unpenalised Poisson log-link GLM with frozen interactions out-of-fold."""
    splits.assert_no_group_overlap(
        cv_policies[[config.IDPOL_COL, "group_id", "split_role", "fold"]]
    )
    if not (cv_policies["split_role"] == splits.CV_ROLE).all():
        raise AssertionError("GLM interaction refit received non-CV rows")

    pred_freq = np.empty(len(cv_policies), dtype=np.float64)
    fold_values = cv_policies["fold"].to_numpy(dtype=np.int64)
    fold_diags: list[dict[str, Any]] = []

    for fold_id in range(n_folds):
        val_mask = fold_values == fold_id
        train_df = cv_policies.loc[~val_mask].reset_index(drop=True)
        val_df = cv_policies.loc[val_mask].reset_index(drop=True)

        y_tr, w_tr = targets.build_frequency_arrays(train_df)
        fitted = glm.fit_glm_frequency(
            train_df,
            y_tr,
            w_tr,
            interactions=interaction_pairs,
            max_iter=max_iter,
        )
        pred_freq[val_mask] = fitted.predict(val_df)
        fold_diags.append(
            {
                "fold": fold_id,
                "n_train_rows": int(len(train_df)),
                "n_val_rows": int(len(val_df)),
                "n_design_cols": int(len(fitted.preprocessor.column_names_)),
                "converged": fitted.converged,
                "n_iter": fitted.n_iter,
            }
        )
        print(
            f"  fold {fold_id}: cols={len(fitted.preprocessor.column_names_)}, "
            f"converged={fitted.converged}, n_iter={fitted.n_iter}",
            flush=True,
        )
    return pred_freq, fold_diags


# >>> Gap-closed cluster bootstrap (shared draw stream, fast)
def compute_gap_closed_bootstrap(
    y_true: np.ndarray,
    weight: np.ndarray,
    pred_glm: np.ndarray,
    pred_glm_int: np.ndarray,
    pred_lgbm: np.ndarray,
    group_ids: pd.Series | np.ndarray,
    *,
    n_boot: int = 1000,
    seed: int = config.SEED,
) -> dict[str, Any]:
    """Compute Poisson deviance gap_closed = (dev_GLM - dev_GLM_int) / (dev_GLM - dev_LGBM)."""
    y = np.asarray(y_true, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)
    d_glm = metrics._poisson_deviance_per_row(y, pred_glm)
    d_int = metrics._poisson_deviance_per_row(y, pred_glm_int)
    d_lgb = metrics._poisson_deviance_per_row(y, pred_lgbm)

    codes, n_clusters = metrics._encode_clusters(group_ids)
    w_c = np.bincount(codes, weights=w, minlength=n_clusters)
    dg_c = np.bincount(codes, weights=w * d_glm, minlength=n_clusters)
    di_c = np.bincount(codes, weights=w * d_int, minlength=n_clusters)
    dl_c = np.bincount(codes, weights=w * d_lgb, minlength=n_clusters)

    w_sum = float(w_c.sum())
    dev_glm = float(dg_c.sum() / w_sum)
    dev_int = float(di_c.sum() / w_sum)
    dev_lgb = float(dl_c.sum() / w_sum)
    num = dev_glm - dev_int
    den = dev_glm - dev_lgb
    gap_closed = float(num / den) if den != 0.0 else float("nan")

    rng = np.random.default_rng(seed)
    boot_num = np.empty(n_boot, dtype=np.float64)
    boot_den = np.empty(n_boot, dtype=np.float64)
    boot_rem = np.empty(n_boot, dtype=np.float64)
    boot_gap = np.empty(n_boot, dtype=np.float64)

    for b in range(n_boot):
        draw = rng.integers(0, n_clusters, size=n_clusters)
        mult = np.bincount(draw, minlength=n_clusters).astype(np.float64)
        bw = float(np.dot(mult, w_c))
        bg = float(np.dot(mult, dg_c) / bw)
        bi = float(np.dot(mult, di_c) / bw)
        bl = float(np.dot(mult, dl_c) / bw)
        b_num = bg - bi
        b_den = bg - bl
        boot_num[b] = b_num
        boot_den[b] = b_den
        boot_rem[b] = bi - bl
        boot_gap[b] = (b_num / b_den) if b_den != 0.0 else np.nan

    def _ci(arr: np.ndarray) -> dict[str, float]:
        lo, hi = np.nanquantile(arr, [0.025, 0.975])
        return {"ci_low": float(lo), "ci_high": float(hi)}

    return {
        "dev_glm": dev_glm,
        "dev_glm_int": dev_int,
        "dev_lgbm": dev_lgb,
        "n_clusters": n_clusters,
        "n_boot": int(n_boot),
        "glm_minus_glm_int": {"point": num, **_ci(boot_num)},
        "glm_minus_lgbm": {"point": den, **_ci(boot_den)},
        "glm_int_minus_lgbm": {"point": float(dev_int - dev_lgb), **_ci(boot_rem)},
        "gap_closed": {"point": gap_closed, **_ci(boot_gap)},
    }


def compute_shared_gini_comparison(
    y_true: np.ndarray,
    weight: np.ndarray,
    preds_by_model: dict[str, np.ndarray],
    group_ids: pd.Series | np.ndarray,
    *,
    n_boot: int = 1000,
    seed: int = config.SEED,
) -> dict[str, Any]:
    """Compute point Ginis and shared-draw paired cluster-bootstrap CIs vs glm."""
    y = np.asarray(y_true, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)
    codes, n_clusters = metrics._encode_clusters(group_ids)

    prepared: dict[str, tuple[np.ndarray, np.ndarray, int, np.ndarray, np.ndarray]] = {}
    point: dict[str, float] = {}
    for name, pred in preds_by_model.items():
        point[name] = metrics.weighted_gini(y, pred, w)
        order, bkt, nb = metrics._prepare_gini_order(y, pred)
        prepared[name] = (codes[order], bkt, nb, w[order], (y * w)[order])

    names = list(preds_by_model.keys())
    boot_vals = {name: np.empty(n_boot, dtype=np.float64) for name in names}
    rng = np.random.default_rng(seed)

    for b in range(n_boot):
        draw = rng.integers(0, n_clusters, size=n_clusters)
        mult = np.bincount(draw, minlength=n_clusters).astype(np.float64)
        for name in names:
            c_ord, bkt, nb, w_ord, yw_ord = prepared[name]
            m_ord = mult[c_ord]
            cum_w = np.cumsum(np.bincount(bkt, weights=w_ord * m_ord, minlength=nb))
            cum_yw = np.cumsum(np.bincount(bkt, weights=yw_ord * m_ord, minlength=nb))
            boot_vals[name][b] = metrics._lorenz_gini_from_tie_buckets(cum_w, cum_yw)

    diffs_vs_glm: dict[str, dict[str, float]] = {}
    for name in names:
        if name == "glm":
            continue
        diff_arr = boot_vals[name] - boot_vals["glm"]
        lo, hi = np.quantile(diff_arr, [0.025, 0.975])
        diffs_vs_glm[f"{name}_minus_glm"] = {
            "diff_b_minus_a": float(point[name] - point["glm"]),
            "ci_low": float(lo),
            "ci_high": float(hi),
        }
    return {"point": point, "diffs_vs_glm": diffs_vs_glm, "n_clusters": n_clusters}


# >>> Double-lift deciles (strictly out-of-fold)
def build_double_lift_table(
    exposure: np.ndarray,
    actual_capped_loss: np.ndarray,
    actual_uncapped_loss: np.ndarray,
    actual_freq_count: np.ndarray,
    pred_pp_glm: np.ndarray,
    pred_pp_lgbm: np.ndarray,
    pred_pp_glm_int: np.ndarray,
    pred_freq_glm: np.ndarray,
    pred_freq_lgbm: np.ndarray,
    pred_freq_glm_int: np.ndarray,
    *,
    n_deciles: int = 10,
) -> list[dict[str, Any]]:
    """Compute exposure-weighted deciles sorted by LightGBM / GLM pure-premium ratio."""
    ratio = pred_pp_lgbm / np.maximum(pred_pp_glm, 1e-12)
    order = np.argsort(ratio, kind="mergesort")
    exp_s = exposure[order]
    cum_share = np.cumsum(exp_s) / float(exp_s.sum())
    edges = np.linspace(0.0, 1.0, n_deciles + 1)
    decile_id = np.clip(np.searchsorted(edges[1:], cum_share, side="left"), 0, n_deciles - 1)

    rows: list[dict[str, Any]] = []
    for dec in range(n_deciles):
        mask = decile_id == dec
        idx = order[mask]
        exp_d = float(exposure[idx].sum())
        act_cap_d = float(actual_capped_loss[idx].sum())
        act_uncap_d = float(actual_uncapped_loss[idx].sum())
        act_cnt_d = float(actual_freq_count[idx].sum())

        pred_glm_d = float(np.sum(exposure[idx] * pred_pp_glm[idx]))
        pred_lgb_d = float(np.sum(exposure[idx] * pred_pp_lgbm[idx]))
        pred_int_d = float(np.sum(exposure[idx] * pred_pp_glm_int[idx]))

        pf_glm_d = float(np.sum(exposure[idx] * pred_freq_glm[idx]))
        pf_lgb_d = float(np.sum(exposure[idx] * pred_freq_lgbm[idx]))
        pf_int_d = float(np.sum(exposure[idx] * pred_freq_glm_int[idx]))

        rows.append(
            {
                "decile": dec + 1,
                "n_policies": int(len(idx)),
                "exposure_sum": round(exp_d, 4),
                "ratio_min": round(float(ratio[idx].min()), 6),
                "ratio_median": round(float(np.median(ratio[idx])), 6),
                "ratio_max": round(float(ratio[idx].max()), 6),
                "mean_actual_capped_pp": round(act_cap_d / exp_d, 4),
                "mean_actual_uncapped_pp": round(act_uncap_d / exp_d, 4),
                "mean_pred_glm_pp": round(pred_glm_d / exp_d, 4),
                "mean_pred_glm_int_pp": round(pred_int_d / exp_d, 4),
                "mean_pred_lgbm_pp": round(pred_lgb_d / exp_d, 4),
                "glm_pp_p_over_a_capped": round(pred_glm_d / act_cap_d, 6)
                if act_cap_d > 0
                else None,
                "glm_int_pp_p_over_a_capped": (
                    round(pred_int_d / act_cap_d, 6) if act_cap_d > 0 else None
                ),
                "lgbm_pp_p_over_a_capped": (
                    round(pred_lgb_d / act_cap_d, 6) if act_cap_d > 0 else None
                ),
                "mean_actual_freq": round(act_cnt_d / exp_d, 6),
                "mean_pred_glm_freq": round(pf_glm_d / exp_d, 6),
                "mean_pred_glm_int_freq": round(pf_int_d / exp_d, 6),
                "mean_pred_lgbm_freq": round(pf_lgb_d / exp_d, 6),
            }
        )
    return rows


# >>> Static chart rendering (strictly from artifact dicts)
def render_phase3_charts(
    shap_report: dict[str, Any],
    double_lift: list[dict[str, Any]],
    calibration: dict[str, dict[str, list[dict[str, Any]]]],
    charts_dir: Path,
) -> list[str]:
    charts_dir.mkdir(parents=True, exist_ok=True)
    created: list[str] = []

    # 1. SHAP interactions bar chart (top 10 from 5,000-row discovery sample)
    top10 = shap_report["shap"]["ranked_pairs"][:10][::-1]
    labels = [f"{r['feature_a']} x {r['feature_b']}" for r in top10]
    values = [r["mean_abs_interaction"] for r in top10]
    frozen_set = {tuple(sorted(p)) for p in FROZEN_INTERACTION_PAIRS}
    colors = [
        "#1f6f8b" if tuple(sorted((r["feature_a"], r["feature_b"]))) in frozen_set else "#9aa5b1"
        for r in top10
    ]
    fig, ax = plt.subplots(figsize=(8.5, 5.0))
    ax.barh(labels, values, color=colors)
    ax.set_xlabel("Mean |SHAP interaction| (log-link margin)")
    ax.set_title("Top 10 Discovery SHAP Interaction Pairs (n = 5,000; blue = frozen top 5)")
    fig.tight_layout()
    p_shap = charts_dir / "phase3_shap_interactions.png"
    fig.savefig(p_shap, dpi=150)
    plt.close(fig)
    created.append(p_shap.name)

    # 2. Double-lift chart (exposure-weighted deciles of LightGBM / GLM ratio, OOF)
    x = [r["decile"] for r in double_lift]
    fig, ax = plt.subplots(figsize=(8.5, 5.0))
    ax.plot(
        x,
        [r["mean_actual_capped_pp"] for r in double_lift],
        "o-",
        color="#111827",
        label="Actual (capped)",
    )
    ax.plot(x, [r["mean_pred_glm_pp"] for r in double_lift], "s--", color="#6b7280", label="GLM")
    ax.plot(
        x,
        [r["mean_pred_glm_int_pp"] for r in double_lift],
        "^-.",
        color="#0f766e",
        label="GLM + 5 int",
    )
    ax.plot(
        x, [r["mean_pred_lgbm_pp"] for r in double_lift], "d-", color="#b45309", label="LightGBM"
    )
    ax.set_xticks(x)
    ax.set_xlabel("Exposure-weighted decile of LightGBM / GLM predicted pure-premium ratio")
    ax.set_ylabel("Pure premium per unit exposure (capped)")
    ax.set_title("Out-of-Fold Double-Lift Chart (LightGBM / GLM Ratio Deciles)")
    ax.legend()
    ax.grid(alpha=0.25)
    fig.tight_layout()
    p_lift = charts_dir / "phase3_double_lift.png"
    fig.savefig(p_lift, dpi=150)
    plt.close(fig)
    created.append(p_lift.name)

    # 3. Calibration by DrivAge and Area (out-of-fold frequency P/A)
    fig, axes = plt.subplots(1, 2, figsize=(11.5, 4.6), sharey=True)
    for ax_i, (dim, title) in enumerate([("driv_age", "By DrivAge Band"), ("area", "By Area")]):
        ax = axes[ax_i]
        bands = [r["band"] for r in calibration["glm"][dim]]
        xpos = np.arange(len(bands))
        ax.axhline(1.0, color="#111827", linestyle=":", linewidth=1.0)
        ax.plot(
            xpos,
            [r["freq_p_over_a"] for r in calibration["glm"][dim]],
            "s--",
            color="#6b7280",
            label="GLM",
        )
        ax.plot(
            xpos,
            [r["freq_p_over_a"] for r in calibration["glm_int"][dim]],
            "^-.",
            color="#0f766e",
            label="GLM + 5 int",
        )
        ax.plot(
            xpos,
            [r["freq_p_over_a"] for r in calibration["lgbm"][dim]],
            "d-",
            color="#b45309",
            label="LightGBM",
        )
        ax.set_xticks(xpos)
        ax.set_xticklabels(bands, rotation=30, ha="right")
        ax.set_title(title)
        ax.grid(alpha=0.25)
        if ax_i == 0:
            ax.set_ylabel("Predicted / Actual Claim Count (OOF)")
            ax.legend()
    fig.suptitle("Out-of-Fold Frequency Calibration by DrivAge and Area")
    fig.tight_layout()
    p_cal = charts_dir / "phase3_calibration.png"
    fig.savefig(p_cal, dpi=150)
    plt.close(fig)
    created.append(p_cal.name)
    return created


# >>> End-to-end runner
def run_phase3(
    processed_dir: Path = config.DATA_PROCESSED_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    *,
    n_boot: int = 1000,
    seed: int = config.SEED,
    interaction_pairs: tuple[tuple[str, str], ...] = FROZEN_INTERACTION_PAIRS,
    verify_against_shap: bool = True,
) -> dict[str, Any]:
    shap_report = json.loads(
        (reports_dir / interactions.SHAP_REPORT_JSON).read_text(encoding="utf-8")
    )
    if verify_against_shap:
        verify_frozen_pairs_match_discovery(shap_report, interaction_pairs)

    policies = pd.read_parquet(processed_dir / run_phase1.POLICIES_PARQUET)
    split_df = pd.read_parquet(processed_dir / run_phase1.SPLITS_PARQUET)
    oof_p2 = pd.read_parquet(processed_dir / run_phase2.OOF_PRIMARY_PARQUET)

    full = policies.merge(
        split_df[[config.IDPOL_COL, "split_role", "fold"]],
        on=config.IDPOL_COL,
        how="inner",
        validate="one_to_one",
    )
    cv_policies = (
        full.loc[full["split_role"] == splits.CV_ROLE]
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )
    oof_p2 = oof_p2.sort_values(by=config.IDPOL_COL, kind="mergesort").reset_index(drop=True)
    if not np.array_equal(
        cv_policies[config.IDPOL_COL].to_numpy(dtype=np.int64),
        oof_p2[config.IDPOL_COL].to_numpy(dtype=np.int64),
    ):
        raise AssertionError("CV policies and Phase 2 OOF predictions are not aligned on IDpol")

    print("Stage 1/4: Refitting GLM with frozen top-5 interactions (5 folds)...", flush=True)
    pred_freq_glm_int, fold_diags = refit_glm_with_interactions(
        cv_policies, interaction_pairs=interaction_pairs
    )

    exp = oof_p2["exposure_capped"].to_numpy(dtype=np.float64)
    cnt_freq = oof_p2["claim_count_freq_target"].to_numpy(dtype=np.float64)
    y_freq = cnt_freq / exp
    groups = oof_p2["group_id"]
    act_cap = oof_p2["actual_capped_loss"].to_numpy(dtype=np.float64)
    act_uncap = oof_p2["actual_uncapped_loss"].to_numpy(dtype=np.float64)

    pf_glm = oof_p2["pred_freq_glm"].to_numpy(dtype=np.float64)
    ps_glm = oof_p2["pred_sev_capped_glm"].to_numpy(dtype=np.float64)
    pf_lgbm = oof_p2["pred_freq_lgbm"].to_numpy(dtype=np.float64)
    ps_lgbm = oof_p2["pred_sev_capped_lgbm"].to_numpy(dtype=np.float64)

    pp_glm = pf_glm * ps_glm
    pp_glm_int = pred_freq_glm_int * ps_glm
    pp_lgbm = pf_lgbm * ps_lgbm
    pp_hybrid = pf_lgbm * ps_glm

    print("Stage 2/4: Computing gap_closed and shared-draw cluster-bootstrap CIs...", flush=True)
    gap = compute_gap_closed_bootstrap(
        y_freq, exp, pf_glm, pred_freq_glm_int, pf_lgbm, groups, n_boot=n_boot, seed=seed
    )
    gini_cap = compute_shared_gini_comparison(
        act_cap / exp,
        exp,
        {"glm": pp_glm, "glm_int": pp_glm_int, "lgbm": pp_lgbm, "lgbm_freq_glm_sev": pp_hybrid},
        groups,
        n_boot=n_boot,
        seed=seed,
    )

    print("Stage 3/4: Building double-lift and calibration tables...", flush=True)
    double_lift = build_double_lift_table(
        exp,
        act_cap,
        act_uncap,
        cnt_freq,
        pp_glm,
        pp_lgbm,
        pp_glm_int,
        pf_glm,
        pf_lgbm,
        pred_freq_glm_int,
    )
    calibration = {
        "glm": metrics.calibration_breakdowns(oof_p2, pf_glm, ps_glm, act_cap, act_uncap),
        "glm_int": metrics.calibration_breakdowns(
            oof_p2, pred_freq_glm_int, ps_glm, act_cap, act_uncap
        ),
        "lgbm": metrics.calibration_breakdowns(oof_p2, pf_lgbm, ps_lgbm, act_cap, act_uncap),
        "lgbm_freq_glm_sev": metrics.calibration_breakdowns(
            oof_p2, pf_lgbm, ps_glm, act_cap, act_uncap
        ),
    }

    oof_p3 = oof_p2[[config.IDPOL_COL, "group_id", "fold"]].copy()
    oof_p3["pred_freq_glm_int"] = pred_freq_glm_int
    oof_p3.to_parquet(processed_dir / OOF_PHASE3_PARQUET, index=False)

    print("Stage 4/4: Rendering static charts and writing report JSON...", flush=True)
    chart_files = render_phase3_charts(
        shap_report, double_lift, calibration, reports_dir / CHARTS_SUBDIR
    )

    pred_cnt_int = float(np.sum(exp * pred_freq_glm_int))
    act_cnt_freq = float(np.sum(cnt_freq))
    glm_int_poa = metrics.totals_ratio(pred_cnt_int, act_cnt_freq)
    all_conv = all(d["converged"] for d in fold_diags)

    report: dict[str, Any] = {
        "phase": 3,
        "provenance": {
            "git_sha": audit.get_git_sha(),
            "seed": int(seed),
            "n_boot": int(n_boot),
            "oof_phase2_content_hash": data_load.dataframe_content_hash(
                oof_p2[[config.IDPOL_COL, "pred_freq_glm", "pred_freq_lgbm"]],
                sort_cols=[config.IDPOL_COL],
            ),
            "oof_phase3_content_hash": data_load.dataframe_content_hash(
                oof_p3, sort_cols=[config.IDPOL_COL]
            ),
        },
        "frozen_interaction_pairs": [list(p) for p in interaction_pairs],
        "glm_int_fold_diagnostics": fold_diags,
        "glm_int_claim_count_p_over_a_freq_target": glm_int_poa,
        "gap_closed_poisson_deviance": gap,
        "pure_premium_gini_capped": gini_cap,
        "double_lift_deciles": double_lift,
        "calibration": calibration,
        "chart_files": chart_files,
        "gates": [
            {
                "check": "glm_int claim count P/A (freq target)",
                "expected": "0.98 - 1.02",
                "actual": round(glm_int_poa, 6),
                "passed": 0.98 <= glm_int_poa <= 1.02,
            },
            {
                "check": "All glm_int folds converged",
                "expected": True,
                "actual": all_conv,
                "passed": all_conv,
            },
            {
                "check": "Charts built from OOF predictions (3 PNGs)",
                "expected": 3,
                "actual": len(chart_files),
                "passed": len(chart_files) == 3,
            },
        ],
    }
    audit.write_audit_json(report, reports_dir / PHASE3_REPORT_JSON)
    return report


def main() -> None:
    report = run_phase3()
    gap = report["gap_closed_poisson_deviance"]
    print("\n=== GAP CLOSED (POISSON DEVIANCE) ===")
    print(f"dev_GLM     = {gap['dev_glm']:.6f}")
    print(f"dev_GLM_int = {gap['dev_glm_int']:.6f}")
    print(f"dev_LGBM    = {gap['dev_lgbm']:.6f}")
    print(
        f"gap_closed  = {gap['gap_closed']['point']:.4f} "
        f"[{gap['gap_closed']['ci_low']:.4f}, {gap['gap_closed']['ci_high']:.4f}]"
    )
    print("\n| Check | Expected | Actual | Status |")
    print("| --- | --- | --- | --- |")
    for item in report["gates"]:
        status = "PASS" if item["passed"] else "FAIL"
        print(f"| {item['check']} | {item['expected']} | {item['actual']} | {status} |")


if __name__ == "__main__":
    main()
