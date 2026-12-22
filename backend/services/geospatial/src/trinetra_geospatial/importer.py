from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import geopandas as gpd
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.base import BaseGeometry

AdminLevel = Literal["state", "district", "mandal", "village"]

STORAGE_CRS = "EPSG:4326"
ANDHRA_PRADESH_METRIC_CRS = "EPSG:32644"


@dataclass
class FileInspectionResult:
    path: str
    driver_or_suffix: str
    feature_count: int
    crs: str | None
    columns: list[str]
    geometry_types: list[str]


@dataclass
class PreparedBoundaryRecord:
    level: AdminLevel
    name: str
    lgd_code: str | None
    parent_key: str | None
    geometry_geojson: dict[str, Any]
    centroid_geojson: dict[str, Any]
    area_sq_km: float
    source_name: str | None


@dataclass
class ImportSummary:
    level: AdminLevel
    total_features: int = 0
    valid_records: int = 0
    invalid_geometries: int = 0
    empty_geometries: int = 0
    missing_names: int = 0
    missing_lgd_codes: int = 0
    duplicate_records: int = 0
    missing_parents: int = 0
    errors: list[str] = field(default_factory=list)


def inspect_gis_file(file_path: str | Path) -> FileInspectionResult:
    """Inspect a GeoJSON, Shapefile, or GeoPackage without modifying the database."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"GIS file not found: {path}")

    gdf = gpd.read_file(path)
    geom_types = sorted({str(g) for g in gdf.geometry.geom_type.dropna().unique()})
    return FileInspectionResult(
        path=str(path),
        driver_or_suffix=path.suffix.lower(),
        feature_count=len(gdf),
        crs=str(gdf.crs) if gdf.crs else None,
        columns=[c for c in gdf.columns if c != "geometry"],
        geometry_types=geom_types,
    )


def _to_multipolygon(geom: BaseGeometry) -> MultiPolygon | None:
    if isinstance(geom, Polygon):
        return MultiPolygon([geom])
    if isinstance(geom, MultiPolygon):
        return geom
    return None


def validate_and_prepare_boundaries(
    gdf: gpd.GeoDataFrame,
    level: AdminLevel,
    name_col: str,
    lgd_col: str | None = None,
    parent_col: str | None = None,
    known_parents: set[str] | None = None,
    source_name: str | None = None,
) -> tuple[list[PreparedBoundaryRecord], ImportSummary]:
    """
    Validate CRS, attributes, geometry integrity, duplicates, and parent-child links.
    Transforms geometries to EPSG:4326 for storage and computes area_sq_km in EPSG:32644.
    """
    summary = ImportSummary(level=level, total_features=len(gdf))
    if gdf.crs is None:
        raise ValueError("Input GeoDataFrame has no CRS defined; cannot safely transform to EPSG:4326.")
    if name_col not in gdf.columns:
        raise ValueError(f"Required name column '{name_col}' not found in dataset.")

    gdf_wgs84 = gdf.to_crs(STORAGE_CRS) if str(gdf.crs) != STORAGE_CRS else gdf.copy()
    gdf_metric = gdf_wgs84.to_crs(ANDHRA_PRADESH_METRIC_CRS)

    seen_keys: set[tuple[str, str | None]] = set()
    seen_lgd: set[str] = set()
    prepared: list[PreparedBoundaryRecord] = []

    for idx, row in gdf_wgs84.iterrows():
        raw_name = row.get(name_col)
        name = str(raw_name).strip() if raw_name is not None and str(raw_name).strip() != "nan" else ""
        if not name:
            summary.missing_names += 1
            summary.errors.append(f"Row {idx}: missing administrative name")
            continue

        lgd_code: str | None = None
        if lgd_col and lgd_col in gdf_wgs84.columns:
            raw_lgd = row.get(lgd_col)
            val = str(raw_lgd).strip() if raw_lgd is not None else ""
            if val and val.lower() != "nan" and val.lower() != "none":
                lgd_code = val
            else:
                summary.missing_lgd_codes += 1
        elif lgd_col:
            summary.missing_lgd_codes += 1

        parent_key: str | None = None
        if parent_col and parent_col in gdf_wgs84.columns:
            raw_parent = row.get(parent_col)
            pval = str(raw_parent).strip() if raw_parent is not None else ""
            if pval and pval.lower() != "nan" and pval.lower() != "none":
                parent_key = pval

        if known_parents is not None and level != "state":
            if not parent_key or parent_key not in known_parents:
                summary.missing_parents += 1
                summary.errors.append(f"Row {idx} ({name}): unknown or missing parent '{parent_key}'")
                continue

        dedup_key = (name.lower(), parent_key.lower() if parent_key else None)
        if dedup_key in seen_keys or (lgd_code and lgd_code in seen_lgd):
            summary.duplicate_records += 1
            summary.errors.append(f"Row {idx} ({name}): duplicate administrative record")
            continue

        geom = row.geometry
        if geom is None or geom.is_empty:
            summary.empty_geometries += 1
            summary.errors.append(f"Row {idx} ({name}): empty geometry")
            continue
        if not geom.is_valid:
            summary.invalid_geometries += 1
            summary.errors.append(f"Row {idx} ({name}): invalid geometry")
            continue

        mp = _to_multipolygon(geom)
        if mp is None:
            summary.invalid_geometries += 1
            summary.errors.append(f"Row {idx} ({name}): expected Polygon/MultiPolygon, got {geom.geom_type}")
            continue

        metric_geom = gdf_metric.loc[idx, "geometry"]
        area_sq_km = round(float(metric_geom.area) / 1_000_000.0, 4)
        centroid = mp.centroid

        seen_keys.add(dedup_key)
        if lgd_code:
            seen_lgd.add(lgd_code)

        prepared.append(
            PreparedBoundaryRecord(
                level=level,
                name=name,
                lgd_code=lgd_code,
                parent_key=parent_key,
                geometry_geojson=mp.__geo_interface__,
                centroid_geojson=centroid.__geo_interface__,
                area_sq_km=area_sq_km,
                source_name=source_name,
            )
        )
        summary.valid_records += 1

    return prepared, summary


def import_to_supabase(
    supabase_client: Any,
    records: list[PreparedBoundaryRecord],
    parent_id_map: dict[str, str] | None = None,
    source_dataset_id: str | None = None,
) -> dict[str, int]:
    """
    Safely upsert validated boundary records into Supabase/PostGIS without
    blindly deleting existing records.
    """
    table_map = {
        "state": "states",
        "district": "districts",
        "mandal": "mandals",
        "village": "villages",
    }
    parent_fk_map = {
        "district": "state_id",
        "mandal": "district_id",
        "village": "mandal_id",
    }

    upserted = 0
    for rec in records:
        table = table_map[rec.level]
        payload: dict[str, Any] = {
            "name": rec.name,
            "lgd_code": rec.lgd_code,
            "boundary_geom": rec.geometry_geojson,
            "centroid": rec.centroid_geojson,
            "area_sq_km": rec.area_sq_km,
            "source_name": rec.source_name,
            "source_dataset_id": source_dataset_id,
        }
        if rec.level != "state":
            fk_col = parent_fk_map[rec.level]
            if not parent_id_map or not rec.parent_key or rec.parent_key not in parent_id_map:
                raise ValueError(f"Missing parent UUID mapping for {rec.level} '{rec.name}'")
            payload[fk_col] = parent_id_map[rec.parent_key]

        conflict_col = "lgd_code" if rec.lgd_code else "name"
        res = supabase_client.table(table).upsert(payload, on_conflict=conflict_col).execute()
        if getattr(res, "error", None):
            raise RuntimeError(f"Supabase upsert failed for {rec.name}: {res.error}")
        upserted += 1

    return {"upserted": upserted}
