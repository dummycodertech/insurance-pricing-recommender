"""Aggregate-only Phase 1 data audit report (zero policy rows, zero IDpol values)."""

from __future__ import annotations

import json
import subprocess
from decimal import Decimal
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from pricing import config


# >>> Provenance helpers
def get_git_sha(repo_root: Path = config.REPO_ROOT) -> str:
    """Return current HEAD git SHA, or 'unknown' if unavailable."""
    try:
        out = subprocess.check_output(
            ["git", "-C", str(repo_root), "rev-parse", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        return out.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _to_decimal(val: object) -> Decimal:
    if isinstance(val, Decimal):
        return val.quantize(Decimal("0.01"))
    return Decimal(str(val)).quantize(Decimal("0.01"))


def _sum_decimal(series: pd.Series) -> Decimal:
    total = Decimal("0.00")
    for val in series.tolist():
        total += _to_decimal(val)
    return total.quantize(Decimal("0.01"))


# >>> Aggregate summary builders
def _summarize_block(df: pd.DataFrame) -> dict[str, Any]:
    n_policies = int(len(df))
    exp_raw = float(df["exposure_raw"].sum())
    exp_cap = float(df["exposure_capped"].sum())
    claim_pub = int(df["claim_nb_published"].sum())
    claim_cnt = int(df["claim_count"].sum())
    claim_freq_tgt = int(df["claim_count_freq_target"].sum())
    total_amt = _sum_decimal(df["claim_amount_total"])

    claimnb_pos = df["claim_nb_published"] > 0
    no_matched = df["claim_count"] == 0
    has_matched = df["claim_count"] > 0

    return {
        "n_policies": n_policies,
        "n_groups": int(df["group_id"].nunique()),
        "exposure_raw_sum": round(exp_raw, 6),
        "exposure_capped_sum": round(exp_cap, 6),
        "n_policies_exposure_gt_1": int((df["exposure_raw"] > config.EXPOSURE_CAP).sum()),
        "n_policies_exposure_le_0": int((df["exposure_raw"] <= 0.0).sum()),
        "claim_nb_published_sum": claim_pub,
        "n_policies_claimnb_pos": int(claimnb_pos.sum()),
        "n_policies_claimnb_pos_no_amount": int((claimnb_pos & no_matched).sum()),
        "n_policies_claimnb_zero_with_sev": int(
            ((df["claim_nb_published"] == 0) & has_matched).sum()
        ),
        "n_policies_claim_nb_ne_claim_count": int(
            (df["claim_nb_published"] != df["claim_count"]).sum()
        ),
        "claim_count_sum": claim_cnt,
        "claim_count_freq_target_sum": claim_freq_tgt,
        "n_policies_claim_count_gt_4": int((df["claim_count"] > config.FREQ_CLAIM_COUNT_CAP).sum()),
        "claim_amount_total_decimal": str(total_amt),
        "matched_frequency_per_exposure": round(claim_cnt / exp_cap, 6) if exp_cap > 0 else 0.0,
        "published_frequency_per_exposure": round(claim_pub / exp_cap, 6) if exp_cap > 0 else 0.0,
    }


def _summarize_claims(
    sev_raw: pd.DataFrame,
    matched_claims: pd.DataFrame,
    policies: pd.DataFrame,
    n_orphan_claim_rows: int,
) -> dict[str, Any]:
    amounts = matched_claims[config.CLAIM_AMOUNT_COL].map(_to_decimal)
    amt_float = np.array([float(a) for a in amounts.tolist()], dtype=np.float64)
    total_dec = _sum_decimal(amounts)

    freq_ids = set(policies[config.IDPOL_COL].to_numpy(dtype=np.int64).tolist())
    matched_raw_sev = sev_raw.loc[sev_raw[config.IDPOL_COL].isin(freq_ids), config.CLAIM_AMOUNT_COL]
    raw_sum_float = float(matched_raw_sev.sum())
    rounding_diff = round(raw_sum_float - float(total_dec), 6)

    quantiles = {}
    if len(amt_float) > 0:
        quantiles = {
            "claim_amount_min": str(min(amounts.tolist())),
            "claim_amount_p50": round(float(np.quantile(amt_float, 0.50)), 2),
            "claim_amount_p95": round(float(np.quantile(amt_float, 0.95)), 2),
            "claim_amount_p99": round(float(np.quantile(amt_float, 0.99)), 2),
            "claim_amount_p995": round(float(np.quantile(amt_float, 0.995)), 2),
            "claim_amount_max": str(max(amounts.tolist())),
        }

    return {
        "n_matched_claims": int(len(matched_claims)),
        "n_orphan_claim_rows": int(n_orphan_claim_rows),
        "n_claims_amount_le_0": int(sum(1 for a in amounts.tolist() if a <= Decimal("0.00"))),
        "n_claims_amount_null": int(matched_claims[config.CLAIM_AMOUNT_COL].isna().sum()),
        "claim_amount_total_decimal": str(total_dec),
        "raw_float_minus_decimal_total": rounding_diff,
        "n_policies_exposure_le_0": int((policies["exposure_raw"] <= 0.0).sum()),
        "n_policies_claim_count_gt_4": int(
            (policies["claim_count"] > config.FREQ_CLAIM_COUNT_CAP).sum()
        ),
        "n_policies_claimnb_zero_with_sev": int(
            ((policies["claim_nb_published"] == 0) & (policies["claim_count"] > 0)).sum()
        ),
        "n_policies_claim_nb_ne_claim_count": int(
            (policies["claim_nb_published"] != policies["claim_count"]).sum()
        ),
        **quantiles,
    }


def _summarize_splits(policies: pd.DataFrame, splits: pd.DataFrame) -> dict[str, dict[str, Any]]:
    merged = policies.merge(
        splits[[config.IDPOL_COL, "split_role", "fold"]],
        on=config.IDPOL_COL,
        how="inner",
        validate="one_to_one",
    )
    if len(merged) != len(policies):
        raise AssertionError("Split merge did not preserve policy count")

    summary: dict[str, dict[str, Any]] = {}
    disc = merged.loc[merged["split_role"] == "discovery"]
    summary["discovery"] = _split_bucket_stats(disc)

    cv_folds = sorted(merged.loc[merged["split_role"] == "cv", "fold"].unique().tolist())
    for fold_id in cv_folds:
        bucket = merged.loc[(merged["split_role"] == "cv") & (merged["fold"] == fold_id)]
        summary[f"fold_{int(fold_id)}"] = _split_bucket_stats(bucket)
    return summary


def _split_bucket_stats(df: pd.DataFrame) -> dict[str, Any]:
    return {
        "n_policies": int(len(df)),
        "n_groups": int(df["group_id"].nunique()),
        "exposure_capped_sum": round(float(df["exposure_capped"].sum()), 6),
        "claim_count_sum": int(df["claim_count"].sum()),
        "claim_count_freq_target_sum": int(df["claim_count_freq_target"].sum()),
        "claim_amount_total_decimal": str(_sum_decimal(df["claim_amount_total"])),
        "n_low_id_block_policies": int(df["in_low_id_block"].sum()),
    }


# >>> Public report builder and writer
def build_phase1_audit(
    sev_raw: pd.DataFrame,
    policies: pd.DataFrame,
    matched_claims: pd.DataFrame,
    splits: pd.DataFrame,
    raw_counts: dict[str, int],
    source_meta: dict[str, Any],
    content_hashes: dict[str, str],
    random_twin_leakage: dict[str, object],
    git_sha: str | None = None,
) -> dict[str, Any]:
    """Assemble the aggregate-only Phase 1 audit report."""
    low_block = policies.loc[policies["in_low_id_block"]]
    rest_block = policies.loc[~policies["in_low_id_block"]]

    return {
        "phase": 1,
        "provenance": {
            "git_sha": get_git_sha() if git_sha is None else git_sha,
            "seed": config.SEED,
            "source": source_meta.get("source", "unknown"),
            "source_detail": source_meta.get("source_detail", {}),
            "content_hashes": dict(sorted(content_hashes.items())),
        },
        "raw_counts": dict(sorted(raw_counts.items())),
        "claim_definition": {
            "primary": "matched_freMTPL2sev_rows",
            "freq_target_cap": config.FREQ_CLAIM_COUNT_CAP,
            "severity_and_market_capped": False,
            "sensitivity": f"drop_idpol_le_{config.LOW_ID_BLOCK_MAX}_block",
        },
        "block_comparison": {
            f"idpol_le_{config.LOW_ID_BLOCK_MAX}": _summarize_block(low_block),
            f"idpol_gt_{config.LOW_ID_BLOCK_MAX}": _summarize_block(rest_block),
        },
        "claim_anomalies": _summarize_claims(
            sev_raw=sev_raw,
            matched_claims=matched_claims,
            policies=policies,
            n_orphan_claim_rows=raw_counts["n_orphan_claim_rows"],
        ),
        "split_summary": _summarize_splits(policies, splits),
        "random_twin_leakage": random_twin_leakage,
    }


def write_audit_json(report: dict[str, Any], path: Path) -> Path:
    """Serialize an aggregate audit dictionary deterministically to UTF-8 JSON."""
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(report, indent=2, sort_keys=True, allow_nan=False) + "\n"
    path.write_text(payload, encoding="utf-8")
    return path
