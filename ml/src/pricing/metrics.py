"""Out-of-fold actuarial metrics, paired cluster bootstrap CIs, and calibration tables."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

EPS: float = 1e-12


# >>> Core weighted deviance and Gini metrics
def poisson_deviance(y_true: np.ndarray, y_pred: np.ndarray, weight: np.ndarray) -> float:
    """Weighted mean Poisson deviance: 2 * sum(w * (y * log(y/mu) - (y - mu))) / sum(w)."""
    y = np.asarray(y_true, dtype=np.float64)
    mu = np.asarray(y_pred, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)
    if (y < 0.0).any():
        raise ValueError("y_true must be non-negative for Poisson deviance")
    if (mu <= 0.0).any() or not np.isfinite(mu).all():
        raise ValueError("y_pred must be strictly positive and finite for Poisson deviance")
    if (w < 0.0).any() or float(w.sum()) <= 0.0:
        raise ValueError("weight must be non-negative with positive sum")

    per_row = _poisson_deviance_per_row(y, mu)
    return float(np.dot(w, per_row) / w.sum())


def _poisson_deviance_per_row(y: np.ndarray, mu: np.ndarray) -> np.ndarray:
    term = np.zeros_like(y, dtype=np.float64)
    pos = y > 0.0
    term[pos] = y[pos] * np.log(y[pos] / mu[pos])
    return 2.0 * (term - (y - mu))


def gamma_deviance(y_true: np.ndarray, y_pred: np.ndarray, weight: np.ndarray) -> float:
    """Weighted mean Gamma deviance: 2 * sum(w * ((y - mu)/mu - log(y/mu))) / sum(w)."""
    y = np.asarray(y_true, dtype=np.float64)
    mu = np.asarray(y_pred, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)
    if (y <= 0.0).any() or not np.isfinite(y).all():
        raise ValueError("y_true must be strictly positive and finite for Gamma deviance")
    if (mu <= 0.0).any() or not np.isfinite(mu).all():
        raise ValueError("y_pred must be strictly positive and finite for Gamma deviance")
    if (w < 0.0).any() or float(w.sum()) <= 0.0:
        raise ValueError("weight must be non-negative with positive sum")

    per_row = _gamma_deviance_per_row(y, mu)
    return float(np.dot(w, per_row) / w.sum())


def _gamma_deviance_per_row(y: np.ndarray, mu: np.ndarray) -> np.ndarray:
    return 2.0 * ((y - mu) / mu - np.log(y / mu))


def _lorenz_gini_from_tie_buckets(
    cum_w: np.ndarray,
    cum_yw: np.ndarray,
) -> float:
    total_w = float(cum_w[-1])
    total_yw = float(cum_yw[-1])
    if total_w <= 0.0 or total_yw <= 0.0:
        return 0.0
    x = np.concatenate(([0.0], cum_w / total_w))
    y = np.concatenate(([0.0], cum_yw / total_yw))
    # Trapezoidal area under Lorenz curve (x = cum. exposure share, y = cum. loss share).
    area = float(np.sum((x[1:] - x[:-1]) * (y[1:] + y[:-1]) * 0.5))
    return float(1.0 - 2.0 * area)


def _prepare_gini_order(
    y_true: np.ndarray,
    y_pred: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, int]:
    """Return `(sort_idx, tie_bucket_idx_in_sorted_order, n_buckets)` sorted ascending by y_pred."""
    order = np.argsort(y_pred, kind="mergesort")
    pred_sorted = y_pred[order]
    n_rows = len(pred_sorted)
    if n_rows == 0:
        return order, np.empty(0, dtype=np.int64), 0
    new_bucket = np.empty(n_rows, dtype=np.bool_)
    new_bucket[0] = False
    new_bucket[1:] = pred_sorted[1:] != pred_sorted[:-1]
    bucket_idx = np.cumsum(new_bucket, dtype=np.int64)
    return order, bucket_idx, int(bucket_idx[-1]) + 1


def weighted_gini(y_true: np.ndarray, y_pred: np.ndarray, weight: np.ndarray) -> float:
    """Exposure-weighted Lorenz Gini coefficient with exact tie averaging.

    Higher is better: 0 for constant predictions, positive when higher predictions capture
    disproportionately higher losses, negative when inversely ordered.
    """
    y = np.asarray(y_true, dtype=np.float64)
    pred = np.asarray(y_pred, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)
    if len(y) == 0 or float(w.sum()) <= 0.0:
        return 0.0

    order, bucket_idx, n_buckets = _prepare_gini_order(y, pred)
    w_sorted = w[order]
    yw_sorted = (y * w)[order]
    bucket_w = np.bincount(bucket_idx, weights=w_sorted, minlength=n_buckets)
    bucket_yw = np.bincount(bucket_idx, weights=yw_sorted, minlength=n_buckets)
    return _lorenz_gini_from_tie_buckets(np.cumsum(bucket_w), np.cumsum(bucket_yw))


def totals_ratio(pred_total: float, actual_total: float) -> float:
    """Return predicted / actual ratio, raising if actual_total <= 0."""
    if actual_total <= 0.0:
        raise ValueError(f"actual_total must be positive, got {actual_total}")
    return float(pred_total / actual_total)


# >>> Paired cluster bootstrap CIs (cluster = group_id)
def _encode_clusters(group_ids: pd.Series | np.ndarray) -> tuple[np.ndarray, int]:
    codes, uniques = pd.factorize(group_ids, sort=True)
    if (codes < 0).any():
        raise ValueError("Null group_id values are not allowed in cluster bootstrap")
    return codes.astype(np.int64), int(len(uniques))


def paired_cluster_bootstrap_deviance_diff(
    y_true: np.ndarray,
    pred_a: np.ndarray,
    pred_b: np.ndarray,
    weight: np.ndarray,
    group_ids: pd.Series | np.ndarray,
    *,
    family: str,
    n_boot: int = 1000,
    seed: int = 42,
) -> dict[str, float]:
    """Paired cluster-bootstrap 95% CI for `deviance(b) - deviance(a)` (negative favors b)."""
    y = np.asarray(y_true, dtype=np.float64)
    mu_a = np.asarray(pred_a, dtype=np.float64)
    mu_b = np.asarray(pred_b, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)

    if family == "poisson":
        dev_a = _poisson_deviance_per_row(y, mu_a)
        dev_b = _poisson_deviance_per_row(y, mu_b)
    elif family == "gamma":
        dev_a = _gamma_deviance_per_row(y, mu_a)
        dev_b = _gamma_deviance_per_row(y, mu_b)
    else:
        raise ValueError(f"Unsupported deviance family: {family}")

    codes, n_clusters = _encode_clusters(group_ids)
    w_by_c = np.bincount(codes, weights=w, minlength=n_clusters)
    diff_w_by_c = np.bincount(codes, weights=w * (dev_b - dev_a), minlength=n_clusters)

    point_diff = float(diff_w_by_c.sum() / w_by_c.sum())
    rng = np.random.default_rng(seed)
    boot_diffs = np.empty(n_boot, dtype=np.float64)
    for b in range(n_boot):
        draw = rng.integers(0, n_clusters, size=n_clusters)
        mult = np.bincount(draw, minlength=n_clusters).astype(np.float64)
        boot_diffs[b] = float(np.dot(mult, diff_w_by_c) / np.dot(mult, w_by_c))

    lo, hi = np.quantile(boot_diffs, [0.025, 0.975])
    return {
        "diff_b_minus_a": point_diff,
        "ci_low": float(lo),
        "ci_high": float(hi),
        "n_clusters": n_clusters,
        "n_boot": int(n_boot),
    }


def paired_cluster_bootstrap_gini_diff(
    y_true: np.ndarray,
    pred_a: np.ndarray,
    pred_b: np.ndarray,
    weight: np.ndarray,
    group_ids: pd.Series | np.ndarray,
    *,
    n_boot: int = 1000,
    seed: int = 42,
) -> dict[str, float]:
    """Paired cluster-bootstrap 95% CI for `gini(b) - gini(a)` (positive favors b)."""
    y = np.asarray(y_true, dtype=np.float64)
    pa = np.asarray(pred_a, dtype=np.float64)
    pb = np.asarray(pred_b, dtype=np.float64)
    w = np.asarray(weight, dtype=np.float64)

    codes, n_clusters = _encode_clusters(group_ids)
    point_a = weighted_gini(y, pa, w)
    point_b = weighted_gini(y, pb, w)

    ord_a, bkt_a, nb_a = _prepare_gini_order(y, pa)
    ord_b, bkt_b, nb_b = _prepare_gini_order(y, pb)
    codes_a = codes[ord_a]
    codes_b = codes[ord_b]
    wa = w[ord_a]
    wb = w[ord_b]
    ywa = (y * w)[ord_a]
    ywb = (y * w)[ord_b]

    rng = np.random.default_rng(seed)
    boot_diffs = np.empty(n_boot, dtype=np.float64)
    for idx in range(n_boot):
        draw = rng.integers(0, n_clusters, size=n_clusters)
        mult = np.bincount(draw, minlength=n_clusters).astype(np.float64)

        ma = mult[codes_a]
        cum_wa = np.cumsum(np.bincount(bkt_a, weights=wa * ma, minlength=nb_a))
        cum_ywa = np.cumsum(np.bincount(bkt_a, weights=ywa * ma, minlength=nb_a))
        ga = _lorenz_gini_from_tie_buckets(cum_wa, cum_ywa)

        mb = mult[codes_b]
        cum_wb = np.cumsum(np.bincount(bkt_b, weights=wb * mb, minlength=nb_b))
        cum_ywb = np.cumsum(np.bincount(bkt_b, weights=ywb * mb, minlength=nb_b))
        gb = _lorenz_gini_from_tie_buckets(cum_wb, cum_ywb)

        boot_diffs[idx] = gb - ga

    lo, hi = np.quantile(boot_diffs, [0.025, 0.975])
    return {
        "diff_b_minus_a": float(point_b - point_a),
        "ci_low": float(lo),
        "ci_high": float(hi),
        "n_clusters": n_clusters,
        "n_boot": int(n_boot),
    }


# >>> Calibration breakdowns
def _exposure_band(exp: np.ndarray) -> list[str]:
    labels: list[str] = []
    for val in exp.tolist():
        if val <= 0.25:
            labels.append("(0, 0.25]")
        elif val <= 0.50:
            labels.append("(0.25, 0.50]")
        elif val <= 0.75:
            labels.append("(0.50, 0.75]")
        elif val < 1.0:
            labels.append("(0.75, 1.00)")
        else:
            labels.append("== 1.00")
    return labels


def _driv_age_band(age: np.ndarray) -> list[str]:
    labels: list[str] = []
    for val in age.tolist():
        if val <= 20:
            labels.append("18-20")
        elif val <= 25:
            labels.append("21-25")
        elif val <= 30:
            labels.append("26-30")
        elif val <= 40:
            labels.append("31-40")
        elif val <= 50:
            labels.append("41-50")
        elif val <= 60:
            labels.append("51-60")
        elif val <= 70:
            labels.append("61-70")
        else:
            labels.append("71+")
    return labels


def _summarize_calibration_dimension(
    work: pd.DataFrame,
    band_col: str,
    band_order: list[str],
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for band in band_order:
        sub = work.loc[work[band_col] == band]
        if len(sub) == 0:
            continue
        act_freq = float(sub["claim_count_freq_target"].sum())
        pred_freq = float(sub["pred_claim_count"].sum())
        act_cap = float(sub["actual_capped_loss"].sum())
        pred_cap_given = float(sub["pred_capped_loss_given_claims"].sum())
        act_uncap = float(sub["actual_uncapped_loss"].sum())
        pred_pp_cap = float(sub["pred_pp_capped_loss"].sum())
        rows.append(
            {
                "band": band,
                "n_policies": int(len(sub)),
                "exposure_sum": round(float(sub["exposure_capped"].sum()), 4),
                "actual_claim_count_freq_target": act_freq,
                "pred_claim_count": round(pred_freq, 4),
                "freq_p_over_a": round(pred_freq / act_freq, 6) if act_freq > 0 else None,
                "actual_claim_count_uncapped": int(sub["claim_count"].sum()),
                "actual_capped_loss": round(act_cap, 2),
                "pred_capped_loss_given_claims": round(pred_cap_given, 2),
                "sev_capped_p_over_a": (
                    round(pred_cap_given / act_cap, 6) if act_cap > 0 else None
                ),
                "actual_uncapped_loss": round(act_uncap, 2),
                "pred_pure_premium_capped_loss": round(pred_pp_cap, 2),
                "pp_capped_p_over_a": round(pred_pp_cap / act_cap, 6) if act_cap > 0 else None,
            }
        )
    return rows


def calibration_breakdowns(
    policies: pd.DataFrame,
    pred_freq: np.ndarray,
    pred_capped_sev: np.ndarray,
    actual_capped_loss: np.ndarray,
    actual_uncapped_loss: np.ndarray,
) -> dict[str, list[dict[str, Any]]]:
    """Compute predicted/actual calibration tables by exposure band, DrivAge, and Area."""
    exp = policies["exposure_capped"].to_numpy(dtype=np.float64)
    cnt = policies["claim_count"].to_numpy(dtype=np.float64)
    work = pd.DataFrame(
        {
            "exposure_capped": exp,
            "claim_count": cnt,
            "claim_count_freq_target": policies["claim_count_freq_target"].to_numpy(
                dtype=np.float64
            ),
            "pred_claim_count": exp * pred_freq,
            "actual_capped_loss": actual_capped_loss,
            "actual_uncapped_loss": actual_uncapped_loss,
            "pred_capped_loss_given_claims": cnt * pred_capped_sev,
            "pred_pp_capped_loss": exp * pred_freq * pred_capped_sev,
            "exposure_band": _exposure_band(exp),
            "driv_age_band": _driv_age_band(policies["DrivAge"].to_numpy(dtype=np.float64)),
            "area": policies["Area"].astype(str).to_numpy(),
        }
    )
    areas = sorted(work["area"].unique().tolist())
    return {
        "exposure_band": _summarize_calibration_dimension(
            work,
            "exposure_band",
            ["(0, 0.25]", "(0.25, 0.50]", "(0.50, 0.75]", "(0.75, 1.00)", "== 1.00"],
        ),
        "driv_age": _summarize_calibration_dimension(
            work,
            "driv_age_band",
            ["18-20", "21-25", "26-30", "31-40", "41-50", "51-60", "61-70", "71+"],
        ),
        "area": _summarize_calibration_dimension(work, "area", areas),
    }
