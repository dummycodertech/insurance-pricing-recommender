"""Constants and canonical paths for the freMTPL2 pricing module."""

from pathlib import Path

# >>> Reproducibility
SEED: int = 42

# >>> Data sources
OPENML_FREQ_ID: int = 41214
OPENML_SEV_ID: int = 41215
HF_REPO_ID: str = "mabilton/fremtpl2"
HF_PINNED_REVISION: str = "b645a3d34da6edf421785c83ddd39637b6553a10"
HF_FREQ_FILENAME: str = "freMTPL2freq.csv"
HF_SEV_FILENAME: str = "freMTPL2sev.csv"

# >>> Raw data assertions (freMTPL2)
IDPOL_COL: str = "IDpol"
EXPOSURE_COL: str = "Exposure"
CLAIM_NB_COL: str = "ClaimNb"
CLAIM_AMOUNT_COL: str = "ClaimAmount"
LOW_ID_BLOCK_MAX: int = 25_000

RAW_EXPECTED_COUNTS: dict[str, int] = {
    "n_policies": 678_013,
    "n_claim_rows": 26_639,
    "claim_nb_sum": 36_102,
    "n_policies_claimnb_pos_no_amount": 9_116,
    "n_policies_claimnb_pos_no_amount_low_id": 9_094,
    "n_orphan_claim_rows": 195,
    "n_policies_exposure_gt_1": 1_224,
    "n_policies_low_id_block": 9_413,
}

# >>> Caps and split configuration
EXPOSURE_CAP: float = 1.0
# Applied only to the frequency training target; severity and market use every claim row.
FREQ_CLAIM_COUNT_CAP: int = 4
DISCOVERY_FRACTION: float = 0.10
N_FOLDS: int = 5

# >>> Rating factor and feature definitions
GROUP_COLS: tuple[str, ...] = (
    "VehPower",
    "VehAge",
    "DrivAge",
    "BonusMalus",
    "VehBrand",
    "VehGas",
    "Area",
    "Density",
    "Region",
)
CATEGORICAL_COLS: tuple[str, ...] = (
    "VehBrand",
    "VehGas",
    "Area",
    "Region",
)
NUMERIC_COLS: tuple[str, ...] = (
    "VehPower",
    "VehAge",
    "DrivAge",
    "BonusMalus",
    "Density",
)
FEATURE_COLS: tuple[str, ...] = GROUP_COLS
FORBIDDEN_FEATURE_COLS: tuple[str, ...] = (IDPOL_COL, EXPOSURE_COL, CLAIM_NB_COL, CLAIM_AMOUNT_COL)

# >>> Canonical pricing-scoped paths
REPO_ROOT: Path = Path(__file__).resolve().parents[3]
DATA_RAW_DIR: Path = REPO_ROOT / "data" / "raw" / "fremtpl2"
DATA_PROCESSED_DIR: Path = REPO_ROOT / "data" / "processed" / "fremtpl2"
REPORTS_DIR: Path = REPO_ROOT / "reports"
WEB_ARTIFACTS_DIR: Path = REPO_ROOT / "web" / "artifacts"
