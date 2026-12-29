"""Hand-written cold-start needs rules table (explicitly labeled 'rules, not ML')."""

from __future__ import annotations

from typing import Any

from recommender import config

# >>> Hand-written needs questionnaire mapping -> CoIL 2000 product codes
NEEDS_QUESTIONNAIRE: dict[str, dict[str, Any]] = {
    "car": {
        "prompt": "Do you own or regularly drive a car?",
        "products": ["APERSAUT", "AWAPART", "ABYSTAND"],
    },
    "home": {
        "prompt": "Do you own or rent a home you want protected?",
        "products": ["ABRAND", "AINBOED", "AWAPART"],
    },
    "bicycle": {
        "prompt": "Do you own a bicycle?",
        "products": ["AFIETS"],
    },
    "boat": {
        "prompt": "Do you own a boat or pleasure craft?",
        "products": ["APLEZIER"],
    },
    "caravan": {
        "prompt": "Do you own a caravan or mobile home?",
        "products": ["CARAVAN"],
    },
    "surfboard": {
        "prompt": "Do you own a surfboard or watersports board?",
        "products": ["AZEILPL"],
    },
    "motorcycle": {
        "prompt": "Do you ride a motorcycle or scooter?",
        "products": ["AMOTSCO"],
    },
    "moped": {
        "prompt": "Do you ride a moped?",
        "products": ["ABROM"],
    },
    "trailer": {
        "prompt": "Do you use a trailer?",
        "products": ["AAANHANG"],
    },
    "family": {
        "prompt": "Do you want protection for family members or dependents?",
        "products": ["ALEVEN", "AGEZONG", "APERSONG", "AWAPART"],
    },
    "income_protection": {
        "prompt": "Do you want income protection if unable to work or in legal disputes?",
        "products": ["AWAOREG", "APERSONG", "ABYSTAND", "ALEVEN"],
    },
    "business": {
        "prompt": "Do you operate a business, van, or lorry?",
        "products": ["AWABEDR", "ABESAUT", "AVRAAUT", "ABYSTAND"],
    },
    "agriculture": {
        "prompt": "Do you operate a farm or agricultural equipment?",
        "products": ["AWALAND", "ATRACTOR", "AWERKT"],
    },
}

DEFAULT_COLD_START_PRODUCTS: tuple[str, ...] = (
    "AWAPART",
    "APERSAUT",
    "ABRAND",
    "AINBOED",
    "ALEVEN",
    "ABYSTAND",
)


def export_rules_table() -> dict[str, Any]:
    """Export JSON-serializable rules table for Phase 6 API."""
    return {
        "label": "rules, not ML",
        "source": "rules",
        "needs": NEEDS_QUESTIONNAIRE,
        "default_cold_start_products": list(DEFAULT_COLD_START_PRODUCTS),
        "product_labels": config.PRODUCT_LABELS,
    }


def recommend_cold_start(
    needs: list[str],
    popularity_by_product: dict[str, float],
    *,
    held_products: set[str] | None = None,
    top_k: int = 5,
) -> list[dict[str, Any]]:
    """Filter eligible CoIL 2000 products from stated needs and order by prevalence."""
    unknown = sorted({n for n in needs if n not in NEEDS_QUESTIONNAIRE})
    if unknown:
        raise ValueError(f"Unknown needs keys: {unknown}")

    held = set() if held_products is None else set(held_products)
    candidates: set[str] = set()
    for need in needs:
        candidates.update(NEEDS_QUESTIONNAIRE[need]["products"])
    if not candidates:
        candidates.update(DEFAULT_COLD_START_PRODUCTS)

    eligible = [p for p in candidates if p not in held]
    eligible.sort(key=lambda code: (-float(popularity_by_product.get(code, 0.0)), code))

    return [
        {
            "product_code": code,
            "product_name": config.PRODUCT_LABELS[code],
            "popularity_score": float(popularity_by_product.get(code, 0.0)),
            "source": "rules",
            "label": "rules, not ML",
        }
        for code in eligible[:top_k]
    ]
