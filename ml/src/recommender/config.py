"""Constants, verified UCI id 125 attribute names, and paths for the CoIL 2000 recommender."""

from pathlib import Path

# >>> Reproducibility and CV settings
SEED: int = 42
N_FOLDS: int = 5
HIDE_SEEDS: tuple[int, ...] = tuple(range(100, 110))
INNER_VAL_FRACTION: float = 0.20

# >>> Data source (UCI id 125 — non-commercial; credit UCI & Sentient Machine Research)
UCI_DATASET_ID: int = 125
UCI_ZIP_URL: str = (
    "https://archive.ics.uci.edu/static/public/125/insurance+company+benchmark+coil+2000.zip"
)
TICDATA_FILENAME: str = "ticdata2000.txt"
TICEVAL_FILENAME: str = "ticeval2000.txt"
TICTGTS_FILENAME: str = "tictgts2000.txt"

EXPECTED_TICDATA_ROWS: int = 5_822
EXPECTED_TICEVAL_ROWS: int = 4_000
EXPECTED_TOTAL_CUSTOMERS: int = 9_822
EXPECTED_TOTAL_COLS: int = 86

# >>> Verified attributes 1-43 (sociodemographics)
SOCIODEMO_COLS: tuple[str, ...] = (
    "MOSTYPE",
    "MAANTHUI",
    "MGEMOMV",
    "MGEMLEEF",
    "MOSHOOFD",
    "MGODRK",
    "MGODPR",
    "MGODOV",
    "MGODGE",
    "MRELGE",
    "MRELSA",
    "MRELOV",
    "MFALLEEN",
    "MFGEKIND",
    "MFWEKIND",
    "MOPLHOOG",
    "MOPLMIDD",
    "MOPLLAAG",
    "MBERHOOG",
    "MBERZELF",
    "MBERBOER",
    "MBERMIDD",
    "MBERARBG",
    "MBERARBO",
    "MSKA",
    "MSKB1",
    "MSKB2",
    "MSKC",
    "MSKD",
    "MHHUUR",
    "MHKOOP",
    "MAUT1",
    "MAUT2",
    "MAUT0",
    "MZFONDS",
    "MZPART",
    "MINKM30",
    "MINK3045",
    "MINK4575",
    "MINK7512",
    "MINK123M",
    "MINKGEM",
    "MKOOPKLA",
)
CATEGORICAL_SOCIODEMO_COLS: tuple[str, ...] = ("MOSTYPE", "MOSHOOFD")

# >>> Verified attributes 44-64 (contribution amounts — FORBIDDEN, reveal hidden product)
FORBIDDEN_CONTRIBUTION_COLS: tuple[str, ...] = (
    "PWAPART",
    "PWABEDR",
    "PWALAND",
    "PPERSAUT",
    "PBESAUT",
    "PMOTSCO",
    "PVRAAUT",
    "PAANHANG",
    "PTRACTOR",
    "PWERKT",
    "PBROM",
    "PLEVEN",
    "PPERSONG",
    "PGEZONG",
    "PWAOREG",
    "PBRAND",
    "PZEILPL",
    "PPLEZIER",
    "PFIETS",
    "PINBOED",
    "PBYSTAND",
)

# >>> Verified attributes 65-86 (22 policy count columns — binarised items)
PRODUCT_COLS: tuple[str, ...] = (
    "AWAPART",
    "AWABEDR",
    "AWALAND",
    "APERSAUT",
    "ABESAUT",
    "AMOTSCO",
    "AVRAAUT",
    "AAANHANG",
    "ATRACTOR",
    "AWERKT",
    "ABROM",
    "ALEVEN",
    "APERSONG",
    "AGEZONG",
    "AWAOREG",
    "ABRAND",
    "AZEILPL",
    "APLEZIER",
    "AFIETS",
    "AINBOED",
    "ABYSTAND",
    "CARAVAN",
)

PRODUCT_LABELS: dict[str, str] = {
    "AWAPART": "Private third-party liability insurance",
    "AWABEDR": "Commercial third-party liability insurance",
    "AWALAND": "Agricultural third-party liability insurance",
    "APERSAUT": "Car insurance",
    "ABESAUT": "Delivery van insurance",
    "AMOTSCO": "Motorcycle / scooter insurance",
    "AVRAAUT": "Lorry / truck insurance",
    "AAANHANG": "Trailer insurance",
    "ATRACTOR": "Tractor insurance",
    "AWERKT": "Agricultural machinery insurance",
    "ABROM": "Moped insurance",
    "ALEVEN": "Life insurance",
    "APERSONG": "Private accident insurance",
    "AGEZONG": "Family accident insurance",
    "AWAOREG": "Disability insurance",
    "ABRAND": "Fire insurance",
    "AZEILPL": "Surfboard insurance",
    "APLEZIER": "Boat / pleasure craft insurance",
    "AFIETS": "Bicycle insurance",
    "AINBOED": "Home contents / property insurance",
    "ABYSTAND": "Legal / social security assistance insurance",
    "CARAVAN": "Caravan / mobile home insurance",
}

ALL_RAW_COLS: tuple[str, ...] = SOCIODEMO_COLS + FORBIDDEN_CONTRIBUTION_COLS + PRODUCT_COLS

# >>> Canonical recommender-scoped paths (isolated module)
REPO_ROOT: Path = Path(__file__).resolve().parents[3]
DATA_RAW_DIR: Path = REPO_ROOT / "data" / "raw" / "coil2000"
DATA_PROCESSED_DIR: Path = REPO_ROOT / "data" / "processed" / "coil2000"
REPORTS_DIR: Path = REPO_ROOT / "reports"
WEB_ARTIFACTS_DIR: Path = REPO_ROOT / "web" / "artifacts"
