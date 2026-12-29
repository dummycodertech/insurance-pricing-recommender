"""Unit tests for pricing module configuration invariants."""

from pricing import config


# >>> Feature and group invariants
def test_forbidden_columns_not_in_features_or_groups() -> None:
    forbidden = set(config.FORBIDDEN_FEATURE_COLS)
    assert config.IDPOL_COL in forbidden
    assert config.EXPOSURE_COL in forbidden
    assert forbidden.isdisjoint(config.FEATURE_COLS)
    assert forbidden.isdisjoint(config.GROUP_COLS)


def test_group_cols_match_nine_rating_factors() -> None:
    expected = (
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
    assert config.GROUP_COLS == expected
    assert len(config.GROUP_COLS) == 9
    assert set(config.CATEGORICAL_COLS).isdisjoint(config.NUMERIC_COLS)
    assert set(config.CATEGORICAL_COLS) | set(config.NUMERIC_COLS) == set(config.GROUP_COLS)


# >>> Constants and paths
def test_seed_caps_and_splits_match_spec() -> None:
    assert isinstance(config.SEED, int)
    assert config.EXPOSURE_CAP == 1.0
    assert config.FREQ_CLAIM_COUNT_CAP == 4
    assert config.DISCOVERY_FRACTION == 0.10
    assert config.N_FOLDS == 5
    assert config.OPENML_FREQ_ID == 41214
    assert config.OPENML_SEV_ID == 41215
    assert config.HF_REPO_ID == "mabilton/fremtpl2"
    assert config.LOW_ID_BLOCK_MAX == 25_000


def test_raw_expected_counts_match_spec() -> None:
    assert config.RAW_EXPECTED_COUNTS == {
        "n_policies": 678_013,
        "n_claim_rows": 26_639,
        "claim_nb_sum": 36_102,
        "n_policies_claimnb_pos_no_amount": 9_116,
        "n_policies_claimnb_pos_no_amount_low_id": 9_094,
        "n_orphan_claim_rows": 195,
        "n_policies_exposure_gt_1": 1_224,
        "n_policies_low_id_block": 9_413,
    }


def test_pricing_paths_scoped_away_from_coil2000() -> None:
    assert config.DATA_RAW_DIR == config.REPO_ROOT / "data" / "raw" / "fremtpl2"
    assert config.DATA_PROCESSED_DIR == config.REPO_ROOT / "data" / "processed" / "fremtpl2"
    assert config.REPORTS_DIR == config.REPO_ROOT / "reports"
    assert config.WEB_ARTIFACTS_DIR == config.REPO_ROOT / "web" / "artifacts"
    assert "coil" not in str(config.DATA_RAW_DIR).lower()
    assert "coil" not in str(config.DATA_PROCESSED_DIR).lower()
