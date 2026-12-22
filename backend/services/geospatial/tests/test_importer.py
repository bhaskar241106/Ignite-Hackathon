from pathlib import Path
import geopandas as gpd
import pytest
from shapely.geometry import Polygon

from trinetra_geospatial.importer import (
    inspect_gis_file,
    validate_and_prepare_boundaries,
)


def test_inspect_geojson_and_gpkg(tmp_path: Path):
    poly = Polygon([(80.6, 16.5), (80.7, 16.5), (80.7, 16.6), (80.6, 16.6), (80.6, 16.5)])
    gdf = gpd.GeoDataFrame(
        [{"name": "Synthetic District", "lgd_code": "999", "state": "Andhra Pradesh"}],
        geometry=[poly],
        crs="EPSG:4326",
    )
    geojson_path = tmp_path / "synthetic.geojson"
    gpkg_path = tmp_path / "synthetic.gpkg"
    gdf.to_file(geojson_path, driver="GeoJSON")
    gdf.to_file(gpkg_path, driver="GPKG")

    info_json = inspect_gis_file(geojson_path)
    assert info_json.feature_count == 1
    assert info_json.crs == "EPSG:4326"
    assert "Polygon" in info_json.geometry_types

    info_gpkg = inspect_gis_file(gpkg_path)
    assert info_gpkg.feature_count == 1
    assert info_gpkg.driver_or_suffix == ".gpkg"


def test_crs_transform_validation_duplicates_and_parents():
    valid_poly = Polygon([(80.6, 16.5), (80.7, 16.5), (80.7, 16.6), (80.6, 16.6), (80.6, 16.5)])
    # Self-intersecting bowtie polygon (invalid geometry)
    invalid_poly = Polygon([(80.0, 16.0), (80.2, 16.2), (80.2, 16.0), (80.0, 16.2), (80.0, 16.0)])
    empty_poly = Polygon()

    gdf = gpd.GeoDataFrame(
        [
            {"name": "Unit A", "lgd": "101", "parent": "Andhra Pradesh"},
            {"name": "Unit A", "lgd": "101", "parent": "Andhra Pradesh"},  # duplicate
            {"name": "Unit Invalid", "lgd": "102", "parent": "Andhra Pradesh"},
            {"name": "Unit Empty", "lgd": "103", "parent": "Andhra Pradesh"},
            {"name": "", "lgd": "104", "parent": "Andhra Pradesh"},  # missing name
            {"name": "Orphan Unit", "lgd": "105", "parent": "Unknown State"},  # missing parent
        ],
        geometry=[valid_poly, valid_poly, invalid_poly, empty_poly, valid_poly, valid_poly],
        crs="EPSG:4326",
    ).to_crs("EPSG:32644")  # Start in UTM 44N to verify CRS transformation back to 4326

    records, summary = validate_and_prepare_boundaries(
        gdf,
        level="district",
        name_col="name",
        lgd_col="lgd",
        parent_col="parent",
        known_parents={"Andhra Pradesh"},
        source_name="Synthetic Test Fixture",
    )

    assert summary.total_features == 6
    assert summary.valid_records == 1
    assert summary.duplicate_records == 1
    assert summary.invalid_geometries == 1
    assert summary.empty_geometries == 1
    assert summary.missing_names == 1
    assert summary.missing_parents == 1
    assert records[0].geometry_geojson["type"] == "MultiPolygon"
    assert records[0].area_sq_km > 100.0


def test_missing_crs_is_rejected():
    poly = Polygon([(80.6, 16.5), (80.7, 16.5), (80.7, 16.6), (80.6, 16.6), (80.6, 16.5)])
    gdf = gpd.GeoDataFrame([{"name": "No CRS"}], geometry=[poly])
    with pytest.raises(ValueError, match="no CRS defined"):
        validate_and_prepare_boundaries(gdf, level="state", name_col="name")
