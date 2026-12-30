"""Train-only LightGBM wrapper, BonusMalus monotonicity, and discovery-only tuning."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from pricing import claims, config, metrics, splits, targets

# >>> Hyperparameter grids (evaluated strictly on the 10% discovery slice)
FREQ_TUNING_GRID: tuple[dict[str, Any], ...] = (
    {
        "num_leaves": 15,
        "min_child_samples": 100,
        "learning_rate": 0.05,
        "reg_lambda": 1.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 31,
        "min_child_samples": 100,
        "learning_rate": 0.05,
        "reg_lambda": 1.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 31,
        "min_child_samples": 200,
        "learning_rate": 0.05,
        "reg_lambda": 5.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 31,
        "min_child_samples": 200,
        "learning_rate": 0.03,
        "reg_lambda": 5.0,
        "colsample_bytree": 1.0,
    },
    {
        "num_leaves": 63,
        "min_child_samples": 200,
        "learning_rate": 0.03,
        "reg_lambda": 5.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 63,
        "min_child_samples": 100,
        "learning_rate": 0.03,
        "reg_lambda": 1.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 15,
        "min_child_samples": 50,
        "learning_rate": 0.03,
        "reg_lambda": 0.0,
        "colsample_bytree": 1.0,
    },
    {
        "num_leaves": 47,
        "min_child_samples": 150,
        "learning_rate": 0.03,
        "reg_lambda": 2.0,
        "colsample_bytree": 0.8,
    },
)

SEV_TUNING_GRID: tuple[dict[str, Any], ...] = (
    {
        "num_leaves": 7,
        "min_child_samples": 100,
        "learning_rate": 0.03,
        "reg_lambda": 5.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 7,
        "min_child_samples": 200,
        "learning_rate": 0.03,
        "reg_lambda": 10.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 15,
        "min_child_samples": 150,
        "learning_rate": 0.03,
        "reg_lambda": 10.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 15,
        "min_child_samples": 300,
        "learning_rate": 0.03,
        "reg_lambda": 10.0,
        "colsample_bytree": 1.0,
    },
    {
        "num_leaves": 31,
        "min_child_samples": 300,
        "learning_rate": 0.03,
        "reg_lambda": 10.0,
        "colsample_bytree": 0.8,
    },
    {
        "num_leaves": 15,
        "min_child_samples": 50,
        "learning_rate": 0.05,
        "reg_lambda": 1.0,
        "colsample_bytree": 0.8,
    },
)


# >>> Train-only categorical encoder
class CategoryEncoder:
    """Freeze categorical level orders strictly from training data."""

    def __init__(self) -> None:
        self.categories_: dict[str, list[str]] = {}
        self._fitted: bool = False

    def fit(self, df: pd.DataFrame) -> CategoryEncoder:
        features = claims.select_model_features(df)
        self.categories_ = {}
        for col in config.CATEGORICAL_COLS:
            self.categories_[col] = sorted(features[col].astype(str).unique().tolist())
        self._fitted = True
        return self

    def transform(self, df: pd.DataFrame, *, strict_categories: bool = True) -> pd.DataFrame:
        if not self._fitted:
            raise RuntimeError("CategoryEncoder must be fitted before transform")
        features = claims.select_model_features(df)
        out = pd.DataFrame(index=features.index)
        for col in config.FEATURE_COLS:
            if col in config.CATEGORICAL_COLS:
                levels = self.categories_[col]
                vals = features[col].astype(str)
                if strict_categories:
                    unseen = sorted(set(vals.unique().tolist()) - set(levels))
                    if unseen:
                        raise ValueError(f"Unseen category levels in '{col}': {unseen}")
                out[col] = pd.Categorical(vals, categories=levels)
            else:
                out[col] = features[col].to_numpy(dtype=np.float64)
        return out

    def fit_transform(self, df: pd.DataFrame) -> pd.DataFrame:
        return self.fit(df).transform(df, strict_categories=True)


def build_monotone_constraints() -> list[int]:
    """Enforce monotone non-decreasing prediction in BonusMalus (+1) and unconstrained elsewhere."""
    return [1 if col == "BonusMalus" else 0 for col in config.FEATURE_COLS]


@dataclass(frozen=True)
class FittedLgbm:
    """Fitted LightGBM regressor bundled with its train-only category encoder."""

    objective: str
    encoder: CategoryEncoder
    model: lgb.LGBMRegressor
    params: dict[str, Any]

    def predict(self, df: pd.DataFrame, *, strict_categories: bool = True) -> np.ndarray:
        x_enc = self.encoder.transform(df, strict_categories=strict_categories)
        return np.asarray(self.model.predict(x_enc), dtype=np.float64)


# >>> Model fitting helpers
def _base_params(objective: str, params: dict[str, Any], seed: int) -> dict[str, Any]:
    return {
        "objective": objective,
        "monotone_constraints": build_monotone_constraints(),
        "deterministic": True,
        "force_col_wise": True,
        "n_jobs": 1,
        "random_state": seed,
        "verbosity": -1,
        "subsample": 1.0,
        "subsample_freq": 0,
        **params,
    }


def fit_lgbm_model(
    train_df: pd.DataFrame,
    y_train: np.ndarray,
    w_train: np.ndarray,
    *,
    objective: str,
    params: dict[str, Any],
    seed: int = config.SEED,
    eval_df: pd.DataFrame | None = None,
    y_eval: np.ndarray | None = None,
    w_eval: np.ndarray | None = None,
    early_stopping_rounds: int = 50,
) -> FittedLgbm:
    """Fit a deterministic LightGBM Poisson or Gamma model strictly on training data."""
    if objective not in ("poisson", "gamma"):
        raise ValueError(f"Unsupported LightGBM objective: {objective}")

    encoder = CategoryEncoder().fit(train_df)
    x_train = encoder.transform(train_df)
    cat_cols = list(config.CATEGORICAL_COLS)

    full_params = _base_params(objective, params, seed)
    model = lgb.LGBMRegressor(**full_params)

    fit_kwargs: dict[str, Any] = {
        "sample_weight": w_train,
        "categorical_feature": cat_cols,
    }
    if eval_df is not None:
        if y_eval is None or w_eval is None:
            raise ValueError("y_eval and w_eval are required when eval_df is provided")
        x_eval = encoder.transform(eval_df)
        fit_kwargs["eval_X"] = x_eval
        fit_kwargs["eval_y"] = y_eval
        fit_kwargs["eval_sample_weight"] = [w_eval]
        fit_kwargs["eval_metric"] = objective
        fit_kwargs["callbacks"] = [lgb.early_stopping(early_stopping_rounds, verbose=False)]

    model.fit(x_train, y_train, **fit_kwargs)
    return FittedLgbm(objective=objective, encoder=encoder, model=model, params=full_params)


def fit_lgbm_with_fold_holdout(
    train_df: pd.DataFrame,
    y_train: np.ndarray,
    w_train: np.ndarray,
    *,
    objective: str,
    params: dict[str, Any],
    seed: int = config.SEED,
    holdout_fraction: float = 0.10,
    max_estimators: int = 2000,
    early_stopping_rounds: int = 50,
) -> tuple[FittedLgbm, int]:
    """Select boosting rounds via early stopping on an internal group holdout, then refit full.

    The holdout is drawn strictly inside `train_df` grouped by `group_id` so the outer
    validation fold is never touched. Returns `(refitted_model, chosen_n_estimators)`.
    """
    inner_splits = splits.build_group_splits(
        train_df[[config.IDPOL_COL, "group_id"]],
        discovery_fraction=holdout_fraction,
        n_folds=2,
        seed=seed,
    )
    role_map = inner_splits.set_index(config.IDPOL_COL)["split_role"]
    roles = train_df[config.IDPOL_COL].map(role_map).to_numpy()
    val_mask = roles == splits.DISCOVERY_ROLE
    tr_mask = roles == splits.CV_ROLE

    probe_params = {**params, "n_estimators": max_estimators}
    probe = fit_lgbm_model(
        train_df.loc[tr_mask].reset_index(drop=True),
        y_train[tr_mask],
        w_train[tr_mask],
        objective=objective,
        params=probe_params,
        seed=seed,
        eval_df=train_df.loc[val_mask].reset_index(drop=True),
        y_eval=y_train[val_mask],
        w_eval=w_train[val_mask],
        early_stopping_rounds=early_stopping_rounds,
    )
    chosen_rounds = max(int(probe.model.best_iteration_ or max_estimators), 1)
    refit_params = {**params, "n_estimators": chosen_rounds}
    fitted = fit_lgbm_model(
        train_df,
        y_train,
        w_train,
        objective=objective,
        params=refit_params,
        seed=seed,
    )
    return fitted, chosen_rounds


def check_bonus_malus_monotonicity(
    fitted: FittedLgbm,
    sample_df: pd.DataFrame,
    bm_values: tuple[float, ...] = (50.0, 75.0, 100.0, 125.0, 150.0, 200.0),
) -> bool:
    """Return True iff increasing BonusMalus never decreases predictions across sample rows."""
    base = claims.select_model_features(sample_df).reset_index(drop=True)
    preds = []
    for bm in bm_values:
        probe = base.copy()
        probe["BonusMalus"] = float(bm)
        preds.append(fitted.predict(probe))
    mat = np.vstack(preds)
    diffs = np.diff(mat, axis=0)
    return bool(np.all(diffs >= -1e-12))


# >>> Discovery-slice hyperparameter tuning (never touches CV folds)
def tune_lgbm_on_discovery(
    disc_policies: pd.DataFrame,
    claims_df: pd.DataFrame,
    *,
    seed: int = config.SEED,
    freq_grid: tuple[dict[str, Any], ...] = FREQ_TUNING_GRID,
    sev_grid: tuple[dict[str, Any], ...] = SEV_TUNING_GRID,
    max_estimators: int = 2000,
    early_stopping_rounds: int = 50,
) -> dict[str, Any]:
    """Tune LightGBM Poisson & Gamma using a group-safe 80/20 inner split of discovery only."""
    inner_splits = splits.build_group_splits(
        disc_policies,
        discovery_fraction=0.20,
        n_folds=2,
        seed=seed,
    )
    inner_role_df = inner_splits[[config.IDPOL_COL, "split_role"]].rename(
        columns={"split_role": "_inner_role"}
    )
    merged = disc_policies.merge(
        inner_role_df,
        on=config.IDPOL_COL,
        how="inner",
        validate="one_to_one",
    )
    # In splits.build_group_splits, discovery_fraction=0.20 marks the 20% inner val slice.
    inner_val = (
        merged.loc[merged["_inner_role"] == splits.DISCOVERY_ROLE]
        .drop(columns=["_inner_role"])
        .reset_index(drop=True)
    )
    inner_train = (
        merged.loc[merged["_inner_role"] == splits.CV_ROLE]
        .drop(columns=["_inner_role"])
        .reset_index(drop=True)
    )

    # >>> Frequency tuning (Poisson)
    y_tr_f, w_tr_f = targets.build_frequency_arrays(inner_train)
    y_va_f, w_va_f = targets.build_frequency_arrays(inner_val)

    freq_trials: list[dict[str, Any]] = []
    best_freq_score = float("inf")
    best_freq_params: dict[str, Any] = {}

    for idx, cand in enumerate(freq_grid):
        cand_params = {**cand, "n_estimators": max_estimators}
        fitted = fit_lgbm_model(
            inner_train,
            y_tr_f,
            w_tr_f,
            objective="poisson",
            params=cand_params,
            seed=seed,
            eval_df=inner_val,
            y_eval=y_va_f,
            w_eval=w_va_f,
            early_stopping_rounds=early_stopping_rounds,
        )
        pred_va = fitted.predict(inner_val)
        dev = metrics.poisson_deviance(y_va_f, pred_va, w_va_f)
        best_iter = int(fitted.model.best_iteration_ or max_estimators)
        record = {
            "trial": idx,
            "val_poisson_deviance": dev,
            "best_iteration": best_iter,
            **cand,
        }
        freq_trials.append(record)
        if dev < best_freq_score:
            best_freq_score = dev
            best_freq_params = {**cand, "n_estimators": max(best_iter, 1)}

    # >>> Severity tuning (Gamma on training-capped claims only)
    tr_claims = targets.filter_claims_for_policies(claims_df, inner_train)
    cap_spec = targets.fit_severity_cap_and_loading(tr_claims)
    tr_losses = targets.aggregate_policy_losses(inner_train, claims_df, cap_spec.cap_amount)
    va_losses = targets.aggregate_policy_losses(inner_val, claims_df, cap_spec.cap_amount)

    tr_claim_mask = tr_losses["claim_count"].to_numpy(dtype=np.int64) > 0
    va_claim_mask = va_losses["claim_count"].to_numpy(dtype=np.int64) > 0
    sev_tr_df = inner_train.loc[tr_claim_mask].reset_index(drop=True)
    sev_va_df = inner_val.loc[va_claim_mask].reset_index(drop=True)
    y_tr_s = tr_losses.loc[tr_claim_mask, "avg_capped_claim"].to_numpy(dtype=np.float64)
    w_tr_s = tr_losses.loc[tr_claim_mask, "claim_count"].to_numpy(dtype=np.float64)
    y_va_s = va_losses.loc[va_claim_mask, "avg_capped_claim"].to_numpy(dtype=np.float64)
    w_va_s = va_losses.loc[va_claim_mask, "claim_count"].to_numpy(dtype=np.float64)

    sev_trials: list[dict[str, Any]] = []
    best_sev_score = float("inf")
    best_sev_params: dict[str, Any] = {}

    for idx, cand in enumerate(sev_grid):
        cand_params = {**cand, "n_estimators": max_estimators}
        fitted = fit_lgbm_model(
            sev_tr_df,
            y_tr_s,
            w_tr_s,
            objective="gamma",
            params=cand_params,
            seed=seed,
            eval_df=sev_va_df,
            y_eval=y_va_s,
            w_eval=w_va_s,
            early_stopping_rounds=early_stopping_rounds,
        )
        pred_va = fitted.predict(sev_va_df)
        dev = metrics.gamma_deviance(y_va_s, pred_va, w_va_s)
        best_iter = int(fitted.model.best_iteration_ or max_estimators)
        record = {
            "trial": idx,
            "val_gamma_deviance": dev,
            "best_iteration": best_iter,
            **cand,
        }
        sev_trials.append(record)
        if dev < best_sev_score:
            best_sev_score = dev
            best_sev_params = {**cand, "n_estimators": max(best_iter, 1)}

    return {
        "n_inner_train_rows": int(len(inner_train)),
        "n_inner_val_rows": int(len(inner_val)),
        "n_inner_train_sev_policies": int(len(sev_tr_df)),
        "n_inner_val_sev_policies": int(len(sev_va_df)),
        "inner_train_cap_spec": cap_spec.to_dict(),
        "best_freq_params": best_freq_params,
        "best_freq_val_deviance": float(best_freq_score),
        "freq_trials": freq_trials,
        "best_sev_params": best_sev_params,
        "best_sev_val_deviance": float(best_sev_score),
        "sev_trials": sev_trials,
    }
