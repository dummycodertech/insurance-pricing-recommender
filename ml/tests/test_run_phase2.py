"""End-to-end unit tests for the Phase 2 runner using synthetic data."""

from decimal import Decimal
from pathlib import Path

import numpy as np
import pandas as pd

from pricing import claims, run_phase1, run_phase2, splits


# >>> Synthetic Phase 1 artifacts builder
def _write_synthetic_processed(proc_dir: Path, n: int = 500, seed: int = 17) -> None:
    proc_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    idpols = np.concatenate(
        [
            np.arange(100, 100 + 25, dtype=np.int64),
            np.arange(30000, 30000 + (n - 25), dtype=np.int64),
        ]
    )
    bm = rng.integers(50, 150, size=n)
    exposure = rng.uniform(0.3, 1.0, size=n)
    freq_rate = np.exp(-1.2 + 0.015 * bm)
    cnt = rng.poisson(freq_rate * exposure).astype(np.int64)
    freq = pd.DataFrame(
        {
            "IDpol": idpols,
            "ClaimNb": cnt,
            "Exposure": exposure,
            "VehPower": rng.integers(4, 11, size=n),
            "VehAge": rng.integers(0, 20, size=n),
            "DrivAge": rng.integers(18, 80, size=n),
            "BonusMalus": bm,
            "VehBrand": rng.choice(["B1", "B2"], size=n),
            "VehGas": rng.choice(["Regular", "Diesel"], size=n),
            "Area": rng.choice(["A", "B", "C"], size=n),
            "Density": rng.integers(10, 2000, size=n),
            "Region": rng.choice(["R11", "R24"], size=n),
        }
    )
    claim_rows = []
    for pid, c, b in zip(idpols.tolist(), cnt.tolist(), bm.tolist(), strict=True):
        for _ in range(int(c)):
            mu = float(np.exp(6.5 + 0.005 * b))
            amt = round(float(rng.gamma(shape=2.0, scale=mu / 2.0)), 2)
            claim_rows.append({"IDpol": pid, "ClaimAmount": Decimal(f"{max(amt, 1.0):.2f}")})
    sev = pd.DataFrame(claim_rows)

    policies, matched = claims.build_claims_and_policies(freq, sev)
    split_df = splits.build_group_splits(policies, discovery_fraction=0.20, n_folds=5, seed=42)
    policies.to_parquet(proc_dir / run_phase1.POLICIES_PARQUET, index=False)
    matched.to_parquet(proc_dir / run_phase1.CLAIMS_PARQUET, index=False)
    split_df.to_parquet(proc_dir / run_phase1.SPLITS_PARQUET, index=False)


# >>> End-to-end Phase 2 test
def test_run_phase2_end_to_end_synthetic(tmp_path: Path) -> None:
    proc_dir = tmp_path / "processed"
    rep_dir = tmp_path / "reports"
    _write_synthetic_processed(proc_dir)

    tiny_freq_grid = (
        {"num_leaves": 7, "min_child_samples": 10, "learning_rate": 0.1, "reg_lambda": 1.0},
    )
    tiny_sev_grid = (
        {"num_leaves": 7, "min_child_samples": 5, "learning_rate": 0.1, "reg_lambda": 2.0},
    )
    report = run_phase2.run_phase2(
        processed_dir=proc_dir,
        reports_dir=rep_dir,
        n_boot=50,
        seed=42,
        freq_grid=tiny_freq_grid,
        sev_grid=tiny_sev_grid,
        max_estimators=30,
        early_stopping_rounds=10,
        log_mlflow=False,
    )

    oof = pd.read_parquet(proc_dir / run_phase2.OOF_PRIMARY_PARQUET)
    split_df = pd.read_parquet(proc_dir / run_phase1.SPLITS_PARQUET)
    cv_ids = set(split_df.loc[split_df["split_role"] == "cv", "IDpol"].tolist())
    disc_ids = set(split_df.loc[split_df["split_role"] == "discovery", "IDpol"].tolist())
    assert set(oof["IDpol"].tolist()) == cv_ids
    assert cv_ids.isdisjoint(disc_ids)

    oof_sens = pd.read_parquet(proc_dir / run_phase2.OOF_SENSITIVITY_PARQUET)
    assert len(oof_sens) < len(oof)
    assert not oof_sens["in_low_id_block"].any()

    models = report["primary"]["evaluation"]["models"]
    assert set(models.keys()) == {"constant", "glm", "lgbm", "lgbm_freq_glm_sev"}
    cis = report["primary"]["evaluation"]["pairwise_cluster_bootstrap_cis"]
    assert "lgbm_minus_glm" in cis
    assert "lgbm_freq_glm_sev_minus_glm" in cis
    assert "lgbm_minus_lgbm_freq_glm_sev" in cis

    json_text = (rep_dir / run_phase2.PHASE2_REPORT_JSON).read_text(encoding="utf-8")
    assert '"IDpol"' not in json_text
