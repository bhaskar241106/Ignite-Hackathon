from pathlib import Path
import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin

from trinetra_satellite.discovery import SatelliteSearchQuery, build_cdse_odata_filter
from trinetra_satellite.flood_analysis import analyze_water_change
from trinetra_satellite.sentinel1 import Sentinel1FloodConfig, detect_sar_flood_candidates
from trinetra_satellite.sentinel2 import compute_ndwi_and_mndwi


def _write_tif(path: Path, arr: np.ndarray, crs: str = "EPSG:32644", nodata: float | None = -9999.0):
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=arr.shape[0],
        width=arr.shape[1],
        count=1,
        dtype=str(arr.dtype),
        crs=crs,
        transform=from_origin(400000, 1800000, 10.0, 10.0),
        nodata=nodata,
    ) as dst:
        dst.write(arr, 1)


def test_cdse_odata_filter_construction():
    q = SatelliteSearchQuery(
        mission="Sentinel-1",
        bbox=(80.4, 16.3, 80.8, 16.7),
        start_iso="2026-10-01T00:00:00Z",
        end_iso="2026-10-10T23:59:59Z",
    )
    f = build_cdse_odata_filter(q)
    assert "SENTINEL-1" in f
    assert "GRD" in f

    with pytest.raises(ValueError):
        build_cdse_odata_filter(
            SatelliteSearchQuery("Sentinel-2", (81.0, 16.0, 80.0, 17.0), "2026-10-01", "2026-10-02")
        )


def test_sentinel1_sar_flood_detection_and_exclusions(tmp_path: Path):
    pre = np.full((6, 6), -10.0, dtype=np.float32)
    post = np.full((6, 6), -10.0, dtype=np.float32)
    # Flooded zone (VV drop from -10 dB to -20 dB)
    post[1:4, 1:4] = -20.0
    post[0, 0] = -9999.0  # nodata

    pre_p = tmp_path / "s1_pre.tif"
    post_p = tmp_path / "s1_post.tif"
    _write_tif(pre_p, pre)
    _write_tif(post_p, post)

    perm_mask = np.zeros((6, 6), dtype=bool)
    perm_mask[1, 1] = True
    slope = np.zeros((6, 6), dtype=np.float32)
    slope[3, 3] = 20.0  # steep slope -> uncertain

    mask, report = detect_sar_flood_candidates(
        post_p,
        pre_p,
        permanent_water_mask=perm_mask,
        slope_deg=slope,
        config=Sentinel1FloodConfig(speckle_window_size=1),
    )
    assert report.potential_inundation_pixels == 7
    assert report.permanent_water_pixels == 1
    assert report.uncertain_water_pixels == 1
    assert report.invalid_nodata_pixels == 1
    assert mask[1, 1] == 2
    assert mask[3, 3] == 3


def test_sentinel2_ndwi_mndwi_cloud_masking_and_div_zero(tmp_path: Path):
    green = np.array([[3000, 1000, 0], [3000, 3000, 1000]], dtype=np.float32)
    nir = np.array([[500, 3000, 0], [500, 500, 3000]], dtype=np.float32)
    swir = np.array([[400, 3500, 0], [400, 400, 3500]], dtype=np.float32)
    scl = np.array([[6, 4, 4], [9, 6, 4]], dtype=np.uint8)  # [1,0] is high cloud (9)

    gp, np_, sp, sclp = tmp_path / "b03.tif", tmp_path / "b08.tif", tmp_path / "b11.tif", tmp_path / "scl.tif"
    _write_tif(gp, green, nodata=None)
    _write_tif(np_, nir, nodata=None)
    _write_tif(sp, swir, nodata=None)
    _write_tif(sclp, scl, nodata=None)

    ndwi, mndwi, wmask, rep = compute_ndwi_and_mndwi(gp, np_, sp, sclp)
    assert wmask[0, 0] == 1  # water
    assert wmask[0, 1] == 0  # dry
    assert wmask[1, 0] == 255  # cloud masked (never dry land)
    assert np.isnan(ndwi[0, 2])  # division by zero protected
    assert rep.cloud_masked_pixels == 1


def test_multi_temporal_flood_change_and_single_obs_limitation():
    pre = np.array([[0, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], dtype=np.uint8)
    post = np.array([[0, 0, 0, 0], [0, 1, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0]], dtype=np.uint8)
    tfm = from_origin(400000, 1800000, 100.0, 100.0)

    single = analyze_water_change(None, post, tfm, "EPSG:32644")
    assert len(single.limitations) >= 1
    assert single.newly_inundated_area_sq_km == 0.0

    change = analyze_water_change(pre, post, tfm, "EPSG:32644")
    assert change.newly_inundated_area_sq_km > 0
    assert change.persistent_water_area_sq_km > 0
