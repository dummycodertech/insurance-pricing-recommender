"""End-to-end Phase 1 runner: fetch freMTPL2, build claims/policies/splits, emit audit JSON."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any

from pricing import audit, claims, config, data_load, splits

POLICIES_PARQUET = "policies.parquet"
CLAIMS_PARQUET = "claims.parquet"
SPLITS_PARQUET = "splits.parquet"
AUDIT_JSON = "phase1_data_audit.json"


# >>> Pipeline runner
def run_phase1(
    raw_dir: Path = config.DATA_RAW_DIR,
    processed_dir: Path = config.DATA_PROCESSED_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    force_fetch: bool = False,
) -> dict[str, Any]:
    """Execute Phase 1 end-to-end and return the aggregate audit dictionary."""
    freq, sev, source_meta = data_load.load_or_fetch_raw(raw_dir=raw_dir, force_fetch=force_fetch)
    policies, matched_claims = claims.build_claims_and_policies(freq, sev)
    split_df = splits.build_group_splits(
        policies,
        discovery_fraction=config.DISCOVERY_FRACTION,
        n_folds=config.N_FOLDS,
        seed=config.SEED,
    )
    twin_diag = splits.compute_random_twin_leakage(
        split_df,
        n_folds=config.N_FOLDS,
        seed=config.SEED,
    )

    processed_dir.mkdir(parents=True, exist_ok=True)
    policies.to_parquet(processed_dir / POLICIES_PARQUET, index=False)
    matched_claims.to_parquet(processed_dir / CLAIMS_PARQUET, index=False)
    split_df.to_parquet(processed_dir / SPLITS_PARQUET, index=False)

    content_hashes = {
        "freq_raw": source_meta["freq_content_hash"],
        "sev_raw": source_meta["sev_content_hash"],
        "policies": data_load.dataframe_content_hash(policies, sort_cols=[config.IDPOL_COL]),
        "claims": data_load.dataframe_content_hash(
            matched_claims, sort_cols=[config.IDPOL_COL, config.CLAIM_AMOUNT_COL]
        ),
        "splits": data_load.dataframe_content_hash(split_df, sort_cols=[config.IDPOL_COL]),
    }

    report = audit.build_phase1_audit(
        sev_raw=sev,
        policies=policies,
        matched_claims=matched_claims,
        splits=split_df,
        raw_counts=source_meta["raw_counts"],
        source_meta=source_meta,
        content_hashes=content_hashes,
        random_twin_leakage=twin_diag,
    )
    audit.write_audit_json(report, reports_dir / AUDIT_JSON)
    return report


# >>> Gate printing
def print_gate_table(report: dict[str, Any]) -> None:
    """Print the Phase 1 verification gate table from the aggregate audit dictionary."""
    raw = report["raw_counts"]
    exp = config.RAW_EXPECTED_COUNTS
    anomalies = report["claim_anomalies"]
    twin = report["random_twin_leakage"]
    checks = [
        ("Policies", exp["n_policies"], raw["n_policies"]),
        ("Claim rows", exp["n_claim_rows"], raw["n_claim_rows"]),
        ("ClaimNb sum", exp["claim_nb_sum"], raw["claim_nb_sum"]),
        (
            "ClaimNb>0 no amount (all)",
            exp["n_policies_claimnb_pos_no_amount"],
            raw["n_policies_claimnb_pos_no_amount"],
        ),
        (
            "ClaimNb>0 no amount (IDpol<=25000)",
            exp["n_policies_claimnb_pos_no_amount_low_id"],
            raw["n_policies_claimnb_pos_no_amount_low_id"],
        ),
        ("Orphan claim rows", exp["n_orphan_claim_rows"], raw["n_orphan_claim_rows"]),
        ("Exposure > 1 policies", exp["n_policies_exposure_gt_1"], raw["n_policies_exposure_gt_1"]),
        ("IDpol <= 25000 block", exp["n_policies_low_id_block"], raw["n_policies_low_id_block"]),
    ]

    print("| Check | Expected | Actual | Status |")
    print("| --- | --- | --- | --- |")
    for label, expected, actual in checks:
        status = "PASS" if expected == actual else "FAIL"
        print(f"| {label} | {expected} | {actual} | {status} |")
    expected_matched = raw["n_claim_rows"] - raw["n_orphan_claim_rows"]
    match_status = "PASS" if anomalies["n_matched_claims"] == expected_matched else "FAIL"
    print(
        f"| Post-join claim reconciliation | {anomalies['n_matched_claims']} | "
        f"{expected_matched} | {match_status} |"
    )
    print(
        f"| Random 5-fold twin share (CV pool) | ~0.32 | {twin['overall_share']:.6f} | REPORTED |"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Phase 1 freMTPL2 data pipeline.")
    parser.add_argument("--force-fetch", action="store_true", help="Re-fetch raw data.")
    args = parser.parse_args()
    report = run_phase1(force_fetch=args.force_fetch)
    print_gate_table(report)


if __name__ == "__main__":
    main()
