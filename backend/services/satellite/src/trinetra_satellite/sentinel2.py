from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import rasterio


@dataclass
class Sentinel2WaterReport:
    ndwi_threshold: float
    mndwi_threshold: float
    cloud_cover_fraction: float
    ndwi_water_pixels: int
    mndwi_water_pixels: int
    cloud_masked_pixels: int
    invalid_nodata_pixels: int
    limitations: list[str] = field(default_factory=list)


def compute_ndwi_and_mndwi(
    green_band_path: str | Path,
    nir_band_path: str | Path,
    swir_band_path: str | Path | None = None,
    scl_band_path: str | Path | None = None,
    reflectance_scale: float = 10000.0,
    ndwi_threshold: float = 0.0,
    mndwi_threshold: float = 0.0,
) -> tuple[np.ndarray, np.ndarray | None, np.ndarray, Sentinel2WaterReport]:
    """
    Computes NDWI = (Green - NIR) / (Green + NIR) and MNDWI = (Green - SWIR) / (Green + SWIR)
    with CRS/dimension validation, division-by-zero protection, and SCL cloud/shadow masking.
    Cloudy/invalid pixels are propagated as NaN / 255 (never classified as dry land).
    """
    with rasterio.open(green_band_path) as g_src, rasterio.open(nir_band_path) as n_src:
        if g_src.crs is None or n_src.crs is None or g_src.crs != n_src.crs:
            raise ValueError("Sentinel-2 Green (B03) and NIR (B08) must have matching valid CRS.")
        if g_src.shape != n_src.shape:
            raise ValueError("Sentinel-2 Green (B03) and NIR (B08) dimensions do not match.")

        g_raw = g_src.read(1).astype(np.float64)
        n_raw = n_src.read(1).astype(np.float64)
        invalid = np.isnan(g_raw) | np.isnan(n_raw)
        if g_src.nodata is not None:
            invalid |= g_raw == g_src.nodata
        if n_src.nodata is not None:
            invalid |= n_raw == n_src.nodata

        cloud_mask = np.zeros(g_raw.shape, dtype=bool)
        if scl_band_path is not None:
            with rasterio.open(scl_band_path) as scl_src:
                if scl_src.shape != g_src.shape or scl_src.crs != g_src.crs:
                    raise ValueError("SCL cloud mask must match B03 CRS and dimensions.")
                scl = scl_src.read(1)
                # ESA SCL classes: 0=no_data, 1=saturated/defective, 3=cloud_shadows, 8=cloud_med, 9=cloud_high, 10=thin_cirrus
                cloud_mask = np.isin(scl, [3, 8, 9, 10])
                invalid |= np.isin(scl, [0, 1])

        masked_invalid = invalid | cloud_mask
        green = np.where(masked_invalid, np.nan, g_raw / reflectance_scale)
        nir = np.where(masked_invalid, np.nan, n_raw / reflectance_scale)

        denom_ndwi = green + nir
        with np.errstate(divide="ignore", invalid="ignore"):
            ndwi = np.where((~masked_invalid) & (denom_ndwi != 0), (green - nir) / denom_ndwi, np.nan)

        mndwi: np.ndarray | None = None
        if swir_band_path is not None:
            with rasterio.open(swir_band_path) as s_src:
                if s_src.crs != g_src.crs or s_src.shape != g_src.shape:
                    raise ValueError("Sentinel-2 SWIR (B11) must match B03 CRS and dimensions.")
                s_raw = s_src.read(1).astype(np.float64)
                if s_src.nodata is not None:
                    masked_invalid |= s_raw == s_src.nodata
                swir = np.where(masked_invalid, np.nan, s_raw / reflectance_scale)
                denom_mndwi = green + swir
                with np.errstate(divide="ignore", invalid="ignore"):
                    mndwi = np.where(
                        (~masked_invalid) & (denom_mndwi != 0),
                        (green - swir) / denom_mndwi,
                        np.nan,
                    )

    # Classification mask: 1 = candidate water, 0 = non-water, 255 = cloud/invalid
    water_mask = np.zeros(ndwi.shape, dtype=np.uint8)
    if mndwi is not None:
        water_mask[mndwi >= mndwi_threshold] = 1
    else:
        water_mask[ndwi >= ndwi_threshold] = 1
    water_mask[masked_invalid] = 255

    total_pixels = int(ndwi.size)
    cloud_pixels = int(np.sum(cloud_mask))
    cloud_fraction = round(cloud_pixels / total_pixels, 4) if total_pixels > 0 else 0.0

    limitations = []
    if cloud_fraction > 0.2:
        limitations.append(
            f"High cloud/shadow fraction ({cloud_fraction * 100:.1f}%): optical imagery should not be used alone for flood assessment."
        )
    if mndwi is None:
        limitations.append("SWIR (B11) not supplied; computed NDWI only.")

    report = Sentinel2WaterReport(
        ndwi_threshold=ndwi_threshold,
        mndwi_threshold=mndwi_threshold,
        cloud_cover_fraction=cloud_fraction,
        ndwi_water_pixels=int(np.sum((~np.isnan(ndwi)) & (ndwi >= ndwi_threshold))),
        mndwi_water_pixels=int(np.sum((~np.isnan(mndwi)) & (mndwi >= mndwi_threshold)))
        if mndwi is not None
        else 0,
        cloud_masked_pixels=cloud_pixels,
        invalid_nodata_pixels=int(np.sum(masked_invalid)),
        limitations=limitations,
    )
    return ndwi, mndwi, water_mask, report
