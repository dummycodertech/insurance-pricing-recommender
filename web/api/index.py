"""FastAPI entrypoint for Vercel Python runtime (`web/` root directory).

Endpoints:
- GET /api/health
- POST /api/quote      (pricing only; labeled 'simulated')
- POST /api/recommend  (recommender only; zero pricing fields)
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ._scorer import ArtifactBundle

# >>> Artifact loading (relative to web/ root)
ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"
_BUNDLE = ArtifactBundle(ARTIFACTS_DIR)
_PRICING_SCHEMA = _BUNDLE.schema["pricing"]
_REC_SCHEMA = _BUNDLE.schema["recommender"]

_NUM_RANGES = _PRICING_SCHEMA["numeric_ranges"]
_CAT_ALLOWED = {k: frozenset(v) for k, v in _PRICING_SCHEMA["categories"].items()}
_PRODUCT_ALLOWED = frozenset(_REC_SCHEMA["product_codes"])
_NEEDS_ALLOWED = frozenset(_REC_SCHEMA["needs_keys"])

app = FastAPI(
    title="Insurance Pricing Market & Product Recommender API",
    version="0.1.0",
    description=(
        "Pricing claims data is real freMTPL2; customer price behaviour is simulated. "
        "Product recommender uses separate CoIL 2000 data (UCI id 125). Never join them."
    ),
)


# >>> Request schemas (strict validation; unknown categories/values return 422)
class QuoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    VehPower: int = Field(
        ge=int(_NUM_RANGES["VehPower"]["min"]),
        le=int(_NUM_RANGES["VehPower"]["max"]),
    )
    VehAge: int = Field(
        ge=int(_NUM_RANGES["VehAge"]["min"]),
        le=int(_NUM_RANGES["VehAge"]["max"]),
    )
    DrivAge: int = Field(
        ge=int(_NUM_RANGES["DrivAge"]["min"]),
        le=int(_NUM_RANGES["DrivAge"]["max"]),
    )
    BonusMalus: int = Field(
        ge=int(_NUM_RANGES["BonusMalus"]["min"]),
        le=int(_NUM_RANGES["BonusMalus"]["max"]),
    )
    Density: int = Field(
        ge=int(_NUM_RANGES["Density"]["min"]),
        le=int(_NUM_RANGES["Density"]["max"]),
    )
    VehBrand: str
    VehGas: str
    Area: str
    Region: str

    @field_validator("VehBrand")
    @classmethod
    def _check_veh_brand(cls, value: str) -> str:
        if value not in _CAT_ALLOWED["VehBrand"]:
            raise ValueError(f"Unknown VehBrand '{value}'")
        return value

    @field_validator("VehGas")
    @classmethod
    def _check_veh_gas(cls, value: str) -> str:
        if value not in _CAT_ALLOWED["VehGas"]:
            raise ValueError(f"Unknown VehGas '{value}'")
        return value

    @field_validator("Area")
    @classmethod
    def _check_area(cls, value: str) -> str:
        if value not in _CAT_ALLOWED["Area"]:
            raise ValueError(f"Unknown Area '{value}'")
        return value

    @field_validator("Region")
    @classmethod
    def _check_region(cls, value: str) -> str:
        if value not in _CAT_ALLOWED["Region"]:
            raise ValueError(f"Unknown Region '{value}'")
        return value


class RecommendRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    holdings: list[str] = Field(default_factory=list)
    needs: list[str] = Field(default_factory=list)
    top_k: int = Field(default=5, ge=1, le=int(_REC_SCHEMA["max_top_k"]))

    @field_validator("holdings")
    @classmethod
    def _check_holdings(cls, values: list[str]) -> list[str]:
        unknown = sorted({v for v in values if v not in _PRODUCT_ALLOWED})
        if unknown:
            raise ValueError(f"Unknown product codes in holdings: {unknown}")
        return values

    @field_validator("needs")
    @classmethod
    def _check_needs(cls, values: list[str]) -> list[str]:
        unknown = sorted({v for v in values if v not in _NEEDS_ALLOWED})
        if unknown:
            raise ValueError(f"Unknown keys in needs: {unknown}")
        return values


# >>> Endpoints
@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "artifacts_loaded": True,
        "git_sha": _BUNDLE.manifest["git_sha"],
        "demand_label": "simulated",
        "recommender_model": _BUNDLE.manifest["recommender_served_api_model"],
    }


@app.post("/api/quote")
def quote(req: QuoteRequest) -> dict[str, Any]:
    try:
        return _BUNDLE.quote(req.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/recommend")
def recommend(req: RecommendRequest) -> dict[str, Any]:
    try:
        return _BUNDLE.recommender_scorer.recommend(
            holdings=req.holdings,
            needs=req.needs,
            top_k=req.top_k,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
