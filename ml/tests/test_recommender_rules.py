"""Unit tests for the hand-written cold-start needs rules table."""

import pytest

from recommender import config, rules


def test_rules_cover_all_22_products_and_tag_source() -> None:
    covered: set[str] = set()
    for spec in rules.NEEDS_QUESTIONNAIRE.values():
        covered.update(spec["products"])
    assert covered == set(config.PRODUCT_COLS)

    pop = {code: float(idx + 1) / 100.0 for idx, code in enumerate(config.PRODUCT_COLS)}
    recs = rules.recommend_cold_start(["car", "boat"], pop, top_k=5)
    assert len(recs) == 4
    codes = [r["product_code"] for r in recs]
    assert set(codes) == {"APERSAUT", "AWAPART", "ABYSTAND", "APLEZIER"}
    # Ordered descending by popularity_score.
    scores = [r["popularity_score"] for r in recs]
    assert scores == sorted(scores, reverse=True)
    assert all(r["source"] == "rules" and r["label"] == "rules, not ML" for r in recs)


def test_rules_exclude_held_and_reject_unknown_needs() -> None:
    pop = {code: 0.1 for code in config.PRODUCT_COLS}
    recs = rules.recommend_cold_start(["boat"], pop, held_products={"APLEZIER"})
    assert recs == []

    fallback = rules.recommend_cold_start([], pop, top_k=3)
    assert len(fallback) == 3
    assert all(r["source"] == "rules" for r in fallback)

    with pytest.raises(ValueError, match="Unknown needs"):
        rules.recommend_cold_start(["spaceship"], pop)
