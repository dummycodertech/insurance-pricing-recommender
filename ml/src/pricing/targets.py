"""Train-only target builders for frequency (Poisson) and per-claim-capped severity (Gamma)."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from decimal import Decimal

import numpy as np
import pandas as pd

from pricing import config

SEVERITY_CAP_QUANTILE: float = 0.995


# >>> Severity cap and excess loading (fit strictly on training individual claims)
@dataclass(frozen=True)
class SeverityCapSpec:
    """Parameters fitted on training individual claim rows."""

    cap_quantile: float
    cap_amount: float
    excess_per_claim: float
    loading_factor: float
    n_train_claims: int
    n_claims_capped: int
    train_raw_total: float
    train_capped_total: float

    def to_dict(self) -> dict[str, float | int]:
        return asdict(self)


def _to_float_array(series: pd.Series) -> np.ndarray:
    if series.dtype == object:
        vals = [float(v) if isinstance(v, Decimal) else float(v) for v in series.tolist()]
        return np.asarray(vals, dtype=np.float64)
    return series.to_numpy(dtype=np.float64)


def filter_claims_for_policies(claims_df: pd.DataFrame, policies: pd.DataFrame) -> pd.DataFrame:
    """Filter individual matched claim rows strictly to `policies['IDpol']`."""
    policy_ids = policies[config.IDPOL_COL].to_numpy(dtype=np.int64)
    mask = claims_df[config.IDPOL_COL].to_numpy(dtype=np.int64)
    return claims_df.loc[np.isin(mask, policy_ids)].copy()


def fit_severity_cap_and_loading(
    train_claims: pd.DataFrame,
    cap_quantile: float = SEVERITY_CAP_QUANTILE,
) -> SeverityCapSpec:
    """Fit 99.5th-percentile claim cap and excess loading strictly on training claim rows."""
    if not (0.0 < cap_quantile < 1.0):
        raise ValueError(f"cap_quantile must be in (0, 1), got {cap_quantile}")
    if len(train_claims) == 0:
        raise ValueError("train_claims must not be empty")

    amounts = _to_float_array(train_claims[config.CLAIM_AMOUNT_COL])
    if not np.isfinite(amounts).all() or (amounts <= 0.0).any():
        raise ValueError("Training claim amounts must be finite and strictly positive")

    cap_amount = float(np.quantile(amounts, cap_quantile))
    capped = np.minimum(amounts, cap_amount)
    raw_total = float(amounts.sum())
    capped_total = float(capped.sum())
    excess = amounts - capped
    return SeverityCapSpec(
        cap_quantile=float(cap_quantile),
        cap_amount=cap_amount,
        excess_per_claim=float(excess.mean()),
        loading_factor=float(raw_total / capped_total),
        n_train_claims=int(len(amounts)),
        n_claims_capped=int((amounts > cap_amount).sum()),
        train_raw_total=raw_total,
        train_capped_total=capped_total,
    )


# >>> Policy-level frequency and severity targets
def build_frequency_arrays(policies: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Return `(y_freq, w_freq)` using claim_count_freq_target / exposure_capped and weight."""
    exposure = policies["exposure_capped"].to_numpy(dtype=np.float64)
    if (exposure <= 0.0).any() or not np.isfinite(exposure).all():
        raise ValueError("exposure_capped must be strictly positive and finite")
    counts = policies["claim_count_freq_target"].to_numpy(dtype=np.float64)
    if (counts < 0.0).any() or (counts > config.FREQ_CLAIM_COUNT_CAP).any():
        raise ValueError(
            f"claim_count_freq_target out of bounds [0, {config.FREQ_CLAIM_COUNT_CAP}]"
        )
    return counts / exposure, exposure


def aggregate_policy_losses(
    policies: pd.DataFrame,
    claims_df: pd.DataFrame,
    cap_amount: float,
) -> pd.DataFrame:
    """Cap individual claims at `cap_amount` and aggregate capped/uncapped totals per policy.

    Returned frame is aligned 1-to-1 with `policies` in identical row order and uses every
    matched claim row (uncapped `claim_count`).
    """
    if cap_amount <= 0.0 or not np.isfinite(cap_amount):
        raise ValueError(f"cap_amount must be finite and positive, got {cap_amount}")

    matched = filter_claims_for_policies(claims_df, policies)
    amounts = _to_float_array(matched[config.CLAIM_AMOUNT_COL])
    work = pd.DataFrame(
        {
            config.IDPOL_COL: matched[config.IDPOL_COL].to_numpy(dtype=np.int64),
            "uncapped_amount": amounts,
            "capped_amount": np.minimum(amounts, cap_amount),
        }
    )
    agg = work.groupby(config.IDPOL_COL, sort=False, as_index=False).agg(
        matched_claim_rows=("capped_amount", "size"),
        capped_loss=("capped_amount", "sum"),
        uncapped_loss=("uncapped_amount", "sum"),
    )

    out = policies[[config.IDPOL_COL, "claim_count"]].merge(
        agg, on=config.IDPOL_COL, how="left", validate="one_to_one"
    )
    out["matched_claim_rows"] = out["matched_claim_rows"].fillna(0).astype(np.int64)
    out["capped_loss"] = out["capped_loss"].fillna(0.0).astype(np.float64)
    out["uncapped_loss"] = out["uncapped_loss"].fillna(0.0).astype(np.float64)

    if not np.array_equal(
        out["matched_claim_rows"].to_numpy(dtype=np.int64),
        out["claim_count"].to_numpy(dtype=np.int64),
    ):
        raise AssertionError("Aggregated claim row counts do not match policies.claim_count")

    claim_mask = out["claim_count"] > 0
    avg_capped = np.zeros(len(out), dtype=np.float64)
    avg_uncapped = np.zeros(len(out), dtype=np.float64)
    avg_capped[claim_mask] = out.loc[claim_mask, "capped_loss"].to_numpy(
        dtype=np.float64
    ) / out.loc[claim_mask, "claim_count"].to_numpy(dtype=np.float64)
    avg_uncapped[claim_mask] = out.loc[claim_mask, "uncapped_loss"].to_numpy(
        dtype=np.float64
    ) / out.loc[claim_mask, "claim_count"].to_numpy(dtype=np.float64)
    out["avg_capped_claim"] = avg_capped
    out["avg_uncapped_claim"] = avg_uncapped
    return out
