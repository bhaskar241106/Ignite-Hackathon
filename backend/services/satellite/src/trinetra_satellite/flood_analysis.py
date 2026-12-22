from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
from pyproj import Transformer
from rasterio.features import shapes
from rasterio.transform import Affine
from shapely.geometry import MultiPolygon, shape
from shapely.ops import transform as shapely_transform


@dataclass
class FloodPolygonOutput:
    water_class: str
    area_sq_m: float
    area_sq_km: float
    geometry_geojson: dict[str, Any]


@dataclass
class MultiTemporalFloodSummary:
    polygons: list[FloodPolygonOutput]
    newly_inundated_area_sq_km: float
    receded_area_sq_km: float
    persistent_water_area_sq_km: float
    limitations: list[str] = field(default_factory=list)


def vectorize_water_mask(
    mask: np.ndarray,
    transform: Affine,
    src_crs: str,
    target_class_value: int = 1,
    water_class_label: str = "potential_inundation",
) -> FloodPolygonOutput | None:
    """
    Converts a binary/classified water raster mask into a WGS84 MultiPolygon
    and computes accurate metric area in EPSG:32644 (UTM Zone 44N for Andhra Pradesh).
    """
    binary = (mask == target_class_value).astype(np.uint8)
    if not np.any(binary):
        return None

    polys = [
        shape(geom)
        for geom, val in shapes(binary, mask=(binary == 1), transform=transform)
        if val == 1
    ]
    if not polys:
        return None

    merged = MultiPolygon([p for p in polys if p.is_valid and not p.is_empty])
    if merged.is_empty:
        return None

    if src_crs != "EPSG:4326":
        to_wgs = Transformer.from_crs(src_crs, "EPSG:4326", always_xy=True).transform
        merged_wgs = shapely_transform(to_wgs, merged)
    else:
        merged_wgs = merged

    to_metric = Transformer.from_crs("EPSG:4326", "EPSG:32644", always_xy=True).transform
    merged_metric = shapely_transform(to_metric, merged_wgs)
    area_sq_m = round(float(merged_metric.area), 2)
    area_sq_km = round(area_sq_m / 1_000_000.0, 4)

    return FloodPolygonOutput(
        water_class=water_class_label,
        area_sq_m=area_sq_m,
        area_sq_km=area_sq_km,
        geometry_geojson=merged_wgs.__geo_interface__,
    )


def analyze_water_change(
    pre_mask: np.ndarray | None,
    post_mask: np.ndarray,
    transform: Affine,
    src_crs: str,
) -> MultiTemporalFloodSummary:
    """
    Compares pre-event and post-event water masks (1 = water, 0 = dry, 255 = invalid/cloud).
    If pre_mask is absent, reports the single-observation limitation honestly without
    fabricating a change-detection result.
    """
    limitations: list[str] = []
    polygons: list[FloodPolygonOutput] = []

    post_poly = vectorize_water_mask(post_mask, transform, src_crs, 1, "potential_inundation")
    if post_poly:
        polygons.append(post_poly)

    if pre_mask is None:
        limitations.append(
            "Single-observation assessment only: no pre-event baseline available for water-change detection."
        )
        return MultiTemporalFloodSummary(
            polygons=polygons,
            newly_inundated_area_sq_km=0.0,
            receded_area_sq_km=0.0,
            persistent_water_area_sq_km=0.0,
            limitations=limitations,
        )

    valid = (pre_mask != 255) & (post_mask != 255)
    newly = np.where(valid & (pre_mask == 0) & (post_mask == 1), 1, 0).astype(np.uint8)
    receded = np.where(valid & (pre_mask == 1) & (post_mask == 0), 1, 0).astype(np.uint8)
    persistent = np.where(valid & (pre_mask == 1) & (post_mask == 1), 1, 0).astype(np.uint8)

    newly_poly = vectorize_water_mask(newly, transform, src_crs, 1, "newly_inundated")
    receded_poly = vectorize_water_mask(receded, transform, src_crs, 1, "receded_water")
    persistent_poly = vectorize_water_mask(persistent, transform, src_crs, 1, "permanent_water")

    if newly_poly:
        polygons.append(newly_poly)

    return MultiTemporalFloodSummary(
        polygons=polygons,
        newly_inundated_area_sq_km=newly_poly.area_sq_km if newly_poly else 0.0,
        receded_area_sq_km=receded_poly.area_sq_km if receded_poly else 0.0,
        persistent_water_area_sq_km=persistent_poly.area_sq_km if persistent_poly else 0.0,
        limitations=limitations,
    )
