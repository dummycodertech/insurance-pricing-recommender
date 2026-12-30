"""Phase 4 runner: simulated two-insurer market, 5-seed training noise, controls, and charts."""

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
    lgbm_model,
    market,
    run_phase1,
    run_phase2,
    run_phase3,
    splits,
    targets,
)

NOISE_SEEDS: tuple[int, ...] = (42, 101, 202, 303, 404)
MULTISEED_PARQUET: str = "oof_lgbm_multiseed.parquet"
PHASE4_REPORT_JSON: str = "phase4_market.json"
CHARTS_SUBDIR: str = "charts"


# >>> Out-of-fold LightGBM refit across extra seeds (training noise + A/A control)
def fit_lgbm_oof_for_seed(
    cv_policies: pd.DataFrame,
    claims_df: pd.DataFrame,
    *,
    best_freq_params: dict[str, Any],
    best_sev_params: dict[str, Any],
    seed: int,
    n_folds: int = config.N_FOLDS,
) -> tuple[np.ndarray, np.ndarray]:
    n_rows = len(cv_policies)
    pred_freq = np.empty(n_rows, dtype=np.float64)
    pred_sev = np.empty(n_rows, dtype=np.float64)
    fold_values = cv_policies["fold"].to_numpy(dtype=np.int64)

    for fold_id in range(n_folds):
        val_mask = fold_values == fold_id
        train_df = cv_policies.loc[~val_mask].reset_index(drop=True)
        val_df = cv_policies.loc[val_mask].reset_index(drop=True)

        y_tr_f, w_tr_f = targets.build_frequency_arrays(train_df)
        train_claims = targets.filter_claims_for_policies(claims_df, train_df)
        cap_spec = targets.fit_severity_cap_and_loading(train_claims)
        tr_losses = targets.aggregate_policy_losses(train_df, claims_df, cap_spec.cap_amount)

        tr_claim_mask = tr_losses["claim_count"].to_numpy(dtype=np.int64) > 0
        sev_tr_df = train_df.loc[tr_claim_mask].reset_index(drop=True)
        y_tr_s = tr_losses.loc[tr_claim_mask, "avg_capped_claim"].to_numpy(dtype=np.float64)
        w_tr_s = tr_losses.loc[tr_claim_mask, "claim_count"].to_numpy(dtype=np.float64)

        m_freq, _ = lgbm_model.fit_lgbm_with_fold_holdout(
            train_df,
            y_tr_f,
            w_tr_f,
            objective="poisson",
            params=best_freq_params,
            seed=seed,
        )
        m_sev, _ = lgbm_model.fit_lgbm_with_fold_holdout(
            sev_tr_df,
            y_tr_s,
            w_tr_s,
            objective="gamma",
            params=best_sev_params,
            seed=seed,
        )
        pred_freq[val_mask] = m_freq.predict(val_df)
        pred_sev[val_mask] = m_sev.predict(val_df)

    return pred_freq, pred_sev


# >>> Static chart rendering (explicitly labeled simulated)
def render_phase4_charts(
    primary_market: dict[str, Any],
    placebo_summary: dict[str, Any],
    seed_results: list[dict[str, Any]],
    charts_dir: Path,
) -> list[str]:
    charts_dir.mkdir(parents=True, exist_ok=True)
    created: list[str] = []

    regimes = list(market.REGIMES)
    labels = ["beta=2", "beta=5*", "beta=10", "beta=20", "cheapest"]
    xpos = np.arange(len(regimes))

    # 1. Loss ratios and LR_A - LR_B (with 95% CI vs placebo)
    lr_a = [primary_market["regimes"][r]["capped"]["insurer_a"]["loss_ratio"] for r in regimes]
    lr_b = [primary_market["regimes"][r]["capped"]["insurer_b"]["loss_ratio"] for r in regimes]
    diff = [primary_market["regimes"][r]["capped"]["lr_a_minus_lr_b"] for r in regimes]
    lo = [primary_market["regimes"][r]["capped"]["lr_a_minus_lr_b_ci"]["ci_low"] for r in regimes]
    hi = [primary_market["regimes"][r]["capped"]["lr_a_minus_lr_b_ci"]["ci_high"] for r in regimes]
    plc_mean = [placebo_summary["mean_lr_a_minus_lr_b_by_regime"][r] for r in regimes]

    fig, axes = plt.subplots(1, 2, figsize=(12.0, 4.8))
    ax0 = axes[0]
    ax0.plot(xpos, lr_a, "s--", color="#6b7280", label="Insurer A (GLM)")
    ax0.plot(xpos, lr_b, "d-", color="#0f766e", label="Insurer B (LightGBM)")
    ax0.axvline(1, color="#b45309", linestyle=":", linewidth=1.0, label="Primary (beta=5)")
    ax0.set_xticks(xpos)
    ax0.set_xticklabels(labels)
    ax0.set_ylabel("Loss ratio (capped claims / written premium)")
    ax0.set_title("Simulated Market Loss Ratios by Choice Elasticity")
    ax0.legend()
    ax0.grid(alpha=0.25)

    ax1 = axes[1]
    ax1.axhline(0.0, color="#111827", linestyle=":", linewidth=1.0)
    yerr = np.vstack([np.array(diff) - np.array(lo), np.array(hi) - np.array(diff)])
    ax1.errorbar(
        xpos,
        diff,
        yerr=yerr,
        fmt="o-",
        color="#0f766e",
        capsize=4,
        label="GLM - LightGBM (95% cluster CI)",
    )
    ax1.plot(xpos, plc_mean, "x--", color="#b91c1c", label="GLM - Noise placebo (5-seed mean)")
    seed_pts = [s["primary_beta5_lr_a_minus_lr_b"] for s in seed_results]
    ax1.scatter(
        np.full(len(seed_pts), 1.12),
        seed_pts,
        color="#1d4ed8",
        alpha=0.7,
        s=24,
        label="5 LightGBM seeds (beta=5)",
    )
    ax1.set_xticks(xpos)
    ax1.set_xticklabels(labels)
    ax1.set_ylabel("LR_A - LR_B (positive favors B)")
    ax1.set_title("Loss Ratio Advantage vs Placebo Control (Simulated)")
    ax1.legend()
    ax1.grid(alpha=0.25)

    fig.suptitle("Two-Insurer Market — Customer Price Behaviour Is Simulated (* = primary)")
    fig.tight_layout()
    p1 = charts_dir / "phase4_market_loss_ratio.png"
    fig.savefig(p1, dpi=150)
    plt.close(fig)
    created.append(p1.name)

    # 2. Insurer B exposure share and underwriting profit (capped)
    share_b = [
        primary_market["regimes"][r]["capped"]["insurer_b"]["exposure_share"] * 100.0
        for r in regimes
    ]
    prof_a = [
        primary_market["regimes"][r]["capped"]["insurer_a"]["underwriting_profit"] / 1e6
        for r in regimes
    ]
    prof_b = [
        primary_market["regimes"][r]["capped"]["insurer_b"]["underwriting_profit"] / 1e6
        for r in regimes
    ]

    fig, axes = plt.subplots(1, 2, figsize=(12.0, 4.6))
    axes[0].axhline(50.0, color="#111827", linestyle=":", linewidth=1.0)
    axes[0].bar(xpos, share_b, color="#0f766e", width=0.55)
    axes[0].set_xticks(xpos)
    axes[0].set_xticklabels(labels)
    axes[0].set_ylabel("Insurer B exposure share (%)")
    axes[0].set_title("LightGBM Market Share (Simulated Demand)")
    axes[0].grid(axis="y", alpha=0.25)

    width = 0.36
    axes[1].axhline(0.0, color="#111827", linestyle=":", linewidth=1.0)
    axes[1].bar(xpos - width / 2, prof_a, width=width, color="#6b7280", label="Insurer A (GLM)")
    axes[1].bar(
        xpos + width / 2, prof_b, width=width, color="#0f766e", label="Insurer B (LightGBM)"
    )
    axes[1].set_xticks(xpos)
    axes[1].set_xticklabels(labels)
    axes[1].set_ylabel("Premium minus capped claims (EUR millions)")
    axes[1].set_title("Underwriting Profit by Insurer (Simulated Demand)")
    axes[1].legend()
    axes[1].grid(axis="y", alpha=0.25)

    fig.suptitle("Market Share and Profit — Customer Price Behaviour Is Simulated (* = primary)")
    fig.tight_layout()
    p2 = charts_dir / "phase4_market_share_profit.png"
    fig.savefig(p2, dpi=150)
    plt.close(fig)
    created.append(p2.name)
    return created


# >>> Control verification helper
def evaluate_phase4_controls(
    identical_res: dict[str, Any],
    aa_results: list[dict[str, Any]],
    placebo_runs: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    ident_ok = True
    max_share_err = 0.0
    max_lr_err = 0.0
    for regime in market.REGIMES:
        rc = identical_res["regimes"][regime]["capped"]
        sh_err = max(
            abs(rc["insurer_a"]["policy_share"] - 0.5),
            abs(rc["insurer_b"]["policy_share"] - 0.5),
            abs(rc["insurer_a"]["exposure_share"] - 0.5),
        )
        lr_err = abs(rc["lr_a_minus_lr_b"])
        max_share_err = max(max_share_err, sh_err)
        max_lr_err = max(max_lr_err, lr_err)
        if sh_err > 1e-12 or lr_err > 1e-12:
            ident_ok = False

    aa_b5_diffs = [abs(r["regimes"]["beta_5"]["capped"]["lr_a_minus_lr_b"]) for r in aa_results]
    aa_max_abs = float(max(aa_b5_diffs)) if aa_b5_diffs else 0.0

    # Placebo must NOT beat plain GLM (no run with CI lower bound > 0; report point signs too).
    plc_b5_ci_lows = [
        r["regimes"]["beta_5"]["capped"]["lr_a_minus_lr_b_ci"]["ci_low"] for r in placebo_runs
    ]
    plc_b5_points = [r["regimes"]["beta_5"]["capped"]["lr_a_minus_lr_b"] for r in placebo_runs]
    placebo_ok = all(lo <= 0.0 for lo in plc_b5_ci_lows)

    mean_by_regime: dict[str, float] = {}
    for regime in market.REGIMES:
        mean_by_regime[regime] = float(
            np.mean([r["regimes"][regime]["capped"]["lr_a_minus_lr_b"] for r in placebo_runs])
        )

    placebo_summary = {
        "n_seeds": len(placebo_runs),
        "sigma_log_ratio": placebo_runs[0]["sigma_log_ratio"],
        "beta5_lr_a_minus_lr_b_points": plc_b5_points,
        "beta5_lr_a_minus_lr_b_ci_lows": plc_b5_ci_lows,
        "mean_lr_a_minus_lr_b_by_regime": mean_by_regime,
        "all_failed_to_beat_glm": placebo_ok,
    }
    gates = [
        {
            "check": "Control: identical models 50% share & 0.0 diff",
            "expected": "share_err <= 1e-12, lr_err <= 1e-12",
            "actual": f"share_err={max_share_err:.1e}, lr_err={max_lr_err:.1e}",
            "passed": ident_ok,
        },
        {
            "check": "Control: A/A noise floor measured (4 seed pairs)",
            "expected": "reported (4 pairs)",
            "actual": f"max |LR diff| @ beta=5 = {aa_max_abs:.6f}",
            "passed": len(aa_results) == 4,
        },
        {
            "check": "Control: noise placebo does not beat plain GLM (beta=5)",
            "expected": "all 5 placebo CI_low <= 0",
            "actual": f"max_point={max(plc_b5_points):.6f}, max_ci_low={max(plc_b5_ci_lows):.6f}",
            "passed": placebo_ok,
        },
    ]
    return placebo_summary, gates


# >>> End-to-end runner
def run_phase4(
    processed_dir: Path = config.DATA_PROCESSED_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    *,
    n_boot: int = 1000,
    seeds: tuple[int, ...] = NOISE_SEEDS,
) -> dict[str, Any]:
    phase2_report = json.loads(
        (reports_dir / run_phase2.PHASE2_REPORT_JSON).read_text(encoding="utf-8")
    )
    best_freq_params = phase2_report["discovery_tuning"]["best_freq_params"]
    best_sev_params = phase2_report["discovery_tuning"]["best_sev_params"]

    policies = pd.read_parquet(processed_dir / run_phase1.POLICIES_PARQUET)
    claims_df = pd.read_parquet(processed_dir / run_phase1.CLAIMS_PARQUET)
    split_df = pd.read_parquet(processed_dir / run_phase1.SPLITS_PARQUET)
    oof_p2 = (
        pd.read_parquet(processed_dir / run_phase2.OOF_PRIMARY_PARQUET)
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )
    oof_p3 = (
        pd.read_parquet(processed_dir / run_phase3.OOF_PHASE3_PARQUET)
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )
    oof_sens = (
        pd.read_parquet(processed_dir / run_phase2.OOF_SENSITIVITY_PARQUET)
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )

    if not np.array_equal(
        oof_p2[config.IDPOL_COL].to_numpy(dtype=np.int64),
        oof_p3[config.IDPOL_COL].to_numpy(dtype=np.int64),
    ):
        raise AssertionError("Phase 2 and Phase 3 OOF predictions are not aligned on IDpol")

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

    exp = oof_p2["exposure_capped"].to_numpy(dtype=np.float64)
    act_cap = oof_p2["actual_capped_loss"].to_numpy(dtype=np.float64)
    act_uncap = oof_p2["actual_uncapped_loss"].to_numpy(dtype=np.float64)
    excess = oof_p2["fold_excess_per_claim"].to_numpy(dtype=np.float64)
    groups = oof_p2["group_id"]

    cost_glm = oof_p2["pred_freq_glm"].to_numpy(dtype=np.float64) * oof_p2[
        "pred_sev_capped_glm"
    ].to_numpy(dtype=np.float64)
    cost_lgbm = oof_p2["pred_freq_lgbm"].to_numpy(dtype=np.float64) * oof_p2[
        "pred_sev_capped_lgbm"
    ].to_numpy(dtype=np.float64)
    cost_hybrid = oof_p2["pred_freq_lgbm"].to_numpy(dtype=np.float64) * oof_p2[
        "pred_sev_capped_glm"
    ].to_numpy(dtype=np.float64)
    cost_glm_int = oof_p3["pred_freq_glm_int"].to_numpy(dtype=np.float64) * oof_p2[
        "pred_sev_capped_glm"
    ].to_numpy(dtype=np.float64)
    cost_glm_loaded = oof_p2["pred_freq_glm"].to_numpy(dtype=np.float64) * (
        oof_p2["pred_sev_capped_glm"].to_numpy(dtype=np.float64) + excess
    )
    cost_lgbm_loaded = oof_p2["pred_freq_lgbm"].to_numpy(dtype=np.float64) * (
        oof_p2["pred_sev_capped_lgbm"].to_numpy(dtype=np.float64) + excess
    )

    print("Stage 1/5: Primary and secondary simulated market runs...", flush=True)
    primary_market = market.simulate_market(
        cost_glm, cost_lgbm, exp, act_cap, act_uncap, groups, n_boot=n_boot, seed=seeds[0]
    )
    secondary_hybrid = market.simulate_market(
        cost_glm,
        cost_hybrid,
        exp,
        act_cap,
        act_uncap,
        groups,
        n_boot=n_boot,
        seed=seeds[0],
        label_b="lgbm_freq_glm_sev",
    )
    secondary_glm_int = market.simulate_market(
        cost_glm_int,
        cost_lgbm,
        exp,
        act_cap,
        act_uncap,
        groups,
        n_boot=n_boot,
        seed=seeds[0],
        label_a="glm_int",
        label_b="lgbm",
    )
    secondary_loaded_prices = market.simulate_market(
        cost_glm_loaded,
        cost_lgbm_loaded,
        exp,
        act_cap,
        act_uncap,
        groups,
        n_boot=n_boot,
        seed=seeds[0],
        label_a="glm_loaded",
        label_b="lgbm_loaded",
    )

    print(
        "Stage 2/5: Refitting LightGBM across extra seeds for training noise & A/A...", flush=True
    )
    seed_preds: dict[int, tuple[np.ndarray, np.ndarray]] = {
        seeds[0]: (
            oof_p2["pred_freq_lgbm"].to_numpy(dtype=np.float64),
            oof_p2["pred_sev_capped_lgbm"].to_numpy(dtype=np.float64),
        )
    }
    multiseed_df = oof_p2[[config.IDPOL_COL, "group_id", "fold"]].copy()
    multiseed_df[f"pred_freq_seed_{seeds[0]}"] = seed_preds[seeds[0]][0]
    multiseed_df[f"pred_sev_seed_{seeds[0]}"] = seed_preds[seeds[0]][1]

    for s in seeds[1:]:
        print(f"  fitting LightGBM OOF seed={s}...", flush=True)
        pf_s, ps_s = fit_lgbm_oof_for_seed(
            cv_policies,
            claims_df,
            best_freq_params=best_freq_params,
            best_sev_params=best_sev_params,
            seed=s,
        )
        seed_preds[s] = (pf_s, ps_s)
        multiseed_df[f"pred_freq_seed_{s}"] = pf_s
        multiseed_df[f"pred_sev_seed_{s}"] = ps_s

    multiseed_df.to_parquet(processed_dir / MULTISEED_PARQUET, index=False)

    base_pf, base_ps = seed_preds[seeds[0]]
    max_freq_seed_diff = max(float(np.max(np.abs(seed_preds[s][0] - base_pf))) for s in seeds[1:])
    max_sev_seed_diff = max(float(np.max(np.abs(seed_preds[s][1] - base_ps))) for s in seeds[1:])

    seed_results: list[dict[str, Any]] = []
    for s in seeds:
        cost_s = seed_preds[s][0] * seed_preds[s][1]
        sim_s = market.simulate_market(
            cost_glm,
            cost_s,
            exp,
            act_cap,
            act_uncap,
            groups,
            n_boot=0,
            seed=s,
            label_b=f"lgbm_seed_{s}",
        )
        seed_results.append(
            {
                "seed": int(s),
                "primary_beta5_lr_a_minus_lr_b": sim_s["regimes"]["beta_5"]["capped"][
                    "lr_a_minus_lr_b"
                ],
                "primary_beta5_uncapped_lr_diff": sim_s["regimes"]["beta_5"][
                    "uncapped_same_prices"
                ]["lr_a_minus_lr_b"],
                "beta5_share_b_exposure": sim_s["regimes"]["beta_5"]["capped"]["insurer_b"][
                    "exposure_share"
                ],
                "scale_b": sim_s["scale_b"],
            }
        )
    seed_b5_vals = [r["primary_beta5_lr_a_minus_lr_b"] for r in seed_results]

    print("Stage 3/5: Running controls (identical, A/A, 5-seed noise placebo)...", flush=True)
    identical_res = market.simulate_market(
        cost_glm,
        cost_glm,
        exp,
        act_cap,
        act_uncap,
        groups,
        n_boot=n_boot,
        seed=seeds[0],
        label_a="glm",
        label_b="glm",
    )
    aa_results: list[dict[str, Any]] = []
    for s in seeds[1:]:
        cost_s = seed_preds[s][0] * seed_preds[s][1]
        aa_results.append(
            market.simulate_market(
                cost_lgbm,
                cost_s,
                exp,
                act_cap,
                act_uncap,
                groups,
                n_boot=n_boot,
                seed=seeds[0],
                label_a=f"lgbm_seed_{seeds[0]}",
                label_b=f"lgbm_seed_{s}",
            )
        )

    cost_lgbm_scaled, _ = market.scale_b_to_match_a(cost_glm, cost_lgbm, exp)
    placebo_runs: list[dict[str, Any]] = []
    for p_seed in seeds:
        plc_cost, sigma, plc_scale = market.build_noise_placebo_cost(
            cost_glm, cost_lgbm_scaled, exp, seed=p_seed
        )
        plc_res = market.simulate_market(
            cost_glm,
            plc_cost,
            exp,
            act_cap,
            act_uncap,
            groups,
            n_boot=n_boot,
            seed=p_seed,
            label_a="glm",
            label_b=f"glm_noise_placebo_seed_{p_seed}",
        )
        plc_res["sigma_log_ratio"] = sigma
        plc_res["placebo_seed"] = int(p_seed)
        plc_res["placebo_rescale"] = plc_scale
        placebo_runs.append(plc_res)

    placebo_summary, control_gates = evaluate_phase4_controls(
        identical_res, aa_results, placebo_runs
    )

    print("Stage 4/5: Running sensitivity market (drop IDpol <= 25000)...", flush=True)
    sens_exp = oof_sens["exposure_capped"].to_numpy(dtype=np.float64)
    sens_cost_glm = oof_sens["pred_freq_glm"].to_numpy(dtype=np.float64) * oof_sens[
        "pred_sev_capped_glm"
    ].to_numpy(dtype=np.float64)
    sens_cost_lgbm = oof_sens["pred_freq_lgbm"].to_numpy(dtype=np.float64) * oof_sens[
        "pred_sev_capped_lgbm"
    ].to_numpy(dtype=np.float64)
    sens_market = market.simulate_market(
        sens_cost_glm,
        sens_cost_lgbm,
        sens_exp,
        oof_sens["actual_capped_loss"].to_numpy(dtype=np.float64),
        oof_sens["actual_uncapped_loss"].to_numpy(dtype=np.float64),
        oof_sens["group_id"],
        n_boot=n_boot,
        seed=seeds[0],
    )

    print("Stage 5/5: Rendering simulated market charts and writing JSON...", flush=True)
    chart_files = render_phase4_charts(
        primary_market, placebo_summary, seed_results, reports_dir / CHARTS_SUBDIR
    )

    primary_b5 = primary_market["regimes"]["beta_5"]["capped"]
    all_gates = [
        {
            "check": "Primary metric reported (LR_A - LR_B @ beta=5, capped)",
            "expected": "reported with 95% cluster CI (zero inside CI is valid)",
            "actual": (
                f"{primary_b5['lr_a_minus_lr_b']:+.6f} "
                f"[{primary_b5['lr_a_minus_lr_b_ci']['ci_low']:+.6f}, "
                f"{primary_b5['lr_a_minus_lr_b_ci']['ci_high']:+.6f}]"
            ),
            "passed": True,
        },
        *control_gates,
        {
            "check": "Simulated demand label present on all charts (2 PNGs)",
            "expected": 2,
            "actual": len(chart_files),
            "passed": len(chart_files) == 2,
        },
    ]

    report: dict[str, Any] = {
        "phase": 4,
        "demand_label": "simulated",
        "demand_disclaimer": (
            "Claims data is real freMTPL2; customer price behaviour is invented and simulated."
        ),
        "provenance": {
            "git_sha": audit.get_git_sha(),
            "primary_seed": int(seeds[0]),
            "noise_seeds": [int(s) for s in seeds],
            "n_boot": int(n_boot),
            "oof_phase2_content_hash": data_load.dataframe_content_hash(
                oof_p2[
                    [config.IDPOL_COL, "pred_freq_glm", "pred_freq_lgbm", "pred_sev_capped_lgbm"]
                ],
                sort_cols=[config.IDPOL_COL],
            ),
        },
        "primary_metric_definition": {
            "metric": "loss_ratio_A - loss_ratio_B",
            "regime": "beta_5",
            "claims_basis": "capped",
            "margin": market.MARGIN,
            "positive_favors": "Insurer B (LightGBM)",
        },
        "primary_market_glm_vs_lgbm": primary_market,
        "secondary_markets": {
            "glm_vs_lgbm_freq_glm_sev": secondary_hybrid,
            "glm_int_vs_lgbm": secondary_glm_int,
            "glm_loaded_vs_lgbm_loaded": secondary_loaded_prices,
            "sensitivity_drop_low_id_block": sens_market,
        },
        "model_training_noise_5_seeds": {
            "seeds": [int(s) for s in seeds],
            "max_abs_freq_pred_diff_vs_seed42": max_freq_seed_diff,
            "max_abs_sev_pred_diff_vs_seed42": max_sev_seed_diff,
            "per_seed": seed_results,
            "beta5_capped_lr_diff_summary": {
                "min": float(min(seed_b5_vals)),
                "max": float(max(seed_b5_vals)),
                "mean": float(np.mean(seed_b5_vals)),
                "std": float(np.std(seed_b5_vals)),
            },
        },
        "controls": {
            "identical_glm_vs_glm": identical_res,
            "aa_lgbm_seed_pairs": aa_results,
            "noise_placebo_summary": placebo_summary,
            "noise_placebo_runs": placebo_runs,
        },
        "chart_files": chart_files,
        "gates": all_gates,
    }
    audit.write_audit_json(report, reports_dir / PHASE4_REPORT_JSON)
    return report


def main() -> None:
    report = run_phase4()
    b5 = report["primary_market_glm_vs_lgbm"]["regimes"]["beta_5"]["capped"]
    b5_u = report["primary_market_glm_vs_lgbm"]["regimes"]["beta_5"]["uncapped_same_prices"]
    print("\n=== PRIMARY METRIC (SIMULATED DEMAND, BETA=5) ===")
    print(
        f"Capped   LR_A - LR_B = {b5['lr_a_minus_lr_b']:+.6f} "
        f"[{b5['lr_a_minus_lr_b_ci']['ci_low']:+.6f}, {b5['lr_a_minus_lr_b_ci']['ci_high']:+.6f}]"
    )
    u_lo = b5_u["lr_a_minus_lr_b_ci"]["ci_low"]
    u_hi = b5_u["lr_a_minus_lr_b_ci"]["ci_high"]
    print(f"Uncapped LR_A - LR_B = {b5_u['lr_a_minus_lr_b']:+.6f} [{u_lo:+.6f}, {u_hi:+.6f}]")
    print("\n| Check | Expected | Actual | Status |")
    print("| --- | --- | --- | --- |")
    for g in report["gates"]:
        status = "PASS" if g["passed"] else "FAIL"
        print(f"| {g['check']} | {g['expected']} | {g['actual']} | {status} |")


if __name__ == "__main__":
    main()
