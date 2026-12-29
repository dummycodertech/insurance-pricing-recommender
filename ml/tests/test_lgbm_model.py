"""Unit tests for LightGBM wrapper, monotonicity, determinism, and discovery tuning."""

from decimal import Decimal

import numpy as np
import pandas as pd
import pytest

from pricing import claims, config, lgbm_model


# >>> Synthetic helper
def _synthetic_disc(n: int = 300, seed: int = 31) -> tuple[pd.DataFrame, pd.DataFrame]:
    rng = np.random.default_rng(seed)
    bm = rng.integers(50, 150, size=n)
    exposure = rng.uniform(0.3, 1.0, size=n)
    rate = np.exp(-1.5 + 0.015 * bm)
    cnt = rng.poisson(rate * exposure)
    policies = pd.DataFrame(
        {
            "IDpol": np.arange(1, n + 1, dtype=np.int64),
            "VehPower": rng.integers(4, 12, size=n),
            "VehAge": rng.integers(0, 20, size=n),
            "DrivAge": rng.integers(18, 80, size=n),
            "BonusMalus": bm,
            "VehBrand": rng.choice(["B1", "B2", "B3"], size=n),
            "VehGas": rng.choice(["Regular", "Diesel"], size=n),
            "Area": rng.choice(["A", "B", "C"], size=n),
            "Density": rng.integers(10, 2000, size=n),
            "Region": rng.choice(["R11", "R24"], size=n),
            "exposure_capped": exposure,
            "claim_count": cnt,
            "claim_count_freq_target": np.minimum(cnt, 4),
        }
    )
    policies["group_id"] = claims.compute_group_ids(policies)

    claim_rows = []
    for pid, c in zip(policies["IDpol"].tolist(), cnt.tolist(), strict=True):
        for _ in range(int(c)):
            amt = round(float(rng.gamma(shape=2.0, scale=600.0)), 2)
            claim_rows.append({"IDpol": pid, "ClaimAmount": Decimal(f"{amt:.2f}")})
    claims_df = pd.DataFrame(claim_rows)
    return policies, claims_df


# >>> Encoder and monotone constraint tests
def test_category_encoder_freezes_levels_and_rejects_unseen() -> None:
    policies, _ = _synthetic_disc(40)
    enc = lgbm_model.CategoryEncoder().fit(policies)
    x = enc.transform(policies)
    assert list(x.columns) == list(config.FEATURE_COLS)
    assert "IDpol" not in x.columns
    assert "exposure_capped" not in x.columns

    unseen = policies.iloc[[0]].copy()
    unseen["Region"] = "R99"
    with pytest.raises(ValueError, match="Unseen category"):
        enc.transform(unseen, strict_categories=True)


def test_monotone_constraint_enforced_and_fit_is_deterministic() -> None:
    policies, _ = _synthetic_disc(240, seed=5)
    constraints = lgbm_model.build_monotone_constraints()
    bm_idx = config.FEATURE_COLS.index("BonusMalus")
    assert constraints[bm_idx] == 1
    assert sum(abs(c) for c in constraints) == 1

    y = policies["claim_count_freq_target"].to_numpy(dtype=np.float64) / policies[
        "exposure_capped"
    ].to_numpy(dtype=np.float64)
    w = policies["exposure_capped"].to_numpy(dtype=np.float64)
    params = {
        "n_estimators": 25,
        "num_leaves": 7,
        "min_child_samples": 10,
        "learning_rate": 0.1,
    }
    m1 = lgbm_model.fit_lgbm_model(policies, y, w, objective="poisson", params=params, seed=42)
    m2 = lgbm_model.fit_lgbm_model(policies, y, w, objective="poisson", params=params, seed=42)
    p1 = m1.predict(policies)
    p2 = m2.predict(policies)
    assert np.array_equal(p1, p2)
    assert lgbm_model.check_bonus_malus_monotonicity(m1, policies.iloc[:30])


# >>> Discovery tuning smoke test
def test_tune_lgbm_on_discovery_returns_frozen_params() -> None:
    policies, claims_df = _synthetic_disc(350, seed=9)
    small_freq_grid = (
        {"num_leaves": 7, "min_child_samples": 10, "learning_rate": 0.1, "reg_lambda": 1.0},
        {"num_leaves": 15, "min_child_samples": 10, "learning_rate": 0.1, "reg_lambda": 2.0},
    )
    small_sev_grid = (
        {"num_leaves": 7, "min_child_samples": 5, "learning_rate": 0.1, "reg_lambda": 2.0},
    )
    res = lgbm_model.tune_lgbm_on_discovery(
        policies,
        claims_df,
        seed=42,
        freq_grid=small_freq_grid,
        sev_grid=small_sev_grid,
        max_estimators=40,
        early_stopping_rounds=10,
    )
    assert res["best_freq_params"]["n_estimators"] >= 1
    assert res["best_sev_params"]["n_estimators"] >= 1
    assert len(res["freq_trials"]) == 2
    assert len(res["sev_trials"]) == 1
    assert np.isfinite(res["best_freq_val_deviance"])
    assert np.isfinite(res["best_sev_val_deviance"])
