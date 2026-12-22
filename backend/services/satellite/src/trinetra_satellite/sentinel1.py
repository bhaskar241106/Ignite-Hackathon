from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import rasterio


@dataclass
class Sentinel1FloodConfig:
    vv_db_threshold: float = -16.0
    backscatter_drop_db: float = 3.0
    max_terrain_slope_deg: float = 10.0
    speckle_window_size: int = 3
    min_connected_pixels: int = 4


@dataclass
class Sentinel1ProcessingReport:
    method: str
    snap_calibration_available: bool
    config: Sentinel1FloodConfig
    potential_inundation_pixels: int
    permanent_water_pixels: int
    uncertain_water_pixels: int
    invalid_nodata_pixels: int
    limitations: list[str] = field(default_factory=list)


def _uniform_mean_filter(arr: np.ndarray, size: int) -> np.ndarray:
    """Simple boxcar speckle reduction preserving NaN/invalid masks."""
    if size <= 1:
        return arr
    pad = size // 2
    padded = np.pad(arr, pad_width=pad, mode="edge")
    out = np.empty_like(arr, dtype=np.float64)
    for r in range(arr.shape[0]):
        for c in range(arr.shape[1]):
            window = padded[r : r + size, c : c + size]
            valid = window[~np.isnan(window)]
            out[r, c] = float(np.mean(valid)) if valid.size > 0 else np.nan
    return out


def _linear_to_db(arr: np.ndarray) -> np.ndarray:
    with np.errstate(divide="ignore", invalid="ignore"):
        safe = np.where(arr > 0, arr, np.nan)
        return 10.0 * np.log10(safe)


def detect_sar_flood_candidates(
    post_sar_path: str | Path,
    pre_sar_path: str | Path | None = None,
    permanent_water_mask: np.ndarray | None = None,
    slope_deg: np.ndarray | None = None,
    input_is_db: bool = True,
    config: Sentinel1FloodConfig | None = None,
) -> tuple[np.ndarray, Sentinel1ProcessingReport]:
    """
    Sentinel-1 SAR candidate flood detection adapter.
    Class codes in returned uint8 mask:
      0 = dry / non-water
      1 = potential_inundation
      2 = permanent_water
      3 = uncertain_water (e.g., steep slope / radar shadow or single-date ambiguity)
      255 = invalid / nodata

    Note: Full radiometric calibration & orbit correction for raw GRD SAFE archives
    requires ESA SNAP (gpt/snappy). This Rasterio/NumPy processor operates on
    calibrated backscatter GeoTIFFs and documents that boundary explicitly.
    """
    cfg = config or Sentinel1FloodConfig()

    with rasterio.open(post_sar_path) as post_src:
        if post_src.crs is None:
            raise ValueError("Post-event SAR raster has no CRS defined.")
        post_raw = post_src.read(1).astype(np.float64)
        nodata = post_src.nodata
        invalid = np.isnan(post_raw) if nodata is None else (post_raw == nodata) | np.isnan(post_raw)

        post_db = np.where(invalid, np.nan, post_raw if input_is_db else _linear_to_db(post_raw))
        post_smooth = _uniform_mean_filter(post_db, cfg.speckle_window_size)

        pre_smooth: np.ndarray | None = None
        if pre_sar_path is not None:
            with rasterio.open(pre_sar_path) as pre_src:
                if pre_src.shape != post_src.shape or pre_src.crs != post_src.crs:
                    raise ValueError("Pre-event and post-event SAR rasters must match CRS and dimensions.")
                pre_raw = pre_src.read(1).astype(np.float64)
                pre_nodata = pre_src.nodata
                pre_inv = (
                    np.isnan(pre_raw)
                    if pre_nodata is None
                    else (pre_raw == pre_nodata) | np.isnan(pre_raw)
                )
                invalid = invalid | pre_inv
                pre_db = np.where(invalid, np.nan, pre_raw if input_is_db else _linear_to_db(pre_raw))
                pre_smooth = _uniform_mean_filter(pre_db, cfg.speckle_window_size)

    dark_post = (~invalid) & (post_smooth <= cfg.vv_db_threshold)
    if pre_smooth is not None:
        drop_db = pre_smooth - post_smooth
        candidate_water = dark_post & (drop_db >= cfg.backscatter_drop_db)
        uncertain_single = dark_post & (drop_db < cfg.backscatter_drop_db)
    else:
        candidate_water = dark_post
        uncertain_single = np.zeros_like(dark_post, dtype=bool)

    perm_water = (
        (permanent_water_mask.astype(bool) & (~invalid))
        if permanent_water_mask is not None
        else np.zeros_like(dark_post, dtype=bool)
    )
    steep_slope = (
        (slope_deg > cfg.max_terrain_slope_deg) & (~invalid)
        if slope_deg is not None
        else np.zeros_like(dark_post, dtype=bool)
    )

    out = np.zeros(post_smooth.shape, dtype=np.uint8)
    out[candidate_water & (~perm_water) & (~steep_slope)] = 1
    out[perm_water] = 2
    out[(candidate_water & steep_slope) | (uncertain_single & (~perm_water))] = 3
    out[invalid] = 255

    limitations = [
        "Dark SAR pixels can also arise from urban radar shadow, smooth tarmac, or calm wind.",
        "Flooded vegetation may exhibit double-bounce brightening rather than specular darkening.",
        "Raw Sentinel-1 SAFE radiometric/orbit calibration requires ESA SNAP (gpt/snappy); this pipeline expects calibrated backscatter.",
    ]
    if pre_smooth is None:
        limitations.append("Single-date SAR input only: pre-event backscatter baseline unavailable.")

    report = Sentinel1ProcessingReport(
        method="calibrated_sar_backscatter_threshold_and_change" if pre_smooth is not None else "single_date_sar_threshold",
        snap_calibration_available=False,
        config=cfg,
        potential_inundation_pixels=int(np.sum(out == 1)),
        permanent_water_pixels=int(np.sum(out == 2)),
        uncertain_water_pixels=int(np.sum(out == 3)),
        invalid_nodata_pixels=int(np.sum(out == 255)),
        limitations=limitations,
    )
    return out, report
