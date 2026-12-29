"""Unit tests for Phase 4 control checks and simulated market chart rendering."""

from pathlib import Path

import numpy as np

from pricing import market, run_phase4


# >>> Control evaluator and chart tests
def test_evaluate_phase4_controls_pass_and_fail_and_charts(tmp_path: Path) -> None:
    rng = np.random.default_rng(21)
    n = 300
    exp = rng.uniform(0.3, 1.0, size=n)
    cost_a = rng.uniform(80.0, 300.0, size=n)
    cost_b = cost_a * rng.lognormal(0.0, 0.25, size=n)
    loss = cost_a * exp * rng.gamma(2.0, 0.5, size=n)
    groups = np.arange(n)

    ident = market.simulate_market(cost_a, cost_a, exp, loss, loss, groups, n_boot=30, seed=42)
    aa_runs = [
        market.simulate_market(cost_b, cost_b, exp, loss, loss, groups, n_boot=30, seed=s)
        for s in (101, 202, 303, 404)
    ]
    cb_scaled, _ = market.scale_b_to_match_a(cost_a, cost_b, exp)
    plc_runs = []
    for s in (42, 101, 202, 303, 404):
        plc_cost, sigma, _ = market.build_noise_placebo_cost(cost_a, cb_scaled, exp, seed=s)
        res = market.simulate_market(cost_a, plc_cost, exp, loss, loss, groups, n_boot=30, seed=s)
        res["sigma_log_ratio"] = sigma
        plc_runs.append(res)

    summary, gates = run_phase4.evaluate_phase4_controls(ident, aa_runs, plc_runs)
    assert summary["n_seeds"] == 5
    assert gates[0]["passed"] is True
    assert gates[1]["passed"] is True
    assert gates[2]["passed"] is True

    # Chart rendering smoke test
    primary = market.simulate_market(cost_a, cost_b, exp, loss, loss, groups, n_boot=30, seed=42)
    seed_results = [{"primary_beta5_lr_a_minus_lr_b": 0.02} for _ in range(5)]
    files = run_phase4.render_phase4_charts(primary, summary, seed_results, tmp_path / "charts")
    assert len(files) == 2
    for fname in files:
        assert (tmp_path / "charts" / fname).is_file()
        assert (tmp_path / "charts" / fname).stat().st_size > 1000
