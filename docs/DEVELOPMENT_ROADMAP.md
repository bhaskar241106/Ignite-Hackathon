# TRINETRA — 15-Prompt Development Roadmap & Risk Register

---

## 1. Complete 15-Prompt Roadmap (Six-Person Parallel Execution)

| Prompt | Title | Primary Owner(s) | Key Deliverables | Dependencies |
| --- | --- | --- | --- | --- |
| **P01** | **Project Foundation, Environment Inspection, Architecture & Monorepo Setup** *(Current)* | Dev 1, Dev 3 | Monorepo structure, root configs, `@trinetra/configuration`, `@trinetra/shared-types`, `CONTRIBUTING.md`, architectural docs | None |
| **P02** | **Supabase Backend, Database, Authentication, Security & Storage** | Dev 1 | `supabase init`, PostGIS enablement, core migrations, RBAC (`roles`, `permissions`, `user_roles`), RLS policies, Storage buckets | P01 |
| **P03** | **Shared Contracts, Validation & API Client** | Dev 3 | `@trinetra/validation` (Zod), `@trinetra/api-client`, error/sync contracts, contract test suite | P01, P02 |
| **P04** | **Geographical Hierarchy & MapLibre Integration** | Dev 1, Dev 2 | AP state/district/mandal/village PostGIS data, spatial lookup APIs, MapLibre GL JS base map | P02, P03 |
| **P05** | **Web State Command Centre — Core Unified Dashboard** | Dev 2 | Single AP State Dashboard (`apps/command-centre`), `@trinetra/shared-ui`, event/geography selector, incident feed | P03, P04 |
| **P06** | **Field Intelligence Android App — Core & Offline SQLite** | Dev 4 | React Native + TypeScript Android app (`apps/field-intelligence`), SQLite schema, GPS/camera/voice capture, client UUIDv4 | P01, P03 |
| **P07** | **Incident APIs & Idempotent Offline Synchronisation** | Dev 1, Dev 3, Dev 4 | Idempotent batch sync Edge Function, conflict resolution, signed-URL media upload, Realtime updates | P02, P05, P06 |
| **P08** | **Evidence Ledger & Ground Media Intelligence** | Dev 2, Dev 3 | `evidence_records`, `evidence_relationships`, Command Centre Evidence Inspector, provenance badges | P05, P07 |
| **P09** | **External Geographical Dataset Integration** | Dev 6, Dev 1 | `backend/services/geospatial` (FastAPI + GeoPandas/Shapely), population/road/facility ingestion & exposure overlays | P02, P04 |
| **P10** | **Satellite Intelligence & Historical Change Comparison** | Dev 6, Dev 2 | `backend/services/satellite` (FastAPI + Rasterio/GDAL), imagery catalogue, flood/change detection, comparison UI | P08, P09 |
| **P11** | **Multimodal Assessment & Response Prioritisation Engine** | Dev 6, Dev 2 | `backend/services/assessment` (Scikit-learn), normalised priority (30/25/25/20), separate confidence & disagreement flagging | P08, P10 |
| **P12** | **AI Disaster Response Copilot** | Dev 6, Dev 2 | `backend/services/ai`, grounded Q&A over TRINETRA records, evidence-linked explanations, Copilot drawer | P11 |
| **P13** | **Communication App — Native Kotlin, SMS & Wi-Fi Direct Mesh** | Dev 5, Dev 3 | `apps/communication` (Kotlin), compact SMS fallback, Wi-Fi Direct multi-hop store-and-forward, backend relay | P07 |
| **P14** | **Recovery Monitoring, Historical Analysis & Reporting/Exports** | Dev 2, Dev 1 | Assessment version diffs, recovery tracking, evidence-backed CSV/GeoJSON/PDF exports, audit viewer | P11, P12 |
| **P15** | **End-to-End Testing, Security Audit & Deployment** | All (Dev 1–6) | Full E2E integration tests, RLS penetration audit, load testing, CI/CD & production deployment runbooks | P01–P14 |

---

## 2. Technical Risks & Environment Dependencies (Observed in P01)

| Risk / Dependency | Observation | Impact | Mitigation |
| --- | --- | --- | --- |
| **Low Available Disk Space** | `/dev/disk3s5` has `17 GiB` free (`92%` used of `228 GiB`). | Android Studio + SDK + Emulator + Docker Desktop can exceed `17 GiB` quickly. | Free disk space before P02/P06, or use hosted Supabase (`xmscczztguunzmykogun`) + physical Android device with lean CLI SDK. |
| **Docker Not Installed Locally** | `docker` CLI is absent (`supabase` CLI `2.84.2` is installed). | `supabase start` cannot run locally without Docker/OrbStack/Colima. | Link to hosted Supabase project `xmscczztguunzmykogun` (configured in `.env.local`) or install OrbStack/Docker. |
| **Python 3.14 Wheel Lag** | System `python3` is `3.14.6` (`pip 26.1.2`, `uv 0.12.10`). | `gdal`, `rasterio`, `geopandas`, `opencv-python`, `scikit-learn` may lack prebuilt 3.14 wheels. | Pinned `backend/services/.python-version` to `3.12` for `uv` virtual environments. |
| **Java & Android SDK Absent** | `java` and `adb` are not installed. | Blocks P06 (`field-intelligence`) and P13 (`communication`). | Install JDK 17 + Android SDK Command-line Tools prior to P06. |
| **Multi-Hop Mesh Testing** | Wi-Fi Direct behavior varies across Android OEMs/OS versions. | Emulators cannot validate real multi-hop store-and-forward. | Require physical multi-device Android test bench in P13 before marking mesh operational. |
