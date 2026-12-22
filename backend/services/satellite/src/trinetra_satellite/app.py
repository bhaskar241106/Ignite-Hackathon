from __future__ import annotations

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .discovery import SatelliteSearchQuery, has_cdse_download_credentials, search_cdse_products

app = FastAPI(title="TRINETRA Satellite Intelligence Service", version="0.1.0")


class DiscoverRequest(BaseModel):
    mission: str = Field(..., pattern="^(Sentinel-1|Sentinel-2)$")
    bbox: tuple[float, float, float, float]
    start_iso: str
    end_iso: str
    max_cloud_cover: float | None = 30.0
    limit: int = 10


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "trinetra-satellite",
        "cdse_download_credentials_configured": has_cdse_download_credentials(),
    }


@app.post("/discover")
async def discover_products(req: DiscoverRequest):
    try:
        q = SatelliteSearchQuery(
            mission=req.mission,  # type: ignore[arg-type]
            bbox=req.bbox,
            start_iso=req.start_iso,
            end_iso=req.end_iso,
            max_cloud_cover=req.max_cloud_cover,
            limit=req.limit,
        )
        products = await search_cdse_products(q)
        return {"ok": True, "count": len(products), "products": [p.__dict__ for p in products]}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
