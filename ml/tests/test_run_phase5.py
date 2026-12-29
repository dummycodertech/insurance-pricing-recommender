"""Unit tests for Phase 5 CoIL 2000 evaluation pipeline and customer bootstrap."""

from pathlib import Path

import numpy as np
import pandas as pd

from recommender import config, run_phase5


def _synthetic_coil(n: int = 250, seed: int = 9) -> tuple[pd.DataFrame, np.ndarray]:
    rng = np.random.default_rng(seed)
    n_items = len(config.PRODUCT_COLS)
    items = np.zeros((n, n_items), dtype=np.float64)
    # Strong co-occurring pairs so EASE clearly outperforms popularity.
    a = rng.random(n) < 0.45
    items[a, 0] = 1.0
    items[a & (rng.random(n) < 0.85), 3] = 1.0
    b = rng.random(n) < 0.45
    items[b, 15] = 1.0
    items[b & (rng.random(n) < 0.85), 19] = 1.0
    items += (rng.random((n, n_items)) < 0.04).astype(np.float64)
    items = (items > 0.0).astype(np.float64)

    socio = pd.DataFrame(
        rng.integers(0, 6, size=(n, len(config.SOCIODEMO_COLS))),
        columns=list(config.SOCIODEMO_COLS),
    )
    socio["MOSTYPE"] = rng.integers(1, 5, size=n)
    socio["MOSHOOFD"] = rng.integers(1, 4, size=n)
    return socio, items


def test_run_customer_cv_and_chart_synthetic(tmp_path: Path) -> None:
    socio, items = _synthetic_coil()
    summary, tuning, _ = run_phase5.run_customer_cv(
        socio,
        items,
        n_folds=3,
        hide_seeds=(100, 101),
        n_boot=100,
        seed=42,
        label="synthetic",
    )
    assert len(tuning) == 3
    assert summary["n_eligible_customers"] > 0
    for name in run_phase5.MODEL_NAMES:
        m = summary["models"][name]
        assert 0.0 <= m["hit1"] <= m["hit3"] <= 1.0
        assert 0.0 <= m["mrr"] <= 1.0

    # EASE should significantly beat popularity on strong synthetic co-occurrence.
    ease_vs_pop = summary["paired_bootstrap_vs_popularity"]["ease_minus_popularity"]["hit1"]
    assert ease_vs_pop["diff_b_minus_a"] > 0.0
    assert ease_vs_pop["ci_low"] > 0.0

    chart_file = run_phase5.render_phase5_chart(summary, tmp_path / "charts")
    assert (tmp_path / "charts" / chart_file).is_file()
    assert (tmp_path / "charts" / chart_file).stat().st_size > 1000
