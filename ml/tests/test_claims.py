"""Unit tests for canonical claim matching, DECIMAL(18,2) aggregation, and group IDs."""

from decimal import Decimal

import numpy as np
import pandas as pd
import pytest

from pricing import claims, config


# >>> Synthetic helpers
def _synthetic_tables() -> tuple[pd.DataFrame, pd.DataFrame]:
    freq = pd.DataFrame(
        {
            "IDpol": pd.Series([30001, 100, 30000, 30002, 25000], dtype=np.int64),
            "ClaimNb": pd.Series([0, 3, 5, 1, 0], dtype=np.int64),
            "Exposure": [1.5, 0.4, 0.9, 1.0, 0.6],
            "VehPower": [5, 5, 6, 5, 7],
            "VehAge": [2, 2, 1, 2, 4],
            "DrivAge": [30, 30, 45, 30, 50],
            "BonusMalus": [50, 50, 80, 50, 60],
            "VehBrand": ["B1", "B1", "B2", "B1", "B3"],
            "VehGas": ["Regular", "Regular", "Diesel", "Regular", "Diesel"],
            "Area": ["A", "A", "C", "A", "B"],
            "Density": [100, 100, 1200, 100, 400],
            "Region": ["R11", "R11", "R82", "R11", "R24"],
        }
    )
    # Policy 30000 has 6 matched claim rows (tests uncapped claim_count vs freq cap of 4).
    # Policy 99999 is an orphan claim row (must be excluded).
    # Policy 100 has published ClaimNb=3 but 0 matched rows (claim_count must be 0).
    # Policy 25000 is on the exact boundary of the IDpol <= 25000 block.
    sev = pd.DataFrame(
        {
            "IDpol": pd.Series(
                [30000, 30000, 30000, 30000, 30000, 30000, 30002, 99999],
                dtype=np.int64,
            ),
            "ClaimAmount": [0.10, 0.20, 10.00, 20.00, 30.00, 40.00, 15.55, 999.99],
        }
    )
    return freq, sev


# >>> Claim matching and aggregation tests
def test_build_claims_and_policies_reconciles_without_duplication() -> None:
    freq, sev = _synthetic_tables()
    policies, matched_claims = claims.build_claims_and_policies(freq, sev)

    assert len(policies) == 5
    assert policies["IDpol"].tolist() == [100, 25000, 30000, 30001, 30002]
    assert "claim_nb_sensitivity" not in policies.columns

    # Matched claims exclude orphan 99999 and retain every row for policy 30000.
    assert len(matched_claims) == 7
    assert 99999 not in matched_claims["IDpol"].tolist()
    assert int(policies["claim_count"].sum()) == len(matched_claims)

    p100 = policies.loc[policies["IDpol"] == 100].iloc[0]
    assert p100["claim_nb_published"] == 3
    assert p100["claim_count"] == 0
    assert p100["claim_count_freq_target"] == 0
    assert p100["claim_amount_total"] == Decimal("0.00")
    assert bool(p100["in_low_id_block"]) is True

    p25000 = policies.loc[policies["IDpol"] == 25000].iloc[0]
    assert bool(p25000["in_low_id_block"]) is True

    p30000 = policies.loc[policies["IDpol"] == 30000].iloc[0]
    assert p30000["claim_count"] == 6
    assert p30000["claim_count_freq_target"] == 4
    assert p30000["claim_amount_total"] == Decimal("100.30")
    assert bool(p30000["in_low_id_block"]) is False

    p30001 = policies.loc[policies["IDpol"] == 30001].iloc[0]
    assert p30001["exposure_raw"] == 1.5
    assert p30001["exposure_capped"] == config.EXPOSURE_CAP

    p30002 = policies.loc[policies["IDpol"] == 30002].iloc[0]
    assert p30002["claim_count"] == 1
    assert p30002["claim_amount_total"] == Decimal("15.55")


def test_build_claims_and_policies_rejects_duplicate_freq_idpol() -> None:
    freq, sev = _synthetic_tables()
    dup_freq = pd.concat([freq, freq.iloc[[0]]], ignore_index=True)
    with pytest.raises(AssertionError, match="Duplicate IDpol"):
        claims.build_claims_and_policies(dup_freq, sev)


# >>> Group ID tests
def test_group_ids_deterministic_order_invariant_and_factor_sensitive() -> None:
    freq, _ = _synthetic_tables()
    g1 = claims.compute_group_ids(freq)
    shuffled = freq.sample(frac=1.0, random_state=7)
    g2 = claims.compute_group_ids(shuffled).reindex(freq.index)

    assert g1.tolist() == g2.tolist()
    # Policies 30001, 100, and 30002 share identical rating factors.
    id_to_group = dict(zip(freq["IDpol"].tolist(), g1.tolist(), strict=True))
    assert id_to_group[30001] == id_to_group[100] == id_to_group[30002]
    assert id_to_group[30000] != id_to_group[100]
    assert id_to_group[25000] != id_to_group[100]

    tweaked = freq.copy()
    tweaked.loc[tweaked["IDpol"] == 100, "BonusMalus"] = 51
    g_tweaked = claims.compute_group_ids(tweaked)
    tweaked_map = dict(zip(tweaked["IDpol"].tolist(), g_tweaked.tolist(), strict=True))
    assert tweaked_map[100] != tweaked_map[30001]


def test_group_id_collision_check_raises() -> None:
    freq, _ = _synthetic_tables()
    with pytest.raises(ValueError, match="collision"):
        claims.compute_group_ids(freq, hash_fn=lambda _key: "constant_digest")


# >>> Feature selection guardrail tests
def test_select_model_features_excludes_idpol_exposure_and_targets() -> None:
    freq, sev = _synthetic_tables()
    policies, _ = claims.build_claims_and_policies(freq, sev)
    features = claims.select_model_features(policies)
    assert list(features.columns) == list(config.FEATURE_COLS)
    for col in (
        "IDpol",
        "Exposure",
        "exposure_raw",
        "exposure_capped",
        "claim_nb_published",
        "claim_count",
        "claim_count_freq_target",
        "claim_amount_total",
        "in_low_id_block",
        "group_id",
    ):
        assert col not in features.columns
