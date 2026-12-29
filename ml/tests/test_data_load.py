"""Unit and integration tests for freMTPL2 raw loading and validation."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from pricing import config, data_load


# >>> Synthetic helpers
def _synthetic_freq_sev() -> tuple[pd.DataFrame, pd.DataFrame, dict[str, int]]:
    freq = pd.DataFrame(
        {
            "IDpol": ["1.0", "2.0", "30000.0", "30001.0"],
            "ClaimNb": [1, 0, 2, 1],
            "Exposure": [0.5, 1.2, 0.8, 1.0],
            "VehPower": [5, 6, 7, 4],
            "VehAge": [2, 5, 1, 10],
            "DrivAge": [30, 45, 22, 60],
            "BonusMalus": [50, 75, 100, 50],
            "VehBrand": pd.Categorical(["'B1'", "'B2'", "'B1'", "'B3'"]),
            "VehGas": pd.Series(["'Regular'", "'Diesel'", "'Regular'", "'Diesel'"], dtype="string"),
            "Area": pd.Series(["'A'", "'B'", "'C'", "'A'"], dtype=object),
            "Density": [100, 500, 1200, 50],
            "Region": ["'R11'", "'R24'", "'R11'", "'R82'"],
        }
    )
    sev = pd.DataFrame(
        {
            "IDpol": [30000.0, 30000.0, 99999.0],
            "ClaimAmount": [100.25, 250.50, 500.00],
        }
    )
    expected = {
        "n_policies": 4,
        "n_claim_rows": 3,
        "claim_nb_sum": 4,
        "n_policies_claimnb_pos_no_amount": 2,
        "n_policies_claimnb_pos_no_amount_low_id": 1,
        "n_orphan_claim_rows": 1,
        "n_policies_exposure_gt_1": 1,
        "n_policies_low_id_block": 2,
    }
    return freq, sev, expected


# >>> Normalization tests
def test_strip_literal_quotes_handles_all_string_dtypes() -> None:
    df = pd.DataFrame(
        {
            "cat": pd.Categorical(["'A'", "'B'", None]),
            "str_default": pd.Series(["'Regular'", '"Diesel"', None]),
            "obj": pd.Series(["'R11'", "R24", None], dtype=object),
            "num": [1, 2, 3],
        }
    )
    cleaned = data_load.strip_literal_quotes(df)
    assert cleaned["cat"].tolist()[:2] == ["A", "B"]
    assert pd.isna(cleaned["cat"].iloc[2])
    assert cleaned["str_default"].tolist()[:2] == ["Regular", "Diesel"]
    assert pd.isna(cleaned["str_default"].iloc[2])
    assert cleaned["obj"].tolist()[:2] == ["R11", "R24"]
    assert pd.isna(cleaned["obj"].iloc[2])
    assert cleaned["num"].tolist() == [1, 2, 3]


def test_strip_literal_quotes_raises_on_category_collision() -> None:
    df = pd.DataFrame({"c": pd.Categorical(["'A'", "A"])})
    with pytest.raises(ValueError, match="duplicate categories"):
        data_load.strip_literal_quotes(df)


def test_cast_integer_column_accepts_int_float_and_quoted_str() -> None:
    for values in ([1, 2], [1.0, 2.0], ["'1.0'", "2"]):
        df = pd.DataFrame({"IDpol": values})
        out = data_load.cast_integer_column(df, "IDpol")
        assert out["IDpol"].dtype == np.int64
        assert out["IDpol"].tolist() == [1, 2]


@pytest.mark.parametrize(
    "bad_values",
    [
        [1.5, 2.0],
        [1.0, None],
        [1.0, float("inf")],
    ],
)
def test_cast_integer_column_rejects_invalid_values(bad_values: list[object]) -> None:
    df = pd.DataFrame({"IDpol": bad_values})
    with pytest.raises(ValueError):
        data_load.cast_integer_column(df, "IDpol")


# >>> Assertion and fallback tests
def test_normalize_and_assert_raw_counts() -> None:
    freq, sev, expected = _synthetic_freq_sev()
    freq_n, sev_n = data_load.normalize_raw_tables(freq, sev)
    assert freq_n["IDpol"].dtype == np.int64
    assert sev_n["IDpol"].dtype == np.int64
    assert freq_n["VehBrand"].tolist() == ["B1", "B2", "B1", "B3"]
    assert freq_n["VehGas"].tolist() == ["Regular", "Diesel", "Regular", "Diesel"]
    assert freq_n["Area"].tolist() == ["A", "B", "C", "A"]
    assert freq_n["Region"].tolist() == ["R11", "R24", "R11", "R82"]
    assert data_load.assert_raw_counts(freq_n, sev_n, expected=expected) == expected

    bad_expected = dict(expected, n_policies_claimnb_pos_no_amount_low_id=0)
    with pytest.raises(AssertionError, match="n_policies_claimnb_pos_no_amount_low_id"):
        data_load.assert_raw_counts(freq_n, sev_n, expected=bad_expected)

    dup_freq = pd.concat([freq_n, freq_n.iloc[[0]]], ignore_index=True)
    with pytest.raises(AssertionError, match="Duplicate IDpol"):
        data_load.assert_raw_counts(dup_freq, sev_n, expected=expected)


def test_hf_fetch_requires_pinned_revision() -> None:
    with pytest.raises(ValueError, match="revision"):
        data_load.fetch_fremtpl2_hf(revision="")


def test_load_or_fetch_falls_back_to_hf_and_runs_same_assertions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    freq, sev, expected = _synthetic_freq_sev()
    monkeypatch.setattr(config, "RAW_EXPECTED_COUNTS", expected)
    monkeypatch.setattr(config, "HF_PINNED_REVISION", "deadbeef")

    def fail_openml(**kwargs: object) -> tuple[pd.DataFrame, pd.DataFrame]:
        raise TimeoutError("simulated OpenML timeout")

    hf_called: dict[str, object] = {}

    def fake_hf(repo_id: str, revision: str, cache_dir: Path | None) -> tuple[pd.DataFrame, ...]:
        hf_called["revision"] = revision
        return freq.copy(), sev.copy()

    monkeypatch.setattr(data_load, "fetch_fremtpl2_openml", fail_openml)
    monkeypatch.setattr(data_load, "fetch_fremtpl2_hf", fake_hf)

    freq_out, sev_out, meta = data_load.load_or_fetch_raw(raw_dir=tmp_path, force_fetch=True)
    assert hf_called["revision"] == "deadbeef"
    assert meta["source"] == "huggingface"
    assert meta["raw_counts"] == expected
    assert len(freq_out) == 4
    assert len(sev_out) == 3

    # Verify cached load re-uses Parquets and reproduces identical content hashes.
    freq_cached, sev_cached, meta_cached = data_load.load_or_fetch_raw(raw_dir=tmp_path)
    assert meta_cached["freq_content_hash"] == meta["freq_content_hash"]
    assert meta_cached["sev_content_hash"] == meta["sev_content_hash"]
    assert len(freq_cached) == 4
    assert len(sev_cached) == 3


def test_load_or_fetch_hf_fallback_still_fails_on_bad_counts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    freq, sev, expected = _synthetic_freq_sev()
    monkeypatch.setattr(config, "RAW_EXPECTED_COUNTS", expected)
    monkeypatch.setattr(config, "HF_PINNED_REVISION", "deadbeef")
    monkeypatch.setattr(
        data_load,
        "fetch_fremtpl2_openml",
        lambda **kwargs: (_ for _ in ()).throw(OSError("down")),
    )
    monkeypatch.setattr(
        data_load,
        "fetch_fremtpl2_hf",
        lambda **kwargs: (freq.iloc[:-1].copy(), sev.copy()),
    )
    with pytest.raises(AssertionError, match="n_policies"):
        data_load.load_or_fetch_raw(raw_dir=tmp_path, force_fetch=True)


# >>> Content hash tests
def test_content_hash_invariant_to_row_and_column_order_and_signed_zero() -> None:
    df_a = pd.DataFrame({"IDpol": [2, 1], "x": [-0.0, 1.25], "s": ["b", "a"]})
    df_b = pd.DataFrame({"s": ["a", "b"], "x": [1.25, 0.0], "IDpol": [1, 2]})
    df_c = pd.DataFrame({"s": ["a", "b"], "x": [1.26, 0.0], "IDpol": [1, 2]})
    h_a = data_load.dataframe_content_hash(df_a, sort_cols=["IDpol"])
    h_b = data_load.dataframe_content_hash(df_b, sort_cols=["IDpol"])
    h_c = data_load.dataframe_content_hash(df_c, sort_cols=["IDpol"])
    assert h_a == h_b
    assert h_a != h_c


# >>> Real-data integration test
@pytest.mark.integration
def test_cached_real_fremtpl2_passes_raw_assertions() -> None:
    freq_path = config.DATA_RAW_DIR / data_load.RAW_FREQ_PARQUET
    sev_path = config.DATA_RAW_DIR / data_load.RAW_SEV_PARQUET
    assert freq_path.is_file() and sev_path.is_file(), "Run Phase 1 fetch first"
    freq_norm, sev_norm = data_load.normalize_raw_tables(
        pd.read_parquet(freq_path),
        pd.read_parquet(sev_path),
    )
    counts = data_load.assert_raw_counts(freq_norm, sev_norm)
    assert counts == config.RAW_EXPECTED_COUNTS
