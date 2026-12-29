"""Group-safe discovery/CV splitting and random-split exact-twin leakage diagnostic."""

from __future__ import annotations

import numpy as np
import pandas as pd

from pricing import config

DISCOVERY_ROLE = "discovery"
CV_ROLE = "cv"
DISCOVERY_FOLD = -1


# >>> Group-based split assignment
def build_group_splits(
    policies: pd.DataFrame,
    discovery_fraction: float = config.DISCOVERY_FRACTION,
    n_folds: int = config.N_FOLDS,
    seed: int = config.SEED,
) -> pd.DataFrame:
    """Assign each unique rating-factor group to discovery or one CV fold without stratification."""
    if not (0.0 < discovery_fraction < 1.0):
        raise ValueError(f"discovery_fraction must be in (0, 1), got {discovery_fraction}")
    if n_folds < 2:
        raise ValueError(f"n_folds must be >= 2, got {n_folds}")
    if not policies[config.IDPOL_COL].is_unique:
        raise AssertionError(f"Duplicate {config.IDPOL_COL} rows found when building splits")

    unique_groups = sorted(policies["group_id"].astype(str).unique().tolist())
    n_discovery = round(len(unique_groups) * discovery_fraction)
    n_cv_groups = len(unique_groups) - n_discovery
    if n_discovery < 1 or n_cv_groups < n_folds:
        raise ValueError(
            f"Not enough groups ({len(unique_groups)}) for discovery={n_discovery} "
            f"and n_folds={n_folds}"
        )

    rng = np.random.default_rng(seed)
    order = rng.permutation(len(unique_groups))

    role_by_group: dict[str, str] = {}
    fold_by_group: dict[str, int] = {}

    for idx in order[:n_discovery]:
        gid = unique_groups[int(idx)]
        role_by_group[gid] = DISCOVERY_ROLE
        fold_by_group[gid] = DISCOVERY_FOLD

    for pos, idx in enumerate(order[n_discovery:]):
        gid = unique_groups[int(idx)]
        role_by_group[gid] = CV_ROLE
        fold_by_group[gid] = int(pos % n_folds)

    group_series = policies["group_id"].astype(str)
    splits = pd.DataFrame(
        {
            config.IDPOL_COL: policies[config.IDPOL_COL].astype(np.int64).to_numpy(),
            "group_id": group_series.to_numpy(),
            "split_role": group_series.map(role_by_group).to_numpy(),
            "fold": group_series.map(fold_by_group).astype(np.int64).to_numpy(),
        }
    )
    splits["group_id"] = splits["group_id"].astype("string")
    splits["split_role"] = splits["split_role"].astype("string")
    splits = splits.sort_values(by=config.IDPOL_COL, kind="mergesort").reset_index(drop=True)

    assert_no_group_overlap(splits)
    return splits


def assert_no_group_overlap(splits: pd.DataFrame) -> None:
    """Assert every policy has one split and no group_id spans multiple splits or folds."""
    if not splits[config.IDPOL_COL].is_unique:
        raise AssertionError(f"Duplicate {config.IDPOL_COL} rows in splits")
    if splits[["group_id", "split_role", "fold"]].isna().any().any():
        raise AssertionError("Null values found in split assignments")

    valid_discovery = (splits["split_role"] == DISCOVERY_ROLE) & (splits["fold"] == DISCOVERY_FOLD)
    valid_cv = (splits["split_role"] == CV_ROLE) & (splits["fold"] >= 0)
    if not (valid_discovery | valid_cv).all():
        raise AssertionError("Invalid (split_role, fold) combination found in splits")

    n_roles_per_group = splits.groupby("group_id", observed=True)["split_role"].nunique()
    if (n_roles_per_group > 1).any():
        bad = int((n_roles_per_group > 1).sum())
        raise AssertionError(f"{bad} group_id values span both discovery and cv splits")

    n_folds_per_group = splits.groupby("group_id", observed=True)["fold"].nunique()
    if (n_folds_per_group > 1).any():
        bad = int((n_folds_per_group > 1).sum())
        raise AssertionError(f"{bad} group_id values span multiple folds")


# >>> Random-split exact-twin leakage diagnostic
def compute_random_twin_leakage(
    splits: pd.DataFrame,
    n_folds: int = config.N_FOLDS,
    seed: int = config.SEED,
) -> dict[str, object]:
    """Measure share of test rows with an exact group_id twin in train under random 5-fold CV.

    Computed strictly on the 90% CV pool as a diagnostic; never used for model training or scoring.
    """
    cv_rows = (
        splits.loc[splits["split_role"] == CV_ROLE, [config.IDPOL_COL, "group_id"]]
        .sort_values(by=config.IDPOL_COL, kind="mergesort")
        .reset_index(drop=True)
    )
    n_cv = len(cv_rows)
    if n_cv < n_folds:
        raise ValueError(f"CV pool has {n_cv} rows, fewer than n_folds={n_folds}")

    rng = np.random.default_rng(seed)
    perm = rng.permutation(n_cv)
    random_fold = np.empty(n_cv, dtype=np.int64)
    random_fold[perm] = np.arange(n_cv, dtype=np.int64) % n_folds

    groups = cv_rows["group_id"].astype(str).to_numpy()
    per_fold_share: list[float] = []
    total_twins = 0

    for fold_id in range(n_folds):
        test_mask = random_fold == fold_id
        train_groups = set(groups[~test_mask].tolist())
        test_groups = groups[test_mask]
        twins = sum(1 for gid in test_groups.tolist() if gid in train_groups)
        total_twins += twins
        per_fold_share.append(float(twins / len(test_groups)))

    return {
        "method": f"random_{n_folds}_fold_row_split_on_cv_pool",
        "seed": int(seed),
        "n_cv_rows": int(n_cv),
        "n_cv_groups": int(len(np.unique(groups))),
        "per_fold_share": per_fold_share,
        "mean_share": float(np.mean(per_fold_share)),
        "overall_share": float(total_twins / n_cv),
    }
