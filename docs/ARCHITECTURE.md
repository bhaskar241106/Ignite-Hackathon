# TRINETRA — System Architecture

**Version:** 1.0 (Phase 0 Foundation)  
**Scope:** Andhra Pradesh Multimodal Disaster Intelligence & Geospatial Damage Assessment Platform

---

## 1. Architectural Vision & Lifecycle Coverage

TRINETRA is a unified, traceable, explainable, and evidence-backed disaster intelligence and response prioritisation platform for Andhra Pradesh, India. It supports the complete disaster lifecycle:

1. **Before Disaster:** Geographical and infrastructure baselines (administrative boundaries, population, roads, hospitals, shelters).
2. **During Disaster:** Emerging hazard assessment, weather observations, and real-time field reporting.
3. **Immediately After Disaster:** Multimodal damage and exposure assessment, priority ranking, and confidence scoring.
4. **Recovery:** Monitoring geographical changes, restoration progress, and infrastructure recovery.
5. **Historical Analysis:** Comparison of past disaster events and baseline geographical conditions.

---

## 2. Ecosystem & Topology

TRINETRA uses a **modular monolith** architecture for its central operational backend (Supabase), complemented by **independently deployable Python processing services** for heavy geospatial, satellite, and AI workloads. All three user-facing applications share one backend, common authentication, and unified data contracts.

```mermaid
flowchart TB
  subgraph Clients["Connected Applications"]
    WEB["Web State Command Centre\n(React, TypeScript, Vite, Tailwind, MapLibre GL JS)"]
    FIELD["Field Intelligence App\n(React Native, TypeScript, Android, SQLite)"]
    COMM["Communication App\n(Native Android, Kotlin, Wi-Fi Direct, SMS, Store-and-Forward)"]
  end

  subgraph Shared["Shared Packages (Monorepo)"]
    TYPES["@trinetra/shared-types"]
    VAL["@trinetra/validation"]
    API["@trinetra/api-client"]
    UI["@trinetra/shared-ui"]
    CFG["@trinetra/configuration"]
  end

  subgraph Central["Central Backend (Supabase)"]
    AUTH["Supabase Auth & RBAC"]
    DB["PostgreSQL + PostGIS"]
    STOR["Supabase Storage (Media & Rasters)"]
    RT["Supabase Realtime"]
    EDGE["Supabase Edge Functions"]
  end

  subgraph Services["Independent Processing Services (Python / FastAPI)"]
    GEO["geospatial"]
    SAT["satellite"]
    ASSESS["assessment"]
    AI["ai"]
  end

  WEB --> API
  FIELD --> API
  COMM --> EDGE
  API --> AUTH
  API --> DB
  API --> STOR
  API --> RT
  API --> EDGE

  EDGE --> GEO
  EDGE --> SAT
  EDGE --> ASSESS
  EDGE --> AI
  Services --> DB
  Services --> STOR
```

### Key Architectural Decisions

1. **Unified State Command Centre:** Initially, there is **only ONE central Andhra Pradesh State Dashboard**. Separate state, district, mandal, or village dashboards and district-level organisational tenancy are explicitly excluded in the initial release. Districts, mandals, and villages exist as geographical selection and assessment units in PostGIS and the map UI.
2. **Single Operational Backend:** No separate backends per app. Web, Field Intelligence, and Communication apps operate against the same incident identities, user profiles, and Supabase database.
3. **Heavy Compute Offloading:** Satellite imagery processing, raster analytics, PostGIS-heavy spatial overlays, and AI inference run in Python FastAPI services (`backend/services/*`), never inside PostgreSQL functions or lightweight Edge Functions.

---

## 3. Repository & Shared Package Architecture

```text
TRINETRA/
  apps/
    command-centre/       # Web State Command Centre (React + Vite + MapLibre)
    field-intelligence/   # Field Officer App (React Native + TypeScript + SQLite)
    communication/        # Resilient Comms App (Native Android Kotlin)
  packages/
    shared-types/         # Canonical TypeScript interfaces, enums, DTOs
    shared-ui/            # Reusable design tokens, severity/verification badges, UI primitives
    api-client/           # Typed Supabase + Edge Function client wrappers
    validation/           # Zod schemas & runtime validators shared across web/mobile/edge
    configuration/        # Shared constants, priority weights, coordinate/CRS configs
  backend/
- `apps/command-centre` — Unified Andhra Pradesh State Command Centre (React 19, TypeScript, Vite, Tailwind CSS v4, MapLibre GL JS): `AuthProvider`, `LoginScreen`, `CommandCentreLayout`, collapsible `SidebarNavigation` (10 modules), `TopNavigation` (`GlobalSearch`, `NotificationPanel` with Supabase Realtime, `UserProfileMenu`), `DashboardOverview` (`SituationSummary`, `StatewideMap`, `RecentIncidentActivity`, `DisasterEventSummary`, `AlertPanel`), and `GeographyInspector`.
- `apps/field-intelligence` — Field Officer Android-first app (Expo / React Native + TypeScript, `in.gov.ap.trinetra.field`): `MobileAuthProvider` (`AsyncStorage` session persistence), offline-first `OfflineFirstFieldRepository` backed by `expo-sqlite` (`trinetra_field.db` v1: 8 tables + restart recovery), `expo-file-system` persistent media storage (`trinetra-media/`), dependency-ordered `syncEngine.ts`, `conflictResolver.ts`, NetInfo/AppState sync triggers, and 6-tab navigation (`Home`, `Incidents`, `Report`, `Evidence`, `Sync`, `Profile`).
- `packages/validation` (`@trinetra/validation`) — Shared incident, coordinate, and field observation validation rules.
- `packages/shared-ui` (`@trinetra/shared-ui`) — Reusable `LoadingState`, `EmptyState`, `ErrorState`, `SeverityBadge`, and `StatusBadge`.
- `backend/services/geospatial` — Python 3.12 (`uv`) boundary inspection, CRS transformation (`EPSG:32644` metric area -> `EPSG:4326` storage), geometry validation, and safe Supabase upsert pipeline.
- `backend/services/satellite` — Python 3.12 (`uv`) FastAPI service for Copernicus Data Space Ecosystem (CDSE) discovery, Sentinel-1 SAR backscatter/change flood candidate detection, Sentinel-2 NDWI/MNDWI + SCL cloud masking, and multi-temporal flood polygon vectorization.
- `backend/services/assessment` — Python 3.12 (`uv`) FastAPI multimodal evidence fusion engine: field image baseline analysis (`trinetra-cv-color-texture-baseline` + optional `TRINETRA_CV_MODEL_PATH` adapter), deterministic English text extraction, evidence deduplication, conflict detection, separate confidence scoring (6 dimensions: quality, freshness, geographic precision, corroboration, conflicts, missing evidence; `is_calibrated_probability=False`), 0–100 priority scoring (`Human exposure 30% + Infrastructure exposure 25% + Hazard severity 25% + Access difficulty 20%`, non-zero missing-factor handling), and grounded explanations.
- `backend/services/ai` — Python 3.12 (`uv`) FastAPI AI Disaster Response Copilot (`trinetra-copilot`): query understanding, RLS-enforced retrieval tools (no arbitrary SQL), configurable `TRINETRA_LLM_PROVIDER` abstraction with honest `provider_unavailable` deterministic fallback, prompt-injection & autonomous-action guardrails, and citation validation.
- `apps/communication` — Native Android Kotlin (Compose + Room + WorkManager + OkHttp) emergency communication application (`in.gov.ap.trinetra.communication`): versioned `MessageEnvelope` with SHA-256/HMAC integrity, compact `TRN1` multipart SMS codec (`SmsTransportAdapter`/`SmsReceiver`), Local Wi-Fi TCP transport, Wi-Fi Direct (`WifiP2pManager`) adapter, multi-hop store-and-forward router (`MultiHopRouter`) with loop/hop-limit/expiry/priority-aging controls, and idempotent Supabase REST sync (`SyncWorker`).
- `backend/supabase/config.toml` — Supabase CLI configuration (initialized in P02).
- `backend/supabase/migrations/` — 8 ordered SQL migrations (`0001`–`0008`) covering PostGIS, Identity/RBAC, Geography, Disasters/Incidents, Evidence/Media/Datasets, Assessment/Intelligence, RLS, Storage, and Realtime.
- `packages/api-client` (`@trinetra/api-client`) — Implemented in P02 with `@supabase/supabase-js` for Auth, Incidents, Media signed URLs, and Assessments.
    services/
      geospatial/         # FastAPI + GeoPandas + Shapely spatial processing
      satellite/          # FastAPI + Rasterio + GDAL imagery & change detection
      assessment/         # FastAPI + Scikit-learn multimodal scoring & confidence engine
      ai/                 # FastAPI AI inference & grounded Copilot orchestration
  docs/                   # Foundational architecture & operational documentation
```

### Shared Package Responsibilities

| Package | Purpose | Consumers |
| --- | --- | --- |
| `@trinetra/shared-types` | Domain entities, enums (incident categories, verification states, evidence modalities), API DTOs | `command-centre`, `field-intelligence`, `api-client`, `validation`, `Edge Functions` |
| `@trinetra/validation` | Zod schemas for incidents, sync payloads, SMS compact payloads, assessment inputs | `command-centre`, `field-intelligence`, `Edge Functions` |
| `@trinetra/api-client` | Typed Supabase query builders, Edge Function callers, idempotent sync helpers | `command-centre`, `field-intelligence` |
| `@trinetra/shared-ui` | Government-grade design tokens, severity & verification badges, accessible primitives | `command-centre`, `field-intelligence` (tokens) |
| `@trinetra/configuration` | Environment validation, CRS constants (EPSG:4326 / EPSG:32644), default priority weights | All TS apps & Edge Functions |

*Note on Native Kotlin (`apps/communication`):* Because Kotlin cannot directly import TypeScript packages, canonical schemas and compact SMS/mesh wire formats are documented in `docs/API_CONTRACTS.md` and validated via shared JSON Schema / contract tests.

---

## 4. Core Software Modules (18 Modules)

| # | Module | Primary Location | Core Responsibilities |
| --- | --- | --- | --- |
| 1 | **Identity & Authentication** | Supabase Auth, `shared-types` | Officer/operator sign-in, JWT issuance, session management |
| 2 | **User & Role Management** | `profiles`, `roles`, `permissions`, `user_roles` | RBAC assignment, extensible permission checks |
| 3 | **Geographical Information** | PostGIS (`states`, `districts`, `mandals`, `villages`) | AP administrative hierarchy, spatial lookup, boundary serving |
| 4 | **Incident Management** | `incidents`, `incident_updates`, `incident_assignments` | Incident lifecycle, field reporting, verification status |
| 5 | **Media Management** | Supabase Storage, `media_assets`, `media_metadata` | Photos, videos, voice notes, EXIF/GPS metadata, signed URLs |
| 6 | **Disaster Event Management** | `disaster_events`, `affected_zones` | Event lifecycle, temporal windows, affected zone definitions |
| 7 | **Dataset Management** | `data_sources`, `dataset_versions`, `dataset_metadata` | External GIS, population, weather, infrastructure dataset registry |
| 8 | **Satellite Intelligence** | `backend/services/satellite`, `imagery_catalogue` | Optical/SAR cataloguing, flood/change detection jobs |
| 9 | **Geospatial Processing** | `backend/services/geospatial`, PostGIS | Spatial joins, exposure overlays, road/facility intersection |
| 10 | **Evidence Management** | `evidence_records`, `evidence_relationships` | Provenance tracking, modality tagging, observation vs. estimate |
| 11 | **Multimodal Assessment** | `backend/services/assessment`, `zone_assessments` | Combining satellite, ground, weather, population, infra inputs |
| 12 | **Response Prioritisation** | `priority_scores`, `confidence_records` | Normalised priority ranking + separate confidence scoring |
| 13 | **AI Services** | `backend/services/ai` | Image/text classification, hazard extraction (never fabricated) |
| 14 | **AI Disaster Response Copilot** | `backend/services/ai`, `command-centre` | Grounded Q&A over TRINETRA records, uncertainty & gap reporting |
| 15 | **Communication & Synchronisation** | `apps/communication`, `apps/field-intelligence`, `message_queue` | Offline SQLite queues, idempotent sync, SMS & Wi-Fi Direct mesh |
| 16 | **Historical Assessment** | `assessment_versions`, `satellite_observations` | Temporal comparison across events and recovery milestones |
| 17 | **Reporting & Exports** | `Edge Functions`, `command-centre` | Evidence-backed situational reports (CSV, GeoJSON, PDF) |
| 18 | **Audit & Monitoring** | `audit_logs`, `system_events` | Immutable action trail, sync telemetry, job monitoring |

---

## 5. Evidence, Provenance & Assessment Principles

- **Strict Provenance Distinction:** Every record must distinguish between *observed information*, *AI-generated observations*, *estimated exposure*, *officer-reported information*, and *independently verified information*.
- **No Fabrication:** Unavailable satellite observations must never be fabricated; archived imagery must never be presented as live imagery.
- **No Overclaiming:** Intersecting a building footprint with a flood polygon indicates *potential exposure*, never confirmed structural damage. Ground photos and satellite images are associated via geospatial/temporal metadata, not claimed pixel-to-pixel matching.
- **Assessment Priority vs. Confidence:**
  - Initial proposed priority weights (requiring validation): Human exposure **30%**, Infrastructure impact **25%**, Hazard severity **25%**, Access difficulty **20%** (all inputs normalised prior to aggregation).
  - **Confidence** is calculated separately from priority, factoring in source reliability, data recency, missing evidence, image quality, source agreement, ground verification, and geographical accuracy.
  - Conflicting evidence is preserved and flagged for human review rather than silently overwritten.

---

## 6. Design System & UI Strategy

The Web Command Centre (`apps/command-centre`) follows a government-grade operational design language:
- **Map-First Layout:** Full-viewport interactive MapLibre GL JS canvas with collapsible left/right operational drawers (Event/Geography selector, Evidence & Assessment Inspector).
- **Operational Clarity:** High-contrast, WCAG-accessible severity palettes, explicit verification badges (`Unverified`, `Officer Reported`, `Independently Verified`, `Disputed`), and confidence indicators.
- **Zero Decorative Noise:** Every card, chart, or badge must support an operational decision. Sample or simulated data must be explicitly badged as `SIMULATED / SAMPLE` until live data is connected.
- **Resilient States:** Explicit loading skeletons, meaningful empty states, and clear error boundaries when processing services are offline.

---

## 7. Application Integration Strategy

1. **Web Command Centre <-> Supabase:** Direct authenticated PostgREST queries (governed by RLS), Realtime subscriptions on `incidents` and `zone_assessments`, and Edge Function calls for exports, copilot queries, and job triggers.
2. **Field Intelligence App <-> Supabase:** Offline-first local SQLite database (`incidents`, `media_queue`, `sync_log`) using **client-generated UUIDv4** IDs. When online, background worker pushes idempotent batches to Supabase Edge Functions / PostgREST and uploads media to Supabase Storage.
3. **Communication App <-> Backend:** Shares the exact same incident UUIDs and officer identity. Transmits compact structured incident payloads over SMS (no media) or local Wi-Fi Direct multi-hop store-and-forward queues; relays or recovered internet connections flush queued messages to the Supabase sync ingestion endpoint.
4. **Supabase <-> Python Services:** Edge Functions enqueue or proxy heavy tasks to FastAPI services over authenticated internal HTTP/webhook calls; Python services write results back to PostGIS/Storage using the `service_role` key (server-side only).
