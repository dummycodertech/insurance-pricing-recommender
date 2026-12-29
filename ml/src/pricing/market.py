"""Simulated two-insurer price market (customer price behaviour is simulated, not observed)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from pricing import config, metrics

MARGIN: float = 0.10
BETAS: tuple[int, ...] = (2, 5, 10, 20)
REGIMES: tuple[str, ...] = ("beta_2", "beta_5", "beta_10", "beta_20", "cheapest_wins")
PRIMARY_REGIME: str = "beta_5"


# >>> Pricing and simulated choice probabilities
def scale_b_to_match_a(
    cost_a: np.ndarray,
    cost_b: np.ndarray,
    exposure: np.ndarray,
) -> tuple[np.ndarray, float]:
    """Scale Insurer B's annual expected cost so total expected cost equals Insurer A's."""
    ca = np.asarray(cost_a, dtype=np.float64)
    cb = np.asarray(cost_b, dtype=np.float64)
    exp = np.asarray(exposure, dtype=np.float64)
    if (
        (ca <= 0.0).any()
        or (cb <= 0.0).any()
        or not np.isfinite(ca).all()
        or not np.isfinite(cb).all()
    ):
        raise ValueError("Expected annual costs must be finite and strictly positive")
    total_a = float(np.dot(exp, ca))
    total_b = float(np.dot(exp, cb))
    if total_a <= 0.0 or total_b <= 0.0:
        raise ValueError("Total expected cost must be strictly positive")
    scale = total_a / total_b
    cb_scaled = cb * scale
    if not np.isclose(float(np.dot(exp, cb_scaled)), total_a, rtol=1e-12):
        raise AssertionError("Revenue-neutral scaling failed reconciliation check")
    return cb_scaled, float(scale)


def simulated_choice_prob_b(
    price_a: np.ndarray,
    price_b: np.ndarray,
    regime: str,
) -> np.ndarray:
    """Compute simulated expected P(choose B) without random draws.

    Uses log-odds form 1 / (1 + exp(beta * log(price_B / price_A))) to avoid overflow at high beta.
    """
    pa = np.asarray(price_a, dtype=np.float64)
    pb = np.asarray(price_b, dtype=np.float64)
    if (pa <= 0.0).any() or (pb <= 0.0).any():
        raise ValueError("Prices must be strictly positive")

    if regime == "cheapest_wins":
        prob = np.where(pb < pa, 1.0, np.where(pb > pa, 0.0, 0.5))
        return prob.astype(np.float64)

    if not regime.startswith("beta_"):
        raise ValueError(f"Unsupported simulated choice regime: {regime}")
    beta = float(regime.split("_", 1)[1])
    log_ratio = np.log(pb) - np.log(pa)
    exponent = np.clip(beta * log_ratio, -500.0, 500.0)
    return 1.0 / (1.0 + np.exp(exponent))


# >>> Noise placebo generator
def build_noise_placebo_cost(
    cost_a: np.ndarray,
    cost_b_scaled: np.ndarray,
    exposure: np.ndarray,
    *,
    seed: int = config.SEED,
) -> tuple[np.ndarray, float, float]:
    """Multiply GLM cost by lognormal noise matching log-ratio std, then rescale to match A."""
    log_ratio = np.log(cost_b_scaled) - np.log(cost_a)
    sigma = float(np.std(log_ratio))
    rng = np.random.default_rng(seed)
    noise = np.exp(rng.normal(loc=0.0, scale=sigma, size=len(cost_a)))
    noisy_cost = cost_a * noise
    placebo_scaled, placebo_scale = scale_b_to_match_a(cost_a, noisy_cost, exposure)
    return placebo_scaled, sigma, placebo_scale


# >>> Per-insurer market summary and paired cluster-bootstrap CIs
def _insurer_metrics(
    p_win: np.ndarray,
    exposure: np.ndarray,
    premium: np.ndarray,
    expected_claims_cost: np.ndarray,
    actual_loss: np.ndarray,
) -> dict[str, float]:
    n_policies = float(len(p_win))
    exp_total = float(exposure.sum())
    won_exp = float(np.dot(p_win, exposure))
    written_prem = float(np.dot(p_win, premium))
    exp_claims = float(np.dot(p_win, expected_claims_cost))
    claims_paid = float(np.dot(p_win, actual_loss))
    loss_ratio = claims_paid / written_prem if written_prem > 0.0 else float("nan")
    ae = claims_paid / exp_claims if exp_claims > 0.0 else float("nan")
    return {
        "policy_share": float(p_win.sum() / n_policies),
        "exposure_share": float(won_exp / exp_total),
        "written_exposure": won_exp,
        "written_premium": written_prem,
        "expected_claims": exp_claims,
        "claims": claims_paid,
        "loss_ratio": loss_ratio,
        "underwriting_profit": float(written_prem - claims_paid),
        "actual_over_expected": ae,
    }


def simulate_market(
    cost_a: np.ndarray,
    cost_b: np.ndarray,
    exposure: np.ndarray,
    actual_capped_loss: np.ndarray,
    actual_uncapped_loss: np.ndarray,
    group_ids: pd.Series | np.ndarray,
    *,
    margin: float = MARGIN,
    regimes: tuple[str, ...] = REGIMES,
    n_boot: int = 1000,
    seed: int = config.SEED,
    label_a: str = "glm",
    label_b: str = "lgbm",
) -> dict[str, Any]:
    """Run simulated two-insurer competition across regimes with shared cluster-bootstrap CIs."""
    exp = np.asarray(exposure, dtype=np.float64)
    ca = np.asarray(cost_a, dtype=np.float64)
    cb_raw = np.asarray(cost_b, dtype=np.float64)
    cb, scale_b = scale_b_to_match_a(ca, cb_raw, exp)

    exp_claims_a = exp * ca
    exp_claims_b = exp * cb
    prem_a = exp_claims_a * (1.0 + margin)
    prem_b = exp_claims_b * (1.0 + margin)

    loss_cap = np.asarray(actual_capped_loss, dtype=np.float64)
    loss_uncap = np.asarray(actual_uncapped_loss, dtype=np.float64)
    codes, n_clusters = metrics._encode_clusters(group_ids)

    log_ratio = np.log(cb) - np.log(ca)
    results_by_regime: dict[str, dict[str, Any]] = {}
    cluster_aggs: dict[str, dict[str, np.ndarray]] = {}

    for regime in regimes:
        p_b = simulated_choice_prob_b(prem_a, prem_b, regime)
        p_a = 1.0 - p_b

        a_cap = _insurer_metrics(p_a, exp, prem_a, exp_claims_a, loss_cap)
        b_cap = _insurer_metrics(p_b, exp, prem_b, exp_claims_b, loss_cap)
        a_uncap = _insurer_metrics(p_a, exp, prem_a, exp_claims_a, loss_uncap)
        b_uncap = _insurer_metrics(p_b, exp, prem_b, exp_claims_b, loss_uncap)

        # Verify total accounting conservation (no customer lost or double-counted).
        if not np.isclose(a_cap["policy_share"] + b_cap["policy_share"], 1.0, atol=1e-12):
            raise AssertionError("Policy shares do not sum to 1.0")
        if not np.isclose(
            a_cap["claims"] + b_cap["claims"], float(loss_cap.sum()), rtol=1e-12, atol=1e-6
        ):
            raise AssertionError("Capped claims do not conserve total actual loss")

        results_by_regime[regime] = {
            "simulated_demand": True,
            "capped": {
                "insurer_a": a_cap,
                "insurer_b": b_cap,
                "lr_a_minus_lr_b": float(a_cap["loss_ratio"] - b_cap["loss_ratio"]),
                "profit_b_minus_profit_a": float(
                    b_cap["underwriting_profit"] - a_cap["underwriting_profit"]
                ),
            },
            "uncapped_same_prices": {
                "insurer_a": a_uncap,
                "insurer_b": b_uncap,
                "lr_a_minus_lr_b": float(a_uncap["loss_ratio"] - b_uncap["loss_ratio"]),
                "profit_b_minus_profit_a": float(
                    b_uncap["underwriting_profit"] - a_uncap["underwriting_profit"]
                ),
            },
        }

        if n_boot > 0:
            cluster_aggs[regime] = {
                "prem_a": np.bincount(codes, weights=p_a * prem_a, minlength=n_clusters),
                "prem_b": np.bincount(codes, weights=p_b * prem_b, minlength=n_clusters),
                "clm_a_cap": np.bincount(codes, weights=p_a * loss_cap, minlength=n_clusters),
                "clm_b_cap": np.bincount(codes, weights=p_b * loss_cap, minlength=n_clusters),
                "clm_a_uncap": np.bincount(codes, weights=p_a * loss_uncap, minlength=n_clusters),
                "clm_b_uncap": np.bincount(codes, weights=p_b * loss_uncap, minlength=n_clusters),
            }

    if n_boot > 0:
        rng = np.random.default_rng(seed)
        boot_cap: dict[str, np.ndarray] = {r: np.empty(n_boot, dtype=np.float64) for r in regimes}
        boot_uncap: dict[str, np.ndarray] = {r: np.empty(n_boot, dtype=np.float64) for r in regimes}

        for b_idx in range(n_boot):
            draw = rng.integers(0, n_clusters, size=n_clusters)
            mult = np.bincount(draw, minlength=n_clusters).astype(np.float64)
            for regime in regimes:
                agg = cluster_aggs[regime]
                pa_s = float(np.dot(mult, agg["prem_a"]))
                pb_s = float(np.dot(mult, agg["prem_b"]))
                boot_cap[regime][b_idx] = (
                    float(np.dot(mult, agg["clm_a_cap"])) / pa_s
                    - float(np.dot(mult, agg["clm_b_cap"])) / pb_s
                )
                boot_uncap[regime][b_idx] = (
                    float(np.dot(mult, agg["clm_a_uncap"])) / pa_s
                    - float(np.dot(mult, agg["clm_b_uncap"])) / pb_s
                )

        for regime in regimes:
            lo_c, hi_c = np.quantile(boot_cap[regime], [0.025, 0.975])
            lo_u, hi_u = np.quantile(boot_uncap[regime], [0.025, 0.975])
            results_by_regime[regime]["capped"]["lr_a_minus_lr_b_ci"] = {
                "ci_low": float(lo_c),
                "ci_high": float(hi_c),
            }
            results_by_regime[regime]["uncapped_same_prices"]["lr_a_minus_lr_b_ci"] = {
                "ci_low": float(lo_u),
                "ci_high": float(hi_u),
            }

    return {
        "demand_label": "simulated",
        "insurer_a": label_a,
        "insurer_b": label_b,
        "margin": float(margin),
        "scale_b": float(scale_b),
        "total_expected_cost_a": float(exp_claims_a.sum()),
        "total_expected_cost_b_raw": float(np.dot(exp, cb_raw)),
        "total_expected_cost_b_scaled": float(exp_claims_b.sum()),
        "log_price_ratio_std": float(np.std(log_ratio)),
        "log_price_ratio_p05_p95": [
            float(np.quantile(log_ratio, 0.05)),
            float(np.quantile(log_ratio, 0.95)),
        ],
        "n_policies": int(len(exp)),
        "n_clusters": int(n_clusters),
        "n_boot": int(n_boot),
        "regimes": results_by_regime,
    }
