"""Load, normalize, cache, and validate raw freMTPL2 policy and claim tables."""

from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from huggingface_hub import hf_hub_download
from sklearn.datasets import fetch_openml

from pricing import config

logger = logging.getLogger(__name__)

RAW_FREQ_PARQUET = "freMTPL2freq.parquet"
RAW_SEV_PARQUET = "freMTPL2sev.parquet"
RAW_METADATA_JSON = "source_metadata.json"


# >>> Normalization helpers
def _strip_quotes_value(value: object) -> object:
    if not isinstance(value, str):
        return value
    cleaned = value.strip()
    while len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ("'", '"'):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def strip_literal_quotes(df: pd.DataFrame) -> pd.DataFrame:
    """Return a copy with literal surrounding quotes stripped from string/categorical columns."""
    out = df.copy()
    for col in out.columns:
        series = out[col]
        if isinstance(series.dtype, pd.CategoricalDtype):
            mapped_cats = [_strip_quotes_value(cat) for cat in series.cat.categories]
            if len(set(mapped_cats)) != len(mapped_cats):
                raise ValueError(f"Stripping quotes creates duplicate categories in column '{col}'")
            renamed = series.cat.rename_categories(mapped_cats)
            out[col] = renamed.astype("string")
        elif pd.api.types.is_string_dtype(series.dtype):
            cleaned = [pd.NA if pd.isna(v) else _strip_quotes_value(v) for v in series.tolist()]
            out[col] = pd.Series(cleaned, index=out.index, dtype="string")
        elif pd.api.types.is_object_dtype(series.dtype):
            non_null = series.dropna()
            if len(non_null) > 0 and all(isinstance(v, str) for v in non_null.tolist()):
                cleaned = [pd.NA if pd.isna(v) else _strip_quotes_value(v) for v in series.tolist()]
                out[col] = pd.Series(cleaned, index=out.index, dtype="string")
    return out


def cast_integer_column(df: pd.DataFrame, col: str) -> pd.DataFrame:
    """Return a copy with `col` validated as exact finite integers and cast to int64."""
    if col not in df.columns:
        raise KeyError(f"Required column '{col}' is missing")
    out = df.copy()
    series = out[col]
    if series.isna().any():
        raise ValueError(f"Column '{col}' contains null values")

    if pd.api.types.is_integer_dtype(series.dtype):
        out[col] = series.astype(np.int64)
        return out

    if pd.api.types.is_string_dtype(series.dtype) or pd.api.types.is_object_dtype(series.dtype):
        stripped = [_strip_quotes_value(v) for v in series.tolist()]
        numeric = pd.to_numeric(pd.Series(stripped, index=out.index), errors="raise")
    elif pd.api.types.is_float_dtype(series.dtype):
        numeric = series
    else:
        raise TypeError(f"Unsupported dtype '{series.dtype}' for integer column '{col}'")

    arr = numeric.to_numpy(dtype=np.float64)
    if not np.isfinite(arr).all():
        raise ValueError(f"Column '{col}' contains non-finite values")
    if not np.array_equal(arr, np.floor(arr)):
        raise ValueError(f"Column '{col}' contains fractional non-integer values")
    out[col] = arr.astype(np.int64)
    return out


def normalize_raw_tables(
    freq: pd.DataFrame,
    sev: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Strip literal quotes and align key numeric column types across both raw tables."""
    freq_norm = strip_literal_quotes(freq)
    sev_norm = strip_literal_quotes(sev)

    freq_norm = cast_integer_column(freq_norm, config.IDPOL_COL)
    sev_norm = cast_integer_column(sev_norm, config.IDPOL_COL)
    freq_norm = cast_integer_column(freq_norm, config.CLAIM_NB_COL)

    freq_norm[config.EXPOSURE_COL] = pd.to_numeric(
        freq_norm[config.EXPOSURE_COL], errors="raise"
    ).astype(np.float64)
    sev_norm[config.CLAIM_AMOUNT_COL] = pd.to_numeric(
        sev_norm[config.CLAIM_AMOUNT_COL], errors="raise"
    ).astype(np.float64)

    for col in ("VehPower", "VehAge", "DrivAge", "BonusMalus", "Density"):
        if col in freq_norm.columns:
            freq_norm = cast_integer_column(freq_norm, col)

    return freq_norm, sev_norm


# >>> Raw data assertions
def compute_raw_counts(freq: pd.DataFrame, sev: pd.DataFrame) -> dict[str, int]:
    """Compute canonical raw freMTPL2 reconciliation counts."""
    freq_ids = set(freq[config.IDPOL_COL].to_numpy(dtype=np.int64).tolist())
    sev_ids = set(sev[config.IDPOL_COL].to_numpy(dtype=np.int64).tolist())

    claim_nb_pos = freq[config.CLAIM_NB_COL] > 0
    no_amount_mask = ~freq[config.IDPOL_COL].isin(sev_ids)
    low_id_mask = freq[config.IDPOL_COL] <= config.LOW_ID_BLOCK_MAX
    orphan_mask = ~sev[config.IDPOL_COL].isin(freq_ids)

    return {
        "n_policies": int(len(freq)),
        "n_claim_rows": int(len(sev)),
        "claim_nb_sum": int(freq[config.CLAIM_NB_COL].sum()),
        "n_policies_claimnb_pos_no_amount": int((claim_nb_pos & no_amount_mask).sum()),
        "n_policies_claimnb_pos_no_amount_low_id": int(
            (claim_nb_pos & no_amount_mask & low_id_mask).sum()
        ),
        "n_orphan_claim_rows": int(orphan_mask.sum()),
        "n_policies_exposure_gt_1": int((freq[config.EXPOSURE_COL] > config.EXPOSURE_CAP).sum()),
        "n_policies_low_id_block": int(low_id_mask.sum()),
    }


def assert_raw_counts(
    freq: pd.DataFrame,
    sev: pd.DataFrame,
    expected: dict[str, int] | None = None,
) -> dict[str, int]:
    """Assert uniqueness of policy IDs and exact raw freMTPL2 counts."""
    if not freq[config.IDPOL_COL].is_unique:
        n_dup = int(freq[config.IDPOL_COL].duplicated().sum())
        raise AssertionError(f"Duplicate {config.IDPOL_COL} rows found in freq table: {n_dup}")

    targets = config.RAW_EXPECTED_COUNTS if expected is None else expected
    actual = compute_raw_counts(freq, sev)
    mismatches = {
        key: (exp_val, actual[key]) for key, exp_val in targets.items() if actual[key] != exp_val
    }
    if mismatches:
        details = "; ".join(
            f"{key}: expected={exp_val}, actual={act_val}"
            for key, (exp_val, act_val) in sorted(mismatches.items())
        )
        raise AssertionError(f"Raw freMTPL2 count assertions failed: {details}")
    return actual


# >>> Content hashing
def dataframe_content_hash(
    df: pd.DataFrame,
    sort_cols: list[str] | None = None,
    chunk_size: int = 50_000,
) -> str:
    """Compute a deterministic SHA-256 hash of schema and sorted row values (not Parquet bytes)."""
    cols = sorted(df.columns.tolist())
    work = df[cols].copy()
    for col in cols:
        if pd.api.types.is_float_dtype(work[col].dtype):
            arr = work[col].to_numpy(dtype=np.float64, copy=True)
            arr[arr == 0.0] = 0.0
            work[col] = arr
    if sort_cols:
        work = work.sort_values(by=sort_cols, kind="mergesort")
    work = work.reset_index(drop=True)

    hasher = hashlib.sha256()
    header = {
        "n_rows": int(len(work)),
        "schema": [(col, str(work[col].dtype)) for col in cols],
    }
    hasher.update(json.dumps(header, sort_keys=True).encode("utf-8"))
    hasher.update(b"\n")

    for start in range(0, len(work), chunk_size):
        chunk = work.iloc[start : start + chunk_size]
        csv_bytes = chunk.to_csv(
            index=False,
            header=False,
            na_rep="<NULL>",
            lineterminator="\n",
        ).encode("utf-8")
        hasher.update(csv_bytes)
    return hasher.hexdigest()


# >>> Fetchers (OpenML primary, pinned Hugging Face fallback)
def fetch_fremtpl2_openml(
    data_home: Path | None = None,
    n_retries: int = 3,
    delay: float = 2.0,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Fetch freMTPL2freq (41214) and freMTPL2sev (41215) via sklearn.datasets.fetch_openml."""
    cache_home = str(data_home) if data_home is not None else None
    freq_bunch = fetch_openml(
        data_id=config.OPENML_FREQ_ID,
        as_frame=True,
        parser="pandas",
        cache=True,
        data_home=cache_home,
        n_retries=n_retries,
        delay=delay,
    )
    sev_bunch = fetch_openml(
        data_id=config.OPENML_SEV_ID,
        as_frame=True,
        parser="pandas",
        cache=True,
        data_home=cache_home,
        n_retries=n_retries,
        delay=delay,
    )
    if freq_bunch.frame is None or sev_bunch.frame is None:
        raise RuntimeError("fetch_openml returned empty frame for freMTPL2")
    return freq_bunch.frame, sev_bunch.frame


def fetch_fremtpl2_hf(
    repo_id: str = config.HF_REPO_ID,
    revision: str = config.HF_PINNED_REVISION,
    cache_dir: Path | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Fetch freMTPL2 CSVs from a pinned Hugging Face dataset commit revision."""
    if not revision:
        raise ValueError("Hugging Face revision SHA must be pinned before downloading")
    hf_cache = str(cache_dir) if cache_dir is not None else None
    freq_path = hf_hub_download(
        repo_id=repo_id,
        filename=config.HF_FREQ_FILENAME,
        repo_type="dataset",
        revision=revision,
        cache_dir=hf_cache,
    )
    sev_path = hf_hub_download(
        repo_id=repo_id,
        filename=config.HF_SEV_FILENAME,
        repo_type="dataset",
        revision=revision,
        cache_dir=hf_cache,
    )
    freq = pd.read_csv(freq_path, low_memory=False)
    sev = pd.read_csv(sev_path, low_memory=False)
    return freq, sev


def load_or_fetch_raw(
    raw_dir: Path = config.DATA_RAW_DIR,
    force_fetch: bool = False,
    n_retries: int = 3,
    delay: float = 2.0,
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """Load cached raw Parquets or fetch from OpenML with pinned HF fallback, asserting counts."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    freq_parquet = raw_dir / RAW_FREQ_PARQUET
    sev_parquet = raw_dir / RAW_SEV_PARQUET
    meta_path = raw_dir / RAW_METADATA_JSON

    if not force_fetch and freq_parquet.is_file() and sev_parquet.is_file():
        freq_norm, sev_norm = normalize_raw_tables(
            pd.read_parquet(freq_parquet),
            pd.read_parquet(sev_parquet),
        )
        raw_counts = assert_raw_counts(freq_norm, sev_norm)
        meta: dict[str, Any] = (
            json.loads(meta_path.read_text(encoding="utf-8"))
            if meta_path.is_file()
            else {"source": "local_cache"}
        )
        meta["raw_counts"] = raw_counts
        meta["freq_content_hash"] = dataframe_content_hash(freq_norm, sort_cols=[config.IDPOL_COL])
        meta["sev_content_hash"] = dataframe_content_hash(
            sev_norm, sort_cols=[config.IDPOL_COL, config.CLAIM_AMOUNT_COL]
        )
        return freq_norm, sev_norm, meta

    source = "openml"
    source_detail: dict[str, Any] = {
        "openml_freq_id": config.OPENML_FREQ_ID,
        "openml_sev_id": config.OPENML_SEV_ID,
    }
    openml_error: str | None = None
    try:
        freq_raw, sev_raw = fetch_fremtpl2_openml(
            data_home=raw_dir / "openml_cache",
            n_retries=n_retries,
            delay=delay,
        )
    except Exception as exc:  # noqa: BLE001
        openml_error = f"{type(exc).__name__}: {exc}"
        logger.warning("OpenML fetch failed (%s); falling back to Hugging Face mirror", exc)
        source = "huggingface"
        source_detail = {
            "hf_repo_id": config.HF_REPO_ID,
            "hf_revision": config.HF_PINNED_REVISION,
            "openml_error": openml_error,
        }
        freq_raw, sev_raw = fetch_fremtpl2_hf(
            repo_id=config.HF_REPO_ID,
            revision=config.HF_PINNED_REVISION,
            cache_dir=raw_dir / "hf_cache",
        )

    freq_norm, sev_norm = normalize_raw_tables(freq_raw, sev_raw)
    raw_counts = assert_raw_counts(freq_norm, sev_norm)

    freq_norm.to_parquet(freq_parquet, index=False)
    sev_norm.to_parquet(sev_parquet, index=False)

    metadata: dict[str, Any] = {
        "source": source,
        "source_detail": source_detail,
        "raw_counts": raw_counts,
        "freq_content_hash": dataframe_content_hash(freq_norm, sort_cols=[config.IDPOL_COL]),
        "sev_content_hash": dataframe_content_hash(
            sev_norm, sort_cols=[config.IDPOL_COL, config.CLAIM_AMOUNT_COL]
        ),
    }
    meta_path.write_text(json.dumps(metadata, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return freq_norm, sev_norm, metadata
