from pathlib import Path
import geopandas as gpd
import numpy as np
import rasterio
from rasterio.transform import from_origin
from shapely.geometry import LineString, Point, Polygon

from trinetra_geospatial.raster_pipeline import (
    inspect_raster,
    summarize_dem_terrain,
    summarize_population_raster,
)
from trinetra_geospatial.vector_pipeline import (
    validate_building_footprints,
    validate_critical_facilities,
    validate_road_network,
)


def test_population_raster_pipeline_with_nodata_and_clipping(tmp_path: Path):
    tif_path = tmp_path / "worldpop_synthetic.tif"
    data = np.array(
        [
            [10.0, 20.0, -9999.0],
            [30.0, 40.0, 50.0],
        ],
        dtype=np.float32,
    )
    transform = from_origin(80.0, 17.0, 0.01, 0.01)
    with rasterio.open(
        tif_path,
        "w",
        driver="GTiff",
        height=2,
        width=3,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=transform,
        nodata=-9999.0,
    ) as dst:
        dst.write(data, 1)

    meta = inspect_raster(tif_path)
    assert meta.crs == "EPSG:4326"
    assert meta.nodata == -9999.0

    full_sum = summarize_population_raster(tif_path, reference_year=2020, source_name="WorldPop")
    assert full_sum.estimated_population == 150.0
    assert full_sum.nodata_pixel_count == 1
    assert full_sum.reference_year == 2020

    # Clip to first column only (10.0 + 30.0 = 40.0)
    clip_poly = Polygon([(80.0, 16.98), (80.009, 16.98), (80.009, 17.0), (80.0, 17.0), (80.0, 16.98)])
    clipped = summarize_population_raster(
        tif_path, reference_year=2020, source_name="WorldPop", clip_geometry=clip_poly
    )
    assert clipped.estimated_population == 40.0


def test_copernicus_dem_elevation_and_slope(tmp_path: Path):
    dem_path = tmp_path / "dem_synthetic.tif"
    elev = np.array(
        [
            [10.0, 10.0, 10.0],
            [40.0, 40.0, 40.0],
            [70.0, 70.0, 70.0],
        ],
        dtype=np.float32,
    )
    with rasterio.open(
        dem_path,
        "w",
        driver="GTiff",
        height=3,
        width=3,
        count=1,
        dtype="float32",
        crs="EPSG:32644",
        transform=from_origin(400000, 1800000, 30.0, 30.0),
        nodata=-9999.0,
    ) as dst:
        dst.write(elev, 1)

    summary = summarize_dem_terrain(dem_path, pixel_size_m=30.0)
    assert summary.min_elevation_m == 10.0
    assert summary.max_elevation_m == 70.0
    assert summary.mean_elevation_m == 40.0
    assert summary.mean_slope_deg == 45.0
    assert summary.elevation_unit == "metres"


def test_vector_pipelines_building_roads_facilities():
    b_poly = Polygon([(80.6, 16.5), (80.6002, 16.5), (80.6002, 16.5002), (80.6, 16.5002), (80.6, 16.5)])
    bad_poly = Polygon([(80.0, 16.0), (80.2, 16.2), (80.2, 16.0), (80.0, 16.2), (80.0, 16.0)])
    b_gdf = gpd.GeoDataFrame(
        [{"id": "b1"}, {"id": "b1"}, {"id": "b2"}],
        geometry=[b_poly, b_poly, bad_poly],
        crs="EPSG:4326",
    )
    b_recs, b_sum = validate_building_footprints(b_gdf)
    assert b_sum.valid_records == 1
    assert b_sum.duplicate_records == 1
    assert b_sum.invalid_geometries == 1
    assert b_recs[0]["area_sq_m"] > 0

    r_gdf = gpd.GeoDataFrame(
        [{"osm_id": "r1", "highway": "primary", "name": "NH-16"}],
        geometry=[LineString([(80.6, 16.5), (80.61, 16.5)])],
        crs="EPSG:4326",
    )
    r_recs, r_sum = validate_road_network(r_gdf)
    assert r_sum.valid_records == 1
    assert r_recs[0]["length_m"] > 500

    f_gdf = gpd.GeoDataFrame(
        [{"osm_id": "f1", "facility_category": "healthcare", "facility_type": "hospital", "name": "GGH"}],
        geometry=[Point(80.648, 16.506)],
        crs="EPSG:4326",
    )
    f_recs, f_sum = validate_critical_facilities(f_gdf)
    assert f_sum.valid_records == 1
    assert f_recs[0]["is_verified_shelter"] is False
