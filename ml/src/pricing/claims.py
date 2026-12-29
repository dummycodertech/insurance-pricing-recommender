"""Canonical claim definition, DECIMAL(18,2) aggregation, and deterministic group IDs."""

from __future__ import annotations

import hashlib
import json
from decimal import Decimal

import duckdb
import numpy as np
import pandas as pd

from pricing import config


# >>> Deterministic group IDs
def _canonical_tuple_key(values: tuple[object, ...]) -> str:
    normalized: list[object] = []
    for val in values:
        if pd.isna(val):
            normalized.append(None)
        elif isinstance(val, (int, np.integer)):
            normalized.append(int(val))
        elif isinstance(val, (float, np.floating)):
            fval = float(val)
            normalized.append(0.0 if fval == 0.0 else fval)
        else:
            normalized.append(str(val))
    return json.dumps(normalized, ensure_ascii=True, separators=(",", ":"))


def hash_rating_factor_key(key: str) -> str:
    """Return SHA-256 hex digest for a canonical rating-factor tuple key."""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def compute_group_ids(
    df: pd.DataFrame,
    group_cols: tuple[str, ...] = config.GROUP_COLS,
    hash_fn=hash_rating_factor_key,
) -> pd.Series:
    """Assign a deterministic SHA-256 group_id from rating factors, checking for collisions."""
    missing = [col for col in group_cols if col not in df.columns]
    if missing:
        raise KeyError(f"Missing rating-factor columns for group_id: {missing}")

    tuples = list(zip(*(df[col].tolist() for col in group_cols), strict=True))
    key_by_unique_tuple: dict[tuple[object, ...], str] = {}
    hash_by_key: dict[str, str] = {}
    seen_hashes: dict[str, str] = {}

    for tup in tuples:
        if tup in key_by_unique_tuple:
            continue
        key = _canonical_tuple_key(tup)
        key_by_unique_tuple[tup] = key
        if key in hash_by_key:
            continue
        digest = hash_fn(key)
        if digest in seen_hashes and seen_hashes[digest] != key:
            raise ValueError(
                f"group_id hash collision detected between keys {seen_hashes[digest]!r} and {key!r}"
            )
        seen_hashes[digest] = key
        hash_by_key[key] = digest

    digests = [hash_by_key[key_by_unique_tuple[tup]] for tup in tuples]
    return pd.Series(digests, index=df.index, name="group_id", dtype="string")


# >>> Canonical claim-row matching and aggregation
def _decimal_sum(series: pd.Series) -> Decimal:
    total = Decimal("0.00")
    for val in series.tolist():
        if isinstance(val, Decimal):
            total += val
        else:
            total += Decimal(str(val))
    return total.quantize(Decimal("0.01"))


def build_claims_and_policies(
    freq: pd.DataFrame,
    sev: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Build matched claim-row table and policy table aggregated as DECIMAL(18,2).

    A claim is defined strictly as a matched row in `freMTPL2sev` linked by `IDpol`.
    `claim_count` is the uncapped matched row count (used for severity and market outcomes).
    `claim_count_freq_target` caps `claim_count` at 4 solely for the frequency training target.
    """
    if not freq[config.IDPOL_COL].is_unique:
        raise AssertionError(f"Duplicate {config.IDPOL_COL} rows in freq table before join")

    con = duckdb.connect(database=":memory:")
    try:
        con.register("freq_raw", freq)
        con.register("sev_raw", sev)

        con.execute(
            f"""
            CREATE TEMP TABLE claims_tbl AS
            SELECT
                CAST(s.{config.IDPOL_COL} AS BIGINT) AS {config.IDPOL_COL},
                CAST(s.{config.CLAIM_AMOUNT_COL} AS DECIMAL(18,2)) AS {config.CLAIM_AMOUNT_COL}
            FROM sev_raw AS s
            INNER JOIN freq_raw AS f
                ON CAST(s.{config.IDPOL_COL} AS BIGINT) = CAST(f.{config.IDPOL_COL} AS BIGINT)
            ORDER BY {config.IDPOL_COL}, {config.CLAIM_AMOUNT_COL}
            """
        )

        claims = (
            con.sql(
                f"""
            SELECT {config.IDPOL_COL}, {config.CLAIM_AMOUNT_COL}
            FROM claims_tbl
            ORDER BY {config.IDPOL_COL}, {config.CLAIM_AMOUNT_COL}
            """
            )
            .to_arrow_table()
            .to_pandas()
        )

        con.execute(
            f"""
            CREATE TEMP TABLE agg_tbl AS
            SELECT
                CAST({config.IDPOL_COL} AS BIGINT) AS {config.IDPOL_COL},
                CAST(COUNT(*) AS BIGINT) AS claim_count,
                CAST(
                    SUM(CAST({config.CLAIM_AMOUNT_COL} AS DECIMAL(18,2))) AS DECIMAL(18,2)
                ) AS claim_amount_total
            FROM claims_tbl
            GROUP BY {config.IDPOL_COL}
            ORDER BY {config.IDPOL_COL}
            """
        )

        factor_select = ",\n                ".join(f"f.{col}" for col in config.GROUP_COLS)
        policies = (
            con.sql(
                f"""
            SELECT
                CAST(f.{config.IDPOL_COL} AS BIGINT) AS {config.IDPOL_COL},
                {factor_select},
                CAST(f.{config.EXPOSURE_COL} AS DOUBLE) AS exposure_raw,
                CAST(
                    LEAST(CAST(f.{config.EXPOSURE_COL} AS DOUBLE), {config.EXPOSURE_CAP}) AS DOUBLE
                ) AS exposure_capped,
                CAST(f.{config.CLAIM_NB_COL} AS BIGINT) AS claim_nb_published,
                CAST(COALESCE(a.claim_count, 0) AS BIGINT) AS claim_count,
                CAST(
                    LEAST(COALESCE(a.claim_count, 0), {config.FREQ_CLAIM_COUNT_CAP}) AS BIGINT
                ) AS claim_count_freq_target,
                CAST(
                    COALESCE(a.claim_amount_total, CAST(0.00 AS DECIMAL(18,2))) AS DECIMAL(18,2)
                ) AS claim_amount_total,
                CAST(
                    CAST(f.{config.IDPOL_COL} AS BIGINT) <= {config.LOW_ID_BLOCK_MAX} AS BOOLEAN
                ) AS in_low_id_block
            FROM freq_raw AS f
            LEFT JOIN agg_tbl AS a
                ON CAST(f.{config.IDPOL_COL} AS BIGINT) = a.{config.IDPOL_COL}
            ORDER BY {config.IDPOL_COL}
            """
            )
            .to_arrow_table()
            .to_pandas()
        )
    finally:
        con.close()

    # >>> Reconciliation assertions
    if len(policies) != len(freq):
        raise AssertionError(
            f"Policy row count changed after join: expected={len(freq)}, actual={len(policies)}"
        )
    if int(policies["claim_count"].sum()) != len(claims):
        raise AssertionError(
            "claim_count sum does not match matched claim rows: "
            f"sum={int(policies['claim_count'].sum())}, rows={len(claims)}"
        )
    claims_total = _decimal_sum(claims[config.CLAIM_AMOUNT_COL])
    policies_total = _decimal_sum(policies["claim_amount_total"])
    if claims_total != policies_total:
        raise AssertionError(
            f"DECIMAL(18,2) total mismatch: claims={claims_total}, policies={policies_total}"
        )

    policies["group_id"] = compute_group_ids(policies)
    return policies, claims


# >>> Feature selection guardrail
def select_model_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return a copy containing only allowed rating-factor features (no IDpol or Exposure)."""
    forbidden = set(config.FORBIDDEN_FEATURE_COLS) | {
        "exposure_raw",
        "exposure_capped",
        "claim_nb_published",
        "claim_count",
        "claim_count_freq_target",
        "claim_amount_total",
        "in_low_id_block",
        "group_id",
        "split_role",
        "fold",
    }
    feature_cols = list(config.FEATURE_COLS)
    overlap = forbidden.intersection(feature_cols)
    if overlap:
        raise AssertionError(f"Forbidden columns present in FEATURE_COLS: {sorted(overlap)}")
    return df[feature_cols].copy()
