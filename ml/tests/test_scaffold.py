"""Repository layout, dependency boundary, and module-isolation guardrail tests."""

import ast
import re
from pathlib import Path

from pricing.config import REPO_ROOT

# >>> Dependency boundary constants
ALLOWED_WEB_PACKAGES: frozenset[str] = frozenset({"fastapi", "numpy"})
BANNED_WEB_PACKAGES: frozenset[str] = frozenset(
    {
        "duckdb",
        "huggingface-hub",
        "huggingface_hub",
        "lightgbm",
        "mlflow",
        "pandas",
        "pyarrow",
        "scikit-learn",
        "scipy",
        "shap",
        "sklearn",
        "statsmodels",
    }
)
FORBIDDEN_PRICING_TERMS: tuple[str, ...] = (
    "coil2000",
    "coil_2000",
    "ticdata",
    "ticeval",
    "tictgts",
)


def _parse_req_lines(path: Path) -> list[str]:
    lines: list[str] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        stripped = raw.split("#", 1)[0].strip()
        if stripped:
            lines.append(stripped)
    return lines


# >>> Governance documents
def test_agents_md_length_and_six_invariants() -> None:
    agents_path = REPO_ROOT / "AGENTS.md"
    assert agents_path.is_file()
    content = agents_path.read_text(encoding="utf-8")
    assert len(content) < 6000
    expected_markers = (
        "No leakage from Exposure or IDpol",
        "Group-safe splits",
        "Train-only fitting",
        "One claim definition",
        "Reproducibility",
        "Module isolation",
    )
    for marker in expected_markers:
        assert marker in content


def test_decisions_log_present() -> None:
    decisions_path = REPO_ROOT / "docs" / "DECISIONS.md"
    assert decisions_path.is_file()
    text = decisions_path.read_text(encoding="utf-8")
    assert "**Choice:**" in text
    assert "**Alternative:**" in text
    assert "**Reason:**" in text


# >>> Dependency isolation
def test_web_requirements_only_pinned_fastapi_and_numpy() -> None:
    req_path = REPO_ROOT / "web" / "requirements.txt"
    assert req_path.is_file()
    lines = _parse_req_lines(req_path)
    seen: set[str] = set()
    for line in lines:
        match = re.fullmatch(r"([A-Za-z0-9_.-]+)==([^\s]+)", line)
        assert match is not None, f"Unpinned or invalid web requirement: {line}"
        pkg = match.group(1).lower()
        assert pkg not in BANNED_WEB_PACKAGES, f"Banned package in web/: {pkg}"
        seen.add(pkg)
    assert seen == ALLOWED_WEB_PACKAGES


def test_no_root_python_manifests() -> None:
    assert not (REPO_ROOT / "requirements.txt").exists()
    assert not (REPO_ROOT / "pyproject.toml").exists()
    assert not (REPO_ROOT / "setup.py").exists()
    assert (REPO_ROOT / "ml" / "pyproject.toml").is_file()
    assert (REPO_ROOT / "ml" / "uv.lock").is_file()


# >>> Data hygiene and gitignore
def test_gitignore_blocks_raw_data_and_mlflow() -> None:
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    required_entries = {
        "data/raw/",
        "data/processed/",
        "*.parquet",
        "*.csv",
        "*.arff",
        "*.zip",
        "mlflow.db",
        "mlruns/",
        "!data/README.md",
        ".env",
    }
    assert required_entries.issubset({line.strip() for line in gitignore})


# >>> Module isolation (invariant 6)
def test_pricing_package_never_imports_or_references_recommender() -> None:
    pricing_dir = REPO_ROOT / "ml" / "src" / "pricing"
    py_files = sorted(pricing_dir.rglob("*.py"))
    assert py_files, "Expected at least one Python module in ml/src/pricing/"
    for py_file in py_files:
        source = py_file.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith("recommender"), (
                        f"{py_file} imports recommender: {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith("recommender"), (
                    f"{py_file} imports from recommender: {node.module}"
                )
        lowered = source.lower()
        for term in FORBIDDEN_PRICING_TERMS:
            assert term not in lowered, f"{py_file} references forbidden term: {term}"
