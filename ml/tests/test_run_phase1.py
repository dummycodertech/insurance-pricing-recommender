"""End-to-end unit tests for the Phase 1 runner using synthetic raw Parquets."""

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from pricing import config, data_load, run_phase1, splits


# >>> Synthetic fixture builder
def _write_synthetic_raw(raw_dir: Path) -> dict[str, int]:
    raw_dir.mkdir(parents=True, exist_ok=True)
    n_low = 6
    n_high = 24
    idpols = [100 + i for i in range(n_low)] + [30000 + i for i in range(n_high)]
    # Make exact rating-factor twins across pairs in the high block.
    driv_age = [30 + i for i in range(n_low)] + [20 + (i // 2) for i in range(n_high)]
    freq = pd.DataFrame(
        {
            "IDpol": pd.Series(idpols, dtype=np.int64),
            "ClaimNb": pd.Series([1, 2, 0, 1, 0, 0] + [1, 0] * 12, dtype=np.int64),
            "Exposure": [0.5, 1.2] + [0.8] * (n_low + n_high - 2),
            "VehPower": [5] * (n_low + n_high),
            "VehAge": [3] * (n_low + n_high),
            "DrivAge": driv_age,
            "BonusMalus": [50] * (n_low + n_high),
            "VehBrand": ["'B1'"] * (n_low + n_high),
            "VehGas": ["'Regular'"] * (n_low + n_high),
            "Area": ["'A'"] * (n_low + n_high),
            "Density": [100] * (n_low + n_high),
            "Region": ["'R11'"] * (n_low + n_high),
        }
    )
    sev = pd.DataFrame(
        {
            "IDpol": pd.Series([100, 30000, 30000, 30002, 99999], dtype=np.int64),
            "ClaimAmount": [10.25, 100.00, 200.50, 50.00, 777.00],
        }
    )
    freq.to_parquet(raw_dir / data_load.RAW_FREQ_PARQUET, index=False)
    sev.to_parquet(raw_dir / data_load.RAW_SEV_PARQUET, index=False)
    return {
        "n_policies": n_low + n_high,
        "n_claim_rows": 5,
        "claim_nb_sum": 4 + 12,
        "n_policies_claimnb_pos_no_amount": 2 + 10,
        "n_policies_claimnb_pos_no_amount_low_id": 2,
        "n_orphan_claim_rows": 1,
        "n_policies_exposure_gt_1": 1,
        "n_policies_low_id_block": n_low,
    }


# >>> End-to-end determinism and content-hash test
def test_run_phase1_creates_all_artifacts_and_reproduces_content_hashes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    raw_dir = tmp_path / "raw"
    expected = _write_synthetic_raw(raw_dir)
    monkeypatch.setattr(config, "RAW_EXPECTED_COUNTS", expected)

    proc_1 = tmp_path / "processed_1"
    proc_2 = tmp_path / "processed_2"
    rep_1 = tmp_path / "reports_1"
    rep_2 = tmp_path / "reports_2"

    report_1 = run_phase1.run_phase1(raw_dir=raw_dir, processed_dir=proc_1, reports_dir=rep_1)
    report_2 = run_phase1.run_phase1(raw_dir=raw_dir, processed_dir=proc_2, reports_dir=rep_2)

    for pdir in (proc_1, proc_2):
        assert (pdir / run_phase1.POLICIES_PARQUET).is_file()
        assert (pdir / run_phase1.CLAIMS_PARQUET).is_file()
        assert (pdir / run_phase1.SPLITS_PARQUET).is_file()

    # Compare canonical data content hashes, not Parquet file bytes.
    assert report_1["provenance"]["content_hashes"] == report_2["provenance"]["content_hashes"]

    policies = pd.read_parquet(proc_1 / run_phase1.POLICIES_PARQUET)
    matched_claims = pd.read_parquet(proc_1 / run_phase1.CLAIMS_PARQUET)
    split_df = pd.read_parquet(proc_1 / run_phase1.SPLITS_PARQUET)

    assert len(policies) == expected["n_policies"]
    assert len(matched_claims) == 4
    assert int(policies["claim_count"].sum()) == len(matched_claims)
    splits.assert_no_group_overlap(split_df)

    audit_1 = (rep_1 / run_phase1.AUDIT_JSON).read_text(encoding="utf-8")
    audit_2 = (rep_2 / run_phase1.AUDIT_JSON).read_text(encoding="utf-8")
    assert audit_1 == audit_2
    parsed = json.loads(audit_1)
    assert parsed["block_comparison"]["idpol_le_25000"]["n_policies"] == 6
    assert parsed["block_comparison"]["idpol_gt_25000"]["n_policies"] == 24
