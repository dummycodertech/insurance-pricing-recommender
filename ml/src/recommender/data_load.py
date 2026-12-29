"""Load, validate, and safely extract features from CoIL 2000 (UCI id 125)."""

from __future__ import annotations

import hashlib
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

from recommender import config


# >>> Download and raw loading
def download_coil2000(raw_dir: Path = config.DATA_RAW_DIR) -> Path:
    """Download and extract the official UCI id 125 zip archive if missing."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    needed = (config.TICDATA_FILENAME, config.TICEVAL_FILENAME, config.TICTGTS_FILENAME)
    if all((raw_dir / fname).is_file() for fname in needed):
        return raw_dir

    zip_path = raw_dir / "coil2000.zip"
    urllib.request.urlretrieve(config.UCI_ZIP_URL, zip_path)
    with zipfile.ZipFile(zip_path) as zf:
        zf.extractall(raw_dir)
    return raw_dir


def load_coil2000_raw(
    raw_dir: Path = config.DATA_RAW_DIR,
    *,
    auto_download: bool = True,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load `ticdata2000` (5,822) and combined all-customers table (9,822) with exact checks."""
    if auto_download:
        download_coil2000(raw_dir)

    tic_data = pd.read_csv(
        raw_dir / config.TICDATA_FILENAME,
        sep=r"\s+",
        header=None,
        names=list(config.ALL_RAW_COLS),
    )
    tic_eval = pd.read_csv(
        raw_dir / config.TICEVAL_FILENAME,
        sep=r"\s+",
        header=None,
        names=list(config.ALL_RAW_COLS[:-1]),
    )
    tic_tgts = pd.read_csv(
        raw_dir / config.TICTGTS_FILENAME,
        sep=r"\s+",
        header=None,
        names=[config.PRODUCT_COLS[-1]],
    )

    if tic_data.shape != (config.EXPECTED_TICDATA_ROWS, config.EXPECTED_TOTAL_COLS):
        raise AssertionError(
            f"Unexpected ticdata shape: {tic_data.shape} "
            f"(expected {(config.EXPECTED_TICDATA_ROWS, config.EXPECTED_TOTAL_COLS)})"
        )
    if tic_eval.shape != (config.EXPECTED_TICEVAL_ROWS, config.EXPECTED_TOTAL_COLS - 1):
        raise AssertionError(
            f"Unexpected ticeval shape: {tic_eval.shape} "
            f"(expected {(config.EXPECTED_TICEVAL_ROWS, config.EXPECTED_TOTAL_COLS - 1)})"
        )
    if tic_tgts.shape != (config.EXPECTED_TICEVAL_ROWS, 1):
        raise AssertionError(
            f"Unexpected tictgts shape: {tic_tgts.shape} "
            f"(expected {(config.EXPECTED_TICEVAL_ROWS, 1)})"
        )

    eval_full = pd.concat([tic_eval, tic_tgts], axis=1)
    combined = pd.concat([tic_data, eval_full], axis=0, ignore_index=True)
    if combined.shape != (config.EXPECTED_TOTAL_CUSTOMERS, config.EXPECTED_TOTAL_COLS):
        raise AssertionError(f"Unexpected combined CoIL 2000 shape: {combined.shape}")
    if combined.isna().any().any():
        raise AssertionError("Null values found in raw CoIL 2000 tables")
    return tic_data, combined


# >>> Safe feature extraction (unconditionally drops attributes 44-64)
def extract_safe_features(raw_df: pd.DataFrame) -> tuple[pd.DataFrame, np.ndarray]:
    """Return `(sociodem_df, items_binary)` while strictly excluding contribution columns 44-64."""
    missing_socio = [c for c in config.SOCIODEMO_COLS if c not in raw_df.columns]
    missing_items = [c for c in config.PRODUCT_COLS if c not in raw_df.columns]
    if missing_socio or missing_items:
        raise KeyError(f"Missing columns: socio={missing_socio}, items={missing_items}")

    # Copy only allowed sociodemographic attributes (1-43); never read 44-64.
    sociodem = raw_df.loc[:, list(config.SOCIODEMO_COLS)].copy().reset_index(drop=True)
    forbidden_overlap = set(sociodem.columns) & set(config.FORBIDDEN_CONTRIBUTION_COLS)
    if forbidden_overlap:
        raise AssertionError(f"Forbidden contribution columns leaked: {sorted(forbidden_overlap)}")

    item_counts = raw_df.loc[:, list(config.PRODUCT_COLS)].to_numpy(dtype=np.float64)
    if (item_counts < 0.0).any() or not np.isfinite(item_counts).all():
        raise ValueError("Policy count columns must be finite and non-negative")
    items_binary = (item_counts > 0.0).astype(np.float64)
    return sociodem, items_binary


def content_hash_df(df: pd.DataFrame) -> str:
    """Deterministic SHA-256 hash of a dataframe's schema and exact row CSV representation."""
    hasher = hashlib.sha256()
    header = "|".join(f"{col}:{df[col].dtype}" for col in df.columns)
    hasher.update(header.encode("utf-8"))
    hasher.update(b"\n")
    hasher.update(df.to_csv(index=False, header=False, lineterminator="\n").encode("utf-8"))
    return hasher.hexdigest()


# >>> Customer-level 5-fold CV split
def make_customer_folds(
    n_customers: int,
    *,
    n_folds: int = config.N_FOLDS,
    seed: int = config.SEED,
) -> np.ndarray:
    """Assign each customer row to exactly one CV fold via fixed-seed permutation."""
    if n_customers < n_folds:
        raise ValueError(f"n_customers={n_customers} < n_folds={n_folds}")
    rng = np.random.default_rng(seed)
    perm = rng.permutation(n_customers)
    folds = np.empty(n_customers, dtype=np.int64)
    folds[perm] = np.arange(n_customers, dtype=np.int64) % n_folds
    return folds
