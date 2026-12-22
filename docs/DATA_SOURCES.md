# TRINETRA — Data Sources & Provenance Standards

---

## 1. External Dataset Catalogue & Provenance (P09)

| Dataset | Provider / URL | Format & CRS | Licence | Status in TRINETRA | Limitations |
| --- | --- | --- | --- | --- | --- |
| **AP Admin Boundaries** | APSAC (`https://apsac.ap.gov.in/`) / Survey of India | WFS / Shapefile (`EPSG:4326`) | Non-commercial planning reference | **Investigated / Catalogued** (`import_status: investigated`) | Requires portal/agency authorization; 0 district/mandal/village polygons imported. |
| **WorldPop India 100m** | WorldPop (`https://www.worldpop.org/`) | GeoTIFF (`EPSG:4326`, `100m`) | `CC-BY-4.0` | **Investigated / Catalogued** + Rasterio pipeline ready | 2020 modelled residential estimate; not a live headcount. |
| **Microsoft Global ML Building Footprints** | Microsoft (`https://github.com/microsoft/GlobalMLBuildingFootprints`) | GeoJSONL / Parquet (`EPSG:4326`) | `CDLA-Permissive-2.0` | **Investigated / Catalogued** + Vector pipeline ready | Mapped footprint geometry only; does not confirm occupancy or damage. |
| **OSM AP Roads, Facilities & Hydrography** | OpenStreetMap / Geofabrik (`https://download.geofabrik.de/`) | OSM PBF / Shapefile (`EPSG:4326`) | `ODbL 1.0` | **Investigated / Catalogued** + Vector pipeline ready | Does not confirm live road accessibility or official shelter status (`is_verified_shelter = false`). |
| **Copernicus DEM GLO-30** | ESA / Copernicus (`https://dataspace.copernicus.eu/`) | COG GeoTIFF (`30m`) | Copernicus Open Access | **Investigated / Catalogued** + Rasterio DEM/slope pipeline ready | Requires Dataspace registration for bulk tile download. |
| **Copernicus Sentinel-1 GRD & Sentinel-2 L2A** | ESA / CDSE (`https://catalogue.dataspace.copernicus.eu/odata/v1/Products`) | SAFE / GeoTIFF (`10m–20m`, `EPSG:4326`/UTM) | Copernicus Open Access | **Discovery & Processing Pipelines Ready** (`CDSE_CLIENT_ID`/`CDSE_CLIENT_SECRET` env vars for download) | Raw Sentinel-1 calibration requires ESA SNAP; optical unusable under heavy cloud cover. |

---

## 2. Multimodal AI Models & Benchmark Datasets (P11)

| Component / Dataset | Source / Implementation | Status in TRINETRA | Limitations & Boundaries |
| --- | --- | --- | --- |
| **Field Image Baseline** | `trinetra-cv-color-texture-baseline v0.1.0` (Pillow + NumPy RGB/HSV/gradient heuristic) | **Implemented & Tested** (`backend/services/assessment`) | CPU heuristic baseline only; cannot confirm structural safety (`structural_safety_conclusion: null`). |
| **External CV Weights** | `TRINETRA_CV_MODEL_PATH` (YOLOv8 / SegFormer / custom ONNX/PT adapter) | **Adapter Ready / Unconfigured** (`model_unavailable` when required) | No pretrained weights bundled in repo; not fine-tuned on AP flood imagery. |
| **Incident Text Extractor** | `trinetra-nlp-rule-baseline v0.1.0` (deterministic English disaster keyword & urgency parser) | **Implemented & Tested** (`backend/services/assessment`) | English only; Telugu script (`U+0C00–U+0C7F`) explicitly flagged `telugu_supported: false`. |
| **Sen1Floods11** | Cloud to Street (`https://github.com/cloudtostreet/Sen1Floods11`) | **Investigated / Not Downloaded** | Reference SAR flood benchmark (`CC-BY-4.0`); not yet fetched or evaluated locally. |
| **FloodNet** | UMBC / BINA-Lab (`https://github.com/BinaLab/FloodNet-Supervised_v1.0`) | **Investigated / Not Downloaded** | Post-flood UAV VQA/segmentation dataset; not yet fetched or evaluated locally. |
| **xBD** | xView2 (`https://xview2.org/`) | **Investigated / Not Downloaded** | Building damage assessment benchmark; requires registration and not yet evaluated locally. |
