"""Unit tests for GlmPreprocessor and unpenalised Poisson/Gamma log-link GLMs."""

import json

import numpy as np
import pandas as pd
import pytest
import statsmodels.api as sm

from pricing import glm


# >>> Synthetic dataset generator
def _synthetic_portfolio(n: int = 400, seed: int = 123) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    return pd.DataFrame(
        {
            "IDpol": np.arange(1, n + 1, dtype=np.int64),
            "Exposure": rng.uniform(0.2, 1.0, size=n),
            "VehPower": rng.integers(4, 13, size=n),
            "VehAge": rng.integers(0, 25, size=n),
            "DrivAge": rng.integers(18, 90, size=n),
            "BonusMalus": rng.integers(50, 200, size=n),
            "VehBrand": rng.choice(["B1", "B2", "B3"], size=n),
            "VehGas": rng.choice(["Regular", "Diesel"], size=n),
            "Area": rng.choice(["A", "B", "C"], size=n),
            "Density": rng.integers(1, 5000, size=n),
            "Region": rng.choice(["R11", "R24", "R82"], size=n),
        }
    )


# >>> Preprocessor tests
def test_glm_preprocessor_caps_bm_logs_density_and_rejects_unseen_cats() -> None:
    df = _synthetic_portfolio(50)
    preproc = glm.GlmPreprocessor().fit(df)
    x = preproc.transform(df)
    assert x.shape[0] == len(df)
    assert x.shape[1] == len(preproc.column_names_)

    bm_idx = preproc.column_names_.index("BonusMalus_capped")
    dens_idx = preproc.column_names_.index("log_Density")
    assert x[:, bm_idx].max() <= 150.0
    assert np.allclose(x[:, dens_idx], np.log(np.maximum(df["Density"].to_numpy(), 1.0)))

    # JSON spec round-trip check
    spec_json = json.dumps(preproc.to_spec_dict())
    assert '"BonusMalus_capped"' in spec_json

    unseen = df.iloc[[0]].copy()
    unseen["VehBrand"] = "UNSEEN"
    with pytest.raises(ValueError, match="Unseen category"):
        preproc.transform(unseen, strict_categories=True)


def test_glm_preprocessor_supports_pairwise_interactions() -> None:
    df = _synthetic_portfolio(50)
    base = glm.GlmPreprocessor().fit(df)
    with_int = glm.GlmPreprocessor(interactions=(("Area", "VehGas"),)).fit(df)
    x_int = with_int.transform(df)
    # Area has 3 levels (2 cols), VehGas has 2 levels (1 col) -> 2 interaction cols.
    assert x_int.shape[1] == len(base.column_names_) + 2
    int_cols = [c for c in with_int.column_names_ if "__x__" in c]
    assert len(int_cols) == 2


# >>> Unpenalised MLE parity against statsmodels
def test_glm_frequency_matches_statsmodels_poisson_log_link() -> None:
    rng = np.random.default_rng(7)
    df = _synthetic_portfolio(600, seed=7)
    w = df["Exposure"].to_numpy(dtype=np.float64)
    true_rate = np.exp(
        -2.0 + 0.01 * np.minimum(df["BonusMalus"], 150) + 0.05 * np.log(df["Density"])
    )
    y_count = rng.poisson(true_rate * w).astype(np.float64)
    y_rate = y_count / w

    fitted = glm.fit_glm_frequency(df, y_rate, w)
    assert fitted.alpha == 0.0
    assert fitted.converged
    preds = fitted.predict(df)
    assert np.isclose(np.sum(preds * w), np.sum(y_count), rtol=1e-6)

    # Compare against statsmodels IRLS on identical raw design matrix.
    x_raw = sm.add_constant(fitted.preprocessor.transform(df), has_constant="add")
    sm_model = sm.GLM(
        y_rate,
        x_raw,
        family=sm.families.Poisson(link=sm.families.links.Log()),
        var_weights=w,
    ).fit(maxiter=200, tol=1e-12)
    assert np.allclose(preds, sm_model.predict(x_raw), rtol=1e-5, atol=1e-7)


def test_glm_severity_matches_statsmodels_gamma_log_link() -> None:
    rng = np.random.default_rng(11)
    df = _synthetic_portfolio(600, seed=11)
    w = rng.integers(1, 4, size=len(df)).astype(np.float64)
    true_mu = np.exp(7.0 + 0.004 * np.minimum(df["BonusMalus"], 150) + 0.03 * np.log(df["Density"]))
    y_sev = rng.gamma(shape=2.0, scale=true_mu / 2.0)

    fitted = glm.fit_glm_severity(df, y_sev, w)
    assert fitted.alpha == 0.0
    assert fitted.link == "log"
    assert fitted.converged
    preds = fitted.predict(df)

    x_raw = sm.add_constant(fitted.preprocessor.transform(df), has_constant="add")
    sm_model = sm.GLM(
        y_sev,
        x_raw,
        family=sm.families.Gamma(link=sm.families.links.Log()),
        var_weights=w,
    ).fit(maxiter=200, tol=1e-12)
    assert np.allclose(preds, sm_model.predict(x_raw), rtol=1e-5, atol=1e-5)
