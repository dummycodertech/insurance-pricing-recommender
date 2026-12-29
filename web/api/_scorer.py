"""Pure-NumPy inference scorers for GLM, LightGBM JSON tree dumps, and EASE recommender.

Zero training dependencies allowed in web/: standard library and NumPy only.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np


# >>> Pure-NumPy GLM scorer
def _assign_bin_label(value: float, bins: list[dict[str, float | str | None]]) -> str:
    for entry in bins:
        upper = entry["upper"]
        if upper is None or value <= float(upper):
            return str(entry["label"])
    return str(bins[-1]["label"])


def _transform_glm_row(record: dict[str, Any], spec: dict[str, Any]) -> np.ndarray:
    cols: dict[str, float] = {}
    bm_cap = float(spec["bonus_malus_cap"])
    dens_floor = float(spec["density_floor"])
    cols["BonusMalus_capped"] = min(float(record["BonusMalus"]), bm_cap)
    cols["log_Density"] = math.log(max(float(record["Density"]), dens_floor))

    for feat_name, bins in spec["bins"].items():
        chosen = _assign_bin_label(float(record[feat_name]), bins)
        for entry in bins[1:]:
            lvl = str(entry["label"])
            cols[f"{feat_name}__{lvl}"] = 1.0 if chosen == lvl else 0.0

    for feat_name, levels in spec["categories"].items():
        val = str(record[feat_name])
        if val not in levels:
            raise ValueError(f"Unknown category '{val}' for feature '{feat_name}'")
        for lvl in levels[1:]:
            cols[f"{feat_name}__{lvl}"] = 1.0 if val == lvl else 0.0

    for pair in spec.get("interactions", []):
        feat_a, feat_b = str(pair[0]), str(pair[1])
        for col_a in spec["group_columns"][feat_a]:
            va = cols[col_a]
            for col_b in spec["group_columns"][feat_b]:
                cols[f"{col_a}__x__{col_b}"] = va * cols[col_b]

    return np.array([cols[name] for name in spec["column_names"]], dtype=np.float64)


class GlmScorer:
    """Evaluate exported unpenalised log-link Poisson/Gamma GLMs using NumPy only."""

    def __init__(self, artifact: dict[str, Any]) -> None:
        self.margin = float(artifact["margin"])
        self.claims_basis = str(artifact["claims_basis"])
        self.excess_per_claim = float(artifact["severity_cap_spec"]["excess_per_claim"])
        self.cap_amount = float(artifact["severity_cap_spec"]["cap_amount"])
        self._freq_spec = artifact["frequency"]["preprocessor"]
        self._sev_spec = artifact["severity"]["preprocessor"]
        self._freq_intercept = float(artifact["frequency"]["intercept"])
        self._sev_intercept = float(artifact["severity"]["intercept"])
        self._freq_coef = np.array(
            [
                float(artifact["frequency"]["coefficients"][name])
                for name in self._freq_spec["column_names"]
            ],
            dtype=np.float64,
        )
        self._sev_coef = np.array(
            [
                float(artifact["severity"]["coefficients"][name])
                for name in self._sev_spec["column_names"]
            ],
            dtype=np.float64,
        )

    def predict_row(self, record: dict[str, Any]) -> dict[str, float]:
        x_f = _transform_glm_row(record, self._freq_spec)
        x_s = _transform_glm_row(record, self._sev_spec)
        freq = float(np.exp(self._freq_intercept + np.dot(x_f, self._freq_coef)))
        sev = float(np.exp(self._sev_intercept + np.dot(x_s, self._sev_coef)))
        expected_cost = freq * sev
        return {
            "frequency": freq,
            "severity": sev,
            "expected_annual_cost": expected_cost,
            "annual_premium": expected_cost * (1.0 + self.margin),
        }

    def predict_batch(self, records: list[dict[str, Any]]) -> tuple[np.ndarray, np.ndarray]:
        freqs = np.empty(len(records), dtype=np.float64)
        sevs = np.empty(len(records), dtype=np.float64)
        for idx, rec in enumerate(records):
            out = self.predict_row(rec)
            freqs[idx] = out["frequency"]
            sevs[idx] = out["severity"]
        return freqs, sevs


# >>> Pure-NumPy LightGBM JSON tree-dump evaluator (handles '<=' and '==' splits)
def _compile_tree_node(node: dict[str, Any]) -> dict[str, Any]:
    if "leaf_value" in node:
        return {"leaf": float(node["leaf_value"])}
    decision = str(node["decision_type"])
    compiled: dict[str, Any] = {
        "feature": int(node["split_feature"]),
        "decision": decision,
        "default_left": bool(node.get("default_left", True)),
        "left": _compile_tree_node(node["left_child"]),
        "right": _compile_tree_node(node["right_child"]),
    }
    if decision == "<=":
        compiled["threshold"] = float(node["threshold"])
    elif decision == "==":
        raw_thresh = str(node["threshold"])
        compiled["categories"] = frozenset(int(tok) for tok in raw_thresh.split("||") if tok != "")
    else:
        raise ValueError(f"Unsupported LightGBM decision_type: {decision}")
    return compiled


def _eval_tree_row(node: dict[str, Any], row: np.ndarray) -> float:
    cur = node
    while "leaf" not in cur:
        val = float(row[cur["feature"]])
        decision = cur["decision"]
        if math.isnan(val):
            go_left = cur["default_left"]
        elif decision == "<=":
            go_left = val <= cur["threshold"]
        else:
            # Categorical '==' split checks membership in pipe-delimited integer index set.
            go_left = (int(val) in cur["categories"]) if val >= 0.0 else cur["default_left"]
        cur = cur["left"] if go_left else cur["right"]
    return float(cur["leaf"])


class LgbmDumpScorer:
    """Evaluate exported LightGBM JSON dumps in pure Python/NumPy without libgomp."""

    def __init__(self, dump: dict[str, Any], categories: dict[str, list[str]]) -> None:
        self.objective = str(dump["objective"])
        self.use_exp = self.objective.startswith(("poisson", "gamma"))
        self.feature_names = [str(name) for name in dump["feature_names"]]
        self.categories = {k: [str(v) for v in vs] for k, vs in categories.items()}
        self.cat_index = {
            col: {lvl: float(i) for i, lvl in enumerate(levels)}
            for col, levels in self.categories.items()
        }
        self._trees = [_compile_tree_node(info["tree_structure"]) for info in dump["tree_info"]]

    def _encode_row(self, record: dict[str, Any]) -> np.ndarray:
        vals = np.empty(len(self.feature_names), dtype=np.float64)
        for idx, name in enumerate(self.feature_names):
            if name in self.cat_index:
                raw_cat = str(record[name])
                if raw_cat not in self.cat_index[name]:
                    raise ValueError(f"Unknown category '{raw_cat}' for feature '{name}'")
                vals[idx] = self.cat_index[name][raw_cat]
            else:
                vals[idx] = float(record[name])
        return vals

    def predict_row(self, record: dict[str, Any]) -> float:
        row = self._encode_row(record)
        raw = 0.0
        for tree in self._trees:
            raw += _eval_tree_row(tree, row)
        return float(np.exp(raw)) if self.use_exp else raw

    def predict_batch(self, records: list[dict[str, Any]]) -> np.ndarray:
        out = np.empty(len(records), dtype=np.float64)
        for idx, rec in enumerate(records):
            out[idx] = self.predict_row(rec)
        return out


# >>> Pure-NumPy EASE + cold-start rules recommender scorer
class RecommenderScorer:
    """Serve holdings-based EASE matrix and cold-start rules table (zero pricing coupling)."""

    def __init__(self, matrix_artifact: dict[str, Any], rules_artifact: dict[str, Any]) -> None:
        self.model_name = str(matrix_artifact["model_name"])
        self.product_codes = [str(c) for c in matrix_artifact["product_codes"]]
        self.product_labels = {str(k): str(v) for k, v in matrix_artifact["product_labels"].items()}
        self.code_to_idx = {code: idx for idx, code in enumerate(self.product_codes)}
        self.weight_matrix = np.asarray(matrix_artifact["weight_matrix"], dtype=np.float64)
        self.prevalence = np.asarray(matrix_artifact["prevalence"], dtype=np.float64)
        self.needs = rules_artifact["needs"]
        self.default_cold_start = [str(c) for c in rules_artifact["default_cold_start_products"]]
        self.prevalence_by_product = {
            str(k): float(v) for k, v in rules_artifact["prevalence_by_product"].items()
        }

    def score_holdings_vector(self, x_obs: np.ndarray) -> np.ndarray:
        return np.asarray(x_obs, dtype=np.float64) @ self.weight_matrix

    def recommend(
        self,
        holdings: list[str],
        needs: list[str],
        *,
        top_k: int = 5,
    ) -> dict[str, Any]:
        unknown_holdings = sorted({h for h in holdings if h not in self.code_to_idx})
        if unknown_holdings:
            raise ValueError(f"Unknown product codes in holdings: {unknown_holdings}")
        unknown_needs = sorted({n for n in needs if n not in self.needs})
        if unknown_needs:
            raise ValueError(f"Unknown keys in needs: {unknown_needs}")
        if top_k < 1 or top_k > len(self.product_codes):
            raise ValueError(f"top_k must be in [1, {len(self.product_codes)}]")

        held_set = set(holdings)
        if not held_set:
            candidates: set[str] = set()
            for need in needs:
                candidates.update(self.needs[need]["products"])
            if not candidates:
                candidates.update(self.default_cold_start)
            ordered = sorted(
                candidates,
                key=lambda code: (-self.prevalence_by_product.get(code, 0.0), code),
            )
            items = [
                {
                    "product_code": code,
                    "product_name": self.product_labels[code],
                    "score": self.prevalence_by_product.get(code, 0.0),
                    "source": "rules",
                    "label": "rules, not ML",
                }
                for code in ordered[:top_k]
            ]
            return {"mode": "cold_start", "source": "rules", "recommendations": items}

        x_obs = np.zeros(len(self.product_codes), dtype=np.float64)
        for code in held_set:
            x_obs[self.code_to_idx[code]] = 1.0
        scores = self.score_holdings_vector(x_obs)
        scores[x_obs > 0.0] = -np.inf
        order = np.argsort(-scores, kind="mergesort")

        items = []
        for idx in order.tolist():
            code = self.product_codes[int(idx)]
            if code in held_set:
                continue
            items.append(
                {
                    "product_code": code,
                    "product_name": self.product_labels[code],
                    "score": float(scores[int(idx)]),
                    "source": "model",
                    "label": self.model_name.upper(),
                }
            )
            if len(items) >= top_k:
                break
        return {"mode": "personalized", "source": "model", "recommendations": items}


# >>> Artifact bundle loader
class ArtifactBundle:
    """Loaded JSON serving artifacts from `web/artifacts/`."""

    def __init__(self, artifacts_dir: Path) -> None:
        self.artifacts_dir = artifacts_dir
        self.manifest = json.loads((artifacts_dir / "manifest.json").read_text(encoding="utf-8"))
        self.schema = json.loads((artifacts_dir / "schema.json").read_text(encoding="utf-8"))
        glm_art = json.loads((artifacts_dir / "glm_models.json").read_text(encoding="utf-8"))
        lgbm_meta = json.loads((artifacts_dir / "lgbm_meta.json").read_text(encoding="utf-8"))
        lgbm_freq = json.loads((artifacts_dir / "lgbm_freq.json").read_text(encoding="utf-8"))
        lgbm_sev = json.loads((artifacts_dir / "lgbm_sev.json").read_text(encoding="utf-8"))
        rec_mat = json.loads((artifacts_dir / "recommender_matrix.json").read_text(encoding="utf-8"))
        rec_rules = json.loads((artifacts_dir / "recommender_rules.json").read_text(encoding="utf-8"))

        self.glm_scorer = GlmScorer(glm_art)
        self.lgbm_freq_scorer = LgbmDumpScorer(lgbm_freq, lgbm_meta["freq_categories"])
        self.lgbm_sev_scorer = LgbmDumpScorer(lgbm_sev, lgbm_meta["sev_categories"])
        self.margin = float(lgbm_meta["margin"])
        self.market_scale_b = float(lgbm_meta["market_scale_b_over_all_policies"])
        self.recommender_scorer = RecommenderScorer(rec_mat, rec_rules)

    def quote(self, record: dict[str, Any]) -> dict[str, Any]:
        glm_out = self.glm_scorer.predict_row(record)
        lgb_freq = self.lgbm_freq_scorer.predict_row(record)
        lgb_sev = self.lgbm_sev_scorer.predict_row(record)
        lgb_cost = lgb_freq * lgb_sev
        lgb_cost_scaled = lgb_cost * self.market_scale_b
        return {
            "label": "simulated",
            "margin": self.margin,
            "claims_basis": "capped_99_5",
            "market_scale_b": self.market_scale_b,
            "insurer_a_glm": glm_out,
            "insurer_b_lgbm": {
                "frequency": lgb_freq,
                "severity": lgb_sev,
                "expected_annual_cost": lgb_cost,
                "annual_premium": lgb_cost * (1.0 + self.margin),
                "annual_premium_market_scaled": lgb_cost_scaled * (1.0 + self.margin),
            },
        }
