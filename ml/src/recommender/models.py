"""Collaborative filtering and sociodemographic models for the CoIL 2000 recommender."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from recommender import config


# >>> Train-only sociodemographic encoder (attributes 1-43 only; never 44-64)
class SociodemEncoder:
    """One-hot encode categorical sociodemographics and standardize numeric ones on train only."""

    def __init__(self) -> None:
        self.categories_: dict[str, list[int]] = {}
        self.num_cols_: list[str] = []
        self.mean_: np.ndarray = np.empty(0, dtype=np.float64)
        self.std_: np.ndarray = np.empty(0, dtype=np.float64)
        self._fitted: bool = False

    def fit(self, socio_df: pd.DataFrame) -> SociodemEncoder:
        forbidden = set(socio_df.columns) & set(config.FORBIDDEN_CONTRIBUTION_COLS)
        if forbidden:
            raise AssertionError(f"Forbidden contribution columns passed to encoder: {forbidden}")
        self.categories_ = {}
        for col in config.CATEGORICAL_SOCIODEMO_COLS:
            self.categories_[col] = sorted(socio_df[col].astype(int).unique().tolist())
        self.num_cols_ = [
            c for c in config.SOCIODEMO_COLS if c not in config.CATEGORICAL_SOCIODEMO_COLS
        ]
        num_mat = socio_df[self.num_cols_].to_numpy(dtype=np.float64)
        self.mean_ = num_mat.mean(axis=0)
        std = num_mat.std(axis=0)
        self.std_ = np.where(std > 0.0, std, 1.0)
        self._fitted = True
        return self

    def transform(self, socio_df: pd.DataFrame) -> np.ndarray:
        if not self._fitted:
            raise RuntimeError("SociodemEncoder must be fitted before transform")
        parts: list[np.ndarray] = []
        num_mat = socio_df[self.num_cols_].to_numpy(dtype=np.float64)
        parts.append((num_mat - self.mean_) / self.std_)
        for col in config.CATEGORICAL_SOCIODEMO_COLS:
            vals = socio_df[col].astype(int).to_numpy()
            levels = self.categories_[col]
            ohe = np.column_stack([(vals == lvl).astype(np.float64) for lvl in levels])
            parts.append(ohe)
        return np.hstack(parts)

    def fit_transform(self, socio_df: pd.DataFrame) -> np.ndarray:
        return self.fit(socio_df).transform(socio_df)


# >>> 1. Popularity baseline
@dataclass(frozen=True)
class PopularityModel:
    prevalence: np.ndarray

    @classmethod
    def fit(cls, x_train: np.ndarray) -> PopularityModel:
        return cls(prevalence=x_train.mean(axis=0).astype(np.float64))

    def score(self, x_obs: np.ndarray) -> np.ndarray:
        return np.broadcast_to(self.prevalence[None, :], x_obs.shape).copy()


# >>> 2. Item-item cosine similarity (zero diagonal)
@dataclass(frozen=True)
class ItemCosineModel:
    similarity: np.ndarray

    @classmethod
    def fit(cls, x_train: np.ndarray) -> ItemCosineModel:
        norms = np.linalg.norm(x_train, axis=0)
        safe_norms = np.where(norms > 0.0, norms, 1.0)
        x_norm = x_train / safe_norms[None, :]
        sim = x_norm.T @ x_norm
        zero_cols = norms == 0.0
        sim[zero_cols, :] = 0.0
        sim[:, zero_cols] = 0.0
        np.fill_diagonal(sim, 0.0)
        return cls(similarity=sim.astype(np.float64))

    def score(self, x_obs: np.ndarray) -> np.ndarray:
        return x_obs @ self.similarity


# >>> 3. Truncated SVD projection (zero diagonal)
@dataclass(frozen=True)
class TruncatedSvdModel:
    rank: int
    weight_matrix: np.ndarray

    @classmethod
    def fit(cls, x_train: np.ndarray, *, rank: int) -> TruncatedSvdModel:
        n_items = x_train.shape[1]
        if not (1 <= rank <= n_items):
            raise ValueError(f"rank must be in [1, {n_items}], got {rank}")
        _, _, vt = np.linalg.svd(x_train, full_matrices=False)
        vk = vt[:rank, :].T
        b = vk @ vk.T
        np.fill_diagonal(b, 0.0)
        return cls(rank=int(rank), weight_matrix=b.astype(np.float64))

    def score(self, x_obs: np.ndarray) -> np.ndarray:
        return x_obs @ self.weight_matrix


# >>> 4. EASE (closed-form Embarrassingly Shallow Autoencoder, Steck 2019)
@dataclass(frozen=True)
class EaseModel:
    reg_lambda: float
    weight_matrix: np.ndarray

    @classmethod
    def fit(cls, x_train: np.ndarray, *, reg_lambda: float) -> EaseModel:
        if reg_lambda <= 0.0:
            raise ValueError(f"reg_lambda must be positive, got {reg_lambda}")
        n_items = x_train.shape[1]
        gram = x_train.T @ x_train
        diag_idx = np.arange(n_items)
        gram[diag_idx, diag_idx] += reg_lambda
        precision = np.linalg.inv(gram)
        # B[:, j] = -P[:, j] / P[j, j], with zero diagonal.
        b = -precision / np.diag(precision)[None, :]
        np.fill_diagonal(b, 0.0)
        return cls(reg_lambda=float(reg_lambda), weight_matrix=b.astype(np.float64))

    def score(self, x_obs: np.ndarray) -> np.ndarray:
        return x_obs @ self.weight_matrix


# >>> 5. Per-product regularized logistic regression (other holdings + sociodemographics)
@dataclass(frozen=True)
class PerProductLogisticModel:
    c_reg: float
    encoder: SociodemEncoder
    models: tuple[LogisticRegression | float, ...]

    @classmethod
    def fit(
        cls,
        x_train: np.ndarray,
        socio_train: pd.DataFrame,
        *,
        c_reg: float,
        seed: int = config.SEED,
    ) -> PerProductLogisticModel:
        if c_reg <= 0.0:
            raise ValueError(f"c_reg must be positive, got {c_reg}")
        encoder = SociodemEncoder().fit(socio_train)
        s_mat = encoder.transform(socio_train)
        n_items = x_train.shape[1]
        fitted: list[LogisticRegression | float] = []

        for j in range(n_items):
            y_j = x_train[:, j].astype(np.int64)
            n_pos = int(y_j.sum())
            if n_pos == 0 or n_pos == len(y_j):
                fitted.append(float(n_pos / len(y_j)))
                continue
            other_cols = [c for c in range(n_items) if c != j]
            x_feat = np.hstack([x_train[:, other_cols], s_mat])
            clf = LogisticRegression(
                alpha=1.0 / c_reg,
                max_iter=1000,
                solver="lbfgs",
                random_state=seed,
            )
            clf.fit(x_feat, y_j)
            fitted.append(clf)
        return cls(c_reg=float(c_reg), encoder=encoder, models=tuple(fitted))

    def score(self, x_obs: np.ndarray, socio_df: pd.DataFrame) -> np.ndarray:
        s_mat = self.encoder.transform(socio_df)
        n_rows, n_items = x_obs.shape
        scores = np.zeros((n_rows, n_items), dtype=np.float64)
        for j, model in enumerate(self.models):
            if isinstance(model, float):
                scores[:, j] = model
                continue
            other_cols = [c for c in range(n_items) if c != j]
            x_feat = np.hstack([x_obs[:, other_cols], s_mat])
            scores[:, j] = model.predict_proba(x_feat)[:, 1]
        return scores
