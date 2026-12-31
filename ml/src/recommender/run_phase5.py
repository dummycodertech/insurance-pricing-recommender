"""Phase 5 runner: CoIL 2000 5-fold x 10-hide-seed evaluation, inner tuning, bootstrap, and gate."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from recommender import config, data_load, models, rules

SVD_RANKS: tuple[int, ...] = (1, 2, 3, 4, 5, 8, 12, 16)
EASE_LAMBDAS: tuple[float, ...] = (10.0, 30.0, 100.0, 300.0, 1000.0, 3000.0, 10000.0)
LOGISTIC_CS: tuple[float, ...] = (0.01, 0.05, 0.1, 0.3, 1.0, 3.0)
INNER_HIDE_SEEDS: tuple[int, ...] = (10, 11, 12)
MODEL_NAMES: tuple[str, ...] = (
    "popularity",
    "item_cosine",
    "truncated_svd",
    "ease",
    "logistic",
)

PHASE5_REPORT_JSON: str = "phase5_recommender.json"
PHASE5_CHART_PNG: str = "phase5_recommender_metrics.png"


# >>> Helpers
def _get_git_sha() -> str:
    try:
        return subprocess.check_output(
            ["git", "-C", str(config.REPO_ROOT), "rev-parse", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _write_json(report: dict[str, Any], path: Path) -> Path:
    import json

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def _score_model(
    model_name: str,
    model_obj: Any,
    x_obs: np.ndarray,
    socio_df: pd.DataFrame,
) -> np.ndarray:
    del model_name
    if isinstance(model_obj, models.PerProductLogisticModel):
        return model_obj.score(x_obs, socio_df)
    return model_obj.score(x_obs)


def _evaluate_hide_seeds(
    x_eval: np.ndarray,
    socio_eval: pd.DataFrame,
    fitted_models: dict[str, Any],
    top3_popular: set[int],
    hide_seeds: tuple[int, ...],
) -> dict[str, dict[str, np.ndarray]]:
    """Evaluate all models on eligible rows (>= 2 held items) across hide seeds.

    Returns per-customer arrays averaged across hide seeds for valid customer-level bootstrap.
    """
    eligible_idx = np.flatnonzero(x_eval.sum(axis=1) >= 2.0)
    n_elig = len(eligible_idx)
    if n_elig == 0:
        raise ValueError("No eligible customers with >= 2 held products in evaluation set")

    x_elig = x_eval[eligible_idx]
    socio_elig = socio_eval.iloc[eligible_idx].reset_index(drop=True)
    n_seeds = len(hide_seeds)

    raw_hit1 = {m: np.zeros((n_elig, n_seeds), dtype=np.float64) for m in fitted_models}
    raw_hit3 = {m: np.zeros((n_elig, n_seeds), dtype=np.float64) for m in fitted_models}
    raw_rr = {m: np.zeros((n_elig, n_seeds), dtype=np.float64) for m in fitted_models}
    lt_mask = np.zeros((n_elig, n_seeds), dtype=np.bool_)

    for s_idx, h_seed in enumerate(hide_seeds):
        rng = np.random.default_rng(h_seed)
        x_obs = x_elig.copy()
        hidden = np.empty(n_elig, dtype=np.int64)
        for i in range(n_elig):
            held = np.flatnonzero(x_elig[i] > 0.0)
            chosen = int(rng.choice(held))
            hidden[i] = chosen
            x_obs[i, chosen] = 0.0
            lt_mask[i, s_idx] = chosen not in top3_popular

        for m_name, m_obj in fitted_models.items():
            scores = _score_model(m_name, m_obj, x_obs, socio_elig)
            # Mask observed holdings so only unheld candidate products are ranked.
            scores[x_obs > 0.0] = -np.inf
            # Deterministic ranking: descending score, tie-broken by ascending item index.
            order = np.argsort(-scores, axis=1, kind="mergesort")
            ranks = np.argmax(order == hidden[:, None], axis=1) + 1
            raw_hit1[m_name][:, s_idx] = (ranks == 1).astype(np.float64)
            raw_hit3[m_name][:, s_idx] = (ranks <= 3).astype(np.float64)
            raw_rr[m_name][:, s_idx] = 1.0 / ranks.astype(np.float64)

    out: dict[str, dict[str, np.ndarray]] = {}
    lt_counts = lt_mask.sum(axis=1)
    for m_name in fitted_models:
        lt_sum = (raw_hit3[m_name] * lt_mask).sum(axis=1)
        lt_avg = np.where(lt_counts > 0, lt_sum / np.maximum(lt_counts, 1), np.nan)
        out[m_name] = {
            "hit1": raw_hit1[m_name].mean(axis=1),
            "hit3": raw_hit3[m_name].mean(axis=1),
            "mrr": raw_rr[m_name].mean(axis=1),
            "hit3_longtail": lt_avg,
            "has_longtail": lt_counts > 0,
            "lt_trial_count": lt_counts.astype(np.float64),
            "lt_hit3_sum": lt_sum,
        }
    return out


# >>> Inner-split hyperparameter tuning (never touches outer validation fold)
def _tune_on_inner_split(
    x_train: np.ndarray,
    socio_train: pd.DataFrame,
    seed: int,
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    n_tr = len(x_train)
    perm = rng.permutation(n_tr)
    n_val = max(1, round(n_tr * config.INNER_VAL_FRACTION))
    val_idx = perm[:n_val]
    tr_idx = perm[n_val:]

    x_in_tr, s_in_tr = x_train[tr_idx], socio_train.iloc[tr_idx].reset_index(drop=True)
    x_in_va, s_in_va = x_train[val_idx], socio_train.iloc[val_idx].reset_index(drop=True)
    prev = x_in_tr.mean(axis=0)
    top3_pop = set(np.argsort(-prev, kind="mergesort")[:3].tolist())

    def _pick_best(candidates: dict[str, Any]) -> tuple[str, float, float]:
        evals = _evaluate_hide_seeds(x_in_va, s_in_va, candidates, top3_pop, INNER_HIDE_SEEDS)
        best_key = ""
        best_tuple = (-1.0, -1.0)
        for k, vals in evals.items():
            score = (float(vals["hit1"].mean()), float(vals["mrr"].mean()))
            if score > best_tuple:
                best_tuple = score
                best_key = k
        return best_key, best_tuple[0], best_tuple[1]

    svd_cands = {str(r): models.TruncatedSvdModel.fit(x_in_tr, rank=r) for r in SVD_RANKS}
    best_svd_k, svd_h1, _ = _pick_best(svd_cands)

    ease_cands = {str(lam): models.EaseModel.fit(x_in_tr, reg_lambda=lam) for lam in EASE_LAMBDAS}
    best_ease_k, ease_h1, _ = _pick_best(ease_cands)

    log_cands = {
        str(c): models.PerProductLogisticModel.fit(x_in_tr, s_in_tr, c_reg=c, seed=seed)
        for c in LOGISTIC_CS
    }
    best_log_k, log_h1, _ = _pick_best(log_cands)

    return {
        "svd_rank": int(best_svd_k),
        "svd_inner_hit1": svd_h1,
        "ease_lambda": float(best_ease_k),
        "ease_inner_hit1": ease_h1,
        "logistic_c": float(best_log_k),
        "logistic_inner_hit1": log_h1,
    }


# >>> Paired customer bootstrap
def _summarize_cv_results(
    per_customer: dict[str, dict[str, np.ndarray]],
    *,
    n_boot: int = 1000,
    seed: int = config.SEED,
) -> dict[str, Any]:
    n_elig = len(per_customer["popularity"]["hit1"])
    lt_counts = per_customer["popularity"]["lt_trial_count"]
    total_lt_trials = float(lt_counts.sum())

    metrics_summary: dict[str, dict[str, float]] = {}
    for name in MODEL_NAMES:
        d = per_customer[name]
        metrics_summary[name] = {
            "hit1": float(d["hit1"].mean()),
            "hit3": float(d["hit3"].mean()),
            "mrr": float(d["mrr"].mean()),
            "hit3_longtail": (
                float(d["lt_hit3_sum"].sum() / total_lt_trials) if total_lt_trials > 0 else 0.0
            ),
        }

    rng = np.random.default_rng(seed)
    boot_draws = [rng.integers(0, n_elig, size=n_elig) for _ in range(n_boot)]

    def _paired_ci(
        model_a: str,
        model_b: str,
    ) -> dict[str, dict[str, float]]:
        out: dict[str, dict[str, float]] = {}
        for met in ("hit1", "hit3", "mrr"):
            diff_vec = per_customer[model_b][met] - per_customer[model_a][met]
            point = float(diff_vec.mean())
            boots = np.array([float(diff_vec[idx].mean()) for idx in boot_draws], dtype=np.float64)
            lo, hi = np.quantile(boots, [0.025, 0.975])
            out[met] = {"diff_b_minus_a": point, "ci_low": float(lo), "ci_high": float(hi)}

        diff_lt = per_customer[model_b]["lt_hit3_sum"] - per_customer[model_a]["lt_hit3_sum"]
        point_lt = float(diff_lt.sum() / total_lt_trials) if total_lt_trials > 0 else 0.0
        boots_lt = np.array(
            [
                float(diff_lt[idx].sum() / lt_counts[idx].sum())
                if float(lt_counts[idx].sum()) > 0
                else np.nan
                for idx in boot_draws
            ],
            dtype=np.float64,
        )
        lo_lt, hi_lt = np.nanquantile(boots_lt, [0.025, 0.975])
        out["hit3_longtail"] = {
            "diff_b_minus_a": point_lt,
            "ci_low": float(lo_lt),
            "ci_high": float(hi_lt),
        }
        return out

    cis_vs_pop = {
        f"{name}_minus_popularity": _paired_ci("popularity", name)
        for name in MODEL_NAMES
        if name != "popularity"
    }
    logistic_vs_ease = _paired_ci("ease", "logistic")

    return {
        "n_eligible_customers": int(n_elig),
        "n_longtail_customer_trials": int(total_lt_trials),
        "models": metrics_summary,
        "paired_bootstrap_vs_popularity": cis_vs_pop,
        "paired_bootstrap_logistic_minus_ease": logistic_vs_ease,
    }


# >>> Full 5-fold x 10-hide-seed CV driver
def run_customer_cv(
    socio_df: pd.DataFrame,
    items_binary: np.ndarray,
    *,
    n_folds: int = config.N_FOLDS,
    hide_seeds: tuple[int, ...] = config.HIDE_SEEDS,
    n_boot: int = 1000,
    seed: int = config.SEED,
    label: str = "coil2000_all_9822",
) -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    folds = data_load.make_customer_folds(len(items_binary), n_folds=n_folds, seed=seed)
    collect: dict[str, dict[str, list[np.ndarray]]] = {
        m: {"hit1": [], "hit3": [], "mrr": [], "lt_trial_count": [], "lt_hit3_sum": []}
        for m in MODEL_NAMES
    }
    fold_tuning: list[dict[str, Any]] = []
    fold0_bundle: dict[str, Any] = {}

    for fold_id in range(n_folds):
        val_mask = folds == fold_id
        x_tr, s_tr = items_binary[~val_mask], socio_df.loc[~val_mask].reset_index(drop=True)
        x_va, s_va = items_binary[val_mask], socio_df.loc[val_mask].reset_index(drop=True)

        tuned = _tune_on_inner_split(x_tr, s_tr, seed=seed + fold_id)
        fold_tuning.append({"fold": fold_id, **tuned})
        print(
            f"  [{label}] fold {fold_id}: svd_rank={tuned['svd_rank']}, "
            f"ease_lam={tuned['ease_lambda']}, log_c={tuned['logistic_c']}",
            flush=True,
        )

        prev = x_tr.mean(axis=0)
        top3_pop = set(np.argsort(-prev, kind="mergesort")[:3].tolist())
        fitted = {
            "popularity": models.PopularityModel.fit(x_tr),
            "item_cosine": models.ItemCosineModel.fit(x_tr),
            "truncated_svd": models.TruncatedSvdModel.fit(x_tr, rank=tuned["svd_rank"]),
            "ease": models.EaseModel.fit(x_tr, reg_lambda=tuned["ease_lambda"]),
            "logistic": models.PerProductLogisticModel.fit(
                x_tr, s_tr, c_reg=tuned["logistic_c"], seed=seed + fold_id
            ),
        }
        if fold_id == 0:
            fold0_bundle = {"fitted": fitted, "x_va": x_va, "s_va": s_va}

        # Distinct hide seeds per fold derived deterministically from hide_seeds + fold offset.
        fold_hide_seeds = tuple(hs + fold_id * 1000 for hs in hide_seeds)
        res_f = _evaluate_hide_seeds(x_va, s_va, fitted, top3_pop, fold_hide_seeds)
        for m_name in MODEL_NAMES:
            for key in ("hit1", "hit3", "mrr", "lt_trial_count", "lt_hit3_sum"):
                collect[m_name][key].append(res_f[m_name][key])

    per_customer = {
        m_name: {k: np.concatenate(v) for k, v in collect[m_name].items()} for m_name in MODEL_NAMES
    }
    summary = _summarize_cv_results(per_customer, n_boot=n_boot, seed=seed)
    return summary, fold_tuning, fold0_bundle


# >>> Static chart rendering
def render_phase5_chart(summary: dict[str, Any], charts_dir: Path) -> str:
    charts_dir.mkdir(parents=True, exist_ok=True)
    names = list(MODEL_NAMES)
    labels = ["Popularity", "Item Cosine", "Trunc. SVD", "EASE", "Logistic"]
    xpos = np.arange(len(names))
    width = 0.2

    fig, ax = plt.subplots(figsize=(9.5, 4.8))
    for offset, (met, title, color) in enumerate(
        [
            ("hit1", "Hit@1", "#0f766e"),
            ("hit3", "Hit@3", "#1d4ed8"),
            ("mrr", "MRR", "#b45309"),
            ("hit3_longtail", "Hit@3 (outside top 3)", "#6b7280"),
        ]
    ):
        vals = [summary["models"][m][met] for m in names]
        ax.bar(xpos + (offset - 1.5) * width, vals, width=width, color=color, label=title)

    ax.set_xticks(xpos)
    ax.set_xticklabels(labels)
    ax.set_ylim(0.0, 1.05)
    ax.set_ylabel("Score (5-fold CV x 10 hide seeds)")
    ax.set_title("CoIL 2000 Product Recommender (9,822 customers; no attributes 44-64)")
    ax.legend(ncol=2)
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    out_path = charts_dir / PHASE5_CHART_PNG
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path.name


# >>> End-to-end runner
def run_phase5(
    raw_dir: Path = config.DATA_RAW_DIR,
    reports_dir: Path = config.REPORTS_DIR,
    *,
    auto_download: bool = True,
    n_boot: int = 1000,
    seed: int = config.SEED,
) -> dict[str, Any]:
    tic_data, combined = data_load.load_coil2000_raw(raw_dir=raw_dir, auto_download=auto_download)
    socio_tic, items_tic = data_load.extract_safe_features(tic_data)
    socio_all, items_all = data_load.extract_safe_features(combined)

    print("Stage 1/3: Running TICDATA2000 (5,822 rows) reference sanity check...", flush=True)
    tic_summary, tic_tuning, _ = run_customer_cv(
        socio_tic,
        items_tic,
        n_folds=config.N_FOLDS,
        hide_seeds=config.HIDE_SEEDS,
        n_boot=n_boot,
        seed=seed,
        label="ticdata_5822",
    )

    print("Stage 2/3: Running full CoIL 2000 (9,822 rows) 5-fold x 10-seed CV...", flush=True)
    full_summary, full_tuning, fold0_bundle = run_customer_cv(
        socio_all,
        items_all,
        n_folds=config.N_FOLDS,
        hide_seeds=config.HIDE_SEEDS,
        n_boot=n_boot,
        seed=seed,
        label="coil2000_9822",
    )

    print("Stage 3/3: Running contribution-column mutation invariance gate...", flush=True)
    rng = np.random.default_rng(seed)
    mutated = combined.copy()
    for col in config.FORBIDDEN_CONTRIBUTION_COLS:
        mutated[col] = rng.integers(100, 9999, size=len(mutated))
    socio_mut, items_mut = data_load.extract_safe_features(mutated)
    features_identical = socio_all.equals(socio_mut) and bool(np.array_equal(items_all, items_mut))

    # Verify fold-0 fitted EASE and logistic predictions stay identical after mutation.
    ease_orig = fold0_bundle["fitted"]["ease"].score(items_all[:50])
    ease_mut = fold0_bundle["fitted"]["ease"].score(items_mut[:50])
    log_orig = fold0_bundle["fitted"]["logistic"].score(items_all[:50], socio_all.iloc[:50])
    log_mut = fold0_bundle["fitted"]["logistic"].score(items_mut[:50], socio_mut.iloc[:50])
    preds_identical = bool(
        np.array_equal(ease_orig, ease_mut) and np.array_equal(log_orig, log_mut)
    )
    mutation_gate_ok = features_identical and preds_identical

    # Offline CV winner vs actually served API model (D-022: API serves holdings-only EASE).
    log_vs_ease = full_summary["paired_bootstrap_logistic_minus_ease"]["hit1"]
    offline_cv_winner = "logistic" if log_vs_ease["ci_low"] > 0.0 else "ease"
    served_model = "ease"
    served_vs_pop = full_summary["paired_bootstrap_vs_popularity"][
        f"{served_model}_minus_popularity"
    ]["hit1"]
    beats_pop_ok = served_vs_pop["ci_low"] > 0.0

    # Popularity snapshot across all 9,822 customers for cold-start rules ordering check.
    prevalence_all = {
        code: float(items_all[:, idx].mean()) for idx, code in enumerate(config.PRODUCT_COLS)
    }
    chart_name = render_phase5_chart(full_summary, reports_dir / "charts")

    gates = [
        {
            "check": "Combined CoIL 2000 customer count",
            "expected": 9822,
            "actual": int(len(combined)),
            "passed": len(combined) == 9822,
        },
        {
            "check": "Served model beats popularity on Hit@1 (CI excludes 0)",
            "expected": f"{served_model} CI_low > 0",
            "actual": (
                f"{served_vs_pop['diff_b_minus_a']:+.4f} "
                f"[{served_vs_pop['ci_low']:+.4f}, {served_vs_pop['ci_high']:+.4f}]"
            ),
            "passed": beats_pop_ok,
        },
        {
            "check": "Mutating contribution cols 44-64 leaves features & preds identical",
            "expected": True,
            "actual": mutation_gate_ok,
            "passed": mutation_gate_ok,
        },
    ]

    report: dict[str, Any] = {
        "phase": 5,
        "dataset": {
            "name": "UCI Insurance Company Benchmark (CoIL 2000)",
            "uci_id": config.UCI_DATASET_ID,
            "credit": "UCI Machine Learning Repository and Sentient Machine Research",
            "licence_note": "Non-commercial use only; no raw rows committed.",
            "n_ticdata_customers": int(len(tic_data)),
            "n_total_customers": int(len(combined)),
            "n_products": int(len(config.PRODUCT_COLS)),
            "n_forbidden_contribution_cols_dropped": int(len(config.FORBIDDEN_CONTRIBUTION_COLS)),
            "combined_safe_items_hash": data_load.content_hash_df(
                pd.DataFrame(items_all, columns=list(config.PRODUCT_COLS))
            ),
            "combined_safe_sociodem_hash": data_load.content_hash_df(socio_all),
        },
        "provenance": {
            "git_sha": _get_git_sha(),
            "seed": int(seed),
            "n_folds": int(config.N_FOLDS),
            "hide_seeds": [int(s) for s in config.HIDE_SEEDS],
            "n_boot": int(n_boot),
        },
        "ticdata_sanity_check": {
            "reference_prompt_note": {
                "eligible": 2881,
                "popularity_hit1": 0.650,
                "svd_rank1_hit1": 0.662,
                "ease_hit1": 0.769,
                "logistic_hit1": 0.775,
            },
            "tuning_by_fold": tic_tuning,
            "evaluation": tic_summary,
        },
        "full_coil2000_9822": {
            "tuning_by_fold": full_tuning,
            "evaluation": full_summary,
        },
        "serving_decision": {
            "rule": (
                "Offline CV winner is logistic if Hit@1 CI > 0 vs EASE; live API serves EASE "
                "(22x22) because logistic regression requires 43 sociodemographic inputs a "
                "visitor cannot supply (D-022)."
            ),
            "logistic_minus_ease_hit1": log_vs_ease,
            "offline_cv_winner": offline_cv_winner,
            "served_model": served_model,
            "cold_start_label": "rules, not ML",
        },
        "product_prevalence_all_9822": prevalence_all,
        "rules_table_preview": rules.export_rules_table()["needs"],
        "chart_files": [chart_name],
        "gates": gates,
    }
    _write_json(report, reports_dir / PHASE5_REPORT_JSON)
    return report


def main() -> None:
    report = run_phase5()
    ev = report["full_coil2000_9822"]["evaluation"]
    print("\n=== COIL 2000 (9,822 CUSTOMERS, 5-FOLD x 10 HIDE SEEDS) ===")
    print("| Model | Hit@1 | Hit@3 | MRR | Hit@3 (outside top 3) |")
    print("| --- | ---: | ---: | ---: | ---: |")
    for m_name in MODEL_NAMES:
        m = ev["models"][m_name]
        print(
            f"| {m_name} | {m['hit1']:.4f} | {m['hit3']:.4f} | "
            f"{m['mrr']:.4f} | {m['hit3_longtail']:.4f} |"
        )
    print(
        f"\nServed model: {report['serving_decision']['served_model']} "
        f"(offline CV winner: {report['serving_decision']['offline_cv_winner']})"
    )
    print("\n| Check | Expected | Actual | Status |")
    print("| --- | --- | --- | --- |")
    for g in report["gates"]:
        status = "PASS" if g["passed"] else "FAIL"
        print(f"| {g['check']} | {g['expected']} | {g['actual']} | {status} |")


if __name__ == "__main__":
    main()
