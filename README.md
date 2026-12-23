<div align="center">

<!-- TRINETRA 6-Stop Pixel Emblem & Banner -->
<img src="https://img.shields.io/badge/TRINETRA-Andhra_Pradesh_Disaster_Intelligence-111111?style=for-the-badge&labelColor=FFD02F&color=111111" alt="TRINETRA" />

# TRINETRA
### **Andhra Pradesh Multimodal Disaster Intelligence & Geospatial Damage Assessment Platform**

<p>
  <a href="#-system-architecture"><img src="https://img.shields.io/badge/Architecture-Modular_Monolith_%2B_FastAPI-FFAF00?style=flat-square&logo=fastapi&logoColor=111111" alt="Architecture" /></a>
  <a href="#-ai--ml-models"><img src="https://img.shields.io/badge/Models-ONNX_CUDA_%2B_HumAID_LogReg-FF8205?style=flat-square&logo=onnx&logoColor=white" alt="Models" /></a>
  <a href="#-methods--mathematical-pipelines"><img src="https://img.shields.io/badge/Fusion-Explainable_%2B_VERIFY_FIRST-FA500F?style=flat-square" alt="Fusion" /></a>
  <a href="#-local-hosting--l7-load-balancer"><img src="https://img.shields.io/badge/Load_Balancer-L7_Least_Connections-E10500?style=flat-square" alt="Load Balancer" /></a>
  <a href="#-verification--release-status"><img src="https://img.shields.io/badge/Release-v1.0.0--rc1-1C4E36?style=flat-square" alt="Release" /></a>
  <a href="#-licensing"><img src="https://img.shields.io/badge/Code_License-MIT-111111?style=flat-square" alt="Code License MIT" /></a>
  <a href="#-licensing"><img src="https://img.shields.io/badge/Models_%26_Datasets-CC--BY--NC--SA--4.0-FF8205?style=flat-square" alt="Models License" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/React_19_%2B_Vite_6-TypeScript-3178C6?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Maps-MapLibre_GL_%2B_Cesium_3D-159B68?style=flat-square&logo=mapbox&logoColor=white" alt="Maps" />
  <img src="https://img.shields.io/badge/Python_3.12-FastAPI_%2B_Rasterio_%2B_PyTorch-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Backend-Supabase_PostGIS_%2B_RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=111111" alt="Supabase" />
  <img src="https://img.shields.io/badge/Mobile-Expo_SQLite_%2B_Kotlin_Mesh-7F52FF?style=flat-square&logo=android&logoColor=white" alt="Android" />
</p>

<p>
  <a href="#-quick-navigation">Navigation</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-ai--ml-models">Models</a> •
  <a href="#-methods--mathematical-pipelines">Methods</a> •
  <a href="#-applications--16-command-centre-modules">Apps &amp; Modules</a> •
  <a href="#-local-hosting--l7-load-balancer">Load Balancer</a> •
  <a href="#-datasets--provenance">Datasets</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-contributing">Contributing</a> •
  <a href="#-licensing">Licensing</a>
</p>

</div>

---

> [!IMPORTANT]
> **Evidence & Claims Boundary:** TRINETRA is an **evidence-backed decision-support platform** for Andhra Pradesh. Every record distinguishes between *observed information*, *AI-generated observations*, *estimated exposure*, *officer-reported information*, and *independently verified information*.
> - `team_trained: false` · `live_feed: false` · `field_validated: false` · `confidence_is_calibrated: false` · `human_verification_required: true`
> - Unavailable satellite/field observations are **never fabricated**, intersecting a building with a flood polygon indicates **potential exposure** (never confirmed collapse), and all `VERIFY FIRST` or priority rankings require **authorised human verification**.

---

## ⚡ Quick Navigation

| Jump To | What You'll Find | Key Artifact / Source |
| :--- | :--- | :--- |
| 🏛️ [**System Architecture**](#-system-architecture) | Topology, shared monorepo packages, Supabase PostGIS + Edge/FastAPI split | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 🧠 [**AI & ML Models**](#-ai--ml-models) | `damage-spotter` ONNX GPU, QCRI HumAID LogReg, CV baseline, Disaster Copilot | [ml/build_actual_data.py](ml/build_actual_data.py) |
| 📐 [**Methods & Pipelines**](#-methods--mathematical-pipelines) | Fusion math, `VERIFY FIRST` penalty, 30/25/25/20 priority, SAR/NDWI, deduplication | [backend/app/fusion.py](backend/app/fusion.py) |
| 🖥️ [**Apps & Modules**](#-applications--16-command-centre-modules) | Web Command Centre (16 routes), Field SQLite App, Kotlin `TRN1` Mesh App | [routes.ts](apps/command-centre/src/navigation/routes.ts) |
| ⚖️ [**Local Load Balancer**](#-local-hosting--l7-load-balancer) | Multi-instance L7 proxy (`5175` → `5176,5177` &amp; `8010` → `8005,8006,8007`) | [scripts/local-lb.mjs](scripts/local-lb.mjs) |
| 🛰️ [**Datasets & Cache**](#-datasets--provenance) | Processed Visakhapatnam fusion dataset, raw cache, 3D GIS GeoJSON layers | [data/sources.json](data/sources.json) |
| 📊 [**Metrics & Proof**](#-verification--release-status) | Held-out metrics, proxy ablation chart, downloadable PDF &amp; test commands | [TRINETRA_Model_Metrics_Report.pdf](docs/proof/TRINETRA_Model_Metrics_Report.pdf) |
| 🤝 [**Contributing**](#-contributing) | 6-role workflow, branching, code style, API envelopes &amp; PR checklist | [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) |
| 📜 [**Licensing**](#-licensing) | `MIT` source code licence + upstream model/dataset non-commercial terms | [LICENSE](LICENSE) |

---

## 🏛️ System Architecture

TRINETRA uses a **modular monolith** central operational backend (**Supabase**: PostgreSQL + PostGIS, Auth, RLS, Storage, Realtime) paired with **independently deployable Python FastAPI processing services** and a **Fusion assessment engine**. All three client applications share unified incident UUIDs, RBAC roles, and validation schemas.

```mermaid
flowchart TB
  classDef client fill:#FFD02F,stroke:#111111,color:#111111,stroke-width:2px
  classDef lb fill:#FA500F,stroke:#111111,color:#FFFFFF,stroke-width:2px
  classDef shared fill:#FFE47A,stroke:#111111,color:#111111,stroke-width:1.5px
  classDef central fill:#1C4E36,stroke:#111111,color:#FAF5EB,stroke-width:2px
  classDef service fill:#141414,stroke:#FFAF00,color:#FAF5EB,stroke-width:2px

  subgraph Clients["Connected Applications"]
    WEB["Web State Command Centre<br/>React 19 · Vite 6 · MapLibre · Cesium 3D"]:::client
    FIELD["Field Intelligence App<br/>React Native · Expo · SQLite v1"]:::client
    COMM["Communication App<br/>Kotlin · TRN1 SMS · Wi-Fi Direct Mesh"]:::client
  end

  subgraph Shared["Shared Monorepo Packages (packages/*)"]
    TYPES["@trinetra/shared-types"]:::shared
    VAL["@trinetra/validation (Zod)"]:::shared
    API["@trinetra/api-client"]:::shared
    UI["@trinetra/shared-ui"]:::shared
    CFG["@trinetra/configuration"]:::shared
  end

  LB["Local L7 Load Balancer<br/>Frontend :5175 | Backend :8010"]:::lb

  subgraph Central["Central Backend (Supabase · 16 Migrations)"]
    AUTH["Auth & RBAC<br/>+ 12-Word Attestation"]:::central
    DB["PostgreSQL + PostGIS<br/>Strict RLS Policies"]:::central
    STOR["Private Storage<br/>Signed Media & Rasters"]:::central
    RT["Realtime Subscriptions"]:::central
  end

  subgraph Services["Python Processing & Fusion Services"]
    FUS["Fusion API (:8005–8007)<br/>ONNX + HumAID + WorldPop"]:::service
    GEO["geospatial (:8001)<br/>EPSG:32644 / 4326 · DEM"]:::service
    SAT["satellite (:8002)<br/>Sentinel-1 SAR · Sentinel-2 NDWI"]:::service
    ASSESS["assessment (:8003)<br/>30/25/25/20 · 6D Confidence"]:::service
    AI["ai (:8004)<br/>Grounded Copilot + Guardrails"]:::service
  end

  WEB --> LB --> API
  FIELD --> API
  COMM --> DB
  API --> AUTH
  API --> DB
  API --> STOR
  API --> RT
  LB --> FUS
  DB --> GEO
  DB --> SAT
  DB --> ASSESS
  DB --> AI
```

<details>
<summary><b>📦 Monorepo Directory &amp; Package Breakdown (Click to Expand)</b></summary>

| Path / Package | Role | Key Technologies |
| :--- | :--- | :--- |
| `apps/command-centre` | Unified Andhra Pradesh State Command Centre (`16` operational routes) | React 19, TypeScript, Vite 6, Tailwind v4, MapLibre GL JS, CesiumJS, Leaflet, jsPDF |
| `apps/field-intelligence` | Offline-first Android field officer app (`in.gov.ap.trinetra.field`) | Expo / React Native, `expo-sqlite` (`trinetra_field.db` v1, 8 tables), `expo-file-system`, NetInfo |
| `apps/communication` | Resilient emergency mesh &amp; SMS app (`in.gov.ap.trinetra.communication`) | Native Android Kotlin, Jetpack Compose, Room, WorkManager, OkHttp, `WifiP2pManager` |
| `landing_page` | Editorial Mistral-styled landing &amp; passwordless officer onboarding portal | Static HTML/CSS/JS (`index.html`, `signin.html`) |
| `backend/app` | Live Visakhapatnam Multimodal Fusion &amp; Ranking FastAPI server | FastAPI, Pydantic, `assessment_data.json` |
| `backend/services/geospatial` | Boundary validation, WorldPop population &amp; Copernicus DEM terrain extraction | GeoPandas, Rasterio, Shapely, PyProj (`EPSG:32644` ↔ `EPSG:4326`) |
| `backend/services/satellite` | CDSE discovery, Sentinel-1 SAR &amp; Sentinel-2 optical water/flood pipelines | FastAPI, Rasterio, NumPy, Shapely, HTTPX |
| `backend/services/assessment` | Multimodal evidence deduplication, conflict detection, 0–100 priority &amp; 6D confidence | FastAPI, Pillow, NumPy |
| `backend/services/ai` | Grounded Disaster Response Copilot (`trinetra_copilot`) with injection &amp; PII guards | FastAPI, HTTPX, configurable `TRINETRA_LLM_PROVIDER` |
| `backend/supabase` | 16 ordered SQL migrations (`202612220001`–`0016`), seed data, live E2E verifiers | PostgreSQL + PostGIS, RLS, Storage, Realtime |
| `@trinetra/shared-types` | Canonical entities, enums, DTOs | TypeScript |
| `@trinetra/validation` | Runtime Zod schemas for incidents, GPS, sync, and SMS payloads | Zod |
| `@trinetra/api-client` | Typed Supabase query builders, Storage uploaders, Copilot &amp; assessment callers | `@supabase/supabase-js` |
| `@trinetra/shared-ui` | Accessible severity badges, verification badges, loading/empty/error primitives | React, Tailwind |
| `@trinetra/configuration` | CRS constants, priority weights, environment validators | TypeScript |

</details>

---

## 🧠 AI & ML Models

TRINETRA separates **pre-trained / empirical inference models** from **deterministic safety and scoring logic**, never claiming unverified end-to-end deep-learning accuracy on live feeds.

### 1. Satellite Building Damage Model — `damage-spotter` SiamUNet-ResNet34 (INT8 ONNX)
- **Weights &amp; Runtime:** Pretrained `damage_int8.onnx` (`24.54 MB` / `CC-BY-NC-SA-4.0`, trained on xBD Maxar 0.5m imagery) executed via **ONNX Runtime** (`CUDAExecutionProvider` / `CPUExecutionProvider` on `NVIDIA GeForce RTX 4060 Laptop GPU`).
- **Scoring Formula:**
  $$\text{imageScore} = \frac{0.25 \cdot \text{minor} + 0.60 \cdot \text{major} + 1.00 \cdot \text{destroyed}}{\text{building\_pixels}}$$
- **Measured Hero Pair Benchmarks (`1024 × 1024` tiles):**

| Benchmark Pair | Latency | Building Pixels | Minor / Major / Destroyed | `image_score` |
| :--- | :---: | :---: | :---: | :---: |
| **Palu Tsunami (Indonesia)** | `1826.73 ms` | `415,216` | `1,195` / `38,254` / `260,543` | **`0.683486`** |
| **Santa Rosa Wildfire (USA)** | `1394.82 ms` | `254,861` | `0` / `0` / `223,770` | **`0.878008`** |
| **Hurricane Matthew (Haiti)** | `1212.47 ms` | `320,255` | `302,946` / `5,513` / `0` | **`0.246817`** |

### 2. Crisis Text Urgency Model — `QCRI HumAID` (`TfidfVectorizer + LogisticRegression`)
- **Architecture:** Unigram + bigram TF-IDF vectorizer (`1 + log(tf)` sublinear scaling, L2-normalized) paired with binary Logistic Regression trained via **PyTorch CUDA L-BFGS** on **53,531** training tweets and evaluated on **15,160** held-out test tweets (`8,666` urgent / `6,494` non-urgent).
- **Urgent Class Grouping:** `displaced_people_and_evacuations`, `infrastructure_and_utility_damage`, `injured_or_dead_people`, `missing_or_found_people`, `requests_or_urgent_needs`, `rescue_volunteering_or_donation_effort`.
- **Held-Out Evaluation Metrics:**

| Accuracy | Precision | Recall | F1 Score | ROC-AUC | Confusion Matrix (`TP / TN / FP / FN`) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **`0.8479`** (`84.79%`) | **`0.8789`** | **`0.8511`** | **`0.8648`** | **`0.9262`** | `7,376` / `5,478` / `1,016` / `1,290` |

- **Explainability:** Every prediction returns per-term `tfidf × coef` contributions (e.g., urgent drivers `damage +7.8917`, `donate +6.8730`, `evacuation +5.7706`, `rescue +5.3685`; non-urgent drivers `prayers -4.4573`, `pray -3.6624`, `thoughts -3.6465`).
- **Language Boundary:** Detects Telugu Unicode script (`U+0C00–U+0C7F`) and explicitly sets `telugu_script_detected: true` / `telugu_supported: false` rather than silently misclassifying.

### 3. Field Computer Vision &amp; Narrative Extractors (`backend/services/assessment`)
- **Field Image Baseline (`trinetra-cv-color-texture-baseline v0.1.0`):** Validates `JPEG/PNG/WEBP` integrity and extracts deterministic water-turbidity, smoke, and low-light visual indicators. Supports optional external weights via `TRINETRA_CV_MODEL_PATH`; if `require_external_weights=True` and unset, returns `model_unavailable`. **Never outputs structural safety conclusions** (`structural_safety_conclusion = None`).
- **Deterministic English NLP (`text_analyzer.py`):** Keyword-driven extraction of disaster types (`flooding`, `road_blockage`, `bridge_damage`, `building_damage`, `landslide`, `rescue_requirement`, `medical_emergency`), severity indicators, infrastructure references, and access difficulties.

### 4. AI Disaster Response Copilot (`backend/services/ai` &amp; `/api/copilot/groq`)
- **Grounded RAG + Tool Calling:** Queries TRINETRA records via predefined, RLS-enforced retrieval tools (`get_incident_details`, `get_location_exposure`, `get_communication_messages`, etc.) — **never arbitrary SQL**.
- **LLM Provider Abstraction:** Supports Groq / OpenAI-compatible models (default `openai/gpt-oss-20b` via `/api/copilot/groq` or `TRINETRA_LLM_PROVIDER`) and degrades cleanly to `deterministic_evidence_grounder` when no API key is configured.
- **Safety Guardrails (`security.py`):** Blocks prompt-injection patterns (`ignore previous instructions`, `DROP TABLE`, `SELECT *`), blocks autonomous commands (`dispatch ambulance/NDRF`, `declare evacuation`, `declare building safe`), redacts emails and Indian phone numbers (`[REDACTED_EMAIL]`, `[REDACTED_PHONE]`), and rejects unverified citations via `validate_citations()`.

---

## 📐 Methods &amp; Mathematical Pipelines

### A. Multimodal Fusion, Disagreement Gate &amp; Confidence (`backend/app/fusion.py`)

```mermaid
flowchart LR
  classDef mod fill:#FFE47A,stroke:#111111,color:#111111
  classDef calc fill:#FFAF00,stroke:#111111,color:#111111
  classDef gate fill:#E10500,stroke:#111111,color:#FFFFFF
  classDef ok fill:#1C4E36,stroke:#111111,color:#FAF5EB

  IMG["Imagery Score<br/>(ONNX xBD cells)"]:::mod --> NORM["Weight Normalization<br/>w = [0.50, 0.30, 0.20]<br/>(toggled modalities -> 0)"]:::calc
  TXT["Text Urgency<br/>(HumAID LogReg)"]:::mod --> NORM
  CTX["Context Score<br/>(LGD + WorldPop 2020)"]:::mod --> NORM

  NORM --> PRIO["Priority = Σ w_m · s_m<br/>(drift-reconciled sum)"]:::calc
  PRIO --> CHK{"|Imagery - Text| > 0.35<br/>(both active)?"}:::gate
  CHK -- Yes --> VF["VERIFY FIRST<br/>rankScore = Priority × 0.82<br/>Confidence penalty -0.22"]:::gate
  CHK -- No --> COR["CORROBORATED / SINGLE<br/>rankScore = Priority"]:::ok
```

- **Priority &amp; Drift Reconciliation:** Active weights are normalized to sum to `1.0` (`normalize_weights`), then `Priority = Σ(w_m · s_m)` with any 6-decimal rounding drift absorbed onto the highest-contributing modality so `sum(contributions) == priority`.
- **Disagreement Rule:** When both `imagery` and `text` are enabled and `|Imagery - Text| > 0.35`, the zone is flagged **`VERIFY FIRST`**, discounted via `rankScore = Priority × 0.82`, and penalized `-0.22` in confidence.
- **Separate Confidence Heuristic:**
  $$\text{confidence} = \text{clamp}_{[0.05,\, 0.95]}\!\Big(0.35 \cdot \frac{n_{\text{active}}}{3} + 0.65 \cdot \max(0, 1 - \overline{|\Delta s|}) - \text{penalty}\Big)$$
  Explicitly tagged `is_calibrated_probability: false`.

<details>
<summary><b>🔬 Proxy Ablation Benchmark &amp; Live 8-Mandal Ranking Table (Click to Expand)</b></summary>

Evaluated against `visakhapatnam_proxy_reference_v1` at `threshold = 0.34` (documented proxy benchmark, not field-surveyed ground truth):

```mermaid
xychart-beta
  title "Modality Ablation vs. Visakhapatnam Proxy Reference (threshold = 0.34)"
  x-axis ["Imagery Only", "Text Only", "Context Only", "Fused Multimodal"]
  y-axis "Score (0.0 – 1.0)" 0 --> 1.05
  bar [0.8000, 0.9091, 0.8571, 1.0000]
  line [0.7857, 0.6667, 0.7857, 1.0000]
```
*(Bars = **F1 Score**; Line = **Spearman $\rho$**)*

| Variant | Weights (`I / T / C`) | Precision | Recall | F1 Score | Spearman $\rho$ |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Imagery Only (`damage-spotter` ONNX)** | `1.0 / 0.0 / 0.0` | `1.0000` | `0.6667` | `0.8000` | `0.7857` |
| **Text Only (HumAID TF-IDF + LogReg)** | `0.0 / 1.0 / 0.0` | `1.0000` | `0.8333` | `0.9091` | `0.6667` |
| **Context Only (LGD + WorldPop 2020)** | `0.0 / 0.0 / 1.0` | `0.7500` | `1.0000` | `0.8571` | `0.7857` |
| **Fused Multimodal (Active + Disagreement)** | `0.5 / 0.3 / 0.2` | **`1.0000`** | **`1.0000`** | **`1.0000`** | **`1.0000`** |

**Live Default Mandal Ranking (`/api/ranking`):**

| Rank | Mandal (`zone_id`) | Imagery | Text | Context | Priority | `rank_score` | Confidence | Status |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | **Visakhapatnam (Urban)** (`vzg-4867`) | `1.0000` | `0.9917` | `1.0000` | `0.9975` | `0.9975` | `0.9500` | `CORROBORATED` |
| 2 | **Gajuwaka** (`vzg-4869`) | `0.9982` | `0.9912` | `0.9673` | `0.9899` | `0.9899` | `0.9500` | `CORROBORATED` |
| 3 | **Bheemunipatnam** (`vzg-4865`) | `0.9914` | `0.7199` | `0.4330` | `0.7983` | `0.7983` | `0.7580` | `CORROBORATED` |
| 4 | **Visakhapatnam (Rural)** (`vzg-4866`) | `0.9925` | `0.0043` | `0.4901` | `0.5956` | `0.4884` | `0.3518` | `VERIFY FIRST` |
| 5 | **Pendurthi** (`vzg-4862`) | `0.2426` | `0.7199` | `0.4702` | `0.4313` | `0.3537` | `0.5732` | `VERIFY FIRST` |
| 6 | **Pedagantyada** (`vzg-4868`) | `0.0497` | `0.9911` | `0.5169` | `0.4255` | `0.3489` | `0.3720` | `VERIFY FIRST` |
| 7 | **Padmanabham** (`vzg-4864`) | `0.2556` | `0.0063` | `0.4292` | `0.2155` | `0.2155` | `0.8167` | `CORROBORATED` |
| 8 | **Anandapuram** (`vzg-4863`) | `0.2451` | `0.0056` | `0.3973` | `0.2037` | `0.2037` | `0.8303` | `CORROBORATED` |

</details>

### B. Evidence Fusion, 0–100 Priority &amp; 6D Confidence (`backend/services/assessment`)
- **Deduplication &amp; Staleness (`fuse_evidence`):** Deduplicates exact media via SHA-256 (`checksum_sha256`) and text via normalized SHA-256, flags observations older than `72h` as stale, and preserves opposing `indicates_hazard` pairs as explicit `hazard_presence_disagreement` conflicts.
- **0–100 Priority (`trinetra_priority_v2` in `priority.py`):**
  $$\text{Priority}_{100} = 0.30(\text{Human}) + 0.25(\text{Infrastructure}) + 0.25(\text{Hazard}) + 0.20(\text{Access})$$
  Missing factors are **excluded from the denominator** rather than treated as zero risk.
- **6-Dimension Confidence (`confidence.py`):** `evidence_quality` (`0.55`), `data_completeness` (`0.20`), `geographic_precision` (`0.15`, `<=100m` GPS), `independent_corroboration` (`+0.15` bonus if `>=2` modalities), minus `conflict_penalty` (`min(0.35, 0.20 * conflicts)`) and `stale_penalty` (`min(0.20, 0.10 * stale)`).

### C. Satellite SAR/Optical &amp; Geospatial Processing (`backend/services/{satellite,geospatial}`)
- **Sentinel-1 SAR (`sentinel1.py`):** Boxcar speckle filtering (`3×3`), linear-to-dB conversion (`10 * log10`), dual-date backscatter drop (`>= 3.0 dB`) + single-date threshold (`vv <= -16.0 dB`), terrain slope uncertainty masking (`> 10°`), and explicit ESA SNAP (`gpt/snappy`) boundary for raw SAFE radiometric/orbit calibration.
- **Sentinel-2 Optical (`sentinel2.py`):** Computes $\text{NDWI} = \frac{G - \text{NIR}}{G + \text{NIR}}$ and $\text{MNDWI} = \frac{G - \text{SWIR}}{G + \text{SWIR}}$ with ESA Scene Classification Layer (`SCL`) cloud/shadow masking (`[3, 8, 9, 10]` propagated as `255` invalid, never dry land).
- **Metric Vectorization &amp; Exposure (`flood_analysis.py`, `raster_pipeline.py`):** Polygonizes masks into WGS84 (`EPSG:4326`) MultiPolygons while computing exact metric areas in UTM Zone 44N (`EPSG:32644`) for Andhra Pradesh; clips WorldPop rasters and extracts Copernicus DEM elevation/slope.

### D. Offline-First Field Sync &amp; `TRN1` Multi-Hop Mesh (`apps/field-intelligence` &amp; `apps/communication`)

```mermaid
sequenceDiagram
  autonumber
  participant FO as Field Officer (SQLite / Kotlin)
  participant MESH as Mesh / SMS Relay (TRN1)
  participant SUP as Supabase PostGIS + Storage
  participant WEB as State Command Centre

  FO->>FO: Generate client UUIDv4 + SHA-256 media checksum
  alt Cellular / Internet Available
    FO->>SUP: Dependency-ordered outbox sync + signed Storage upload
  else Dead Zone / Tower Outage
    FO->>MESH: Encode compact TRN1 SMS or Wi-Fi Direct MessageEnvelope (HMAC)
    MESH->>MESH: MultiHopRouter (loop check, hop limit, expiry, priority aging)
    MESH->>SUP: Flush queued payloads at first internet relay node
  end
  SUP-->>WEB: Realtime incident & evidence update -> Operator review
```

---

## 🖥️ Applications &amp; 16 Command Centre Modules

<details>
<summary><b>🗺️ Explore All 16 Command Centre Routes &amp; Connected Apps (Click to Expand)</b></summary>

1. **`overview`** — Statewide disaster situation summary, map, and recent activity.
2. **`live-map`** — Full-canvas MapLibre GL JS situational map with layers, ISRO Bhuvan WMS proxy, and cursor coordinates.
3. **`geographical-intelligence`** — Andhra Pradesh State → District → Mandal → Village hierarchy and spatial lookup.
4. **`satellite-intelligence`** — Sentinel-1 SAR &amp; Sentinel-2 Optical catalogue, NDWI/MNDWI comparison, swipe/side-by-side views, and flood extent.
5. **`evidence-reports`** — Multimodal evidence gallery, private signed media, and verification audit trail.
6. **`analytics`** — Statewide analytics, date-range filtering, CSV export, and printable PDF reports.
7. **`ai-assessment`** — Multimodal ledger + live Visakhapatnam Fusion workspace, weight sliders, `VERIFY FIRST` inspector, and human review workflow.
8. **`copilot`** — Evidence-grounded AI Disaster Response Copilot with conversation persistence and clickable source citations.
9. **`map-3d`** — Cesium 3D GIS terrain, districts, emergency facilities, and disaster fly-to viewer (`/gis-3d/viewer.html`).
10. **`dam-break`** — Reservoir breach scenarios, downstream inundation, and evacuation zones.
11. **`flash-flood`** — Hilly &amp; agency watersheds: rainfall, soil moisture, and slope monitoring.
12. **`heatwave`** — APSDMA 28-district baseline + live Open-Meteo heat index and advisories.
13. **`rainfall-ews`** — Live RainViewer radar playback + 72h forecast &amp; IMD thresholds.
14. **`urban-flood`** — Street-level drainage analysis, flooded roads, and safe emergency routes.
15. **`landslide`** — Ghat &amp; slope susceptibility, soil saturation, and field observations.
16. **`disaster-intelligence`** — Unified multimodal priority-ranked response list with evidence traceability.

**Passwordless 12-Word Attestation Auth (`vite.config.ts`):** Officers enroll via Username + Role (`command_operator`, `field_officer`, `analyst`, `observer`), download a password-locked 12-word attestation PDF, and authenticate by verifying 5–6 random boxes backed by HMAC-SHA256 internal credentials in Supabase Auth.

</details>

---

## ⚖️ Local Hosting &amp; L7 Load Balancer

TRINETRA includes a **zero-dependency Node.js L7 Load Balancer** ([scripts/local-lb.mjs](scripts/local-lb.mjs)) implementing **least-connections with round-robin tie-breaking**, active 5-second health checks, automatic recovery, passive failover retries, WebSocket upgrade forwarding, and live JSON observability (`/_lb/status`).

```mermaid
flowchart LR
  classDef entry fill:#FFD02F,stroke:#111111,color:#111111,stroke-width:2px
  classDef lb fill:#FA500F,stroke:#111111,color:#FFFFFF,stroke-width:2px
  classDef node fill:#141414,stroke:#FFAF00,color:#FAF5EB

  U["Browser / Client<br/>http://127.0.0.1:5175"]:::entry --> FLB["Frontend L7 LB<br/>:5175 (/_lb/status)"]:::lb
  FLB --> FE1["Command Centre #1<br/>:5176 (vite preview)"]:::node
  FLB --> FE2["Command Centre #2<br/>:5177 (vite preview)"]:::node
  FE1 --> BLB["Backend L7 LB<br/>:8010 (/lb/status)"]:::lb
  FE2 --> BLB
  BLB --> BE1["Fusion FastAPI #1<br/>:8005"]:::node
  BLB --> BE2["Fusion FastAPI #2<br/>:8006"]:::node
  BLB --> BE3["Fusion FastAPI #3<br/>:8007"]:::node
```

<details>
<summary><b>🔧 Load Balancer Endpoints, Headers &amp; Environment Overrides (Click to Expand)</b></summary>

- **Entrypoint URLs:**
  - Command Centre: `http://127.0.0.1:5175/`
  - Landing Portal: `http://127.0.0.1:5175/landing/index.html`
  - 3D GIS Viewer: `http://127.0.0.1:5175/gis-3d/viewer.html`
  - Live Load Balancer Pool Status: `http://127.0.0.1:5175/_lb/status` &amp; `http://127.0.0.1:8010/lb/status`
- **Observability Response Headers:**
  - `X-Trinetra-LB`: pool name (`command-centre-pool` / `fusion-backend-pool`)
  - `X-Trinetra-Frontend-Upstream`: `127.0.0.1:5176` or `5177`
  - `X-Trinetra-Backend-Upstream`: `127.0.0.1:8005`, `8006`, or `8007`
- **Configurable Env Vars:** `LB_HOST`, `FRONTEND_LB_PORT`, `FRONTEND_UPSTREAMS`, `BACKEND_LB_PORT`, `BACKEND_UPSTREAMS`, `FUSION_API_URL`.

</details>

---

## 🛰️ Datasets &amp; Provenance

| Layer / Dataset | Location | Size / Scale | Licence &amp; Purpose |
| :--- | :--- | :---: | :--- |
| **Processed Fusion &amp; Models** | [data/actual/assessment_data.json](data/actual/assessment_data.json) | `7.93 MB` | 8 Visakhapatnam mandals, ONNX outputs, HumAID weights &amp; metrics |
| **Provenance Registry** | [data/sources.json](data/sources.json) | `8.7 KB` | 11 tracked model, tile, tweet, raster, and boundary records |
| **QCRI HumAID Tweets** | `~/.cache/trinetra-fusion/humaid_*.parquet` | `53.5k` train / `15.2k` test | `CC-BY-NC-SA-4.0` — English crisis urgency classifier |
| **`damage-spotter` ONNX &amp; xBD Tiles** | `~/.cache/trinetra-fusion/damage_int8.onnx` | `25.7 MB` + 3 pairs | `CC-BY-NC-SA-4.0` — Palu, Santa Rosa, Hurricane Matthew tiles |
| **WorldPop 2020 India Raster** | `~/.cache/trinetra-fusion/ind_ppp_2020_1km_Aggregated_UNadj.tif` | `18.3 MB` | `CC-BY-4.0` — 1km UN-adjusted population context |
| **LGD Visakhapatnam Boundaries** | `~/.cache/trinetra-fusion/lgd_visakhapatnam_subdistricts.geojson` | `161.6 KB` | Open Gov / LGD — 8 Visakhapatnam mandals (`dist_lgd=520`) |
| **3D GIS &amp; AP Vector Layers** | `apps/command-centre/public/gis-3d/data/` | `20` GeoJSON/JSON files | Districts, police stations, hospitals, roads, buildings, railways |
| **Database Seed** | [backend/supabase/seed/seed.sql](backend/supabase/seed/seed.sql) | SQL | Initial roles, geography, and operational seed records |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** `>=20` &amp; **pnpm** `>=9`
- **Python** `3.11+` / `3.12` (with `uv` for `backend/services/*`)
- **Supabase CLI** `2.84+` + Docker (for local Supabase) or a linked Supabase project in `.env.local`
- **JDK 17+ &amp; Android SDK** (for `apps/field-intelligence` &amp; `apps/communication`)

### 1. Environment &amp; Dependencies
```bash
cp .env.example .env.local   # Configure Supabase URL/keys (never commit .env.local)
pnpm install
```

### 2. Run Locally (Single Instance or Load-Balanced Cluster)
<details>
<summary><b>▶️ Launch Commands (PowerShell / Bash) — Click to Expand</b></summary>

**Option A — Multi-Instance Load-Balanced Stack (`5175` + `8010`):**
```powershell
# 1. Build Command Centre bundle
cd apps/command-centre
node ./node_modules/vite/bin/vite.js build
cd ../..

# 2. Start 3 Fusion FastAPI workers (8005, 8006, 8007)
python -m uvicorn backend.app.fusion:app --host 127.0.0.1 --port 8005
python -m uvicorn backend.app.fusion:app --host 127.0.0.1 --port 8006
python -m uvicorn backend.app.fusion:app --host 127.0.0.1 --port 8007

# 3. Start 2 Command Centre preview workers (5176, 5177) pointing at Backend LB (:8010)
$env:FUSION_API_URL = 'http://127.0.0.1:8010'
node apps/command-centre/node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5176 --strictPort
node apps/command-centre/node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5177 --strictPort

# 4. Start the L7 Load Balancer (Frontend :5175, Backend :8010)
node scripts/local-lb.mjs
```

**Option B — Single Dev Instance:**
```bash
python -m uvicorn backend.app.fusion:app --host 127.0.0.1 --port 8000
pnpm --filter @trinetra/command-centre dev
```

**Optional — Rebuild Real Dataset Artifact (CUDA GPU):**
```bash
python ml/build_actual_data.py
```

</details>

---

## 📊 Verification &amp; Release Status

**Status:** `v1.0.0-rc1` (**Conditionally Production Ready** — see [PROJECT_STATUS.md](PROJECT_STATUS.md) &amp; [CHANGELOG.md](CHANGELOG.md))

<details>
<summary><b>✅ Test Suites, API Contracts &amp; Proof Artifacts (Click to Expand)</b></summary>

- **Downloadable PDF Report:** [TRINETRA_Model_Metrics_Report.pdf](docs/proof/TRINETRA_Model_Metrics_Report.pdf)
- **Markdown &amp; JSON Proof:** [fusion-metrics-test.md](docs/proof/fusion-metrics-test.md) · [fusion-metrics.json](docs/proof/fusion-metrics.json)
- **Run Automated Verification:**
  ```bash
  pnpm typecheck
  pnpm test
  pnpm build
  pytest backend/tests/test_fusion.py
  ```
- **Service Suites (`backend/services/*`):** `geospatial` (`6/6`), `satellite` (`4/4`), `assessment` (`5/5`), `ai` (`4/4`) via `uv run pytest`.
- **Android Build (`apps/communication`):** `gradle testDebugUnitTest assembleDebug` (`app-debug.apk`).
- **Key Docs:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [DATABASE.md](docs/DATABASE.md) · [API_CONTRACTS.md](docs/API_CONTRACTS.md) · [SECURITY.md](docs/SECURITY.md) · [DATA_SOURCES.md](docs/DATA_SOURCES.md) · [DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)

</details>

---

## 🤝 Contributing

Contributions follow the engineering conventions defined in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

### Branching &amp; Pull Request Workflow
1. **Protected `main`:** Develop on scoped branches rather than committing directly to `main`:
   - Feature branches: `feat/P<nn>-<module>-<short-desc>` (e.g., `feat/P02-supabase-core-schema`)
   - Bugfix branches: `fix/<module>-<short-desc>`
2. **Pre-PR Quality Gates:**
   - Monorepo type &amp; unit checks pass: `pnpm typecheck`, `pnpm test`, `pnpm build`
   - Any migration under `backend/supabase/migrations/` (`YYYYMMDDHHMMSS_<description>.sql`) updates [docs/DATABASE.md](docs/DATABASE.md) and includes RLS verification tests
   - Python services (`backend/services/*`) pass `uv run pytest` and `ruff` (line length `100`)

<details>
<summary><b>🧭 Ownership Areas, Coding Standards &amp; Logging Rules (Click to Expand)</b></summary>

#### Six-Role Ownership Model
| Role | Primary Ownership |
| :--- | :--- |
| **Platform &amp; Backend Lead** | `backend/supabase/` (migrations, RLS, Auth, Storage, Edge Functions), `packages/configuration` |
| **Web Command Centre Lead** | `apps/command-centre/`, `packages/shared-ui`, MapLibre GL JS / Cesium integration |
| **Shared Contracts &amp; Sync Engineer** | `packages/shared-types`, `packages/validation`, `packages/api-client`, offline sync engine |
| **Field Mobile Engineer** | `apps/field-intelligence/` (React Native, Expo, SQLite, camera/GPS) |
| **Resilient Comms Engineer** | `apps/communication/` (Native Android Kotlin, Wi-Fi Direct, SMS, store-and-forward) |
| **Geospatial, Satellite &amp; AI Engineer** | `backend/services/` (`geospatial`, `satellite`, `assessment`, `ai` in Python/FastAPI) |

#### Language, API &amp; Logging Conventions
- **TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`; `kebab-case.ts` / `PascalCase.tsx`; packages named `@trinetra/<name>`.
- **SQL / PostgreSQL:** `snake_case` for all tables, columns, indexes, and functions.
- **Python 3.12 (`uv`):** `snake_case` modules/functions, `PascalCase` Pydantic models, full type hints on public functions.
- **Kotlin (`apps/communication`):** `ktlint` style under package `in.gov.ap.trinetra.communication`.
- **Standard API Envelope:** `{ ok, data | error, meta: { request_id, timestamp } }` using canonical `ERROR_CODES` from `@trinetra/configuration`.
- **Structured Logging:** Emit JSON (`timestamp`, `level`, `service`, `request_id`, `event`) and **never** log JWTs, `SUPABASE_SERVICE_ROLE_KEY`, credentials, or private media URLs.

</details>

---

## 📜 Licensing

TRINETRA uses a **dual-boundary licensing structure** separating first-party platform code from third-party pretrained models and external geospatial/crisis datasets:

- **TRINETRA Platform Source Code:** Licensed under the **[MIT License](LICENSE)**.
- **Pretrained Models &amp; External Datasets:** Governed by their respective upstream licences — notably **`CC-BY-NC-SA-4.0` (non-commercial use only)** for the `damage-spotter` ONNX weights, xBD benchmark tiles, and QCRI HumAID datasets.

<details>
<summary><b>📄 Full Third-Party Model &amp; Dataset Licence Matrix (Click to Expand)</b></summary>

| Asset / Dataset | Upstream Provider | Licence | Commercial Use / Notes |
| :--- | :--- | :--- | :--- |
| **TRINETRA Source Code** | Project Contributors | [`MIT`](LICENSE) | Permissive open-source code licence |
| **`damage-spotter` INT8 ONNX &amp; xBD Tiles** | `Ghongha007/damage-spotter` (xBD) | `CC-BY-NC-SA-4.0` | **Non-commercial only** (example repo code MIT) |
| **QCRI HumAID-all Crisis Tweets** | QCRI | `CC-BY-NC-SA-4.0` | **Non-commercial only** |
| **WorldPop India 2020 (100m / 1km)** | WorldPop | `CC-BY-4.0` | Attribution required |
| **Microsoft Global Building Footprints** | Microsoft | `CDLA-Permissive-2.0` | Attribution &amp; footprint-only caveat |
| **OpenStreetMap Roads / Facilities** | OpenStreetMap / Geofabrik | `ODbL 1.0` | Share-alike &amp; attribution |
| **Copernicus Sentinel-1/2 &amp; DEM GLO-30** | ESA / Copernicus | Copernicus Open Access | Open access; registration required for bulk downloads |
| **LGD / BharatLAS Subdistrict Boundaries** | Gov. of India / LGD | Open Government / LGD Reference | Official planning reference |

See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and [data/sources.json](data/sources.json) for full attribution and operational boundaries.

</details>
