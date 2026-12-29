"""Unit tests for discovery-only SHAP interaction computation and ranking."""

import numpy as np
import pandas as pd

from pricing import config, interactions


# >>> Synthetic helper
def _synthetic_fit_and_sample(n: int = 120, seed: int = 3) -> tuple[object, np.ndarray, list[str]]:
    rng = np.random.default_rng(seed)
    bm = rng.integers(50, 150, size=n)
    age = rng.integers(18, 75, size=n)
    exposure = rng.uniform(0.3, 1.0, size=n)
    # Deliberate interaction between BonusMalus and DrivAge.
    eta = -1.5 + 0.01 * bm + 0.0002 * (bm - 80) * (age < 30) * 30
    cnt = rng.poisson(np.exp(eta) * exposure)
    df = pd.DataFrame(
        {
            "IDpol": np.arange(1, n + 1, dtype=np.int64),
            "VehPower": rng.integers(4, 11, size=n),
            "VehAge": rng.integers(0, 18, size=n),
            "DrivAge": age,
            "BonusMalus": bm,
            "VehBrand": rng.choice(["B1", "B2", "B3"], size=n),
            "VehGas": rng.choice(["Regular", "Diesel"], size=n),
            "Area": rng.choice(["A", "B", "C"], size=n),
            "Density": rng.integers(10, 2000, size=n),
            "Region": rng.choice(["R11", "R24"], size=n),
        }
    )
    y = cnt.astype(np.float64) / exposure
    model, categories, col_names = interactions.fit_onehot_lgbm_frequency(
        df,
        y,
        exposure,
        params={"n_estimators": 20, "num_leaves": 7, "min_child_samples": 10, "learning_rate": 0.1},
        seed=42,
    )
    x_sample = interactions.transform_onehot_for_shap(df.iloc[:40], categories, col_names)
    return model, x_sample, col_names


# >>> SHAP tests
def test_onehot_shap_interaction_ranking_exactness() -> None:
    model, x_sample, col_names = _synthetic_fit_and_sample()
    assert x_sample.shape == (40, len(col_names))
    assert x_sample.dtype == np.float64
    assert np.isfinite(x_sample).all()

    res = interactions.compute_shap_interaction_ranking(model, x_sample, col_names)
    assert res["n_sample_rows"] == 40
    assert res["max_reconstruction_error"] < 1e-10
    assert res["max_grouped_additivity_error"] < 1e-10
    assert res["max_symmetry_error"] < 1e-10

    n_feat = len(config.FEATURE_COLS)
    assert len(res["main_effects"]) == n_feat
    assert len(res["ranked_pairs"]) == n_feat * (n_feat - 1) // 2
    scores = [row["mean_abs_interaction"] for row in res["ranked_pairs"]]
    assert scores == sorted(scores, reverse=True)
