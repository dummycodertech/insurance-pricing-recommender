"""Unit tests for CoIL 2000 recommender models and zero self-leakage invariants."""

import numpy as np
import pandas as pd
import pytest

from recommender import config, models


# >>> Synthetic helpers
def _synthetic_data(n: int = 120, seed: int = 11) -> tuple[np.ndarray, pd.DataFrame]:
    rng = np.random.default_rng(seed)
    n_items = len(config.PRODUCT_COLS)
    x = np.zeros((n, n_items), dtype=np.float64)
    # Create co-occurring pairs (0, 1) and (2, 3) plus base popularity.
    p_a = rng.random(n) < 0.5
    x[p_a, 0] = 1.0
    x[p_a & (rng.random(n) < 0.8), 1] = 1.0
    p_b = rng.random(n) < 0.4
    x[p_b, 2] = 1.0
    x[p_b & (rng.random(n) < 0.85), 3] = 1.0
    x[:, 4:] = (rng.random((n, n_items - 4)) < 0.08).astype(np.float64)
    # Make last column strictly zero to exercise constant fallback in logistic.
    x[:, -1] = 0.0

    socio = pd.DataFrame(
        rng.integers(0, 6, size=(n, len(config.SOCIODEMO_COLS))),
        columns=list(config.SOCIODEMO_COLS),
    )
    socio["MOSTYPE"] = rng.integers(1, 5, size=n)
    socio["MOSHOOFD"] = rng.integers(1, 4, size=n)
    return x, socio


# >>> Model invariants and co-occurrence checks
def test_matrix_models_have_zero_diagonal_and_learn_cooccurrence() -> None:
    x, _ = _synthetic_data()
    pop = models.PopularityModel.fit(x)
    assert pop.prevalence.shape == (22,)
    assert pop.prevalence[-1] == 0.0

    cos = models.ItemCosineModel.fit(x)
    assert np.all(np.diag(cos.similarity) == 0.0)
    assert cos.similarity[0, 1] > cos.similarity[0, 2]

    svd = models.TruncatedSvdModel.fit(x, rank=2)
    assert np.all(np.diag(svd.weight_matrix) == 0.0)
    assert svd.score(x).shape == x.shape

    ease = models.EaseModel.fit(x, reg_lambda=10.0)
    assert np.all(np.diag(ease.weight_matrix) == 0.0)
    probe = np.zeros((1, 22), dtype=np.float64)
    probe[0, 0] = 1.0
    scores = ease.score(probe)[0]
    assert np.argmax(scores) == 1

    # Verify EASE KKT condition: for off-diagonal entries, (G @ B)_ij == 0.
    gram = x.T @ x + 10.0 * np.eye(22)
    prod = gram @ ease.weight_matrix
    off_diag = prod - np.diag(np.diag(prod))
    # Since B = I - P * diag(gamma), G @ B = G - diag(gamma) => off-diagonal of G @ (B - I) == 0.
    residual = gram @ (ease.weight_matrix - np.eye(22))
    residual_off = residual - np.diag(np.diag(residual))
    assert np.max(np.abs(residual_off)) < 1e-10
    assert np.isfinite(off_diag).all()


def test_logistic_model_handles_constant_col_and_blocks_forbidden_cols() -> None:
    x, socio = _synthetic_data()
    model = models.PerProductLogisticModel.fit(x, socio, c_reg=1.0, seed=42)
    scores = model.score(x[:10], socio.iloc[:10])
    assert scores.shape == (10, 22)
    assert np.all(scores[:, -1] == 0.0)
    assert np.all((scores >= 0.0) & (scores <= 1.0))

    # Mutating item j in x_obs must NOT affect score[:, j] (no self-leakage!).
    x_flip = x[:10].copy()
    x_flip[:, 0] = 1.0 - x_flip[:, 0]
    scores_flip = model.score(x_flip, socio.iloc[:10])
    assert np.array_equal(scores[:, 0], scores_flip[:, 0])

    bad_socio = socio.copy()
    bad_socio["PWAPART"] = 99
    with pytest.raises(AssertionError, match="Forbidden contribution"):
        models.SociodemEncoder().fit(bad_socio)
