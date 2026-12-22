from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import rasterio
from rasterio.mask import mask as rasterio_mask
from shapely.geometry.base import BaseGeometry


@dataclass
class RasterMetadata:
    path: str
    crs: str | None
    width: int
    height: int
    resolution_x: float
    resolution_y: float
    nodata: float | None
    dtype: str
    bounds: tuple[float, float, float, float]


@dataclass
class PopulationRasterSummary:
    reference_year: int
    source_name: str
    estimated_population: float
    valid_pixel_count: int
    nodata_pixel_count: int
    crs: str


@dataclass
class DemTerrainSummary:
    source_name: str
    elevation_unit: str
    min_elevation_m: float
    max_elevation_m: float
    mean_elevation_m: float
    mean_slope_deg: float
    valid_pixel_count: int


def inspect_raster(raster_path: str | Path) -> RasterMetadata:
    path = Path(raster_path)
    if not path.exists():
        raise FileNotFoundError(f"Raster file not found: {path}")

    with rasterio.open(path) as src:
        return RasterMetadata(
            path=str(path),
            crs=str(src.crs) if src.crs else None,
            width=src.width,
            height=src.height,
            resolution_x=float(src.res[0]),
            resolution_y=float(src.res[1]),
            nodata=src.nodata,
            dtype=str(src.dtypes[0]),
            bounds=(float(src.bounds.left), float(src.bounds.bottom), float(src.bounds.right), float(src.bounds.top)),
        )


def summarize_population_raster(
    raster_path: str | Path,
    reference_year: int,
    source_name: str = "WorldPop",
    clip_geometry: BaseGeometry | None = None,
) -> PopulationRasterSummary:
    """
    Processes a population raster (e.g., WorldPop 100m), handles nodata,
    optionally clips to an official boundary polygon, and returns an estimated sum.
    """
    with rasterio.open(raster_path) as src:
        if src.crs is None:
            raise ValueError("Population raster has no CRS defined.")

        if clip_geometry is not None:
            arr, _ = rasterio_mask(src, [clip_geometry.__geo_interface__], crop=True, filled=False)
            band = arr[0]
        else:
            band = src.read(1, masked=True)

        nodata = src.nodata
        if np.ma.isMaskedArray(band):
            valid_vals = band.compressed().astype(np.float64)
            nodata_count = int(np.ma.count_masked(band))
        else:
            mask = np.isnan(band) if nodata is None else (band == nodata) | np.isnan(band)
            valid_vals = band[~mask].astype(np.float64)
            nodata_count = int(np.sum(mask))

        # Clamp any negative artifacts to 0
        valid_vals = valid_vals[valid_vals >= 0]
        total_pop = round(float(np.sum(valid_vals)), 2)

        return PopulationRasterSummary(
            reference_year=reference_year,
            source_name=source_name,
            estimated_population=total_pop,
            valid_pixel_count=int(valid_vals.size),
            nodata_pixel_count=nodata_count,
            crs=str(src.crs),
        )


def summarize_dem_terrain(
    dem_path: str | Path,
    source_name: str = "Copernicus DEM GLO-30",
    pixel_size_m: float = 30.0,
) -> DemTerrainSummary:
    """
    Computes elevation statistics (metres) and mean terrain slope (degrees)
    from a Copernicus DEM GeoTIFF while excluding nodata pixels.
    """
    with rasterio.open(dem_path) as src:
        if src.crs is None:
            raise ValueError("DEM raster has no CRS defined.")
        band = src.read(1, masked=True).astype(np.float64)
        valid = band.compressed()
        if valid.size == 0:
            raise ValueError("DEM contains no valid elevation pixels.")

        # Compute gradient using filled array for interior slope estimation
        filled = band.filled(np.nan)
        gy, gx = np.gradient(filled, pixel_size_m, pixel_size_m)
        slope_rad = np.arctan(np.sqrt(gx**2 + gy**2))
        slope_deg = np.degrees(slope_rad)
        valid_slopes = slope_deg[~np.isnan(slope_deg)]
        mean_slope = round(float(np.mean(valid_slopes)), 2) if valid_slopes.size > 0 else 0.0

        return DemTerrainSummary(
            source_name=source_name,
            elevation_unit="metres",
            min_elevation_m=round(float(np.min(valid)), 2),
            max_elevation_m=round(float(np.max(valid)), 2),
            mean_elevation_m=round(float(np.mean(valid)), 2),
            mean_slope_deg=mean_slope,
            valid_pixel_count=int(valid.size),
        )
