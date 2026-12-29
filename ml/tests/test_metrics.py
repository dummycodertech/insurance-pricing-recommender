"""Unit tests for weighted deviance, tie-averaged Gini, cluster bootstrap, and calibration."""

import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import mean_gamma_deviance, mean_poisson_deviance

from pricing import metrics


# >>> Deviance parity against scikit-learn
def test_poisson_and_gamma_deviance_match_sklearn() -> None:
    y_p = np.array([0.0, 1.0, 2.0, 0.0, 4.0])
    mu_p = np.array([0.2, 0.8, 1.5, 0.1, 3.0])
    w = np.array([0.5, 1.0, 0.75, 0.25, 1.0])
    assert np.isclose(
        metrics.poisson_deviance(y_p, mu_p, w),
        mean_poisson_deviance(y_p, mu_p, sample_weight=w),
        rtol=1e-12,
    )

    y_g = np.array([100.0, 500.0, 1200.0, 80.0])
    mu_g = np.array([120.0, 450.0, 1000.0, 200.0])
    wg = np.array([1.0, 2.0, 1.0, 3.0])
    assert np.isclose(
        metrics.gamma_deviance(y_g, mu_g, wg),
        mean_gamma_deviance(y_g, mu_g, sample_weight=wg),
        rtol=1e-12,
    )


def test_deviance_rejects_invalid_inputs() -> None:
    with pytest.raises(ValueError, match="positive"):
        metrics.poisson_deviance(np.array([1.0]), np.array([0.0]), np.array([1.0]))
    with pytest.raises(ValueError, match="positive"):
        metrics.gamma_deviance(np.array([0.0]), np.array([1.0]), np.array([1.0]))


# >>> Weighted Gini tests
def test_weighted_gini_ordering_and_tie_invariance() -> None:
    y = np.array([0.0, 0.0, 1.0, 2.0, 5.0])
    w = np.array([1.0, 1.0, 1.0, 1.0, 1.0])
    assert metrics.weighted_gini(y, y, w) > 0.5
    assert metrics.weighted_gini(y, -y, w) < -0.5
    assert np.isclose(metrics.weighted_gini(y, np.ones_like(y), w), 0.0)

    # Permuting rows with tied predictions must leave Gini unchanged.
    pred = np.array([0.2, 0.2, 0.5, 0.5, 0.9])
    g1 = metrics.weighted_gini(y, pred, w)
    perm = np.array([1, 0, 3, 2, 4])
    g2 = metrics.weighted_gini(y[perm], pred[perm], w[perm])
    assert np.isclose(g1, g2, atol=1e-14)


# >>> Paired cluster bootstrap tests
def test_cluster_bootstrap_deviance_and_gini_diffs() -> None:
    rng = np.random.default_rng(0)
    n_groups = 120
    groups = np.repeat([f"g{i:03d}" for i in range(n_groups)], 2)
    y = rng.poisson(0.2, size=len(groups)).astype(np.float64)
    w = np.ones(len(groups), dtype=np.float64)
    # pred_b matches y better than constant pred_a.
    pred_a = np.full(len(groups), max(y.mean(), 0.05))
    pred_b = np.where(y > 0, y + 0.05, 0.05)

    same = metrics.paired_cluster_bootstrap_deviance_diff(
        y, pred_a, pred_a, w, groups, family="poisson", n_boot=200, seed=42
    )
    assert same["diff_b_minus_a"] == 0.0
    assert same["ci_low"] == 0.0
    assert same["ci_high"] == 0.0
    assert same["n_clusters"] == n_groups

    better_dev = metrics.paired_cluster_bootstrap_deviance_diff(
        y, pred_a, pred_b, w, groups, family="poisson", n_boot=200, seed=42
    )
    assert better_dev["diff_b_minus_a"] < 0.0
    assert better_dev["ci_high"] < 0.0

    better_gini = metrics.paired_cluster_bootstrap_gini_diff(
        y, pred_a, pred_b, w, groups, n_boot=200, seed=42
    )
    assert better_gini["diff_b_minus_a"] > 0.0
    assert better_gini["ci_low"] > 0.0


# >>> Calibration breakdown test
def test_calibration_breakdowns_group_totals_match() -> None:
    policies = pd.DataFrame(
        {
            "exposure_capped": [0.2, 0.4, 0.6, 0.9, 1.0],
            "claim_count": [1, 0, 2, 0, 1],
            "claim_count_freq_target": [1, 0, 2, 0, 1],
            "DrivAge": [19, 24, 35, 55, 75],
            "Area": ["A", "B", "A", "C", "C"],
        }
    )
    pred_freq = np.array([0.5, 0.5, 0.5, 0.5, 0.5])
    pred_sev = np.array([100.0, 100.0, 200.0, 100.0, 150.0])
    act_cap = np.array([120.0, 0.0, 380.0, 0.0, 160.0])
    act_uncap = np.array([120.0, 0.0, 500.0, 0.0, 160.0])

    cal = metrics.calibration_breakdowns(policies, pred_freq, pred_sev, act_cap, act_uncap)
    assert len(cal["exposure_band"]) == 5
    assert sum(row["n_policies"] for row in cal["driv_age"]) == 5
    assert [row["band"] for row in cal["area"]] == ["A", "B", "C"]
    assert np.isclose(
        sum(row["actual_capped_loss"] for row in cal["area"]),
        float(act_cap.sum()),
    )
