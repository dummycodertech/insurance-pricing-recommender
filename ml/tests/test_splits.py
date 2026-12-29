"""Unit tests for group-safe splitting and random-split exact-twin leakage diagnostic."""

import numpy as np
import pandas as pd
import pytest

from pricing import splits


# >>> Synthetic helpers
def _synthetic_policies(n_groups: int = 100, rows_per_group: int = 2) -> pd.DataFrame:
    rows = []
    idpol = 1
    for g_idx in range(n_groups):
        gid = f"g{g_idx:04d}"
        for _ in range(rows_per_group):
            rows.append({"IDpol": idpol, "group_id": gid})
            idpol += 1
    return pd.DataFrame(rows)


# >>> Group split invariant tests
def test_build_group_splits_no_overlap_and_exact_twins_stay_together() -> None:
    policies = _synthetic_policies(n_groups=100, rows_per_group=3)
    out = splits.build_group_splits(policies, discovery_fraction=0.10, n_folds=5, seed=42)

    assert len(out) == 300
    assert (out.loc[out["split_role"] == "discovery", "group_id"].nunique()) == 10
    cv_out = out.loc[out["split_role"] == "cv"]
    assert cv_out["group_id"].nunique() == 90
    assert cv_out.groupby("group_id")["fold"].nunique().max() == 1
    for fold_id in range(5):
        assert cv_out.loc[cv_out["fold"] == fold_id, "group_id"].nunique() == 18

    # Verify exact twins share identical (split_role, fold).
    assert out.groupby("group_id")["split_role"].nunique().eq(1).all()
    assert out.groupby("group_id")["fold"].nunique().eq(1).all()


def test_build_group_splits_deterministic_and_row_order_invariant() -> None:
    policies = _synthetic_policies(n_groups=80, rows_per_group=2)
    shuffled = policies.sample(frac=1.0, random_state=19).reset_index(drop=True)
    s1 = splits.build_group_splits(policies, discovery_fraction=0.10, n_folds=5, seed=42)
    s2 = splits.build_group_splits(shuffled, discovery_fraction=0.10, n_folds=5, seed=42)
    pd.testing.assert_frame_equal(s1, s2)

    s_other_seed = splits.build_group_splits(policies, discovery_fraction=0.10, n_folds=5, seed=99)
    assert s1["fold"].tolist() != s_other_seed["fold"].tolist()


def test_assert_no_group_overlap_catches_cross_split_leakage() -> None:
    policies = _synthetic_policies(n_groups=20, rows_per_group=2)
    bad = splits.build_group_splits(policies, discovery_fraction=0.10, n_folds=5, seed=42)
    # Move one twin of group g0000 into a different fold to simulate leakage.
    first_idx = bad.index[0]
    bad.loc[first_idx, "split_role"] = "cv"
    bad.loc[first_idx, "fold"] = (int(bad.loc[first_idx, "fold"]) + 1) % 5
    with pytest.raises(AssertionError, match="span"):
        splits.assert_no_group_overlap(bad)


# >>> Random-split exact-twin diagnostic tests
def test_random_twin_leakage_extremes() -> None:
    # Unique groups only -> zero twins possible under any random row split.
    unique_policies = _synthetic_policies(n_groups=100, rows_per_group=1)
    unique_splits = splits.build_group_splits(unique_policies, discovery_fraction=0.10, n_folds=5)
    diag_zero = splits.compute_random_twin_leakage(unique_splits, n_folds=5, seed=42)
    assert diag_zero["overall_share"] == 0.0
    assert diag_zero["mean_share"] == 0.0

    # 10 rows per group in 5-fold CV -> every test row has twins in train.
    heavy_dup = _synthetic_policies(n_groups=20, rows_per_group=10)
    heavy_splits = splits.build_group_splits(heavy_dup, discovery_fraction=0.10, n_folds=5)
    diag_one = splits.compute_random_twin_leakage(heavy_splits, n_folds=5, seed=42)
    assert np.isclose(float(diag_one["overall_share"]), 1.0)
    assert len(diag_one["per_fold_share"]) == 5
