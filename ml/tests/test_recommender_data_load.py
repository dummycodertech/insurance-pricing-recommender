"""Unit and isolation tests for CoIL 2000 data loading and forbidden-column exclusion."""

import ast

import numpy as np
import pandas as pd
import pytest

from recommender import config, data_load


# >>> Schema and leakage-invariance tests
def test_coil2000_attribute_counts_match_dictionary() -> None:
    assert len(config.SOCIODEMO_COLS) == 43
    assert len(config.FORBIDDEN_CONTRIBUTION_COLS) == 21
    assert len(config.PRODUCT_COLS) == 22
    assert len(config.ALL_RAW_COLS) == 86
    assert len(set(config.ALL_RAW_COLS)) == 86
    assert set(config.PRODUCT_LABELS.keys()) == set(config.PRODUCT_COLS)


def test_mutating_contribution_columns_leaves_features_identical() -> None:
    rng = np.random.default_rng(7)
    n = 50
    raw = pd.DataFrame(
        rng.integers(0, 5, size=(n, 86)),
        columns=list(config.ALL_RAW_COLS),
    )
    socio_orig, items_orig = data_load.extract_safe_features(raw)

    mutated = raw.copy()
    for col in config.FORBIDDEN_CONTRIBUTION_COLS:
        mutated[col] = rng.integers(100, 9999, size=n)

    socio_mut, items_mut = data_load.extract_safe_features(mutated)
    pd.testing.assert_frame_equal(socio_orig, socio_mut)
    assert np.array_equal(items_orig, items_mut)
    assert set(socio_orig.columns).isdisjoint(config.FORBIDDEN_CONTRIBUTION_COLS)
    assert set(np.unique(items_orig)).issubset({0.0, 1.0})


def test_make_customer_folds_deterministic_and_balanced() -> None:
    f1 = data_load.make_customer_folds(100, n_folds=5, seed=42)
    f2 = data_load.make_customer_folds(100, n_folds=5, seed=42)
    f3 = data_load.make_customer_folds(100, n_folds=5, seed=99)
    assert np.array_equal(f1, f2)
    assert not np.array_equal(f1, f3)
    assert [int((f1 == k).sum()) for k in range(5)] == [20, 20, 20, 20, 20]


# >>> Module isolation (Invariant 6 symmetric guardrail)
def test_recommender_package_never_imports_or_references_pricing() -> None:
    rec_dir = config.REPO_ROOT / "ml" / "src" / "recommender"
    forbidden_terms = ("fremtpl2", "idpol", "bonusmalus", "drivage", "vehbrand", "claimamount")
    for py_file in sorted(rec_dir.rglob("*.py")):
        source = py_file.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith("pricing"), (
                        f"{py_file} imports pricing: {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith("pricing"), (
                    f"{py_file} imports from pricing: {node.module}"
                )
        lowered = source.lower()
        for term in forbidden_terms:
            assert term not in lowered, f"{py_file} references pricing term: {term}"


# >>> Real-data integration test
@pytest.mark.integration
def test_real_coil2000_raw_shapes() -> None:
    tic_data, combined = data_load.load_coil2000_raw(auto_download=False)
    assert tic_data.shape == (5822, 86)
    assert combined.shape == (9822, 86)
