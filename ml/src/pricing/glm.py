"""Train-only GLM preprocessor and unpenalised Poisson/Gamma log-link models."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import GammaRegressor, PoissonRegressor

from pricing import claims, config

# >>> Canonical actuarial binning definitions
BONUS_MALUS_CAP: float = 150.0
DENSITY_FLOOR: float = 1.0

# Each entry is (upper_inclusive_bound, label). Last entry uses float("inf").
VEH_POWER_BINS: tuple[tuple[float, str], ...] = (
    (4.0, "4"),
    (5.0, "5"),
    (6.0, "6"),
    (7.0, "7"),
    (8.0, "8"),
    (9.0, "9"),
    (float("inf"), "10+"),
)
VEH_AGE_BINS: tuple[tuple[float, str], ...] = (
    (0.0, "0"),
    (1.0, "1"),
    (4.0, "2-4"),
    (9.0, "5-9"),
    (14.0, "10-14"),
    (19.0, "15-19"),
    (float("inf"), "20+"),
)
DRIV_AGE_BINS: tuple[tuple[float, str], ...] = (
    (20.0, "18-20"),
    (23.0, "21-23"),
    (26.0, "24-26"),
    (30.0, "27-30"),
    (35.0, "31-35"),
    (40.0, "36-40"),
    (50.0, "41-50"),
    (60.0, "51-60"),
    (70.0, "61-70"),
    (80.0, "71-80"),
    (float("inf"), "81+"),
)

BIN_SPECS: dict[str, tuple[tuple[float, str], ...]] = {
    "VehPower": VEH_POWER_BINS,
    "VehAge": VEH_AGE_BINS,
    "DrivAge": DRIV_AGE_BINS,
}


def _assign_bin_labels(values: np.ndarray, bins: tuple[tuple[float, str], ...]) -> list[str]:
    edges = np.array([b[0] for b in bins], dtype=np.float64)
    labels = [b[1] for b in bins]
    idx = np.searchsorted(edges, values, side="left")
    idx = np.clip(idx, 0, len(labels) - 1)
    return [labels[int(i)] for i in idx.tolist()]


def _normalize_interaction_pair(pair: tuple[str, str]) -> tuple[str, str]:
    a, b = pair
    if a == b:
        raise ValueError(f"Self-interaction is not allowed: {pair}")
    return (a, b) if a <= b else (b, a)


# >>> Train-only GLM preprocessor (JSON-exportable for Phase 6)
class GlmPreprocessor:
    """Deterministic actuarial design-matrix builder fitted strictly on training data."""

    def __init__(self, interactions: tuple[tuple[str, str], ...] = ()) -> None:
        self.interactions: tuple[tuple[str, str], ...] = tuple(
            _normalize_interaction_pair(pair) for pair in interactions
        )
        self.categories_: dict[str, list[str]] = {}
        self.group_columns_: dict[str, list[str]] = {}
        self.column_names_: list[str] = []
        self._fitted: bool = False

    def fit(self, df: pd.DataFrame) -> GlmPreprocessor:
        features = claims.select_model_features(df)
        self.categories_ = {}
        for col in config.CATEGORICAL_COLS:
            unique_vals = sorted(features[col].astype(str).unique().tolist())
            if len(unique_vals) < 1:
                raise ValueError(f"Categorical column '{col}' has no levels in training data")
            self.categories_[col] = unique_vals

        self.group_columns_ = {}
        col_names: list[str] = []

        # Continuous base features
        self.group_columns_["BonusMalus"] = ["BonusMalus_capped"]
        col_names.append("BonusMalus_capped")
        self.group_columns_["Density"] = ["log_Density"]
        col_names.append("log_Density")

        # Binned numeric features (drop first level as reference)
        for feat_name, bins in BIN_SPECS.items():
            grp_cols = [f"{feat_name}__{label}" for _, label in bins[1:]]
            self.group_columns_[feat_name] = grp_cols
            col_names.extend(grp_cols)

        # One-hot categoricals (drop first level as reference)
        for feat_name in config.CATEGORICAL_COLS:
            levels = self.categories_[feat_name]
            grp_cols = [f"{feat_name}__{lvl}" for lvl in levels[1:]]
            self.group_columns_[feat_name] = grp_cols
            col_names.extend(grp_cols)

        # Optional pairwise interactions (Phase 3)
        for feat_a, feat_b in self.interactions:
            if feat_a not in self.group_columns_ or feat_b not in self.group_columns_:
                raise ValueError(f"Unknown feature in interaction pair {(feat_a, feat_b)}")
            for col_a in self.group_columns_[feat_a]:
                for col_b in self.group_columns_[feat_b]:
                    col_names.append(f"{col_a}__x__{col_b}")

        self.column_names_ = col_names
        self._fitted = True
        return self

    def transform(self, df: pd.DataFrame, *, strict_categories: bool = True) -> np.ndarray:
        if not self._fitted:
            raise RuntimeError("GlmPreprocessor must be fitted before transform")
        features = claims.select_model_features(df)
        n_rows = len(features)
        cols: dict[str, np.ndarray] = {}

        # Continuous transforms
        bm = features["BonusMalus"].to_numpy(dtype=np.float64)
        dens = features["Density"].to_numpy(dtype=np.float64)
        cols["BonusMalus_capped"] = np.minimum(bm, BONUS_MALUS_CAP)
        cols["log_Density"] = np.log(np.maximum(dens, DENSITY_FLOOR))

        # Binned indicators
        for feat_name, bins in BIN_SPECS.items():
            labels = _assign_bin_labels(features[feat_name].to_numpy(dtype=np.float64), bins)
            label_arr = np.asarray(labels, dtype=object)
            for _, lvl in bins[1:]:
                cols[f"{feat_name}__{lvl}"] = (label_arr == lvl).astype(np.float64)

        # One-hot categoricals
        for feat_name in config.CATEGORICAL_COLS:
            levels = self.categories_[feat_name]
            known = set(levels)
            vals = features[feat_name].astype(str).to_numpy(dtype=object)
            if strict_categories:
                unseen = sorted({str(v) for v in vals.tolist()} - known)
                if unseen:
                    raise ValueError(f"Unseen category levels in '{feat_name}': {unseen}")
            for lvl in levels[1:]:
                cols[f"{feat_name}__{lvl}"] = (vals == lvl).astype(np.float64)

        # Pairwise interactions
        for feat_a, feat_b in self.interactions:
            for col_a in self.group_columns_[feat_a]:
                arr_a = cols[col_a]
                for col_b in self.group_columns_[feat_b]:
                    cols[f"{col_a}__x__{col_b}"] = arr_a * cols[col_b]

        design = np.empty((n_rows, len(self.column_names_)), dtype=np.float64)
        for j, name in enumerate(self.column_names_):
            design[:, j] = cols[name]
        return design

    def fit_transform(self, df: pd.DataFrame) -> np.ndarray:
        return self.fit(df).transform(df, strict_categories=True)

    def to_spec_dict(self) -> dict[str, Any]:
        """Export pure JSON specification for Phase 6 NumPy scoring."""
        if not self._fitted:
            raise RuntimeError("GlmPreprocessor must be fitted before export")
        bin_export: dict[str, list[dict[str, float | str | None]]] = {}
        for feat_name, bins in BIN_SPECS.items():
            bin_export[feat_name] = [
                {"upper": None if np.isinf(upper) else float(upper), "label": label}
                for upper, label in bins
            ]
        return {
            "bonus_malus_cap": BONUS_MALUS_CAP,
            "density_floor": DENSITY_FLOOR,
            "bins": bin_export,
            "categories": self.categories_,
            "interactions": [list(pair) for pair in self.interactions],
            "group_columns": self.group_columns_,
            "column_names": self.column_names_,
        }


# >>> Fitted GLM container (raw-space coefficients + pure NumPy prediction)
@dataclass(frozen=True)
class FittedGlm:
    """Unpenalised log-link GLM stored in raw design-matrix coefficient space."""

    family: str
    link: str
    preprocessor: GlmPreprocessor
    intercept: float
    coef: np.ndarray
    converged: bool
    n_iter: int
    alpha: float

    def predict(self, df: pd.DataFrame, *, strict_categories: bool = True) -> np.ndarray:
        design = self.preprocessor.transform(df, strict_categories=strict_categories)
        eta = self.intercept + design @ self.coef
        return np.exp(eta)

    def to_artifact_dict(self) -> dict[str, Any]:
        return {
            "family": self.family,
            "link": self.link,
            "alpha": self.alpha,
            "converged": self.converged,
            "n_iter": self.n_iter,
            "intercept": self.intercept,
            "coefficients": dict(
                zip(
                    self.preprocessor.column_names_,
                    [float(c) for c in self.coef.tolist()],
                    strict=True,
                )
            ),
            "preprocessor": self.preprocessor.to_spec_dict(),
        }


def _standardize_train(x_train: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    mean = x_train.mean(axis=0)
    std = x_train.std(axis=0)
    safe_std = np.where(std > 0.0, std, 1.0)
    return (x_train - mean) / safe_std, mean, std


def _unstandardize_coef(
    intercept_std: float,
    coef_std: np.ndarray,
    mean: np.ndarray,
    std: np.ndarray,
) -> tuple[float, np.ndarray]:
    coef_raw = np.where(std > 0.0, coef_std / np.where(std > 0.0, std, 1.0), 0.0)
    intercept_raw = float(intercept_std - np.dot(coef_raw, mean))
    return intercept_raw, coef_raw


def fit_glm_frequency(
    train_df: pd.DataFrame,
    y_freq: np.ndarray,
    w_freq: np.ndarray,
    *,
    interactions: tuple[tuple[str, str], ...] = (),
    max_iter: int = 2000,
    tol: float = 1e-12,
) -> FittedGlm:
    """Fit unpenalised Poisson log-link GLM (alpha=0.0) strictly on training data."""
    preproc = GlmPreprocessor(interactions=interactions)
    x_train = preproc.fit_transform(train_df)
    x_std, mean, std = _standardize_train(x_train)

    model = PoissonRegressor(
        alpha=0.0,
        fit_intercept=True,
        solver="lbfgs",
        max_iter=max_iter,
        tol=tol,
    )
    model.fit(x_std, y_freq, sample_weight=w_freq)
    intercept_raw, coef_raw = _unstandardize_coef(
        float(model.intercept_), np.asarray(model.coef_, dtype=np.float64), mean, std
    )
    n_iter = int(model.n_iter_)
    return FittedGlm(
        family="poisson",
        link="log",
        preprocessor=preproc,
        intercept=intercept_raw,
        coef=coef_raw,
        converged=n_iter < max_iter,
        n_iter=n_iter,
        alpha=0.0,
    )


def fit_glm_severity(
    train_df: pd.DataFrame,
    y_sev: np.ndarray,
    w_sev: np.ndarray,
    *,
    interactions: tuple[tuple[str, str], ...] = (),
    max_iter: int = 2000,
    tol: float = 1e-12,
) -> FittedGlm:
    """Fit unpenalised Gamma log-link GLM (alpha=0.0) strictly on training claim rows."""
    preproc = GlmPreprocessor(interactions=interactions)
    x_train = preproc.fit_transform(train_df)
    x_std, mean, std = _standardize_train(x_train)

    # sklearn.linear_model.GammaRegressor always uses the log link.
    model = GammaRegressor(
        alpha=0.0,
        fit_intercept=True,
        solver="lbfgs",
        max_iter=max_iter,
        tol=tol,
    )
    model.fit(x_std, y_sev, sample_weight=w_sev)
    intercept_raw, coef_raw = _unstandardize_coef(
        float(model.intercept_), np.asarray(model.coef_, dtype=np.float64), mean, std
    )
    n_iter = int(model.n_iter_)
    return FittedGlm(
        family="gamma",
        link="log",
        preprocessor=preproc,
        intercept=intercept_raw,
        coef=coef_raw,
        converged=n_iter < max_iter,
        n_iter=n_iter,
        alpha=0.0,
    )
