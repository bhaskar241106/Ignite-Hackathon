from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

import geopandas as gpd
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon

ExposureLayerType = Literal["building_footprints", "road_network", "critical_facilities", "water_features"]

STORAGE_CRS = "EPSG:4326"
METRIC_CRS = "EPSG:32644"


@dataclass
class VectorValidationSummary:
    layer: ExposureLayerType
    total_features: int = 0
    valid_records: int = 0
    invalid_geometries: int = 0
    empty_geometries: int = 0
    duplicate_records: int = 0
    missing_ids: int = 0
    rejected_reasons: list[str] = field(default_factory=list)


def validate_building_footprints(
    gdf: gpd.GeoDataFrame,
    id_col: str = "id",
) -> tuple[list[dict[str, Any]], VectorValidationSummary]:
    summary = VectorValidationSummary(layer="building_footprints", total_features=len(gdf))
    if gdf.crs is None:
        raise ValueError("Building footprints GeoDataFrame has no CRS.")

    gdf_wgs = gdf.to_crs(STORAGE_CRS) if str(gdf.crs) != STORAGE_CRS else gdf.copy()
    gdf_metric = gdf_wgs.to_crs(METRIC_CRS)

    seen_ids: set[str] = set()
    records: list[dict[str, Any]] = []

    for idx, row in gdf_wgs.iterrows():
        fid = str(row.get(id_col, "")).strip()
        if not fid or fid.lower() == "nan":
            summary.missing_ids += 1
            summary.rejected_reasons.append(f"Row {idx}: missing feature id")
            continue
        if fid in seen_ids:
            summary.duplicate_records += 1
            summary.rejected_reasons.append(f"Row {idx} ({fid}): duplicate feature id")
            continue

        geom = row.geometry
        if geom is None or geom.is_empty:
            summary.empty_geometries += 1
            summary.rejected_reasons.append(f"Row {idx} ({fid}): empty geometry")
            continue
        if not geom.is_valid:
            summary.invalid_geometries += 1
            summary.rejected_reasons.append(f"Row {idx} ({fid}): invalid geometry")
            continue

        mp = MultiPolygon([geom]) if isinstance(geom, Polygon) else geom
        if not isinstance(mp, MultiPolygon):
            summary.invalid_geometries += 1
            summary.rejected_reasons.append(f"Row {idx} ({fid}): expected Polygon/MultiPolygon")
            continue

        area_sq_m = round(float(gdf_metric.loc[idx, "geometry"].area), 2)
        seen_ids.add(fid)
        records.append({
            "source_feature_id": fid,
            "geom": mp.__geo_interface__,
            "area_sq_m": area_sq_m,
        })
        summary.valid_records += 1

    return records, summary


def validate_road_network(
    gdf: gpd.GeoDataFrame,
    id_col: str = "osm_id",
    highway_col: str = "highway",
    name_col: str = "name",
) -> tuple[list[dict[str, Any]], VectorValidationSummary]:
    summary = VectorValidationSummary(layer="road_network", total_features=len(gdf))
    if gdf.crs is None:
        raise ValueError("Road network GeoDataFrame has no CRS.")

    gdf_wgs = gdf.to_crs(STORAGE_CRS) if str(gdf.crs) != STORAGE_CRS else gdf.copy()
    gdf_metric = gdf_wgs.to_crs(METRIC_CRS)

    seen_ids: set[str] = set()
    records: list[dict[str, Any]] = []

    for idx, row in gdf_wgs.iterrows():
        fid = str(row.get(id_col, "")).strip()
        if not fid or fid.lower() == "nan":
            summary.missing_ids += 1
            continue
        if fid in seen_ids:
            summary.duplicate_records += 1
            continue

        geom = row.geometry
        if geom is None or geom.is_empty or not geom.is_valid:
            summary.invalid_geometries += 1
            continue

        ml = MultiLineString([geom]) if isinstance(geom, LineString) else geom
        if not isinstance(ml, MultiLineString):
            summary.invalid_geometries += 1
            continue

        length_m = round(float(gdf_metric.loc[idx, "geometry"].length), 2)
        seen_ids.add(fid)
        records.append({
            "source_feature_id": fid,
            "highway_class": str(row.get(highway_col, "unclassified")),
            "name": str(row.get(name_col)) if row.get(name_col) is not None else None,
            "geom": ml.__geo_interface__,
            "length_m": length_m,
        })
        summary.valid_records += 1

    return records, summary


def validate_critical_facilities(
    gdf: gpd.GeoDataFrame,
    id_col: str = "osm_id",
) -> tuple[list[dict[str, Any]], VectorValidationSummary]:
    summary = VectorValidationSummary(layer="critical_facilities", total_features=len(gdf))
    if gdf.crs is None:
        raise ValueError("Facilities GeoDataFrame has no CRS.")

    gdf_wgs = gdf.to_crs(STORAGE_CRS) if str(gdf.crs) != STORAGE_CRS else gdf.copy()
    seen_ids: set[str] = set()
    records: list[dict[str, Any]] = []

    for idx, row in gdf_wgs.iterrows():
        fid = str(row.get(id_col, "")).strip()
        if not fid or fid in seen_ids:
            summary.duplicate_records += 1
            continue
        geom = row.geometry
        if geom is None or geom.is_empty or not geom.is_valid:
            summary.invalid_geometries += 1
            continue
        pt = geom if isinstance(geom, Point) else geom.centroid
        seen_ids.add(fid)
        records.append({
            "source_feature_id": fid,
            "facility_category": str(row.get("facility_category", "public_infrastructure")),
            "facility_type": str(row.get("facility_type", "unknown")),
            "name": str(row.get("name")) if row.get("name") is not None else None,
            "is_verified_shelter": False,  # Never auto-classify OSM as official shelter
            "location": pt.__geo_interface__,
        })
        summary.valid_records += 1

    return records, summary
