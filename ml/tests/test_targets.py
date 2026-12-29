"""Unit tests for train-only frequency and per-claim-capped severity targets."""

from decimal import Decimal

import numpy as np
import pandas as pd
import pytest

from pricing import targets


# >>> Individual-claim capping vs post-sum capping
def test_individual_claim_capping_differs_from_post_sum_and_reconciles() -> None:
    # Policy 1 has 2 moderate claims (60 + 60 = 120); capping per claim at 100 keeps 120.
    # Policy 2 has 1 large claim (200); capping per claim at 100 keeps 100.
    policies = pd.DataFrame(
        {
            "IDpol": [1, 2, 3],
            "exposure_capped": [0.5, 1.0, 0.25],
            "claim_count": [2, 1, 0],
            "claim_count_freq_target": [2, 1, 0],
        }
    )
    claims_df = pd.DataFrame(
        {
            "IDpol": [1, 1, 2],
            "ClaimAmount": [Decimal("60.00"), Decimal("60.00"), Decimal("200.00")],
        }
    )
    losses = targets.aggregate_policy_losses(policies, claims_df, cap_amount=100.0)
    assert losses["capped_loss"].tolist() == [120.0, 100.0, 0.0]
    assert losses["uncapped_loss"].tolist() == [120.0, 200.0, 0.0]
    assert losses["avg_capped_claim"].tolist() == [60.0, 100.0, 0.0]
    assert losses["avg_uncapped_claim"].tolist() == [60.0, 200.0, 0.0]


def test_fit_severity_cap_and_loading_uses_train_claims_only() -> None:
    train_claims = pd.DataFrame({"IDpol": [1] * 200, "ClaimAmount": np.linspace(1.0, 200.0, 200)})
    val_claims = pd.DataFrame({"IDpol": [2], "ClaimAmount": [10_000_000.0]})
    all_claims = pd.concat([train_claims, val_claims], ignore_index=True)

    train_policies = pd.DataFrame({"IDpol": [1]})
    filtered = targets.filter_claims_for_policies(all_claims, train_policies)
    assert len(filtered) == 200
    spec = targets.fit_severity_cap_and_loading(filtered, cap_quantile=0.995)

    assert np.isclose(spec.cap_amount, np.quantile(np.linspace(1.0, 200.0, 200), 0.995))
    assert spec.cap_amount < 200.0
    assert spec.n_train_claims == 200
    assert spec.n_claims_capped == 1
    assert np.isclose(
        spec.train_capped_total + spec.n_train_claims * spec.excess_per_claim,
        spec.train_raw_total,
    )
    assert np.isclose(spec.train_capped_total * spec.loading_factor, spec.train_raw_total)


def test_build_frequency_arrays_and_validation() -> None:
    policies = pd.DataFrame(
        {
            "exposure_capped": [0.5, 1.0, 0.25],
            "claim_count_freq_target": [1, 0, 4],
        }
    )
    y_freq, w_freq = targets.build_frequency_arrays(policies)
    assert y_freq.tolist() == [2.0, 0.0, 16.0]
    assert w_freq.tolist() == [0.5, 1.0, 0.25]

    bad = pd.DataFrame({"exposure_capped": [0.0], "claim_count_freq_target": [1]})
    with pytest.raises(ValueError, match="positive"):
        targets.build_frequency_arrays(bad)

    bad_cap = pd.DataFrame({"exposure_capped": [1.0], "claim_count_freq_target": [5]})
    with pytest.raises(ValueError, match="bounds"):
        targets.build_frequency_arrays(bad_cap)
