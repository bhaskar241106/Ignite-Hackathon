# TRINETRA

**Andhra Pradesh Multimodal Disaster Intelligence & Geospatial Damage Assessment Platform**

TRINETRA unifies satellite imagery, ground-level field intelligence, geographical baselines, weather observations, and AI-assisted multimodal assessment into a single evidence-backed platform for Andhra Pradesh.

## Technology Stack

- **Web State Command Centre (`apps/command-centre`):** React, TypeScript, Vite, Tailwind CSS, MapLibre GL JS
- **Field Intelligence App (`apps/field-intelligence`):** React Native, TypeScript, Android, SQLite
- **Communication App (`apps/communication`):** Native Android (Kotlin), SMS fallback, Wi-Fi Direct multi-hop store-and-forward
- **Central Backend (`backend/supabase`):** Supabase (PostgreSQL + PostGIS, Auth, Storage, Realtime, Edge Functions)
- **Processing Services (`backend/services`):** Python 3.12, FastAPI, GeoPandas, Rasterio, GDAL, Shapely, NumPy, OpenCV, Scikit-learn

## Repository Structure

```text
TRINETRA/
  apps/           # command-centre, field-intelligence, communication
  packages/       # shared-types, shared-ui, api-client, validation, configuration
  backend/        # supabase (migrations, functions, seed, tests) & services (geospatial, satellite, assessment, ai)
  docs/           # ARCHITECTURE, DATABASE, API_CONTRACTS, SECURITY, DATA_SOURCES, DEVELOPMENT_ROADMAP, CONTRIBUTING
```

## Prerequisites & Setup

- **Node.js** `>=20` and **pnpm** `>=9`
- **Python** `3.12` (managed via `uv` for `backend/services/*`)
- **Supabase CLI** (`2.84+`) + Docker (for local stack) or a linked Supabase project
- **JDK 17+ & Android SDK** (required starting in P06 / P13)

### Setup

```bash
cp .env.example .env.local   # Populate with your Supabase project URL & keys (never commit .env.local)
pnpm install
pnpm typecheck
pnpm test
```

## Current Implementation Status

- **P01 (Project Foundation & Monorepo Setup):** Complete — monorepo structure, shared `@trinetra/configuration` and `@trinetra/shared-types` packages, engineering conventions, and foundational documentation are verified.
- **P02–P15:** Pending (see [DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) and [PROJECT_STATUS.md](PROJECT_STATUS.md)).
