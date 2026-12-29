"""Unit tests for the simulated two-insurer market engine and controls."""

import numpy as np

from pricing import market


# >>> Scaling and choice probability tests
def test_scale_b_to_match_a_and_choice_probabilities() -> None:
    exp = np.array([0.5, 1.0, 0.25, 0.75])
    ca = np.array([100.0, 200.0, 120.0, 80.0])
    cb = ca * 2.5
    cb_scaled, scale = market.scale_b_to_match_a(ca, cb, exp)
    assert np.isclose(scale, 0.4)
    assert np.isclose(np.dot(exp, cb_scaled), np.dot(exp, ca), rtol=1e-12)

    pa = np.array([100.0, 100.0, 100.0])
    pb = np.array([100.0, 1e-6, 1e6])
    # Must not overflow even at beta=20 on extreme price ratios.
    probs_20 = market.simulated_choice_prob_b(pa, pb, "beta_20")
    assert np.isclose(probs_20[0], 0.5)
    assert probs_20[1] == 1.0
    assert np.isclose(probs_20[2], 0.0, atol=1e-15)

    probs_cheap = market.simulated_choice_prob_b(pa, pb, "cheapest_wins")
    assert probs_cheap.tolist() == [0.5, 1.0, 0.0]


# >>> Identical control test
def test_identical_models_yield_exact_fifty_percent_and_zero_diff() -> None:
    rng = np.random.default_rng(7)
    n = 200
    exp = rng.uniform(0.2, 1.0, size=n)
    cost = rng.uniform(50.0, 400.0, size=n)
    loss = rng.exponential(scale=cost * exp)
    groups = np.repeat([f"g{i:03d}" for i in range(n // 2)], 2)

    res = market.simulate_market(
        cost, cost, exp, loss, loss, groups, n_boot=100, seed=42, label_a="glm", label_b="glm"
    )
    assert res["demand_label"] == "simulated"
    assert np.isclose(res["scale_b"], 1.0)
    for regime in market.REGIMES:
        r = res["regimes"][regime]["capped"]
        assert np.isclose(r["insurer_a"]["policy_share"], 0.5)
        assert np.isclose(r["insurer_b"]["policy_share"], 0.5)
        assert np.isclose(r["insurer_a"]["exposure_share"], 0.5)
        assert np.isclose(r["lr_a_minus_lr_b"], 0.0, atol=1e-12)
        assert r["lr_a_minus_lr_b_ci"]["ci_low"] == 0.0
        assert r["lr_a_minus_lr_b_ci"]["ci_high"] == 0.0


# >>> Adverse selection direction and noise placebo tests
def test_better_model_wins_lower_loss_ratio_and_noise_placebo_loses() -> None:
    rng = np.random.default_rng(13)
    n = 1000
    exp = np.ones(n, dtype=np.float64)
    true_risk = rng.lognormal(mean=5.0, sigma=0.7, size=n)
    realized = true_risk * rng.gamma(shape=10.0, scale=0.1, size=n)
    flat_cost = np.full(n, float(true_risk.mean()))
    groups = np.arange(n)

    # Informed insurer B vs flat insurer A -> B must beat A decisively.
    win = market.simulate_market(
        flat_cost, true_risk, exp, realized, realized, groups, n_boot=100, seed=42
    )
    primary = win["regimes"]["beta_5"]["capped"]
    assert primary["lr_a_minus_lr_b"] > 0.0
    assert primary["lr_a_minus_lr_b_ci"]["ci_low"] > 0.0

    # Noise placebo applied to the true pricing model must suffer adverse selection (lose to A).
    placebo_cost, sigma, _ = market.build_noise_placebo_cost(true_risk, flat_cost, exp, seed=42)
    assert sigma > 0.0
    assert np.isclose(np.dot(exp, placebo_cost), np.dot(exp, true_risk), rtol=1e-12)
    plc = market.simulate_market(
        true_risk, placebo_cost, exp, realized, realized, groups, n_boot=100, seed=42
    )
    plc_primary = plc["regimes"]["beta_5"]["capped"]
    assert plc_primary["lr_a_minus_lr_b"] < 0.0
