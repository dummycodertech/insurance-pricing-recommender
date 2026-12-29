"""Unit tests for Phase 3 interaction refit, gap_closed CI, double-lift, and charts."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from pricing import metrics, run_phase3


# >>> Frozen-pair guardrail test
def test_verify_frozen_pairs_match_discovery() -> None:
    shap_report = {
        "shap": {
            "ranked_pairs": [
                {"feature_a": "DrivAge", "feature_b": "BonusMalus"},
                {"feature_a": "BonusMalus", "feature_b": "VehBrand"},
                {"feature_a": "BonusMalus", "feature_b": "Density"},
                {"feature_a": "VehAge", "feature_b": "BonusMalus"},
                {"feature_a": "BonusMalus", "feature_b": "Region"},
            ]
        }
    }
    run_phase3.verify_frozen_pairs_match_discovery(shap_report)
    with pytest.raises(AssertionError, match="do not match"):
        run_phase3.verify_frozen_pairs_match_discovery(
            shap_report, frozen_pairs=(("Area", "VehGas"),)
        )


# >>> Gap closed and shared-draw Gini tests
def test_gap_closed_bootstrap_exact_boundaries() -> None:
    rng = np.random.default_rng(1)
    groups = np.repeat([f"g{i:03d}" for i in range(100)], 2)
    y = rng.poisson(0.3, size=len(groups)).astype(np.float64)
    w = np.ones(len(groups), dtype=np.float64)
    p_glm = np.full(len(groups), 0.35)
    p_lgb = np.where(y > 0, y + 0.1, 0.1)

    # Zero gap closed when glm_int == glm
    zero = run_phase3.compute_gap_closed_bootstrap(
        y, w, p_glm, p_glm, p_lgb, groups, n_boot=100, seed=42
    )
    assert np.isclose(zero["gap_closed"]["point"], 0.0)
    assert np.isclose(zero["gap_closed"]["ci_low"], 0.0)
    assert np.isclose(zero["gap_closed"]["ci_high"], 0.0)

    # 100% gap closed when glm_int == lgbm
    one = run_phase3.compute_gap_closed_bootstrap(
        y, w, p_glm, p_lgb, p_lgb, groups, n_boot=100, seed=42
    )
    assert np.isclose(one["gap_closed"]["point"], 1.0)
    assert np.isclose(one["gap_closed"]["ci_low"], 1.0)
    assert np.isclose(one["gap_closed"]["ci_high"], 1.0)


def test_shared_gini_and_double_lift_and_charts(tmp_path: Path) -> None:
    rng = np.random.default_rng(5)
    n = 200
    exp = rng.uniform(0.2, 1.0, size=n)
    cnt = rng.poisson(0.2 * exp).astype(np.float64)
    act_cap = cnt * 1000.0
    act_uncap = act_cap.copy()
    groups = np.repeat([f"g{i:03d}" for i in range(100)], 2)

    pf_glm = np.full(n, 0.2)
    pf_int = rng.uniform(0.15, 0.25, size=n)
    pf_lgb = rng.uniform(0.10, 0.30, size=n)
    ps_glm = np.full(n, 1000.0)

    gini_res = run_phase3.compute_shared_gini_comparison(
        act_cap / exp,
        exp,
        {"glm": pf_glm * ps_glm, "glm_int": pf_int * ps_glm, "lgbm": pf_lgb * ps_glm},
        groups,
        n_boot=50,
        seed=42,
    )
    assert "glm_int_minus_glm" in gini_res["diffs_vs_glm"]
    assert "lgbm_minus_glm" in gini_res["diffs_vs_glm"]

    dl = run_phase3.build_double_lift_table(
        exp,
        act_cap,
        act_uncap,
        cnt,
        pf_glm * ps_glm,
        pf_lgb * ps_glm,
        pf_int * ps_glm,
        pf_glm,
        pf_lgb,
        pf_int,
        n_deciles=10,
    )
    assert len(dl) == 10
    assert np.isclose(sum(r["exposure_sum"] for r in dl), float(exp.sum()), atol=1e-2)

    # Check chart generation writes all 3 PNG files.
    df = pd.DataFrame(
        {
            "exposure_capped": exp,
            "claim_count": cnt,
            "claim_count_freq_target": cnt,
            "DrivAge": rng.integers(18, 80, size=n),
            "Area": rng.choice(["A", "B", "C"], size=n),
        }
    )
    cal = {
        "glm": metrics.calibration_breakdowns(df, pf_glm, ps_glm, act_cap, act_uncap),
        "glm_int": metrics.calibration_breakdowns(df, pf_int, ps_glm, act_cap, act_uncap),
        "lgbm": metrics.calibration_breakdowns(df, pf_lgb, ps_glm, act_cap, act_uncap),
    }
    fake_shap = {
        "shap": {
            "ranked_pairs": [
                {"feature_a": "BonusMalus", "feature_b": "DrivAge", "mean_abs_interaction": 0.03},
                {"feature_a": "BonusMalus", "feature_b": "VehBrand", "mean_abs_interaction": 0.02},
                {"feature_a": "BonusMalus", "feature_b": "Density", "mean_abs_interaction": 0.01},
            ]
        }
    }
    created = run_phase3.render_phase3_charts(fake_shap, dl, cal, tmp_path / "charts")
    assert len(created) == 3
    for fname in created:
        assert (tmp_path / "charts" / fname).is_file()
        assert (tmp_path / "charts" / fname).stat().st_size > 1000
