from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Literal

import httpx

Mission = Literal["Sentinel-1", "Sentinel-2"]
CDSE_ODATA_URL = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products"


@dataclass
class SatelliteSearchQuery:
    mission: Mission
    bbox: tuple[float, float, float, float]  # minLon, minLat, maxLon, maxLat
    start_iso: str
    end_iso: str
    max_cloud_cover: float | None = 30.0
    limit: int = 10


@dataclass
class DiscoveredSatelliteProduct:
    mission: Mission
    product_identifier: str
    product_type: str
    acquisition_time: str
    publication_time: str | None
    cloud_cover_pct: float | None
    orbit_direction: str | None
    relative_orbit: int | None
    polarization: str | None
    footprint_geojson: dict[str, Any] | None
    source_url: str
    status: Literal["discovered", "metadata_retrieved"] = "discovered"


def build_cdse_odata_filter(query: SatelliteSearchQuery) -> str:
    min_lon, min_lat, max_lon, max_lat = query.bbox
    if min_lon >= max_lon or min_lat >= max_lat:
        raise ValueError("Invalid bounding box: min must be less than max.")

    collection = "SENTINEL-1" if query.mission == "Sentinel-1" else "SENTINEL-2"
    product_type = "GRD" if query.mission == "Sentinel-1" else "S2MSI2A"

    wkt_poly = (
        f"POLYGON(({min_lon} {min_lat},{max_lon} {min_lat},"
        f"{max_lon} {max_lat},{min_lon} {max_lat},{min_lon} {min_lat}))"
    )
    parts = [
        f"Collection/Name eq '{collection}'",
        f"ContentDate/Start ge {query.start_iso}",
        f"ContentDate/Start le {query.end_iso}",
        f"OData.CSC.Intersects(area=geography'SRID=4326;{wkt_poly}')",
        f"Attributes/OData.CSC.StringAttribute/any(att:att/Name eq 'productType' and att/Value eq '{product_type}')",
    ]
    if query.mission == "Sentinel-2" and query.max_cloud_cover is not None:
        parts.append(
            f"Attributes/OData.CSC.DoubleAttribute/any(att:att/Name eq 'cloudCover' and att/Value le {query.max_cloud_cover})"
        )
    return " and ".join(parts)


async def search_cdse_products(
    query: SatelliteSearchQuery,
    timeout_s: float = 15.0,
) -> list[DiscoveredSatelliteProduct]:
    """
    Queries Copernicus Data Space Ecosystem OData v1 public catalogue.
    Downloads require CDSE_CLIENT_ID / CDSE_CLIENT_SECRET environment variables.
    """
    odata_filter = build_cdse_odata_filter(query)
    params = {
        "$filter": odata_filter,
        "$top": str(min(max(query.limit, 1), 50)),
        "$orderby": "ContentDate/Start desc",
        "$expand": "Attributes",
    }

    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.get(CDSE_ODATA_URL, params=params)
        resp.raise_for_status()
        payload = resp.json()

    results: list[DiscoveredSatelliteProduct] = []
    for item in payload.get("value", []):
        attrs = {a.get("Name"): a.get("Value") for a in item.get("Attributes", [])}
        results.append(
            DiscoveredSatelliteProduct(
                mission=query.mission,
                product_identifier=item["Name"],
                product_type=str(attrs.get("productType") or ("GRD" if query.mission == "Sentinel-1" else "S2MSI2A")),
                acquisition_time=item["ContentDate"]["Start"],
                publication_time=item.get("PublicationDate"),
                cloud_cover_pct=float(attrs["cloudCover"]) if "cloudCover" in attrs and attrs["cloudCover"] is not None else None,
                orbit_direction=str(attrs["orbitDirection"]) if "orbitDirection" in attrs else None,
                relative_orbit=int(attrs["relativeOrbitNumber"]) if "relativeOrbitNumber" in attrs else None,
                polarization=str(attrs["polarisationChannels"]) if "polarisationChannels" in attrs else None,
                footprint_geojson=item.get("GeoFootprint"),
                source_url=f"https://catalogue.dataspace.copernicus.eu/odata/v1/Products({item['Id']})/$value",
                status="metadata_retrieved",
            )
        )
    return results


def has_cdse_download_credentials() -> bool:
    return bool(os.environ.get("CDSE_CLIENT_ID") and os.environ.get("CDSE_CLIENT_SECRET"))
