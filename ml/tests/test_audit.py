"""Unit tests for aggregate-only Phase 1 data audit reporting."""

from pathlib import Path

import numpy as np
import pandas as pd

from pricing import audit, claims, data_load, splits


# >>> Synthetic helper
def _build_synthetic_inputs() -> tuple[
    pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, dict[str, int]
]:
    freq = pd.DataFrame(
        {
            "IDpol": pd.Series(
                [100 + i for i in range(5)] + [30000 + i for i in range(15)], dtype=np.int64
            ),
            "ClaimNb": pd.Series(
                [1, 2, 0, 1, 0] + [1, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], dtype=np.int64
            ),
            "Exposure": [0.5, 1.0, 0.8, 0.5, 1.2] + [0.9] * 15,
            "VehPower": [5 + (i % 3) for i in range(20)],
            "VehAge": [i % 5 for i in range(20)],
            "DrivAge": [25 + i for i in range(20)],
            "BonusMalus": [50 + (i * 2) for i in range(20)],
            "VehBrand": ["B1"] * 20,
            "VehGas": ["Regular"] * 20,
            "Area": ["A"] * 20,
            "Density": [100 + i * 10 for i in range(20)],
            "Region": ["R11"] * 20,
        }
    )
    sev = pd.DataFrame(
        {
            "IDpol": pd.Series([100, 30000, 30003, 30003, 30007, 99999], dtype=np.int64),
            "ClaimAmount": [100.00, 200.50, 50.00, 75.25, 1000.00, 333.00],
        }
    )
    policies, matched = claims.build_claims_and_policies(freq, sev)
    split_df = splits.build_group_splits(policies, discovery_fraction=0.10, n_folds=5, seed=42)
    raw_counts = data_load.compute_raw_counts(freq, sev)
    return freq, sev, policies, matched, split_df, raw_counts


# >>> Audit structure and determinism tests
def test_build_phase1_audit_reports_block_vs_rest_without_removed_fields(tmp_path: Path) -> None:
    freq, sev, policies, matched, split_df, raw_counts = _build_synthetic_inputs()
    twin = splits.compute_random_twin_leakage(split_df, n_folds=5, seed=42)
    hashes = {
        "freq_raw": data_load.dataframe_content_hash(freq, sort_cols=["IDpol"]),
        "sev_raw": data_load.dataframe_content_hash(sev, sort_cols=["IDpol", "ClaimAmount"]),
    }
    report = audit.build_phase1_audit(
        sev_raw=sev,
        policies=policies,
        matched_claims=matched,
        splits=split_df,
        raw_counts=raw_counts,
        source_meta={"source": "synthetic", "source_detail": {}},
        content_hashes=hashes,
        random_twin_leakage=twin,
        git_sha="abc123",
    )

    low = report["block_comparison"]["idpol_le_25000"]
    rest = report["block_comparison"]["idpol_gt_25000"]
    assert low["n_policies"] == 5
    assert low["n_policies_claimnb_pos_no_amount"] == 2
    assert low["claim_nb_published_sum"] == 4
    assert low["claim_count_sum"] == 1
    assert rest["n_policies"] == 15
    assert rest["n_policies_claimnb_pos_no_amount"] == 0
    assert rest["claim_count_sum"] == 4

    assert report["claim_anomalies"]["n_matched_claims"] == 5
    assert report["claim_anomalies"]["n_orphan_claim_rows"] == 1
    assert report["claim_anomalies"]["claim_amount_total_decimal"] == "1425.75"
    assert report["claim_anomalies"]["raw_float_minus_decimal_total"] == 0.0

    # Ensure removed concepts and raw policy rows never appear in output JSON.
    p1 = audit.write_audit_json(report, tmp_path / "run1.json")
    p2 = audit.write_audit_json(report, tmp_path / "run2.json")
    text1 = p1.read_text(encoding="utf-8")
    text2 = p2.read_text(encoding="utf-8")
    assert text1 == text2
    assert "claim_nb_sensitivity" not in text1
    assert "missing_at_random" not in text1
    assert '"IDpol"' not in text1
    assert "30007" not in text1
    assert "99999" not in text1
