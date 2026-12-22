# Changelog

All notable changes to TRINETRA will be documented in this file.

## [1.0.0-rc1] - 2026-12-22 — P15: Final System Audit, Security Hardening & Deployment Readiness

### Audited & Verified
- **Security & Secrets:** Verified zero occurrences of `SUPABASE_SERVICE_ROLE_KEY` or `service_role` in `apps/command-centre/dist/`, `apps/command-centre/src/`, and `apps/field-intelligence/src/`; verified `.gitignore` covers `.env*`, `*.keystore`, and `local.properties`.
- **Database & RLS:** Verified all 16 Supabase migrations (`202612220001`–`202612220016`) synced on `xmscczztguunzmykogun`, private Storage buckets, and live E2E acceptance (`live_verify_p14_e2e.mjs`).
- **Final Builds & Tests:** Monorepo `typecheck` (`7/7`), `test` (Command Centre `7/7` files / `15` tests; Field Intelligence `3/3` files / `14` tests; packages), `build` (`1668` modules), Python `pytest` (`geospatial` `6/6`, `satellite` `4/4`, `assessment` `5/5`, `ai` `4/4`), and Kotlin `gradle testDebugUnitTest assembleDebug` (`app-debug.apk` `9.6M`).
- **Release Gate Status:** **CONDITIONALLY PRODUCTION READY** — core platform verified; external credentials (LLM, CDSE, SNAP, CV weights), official APSAC/WorldPop/OSM bulk datasets, and physical USB Android device validation remain prerequisite for full operational sign-off.

## [0.14.0] - 2026-12-22 — P14: Complete Ecosystem Integration & Cross-Module Verification

### Fixed & Verified
- **Copilot + Communication Integration:** Added `get_communication_messages` to `TrinetraApiClient.askCopilot()` and `trinetra_copilot` (`tools.py`, `grounding.py`) so authorised users can query incident-linked emergency communication status.
- **Cross-Module Defect Fixes (`DEF-P14-01` to `DEF-P14-04`):** Fixed `CopilotView.tsx` new-conversation message fetch race condition; added `contextIncidentId` filtering to `askCopilot()` incident/assessment queries; corrected `incidents.current_status` and `satellite_products` (`acquisition_time`, `status`, `cloud_cover_pct`) column names in `TrinetraApiClient` and `trinetra_copilot`.
- **End-to-End Verification:** Added `backend/supabase/tests/live_verify_p14_e2e.mjs` (`1/1` passed in `15.56s`) covering Workflows A–F against hosted Supabase `xmscczztguunzmykogun`.

## [0.13.0] - 2026-12-22 — P13: Native Android Emergency Communication System

### Added
- **Database Migration 0016:** Deployed `202612220016_p13_communication.sql` (`communication_devices`, `communication_messages`, `communication_delivery_events`, `communication_relay_events`, `communication_acknowledgements`) with sender/recipient RLS and idempotency.
- **Native Android Kotlin App (`apps/communication`):** Built Jetpack Compose + Room + WorkManager + OkHttp application (`in.gov.ap.trinetra.communication`) with versioned `MessageEnvelope` (SHA-256/HMAC), `TRN1` compact multipart `SmsCodec` & `SmsTransportAdapter`, `LocalWifiTransportAdapter` (TCP), `WifiDirectTransportAdapter` (`WifiP2pManager`), `MultiHopRouter` (loop/hop-limit/expiry/priority-aging), `InternetSyncTransport`, and 7-tab UI (`testDebugUnitTest` + `assembleDebug` passing, `app-debug.apk` built; `1/1` live Supabase E2E).

## [0.12.0] - 2026-12-22 — P12: AI Disaster Response Copilot

### Added
- **Database Migration 0015:** Deployed `202612220015_p12_copilot.sql` (`copilot_conversations`, `copilot_messages`, `copilot_tool_invocations`, `copilot_response_sources`, `copilot_feedback`) with strict owner-only RLS policies.
- **Python Copilot Service (`backend/services/ai`):** Implemented `trinetra_copilot` (`security.py`, `llm_provider.py`, `query_understanding.py`, `tools.py`, `grounding.py`, `app.py`) with RLS-enforced retrieval, prompt-injection & autonomous-action blocking, PII redaction, and deterministic evidence-grounded fallback when `TRINETRA_LLM_PROVIDER` is unconfigured (`4/4` pytest passing).
- **API Client & Command Centre UI:** Extended `@trinetra/api-client`, activated `copilot` route, and built `CopilotView.tsx` with conversation persistence, 6 quick operational prompts, clickable source citations, and feedback (`7/7` Command Centre Vitest files / `15` tests, `1/1` live Supabase E2E).

## [0.11.1] - 2026-12-22 — P11 Remediation 01: Approved Priority Framework & Confidence Validation

### Changed & Added
- **Migration 0014:** Deployed `202612220014_p11_remediation_priority_audit.sql` preserving `trinetra_default_v1` (`is_active=false`), activating `trinetra_priority_v2` (`0.300/0.250/0.250/0.200`, 0–100 scale), adding `weights_snapshot` and `scoring_methodology` to `assessment_results`, and adding `assessment_configuration_audit` with trigger `trg_assessment_configurations_audit`.
- **Priority & Confidence Engine:** Updated `priority.py` with `normalize_factor_0_100()`, 0–100 scoring, explicit missing-factor denominator exclusion (never treating missing inputs as zero risk), and `FactorContribution` breakdown; updated `confidence.py` with 6-dimension `confidence_breakdown` (including `geographic_precision`) and `is_calibrated_probability=False`; updated `app.py` (`v0.2.0`) so omitted factors default to `None`.
- **UI & Verification:** Updated `@trinetra/api-client` and `AiAssessmentView.tsx` to display exact factor names (`Human exposure`, `Infrastructure exposure`, `Hazard severity`, `Access difficulty`) and 0–100 weighted contributions (`5/5` pytest, `6/6` Command Centre Vitest files / `14` tests, `1/1` live Supabase E2E).

## [0.11.0] - 2026-12-22 — P11: Multimodal AI Assessment Engine & Priority Scoring

### Added
- **Database Migration 0013:** Deployed `202612220013_p11_multimodal_assessment.sql` to `xmscczztguunzmykogun` (`assessment_configurations` seeded with `trinetra_default_v1` `0.300/0.250/0.250/0.200`, `evidence_observations`, `assessment_conflicts`, `assessment_reviews`, plus extensions to `assessment_runs` and `assessment_results` and RLS policies).
- **Python Assessment Service:** `backend/services/assessment/` (`FastAPI`, `Pillow`, `NumPy`) implementing `image_analyzer.py`, `text_analyzer.py`, `fusion_engine.py`, `confidence.py`, `priority.py`, `explainer.py`, and `app.py` (`GET /health`, `POST /assess`) with `3/3` pytest tests passing.
- **API Client & Command Centre UI:** Extended `@trinetra/api-client` (`getActiveAssessmentConfig`, `listMultimodalAssessments`, `listAssessmentReviews`, `submitAssessmentReview`), activated `ai-assessment` route, and built `AiAssessmentView` with human review workflow (`1/1` Vitest, `1/1` live Supabase E2E).

## [0.10.0] - 2026-12-22 — P10: Satellite Intelligence, Sentinel-1 SAR, Sentinel-2 Optical & Flood Analysis

### Added
- Deployed `backend/supabase/migrations/202612220012_p10_satellite_intelligence.sql` (5 PostGIS satellite/flood tables + RLS).
- Built `backend/services/satellite/` (`discovery.py`, `sentinel1.py`, `sentinel2.py`, `flood_analysis.py`, `app.py`) with `pytest` suite (`4/4` passing).
- Extended `@trinetra/api-client` and added `SatelliteIntelligenceView.tsx` + `p10.test.tsx` in `apps/command-centre`.
- Added live Supabase verification `backend/supabase/tests/live_verify_p10.mjs` (`1/1` passing).
- Updated `DATA_SOURCES.md`, `DATABASE.md`, `API_CONTRACTS.md`, `ARCHITECTURE.md`, and `PROJECT_STATUS.md`.

## [0.9.0] - 2026-12-22 — P09: External Datasets, Geographical Infrastructure & Exposure Integration

### Added
- Deployed `backend/supabase/migrations/202612220011_p09_external_exposure_infrastructure.sql` (6 PostGIS exposure/infrastructure tables, RLS, `get_location_exposure_summary` RPC).
- Seeded 5 investigated external dataset records in `external_datasets` (`APSAC`, `WorldPop`, `Microsoft Global Building Footprints`, `OpenStreetMap`, `Copernicus DEM`).
- Added Python `raster_pipeline.py` (WorldPop + Copernicus DEM slope/elevation) and `vector_pipeline.py` (buildings, roads, facilities) with `pytest` tests (`6/6` passing).
- Extended `@trinetra/api-client` and added `ExternalDatasetCataloguePanel` to `apps/command-centre`.
- Added `apps/command-centre/tests/p09.test.tsx` and `backend/supabase/tests/live_verify_p09.mjs`.

## [0.8.0] - 2026-12-22 — P08: Offline-First Architecture, Local Storage, Submission Queues & Conflict Resolution

### Added
- Installed `expo-sqlite`, `expo-file-system`, and `@react-native-community/netinfo` in `apps/field-intelligence`.
- Implemented SQLite v1 schema & restart recovery (`src/offline/sqliteDb.ts`), persistent media storage (`src/offline/localMediaStore.ts`), conflict resolver (`src/offline/conflictResolver.ts`), and dependency-ordered outbox sync engine (`src/offline/syncEngine.ts`).
- Upgraded `FieldRepository.ts` to `OfflineFirstFieldRepository` and added `SyncDashboardScreen.tsx` (`Sync` tab) with NetInfo/AppState triggers.
- Added P08 automated tests (`apps/field-intelligence/tests/p08.test.tsx`, `5/5` passing).
- Updated `ARCHITECTURE.md`, `apps/field-intelligence/README.md`, and `PROJECT_STATUS.md`.

## [0.7.0] - 2026-12-22 — P07: Field Intelligence Backend Integration, GPS, Camera, Media & Incident Submission

### Added
- Integrated `expo-location`, `expo-image-picker`, `expo-document-picker`, and `expo-crypto` in `apps/field-intelligence`.
- Added `locationService.ts` and `mediaService.ts` with SHA-256 checksums, MIME/size validation, and permission/cancellation handling.
- Extended `@trinetra/api-client` with `uploadIncidentEvidenceMedia`, `validateMediaForBucket`, `submitFieldObservationRecord`, and idempotent `createIncident` duplicate detection.
- Connected `ReportIncidentScreen` and `FieldObservationScreen` to live Supabase Storage (`incident-photos`/`incident-videos`/`incident-audio`) and `evidence_records`, with partial-failure retry.
- Added P07 unit tests (`apps/field-intelligence/tests/p07.test.tsx`) and live mobile-to-web E2E verification (`backend/supabase/tests/live_verify_p07.mjs`).
- Updated `API_CONTRACTS.md`, `SECURITY.md`, and `PROJECT_STATUS.md`.

## [0.6.0] - 2026-12-22 — P06: Field Intelligence Android Application

### Added
- Implemented `packages/validation` (`@trinetra/validation`) with shared incident/coordinate/observation validators.
- Built `apps/field-intelligence` (Expo + React Native + TypeScript, `in.gov.ap.trinetra.field`) with Supabase Auth, `FieldDataRepository` offline-ready boundary, 5-tab navigation, `DashboardScreen`, `ReportIncidentScreen` (with review & duplicate-submit guard), `FieldObservationScreen`, `IncidentsScreen`, `IncidentDetailScreen`, `EvidenceScreen`, and `ProfileScreen`.
- Added mobile component & validation tests (`apps/field-intelligence/tests/field-intelligence.test.tsx`, `6/6` passing).
- Updated `ARCHITECTURE.md`, `API_CONTRACTS.md`, and `PROJECT_STATUS.md`.

## [0.5.0] - 2026-12-22 — P05: Incident Management, Evidence Inspection, Analytics & Reporting

### Added
- Deployed `backend/supabase/migrations/202612220010_p05_evidence_update_policy.sql`.
- Extended `@trinetra/api-client` with P05 incident workflow, evidence verification, and analytics methods.
- Added `IncidentManagementView`, `EvidenceInspectionView`, `DisasterEventsView`, `AnalyticsReportingView`, and MapLibre incident/evidence markers in `apps/command-centre`.
- Added P05 unit tests (`apps/command-centre/tests/p05.test.tsx`) and live integration tests (`backend/supabase/tests/live_verify_p05.mjs`).
- Updated `API_CONTRACTS.md` and `PROJECT_STATUS.md`.

## [0.4.0] - 2026-12-22 — P04: Web State Command Centre Dashboard, Navigation & Main Interface

### Added
- Created `packages/shared-ui` (`@trinetra/shared-ui`) with `LoadingState`, `EmptyState`, `ErrorState`, `SeverityBadge`, `StatusBadge`.
- Extended `@trinetra/api-client` with user/role context, overview counts, disaster events, recent incidents, global search, and Realtime subscription helpers.
- Implemented Supabase Auth gate (`AuthProvider`, `LoginScreen`) and Command Centre shell (`CommandCentreLayout`, `SidebarNavigation`, `TopNavigation`, `GlobalSearch`, `NotificationPanel`, `UserProfileMenu`).
- Implemented `DashboardOverview` (`SituationSummary`, `StatewideMap`, `RecentIncidentActivity`, `DisasterEventSummary`, `AlertPanel`) and P05–P14 placeholders.
- Added UI/unit tests (`command-centre.test.tsx`) and live P04 integration test (`live_verify_p04_dashboard.mjs`).

## [0.3.0] - 2026-12-22 — P03: Andhra Pradesh GIS Foundation, Geographical Hierarchy & Map Infrastructure

### Added
- Deployed `backend/supabase/migrations/202612220009_gis_spatial_functions.sql` (provenance columns, geometry validity checks, `locate_admin_hierarchy`, `get_admin_boundaries_geojson`, `search_admin_units`).
- Implemented Python 3.12 boundary import & validation pipeline in `backend/services/geospatial/` with `pytest` tests.
- Extended `@trinetra/api-client` with GIS hierarchy, GeoJSON boundary, search, and coordinate-lookup methods.
- Built MapLibre GL JS foundation in `apps/command-centre` (`TrinetraMap`, `LayerControlPanel`, `GeographyInspector`, `layerRegistry.ts`) with Vitest tests.
- Updated `DATABASE.md`, `DATA_SOURCES.md`, `API_CONTRACTS.md`, `ARCHITECTURE.md`, and `PROJECT_STATUS.md`.

## [0.2.1] - 2026-12-22 — P02 Remediation: Remote Deployment & Live Verification

### Deployed & Verified
- Linked `backend/supabase` to hosted project `xmscczztguunzmykogun` and pushed migrations `202612220001`–`202612220008`.
- Applied reference seed data (`roles`, `user_permissions`, `incident_categories`, `states`).
- Added and passed `backend/supabase/tests/live_verify_p02.mjs` (4/4 live DB, PostGIS, Auth, RLS, and Storage tests).

## [0.2.0] - 2026-12-22 — P02: Supabase Backend, Database Architecture, Authentication, Security & Storage

### Added
- Initialized `backend/supabase/config.toml`.
- Authored 8 SQL migrations (`202612220001`–`202612220008`) covering PostGIS, Identity/RBAC, Geography, Disasters/Incidents, Evidence/Media/Datasets, Assessment/Intelligence, RLS policies across 25 tables, 6 private Storage buckets, and selective Realtime publication.
- Added reference `backend/supabase/seed/seed.sql`.
- Implemented `packages/api-client` (`@trinetra/api-client`) using `@supabase/supabase-js`.
- Added `backend/supabase/tests/validate_p02.mjs` for migration validation and live Supabase Auth/Storage checks.
- Updated `DATABASE.md` (with Mermaid ER diagram), `API_CONTRACTS.md`, `SECURITY.md`, `ARCHITECTURE.md`, and `PROJECT_STATUS.md`.

## [0.1.0] - 2026-12-22 — P01: Project Foundation, Environment Inspection, Architecture & Monorepo Setup

### Added
- Initialized Git repository, monorepo structure, `@trinetra/configuration`, `@trinetra/shared-types`, engineering conventions, and foundational documentation.
