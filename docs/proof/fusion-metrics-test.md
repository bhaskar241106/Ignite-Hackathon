# TRINETRA Multimodal Fusion — Metrics & Verification Report

**Generated:** 2026-12-22T22:20:15Z  
**Hardware:** NVIDIA GeForce RTX 4060 Laptop GPU (`CUDAExecutionProvider` + PyTorch `2.5.1+cu121`)  
**Raw JSON Artifact:** [fusion-metrics.json](file:///c:/Users/bhaskar/Desktop/Ignite-Trinetra/docs/proof/fusion-metrics.json)  
**Claims Boundary:** No team-trained deep models, no live satellite/field feeds, and no field-validated ground truth are claimed. Confidence is an uncalibrated evidence-agreement heuristic (`is_calibrated_probability = false`).

---

## 1. Summary Verification Table

| Metric | Result | Expected / Reference | Pass / Fail | Evidence File / API / Test |
| :--- | :--- | :--- | :--- | :--- |
| **Test 1a:** Palu 1024×1024 ONNX GPU `imageScore` | `0.683486` (`1596.18 ms`) | `~0.684` (`\|Δ\| ≤ 0.02`; actual `0.000514`) | **PASS** | `ml/build_actual_data.py`, `fusion-metrics.json` |
| **Test 1b:** Santa Rosa 1024×1024 ONNX GPU `imageScore` | `0.878008` (`1371.85 ms`) | `~0.878` (`\|Δ\| ≤ 0.02`; actual `0.000008`) | **PASS** | `ml/build_actual_data.py`, `fusion-metrics.json` |
| **Test 1c:** Matthew 1024×1024 ONNX GPU `imageScore` | `0.246817` (`1214.33 ms`) | `~0.247` (`\|Δ\| ≤ 0.02`; actual `0.000183`) | **PASS** | `ml/build_actual_data.py`, `fusion-metrics.json` |
| **Test 2a:** HumAID held-out test metrics | `P=0.8788, R=0.8516, F1=0.8650, AUC=0.9261` (`15,160` test / `53,531` train) | Held-out evaluation on `QCRI/HumAID-all` test parquet | **PASS** | `data/actual/assessment_data.json`, `fusion-metrics.json` |
| **Test 2b:** Judge report severity ordering | Severe `0.551170` (`urgent=true`) vs Safe `0.144067` (`urgent=false`) | Severe must score higher than safe | **PASS** | `POST /api/reports`, `fusion-metrics.json` |
| **Test 3a:** Fusion calculation fixture (`0.92, 0.90, 0.80` @ `0.50/0.30/0.20`) | `0.460 + 0.270 + 0.160 = 0.890` | `0.460 + 0.270 + 0.160 = 0.890` | **PASS** | `backend/app/fusion.py`, `fusion-metrics.json` |
| **Test 3b:** Zone contributions sum to `priority` | Max `\|sum(contribs) - priority\| = 0.0` across all 8 zones | Within `0.01` for every zone | **PASS** | `POST /api/ranking`, `backend/tests/test_fusion.py` |
| **Test 4:** Ranking eval @ `threshold=0.50` vs `visakhapatnam_proxy_reference_v1` | `P=1.0000, R=0.5000, F1=0.6667`, `TP=3, FP=0, FN=3, TN=2`, `Spearman=1.0000`, `disagreements=3` | Proxy benchmark reference (not field validation) | **PARTIAL** | `POST /api/ablation`, `POST /api/ranking` |
| **Test 5:** Modality ablation (`imagery` / `text` / `context` / `fused` @ `0.50`) | F1: `0.8000` / `0.9091` / `0.6667` / `0.6667`; Spearman: `0.7857` / `0.6667` / `0.7857` / `1.0000`; 4 distinct orders | Modalities must change ranking | **PASS** | `POST /api/ablation`, `fusion-metrics.json` |
| **Test 6a:** Disagreement rule (`\|Img - Txt\| > 0.35`) | 3 zones flagged `VERIFY FIRST`; `rankScore = priority × 0.82` exact; `-0.22` confidence penalty | `rankScore = priority * 0.82` + explanation | **PASS** | `POST /api/ranking`, `backend/tests/test_fusion.py` |
| **Test 6b:** Judge-injected disagreement re-rank | `Visakhapatnam (Urban)` drops `#1 (0.997507)` → `#3 (0.609440, VERIFY FIRST)`; `Gajuwaka` becomes `#1 (0.989919)` | Live re-rank & `VERIFY FIRST` triggered | **PASS** | `POST /api/ranking` (`report_overrides`) |
| **Test 7:** Confidence filter (`70%`, `90%`) + weights/toggle export | `70%`: `5/5/5` match; `90%`: `2/2/2` match; custom `55%`: `7/7/7` match; 100% LGD `Polygon` | Ranking = CSV rows = GeoJSON features | **PASS** | `POST /api/ranking`, `/api/export/csv`, `/api/export/geojson` |
| **Test 8a:** Storage & Backend RAM | `data/`: `7.57 MB`; cache/model: `49.829 MB` (`damage_int8.onnx` `24.538 MB`); RSS RAM: `61.07 MB` | Measured on disk & live `uvicorn` process | **PASS** | `fusion-metrics.json`, `psutil` |
| **Test 8b:** Latency, Build Time & Test Counts | Median `/api/ranking`: `86.25 ms`; Vite build: `10,380 ms` (`vite 8.68 s`); `6/6` fusion pytest, `5/5` assessment pytest, `31/31` Vitest | 0 failing tests / 0 build errors | **PASS** | `pytest`, `vitest`, `tsc && vite build` |

---

## 2. Raw Outputs

### 2.1 ONNX GPU Imagery Inference (`damage_int8.onnx`, `CUDAExecutionProvider`)

- **Device:** `NVIDIA GeForce RTX 4060 Laptop GPU`
- **Formula:** `imageScore = (0.25 * minor + 0.60 * major + 1.00 * destroyed) / building_pixels`

| Pair ID | Resolution | Inference Time | Building Pixels | No Damage Share | Minor Share | Major Share | Destroyed Share | `imageScore` | Expected | Deviation |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `palu` | `1024x1024` | `1596.18 ms` | `415,216` | `0.2775` (`115,224`) | `0.0029` (`1,195`) | `0.0921` (`38,254`) | `0.6275` (`260,543`) | `0.683486` | `~0.684` | `0.000514` |
| `santa-rosa` | `1024x1024` | `1371.85 ms` | `254,861` | `0.1220` (`31,091`) | `0.0000` (`0`) | `0.0000` (`0`) | `0.8780` (`223,770`) | `0.878008` | `~0.878` | `0.000008` |
| `matthew` | `1024x1024` | `1214.33 ms` | `320,255` | `0.0368` (`11,796`) | `0.9460` (`302,946`) | `0.0172` (`5,513`) | `0.0000` (`0`) | `0.246817` | `~0.247` | `0.000183` |

### 2.2 HumAID Held-Out Test & Judge Report Inference

- **Training Split:** `53,531` rows (`train-00000-of-00001.parquet`)
- **Held-Out Test Split:** `15,160` rows (`test-00000-of-00001.parquet`)
- **Held-Out Metrics:** `Precision = 0.8788`, `Recall = 0.8516`, `F1 = 0.8650`, `Accuracy = 0.8480`, `ROC AUC = 0.9261`
- **Confusion Matrix:** `TP = 7,380`, `FP = 1,018`, `FN = 1,286`, `TN = 5,476`
- **Judge Report 1 (Severe):** `"hospital isolated people trapped water rising"` → `text_score = 0.551170` (`predicted_urgent = true`, `4.12 ms`)
  - Top terms (`tfidf × coef`): `people` (`+0.4578`), `water` (`-0.4009`), `hospital` (`+0.2953`), `trapped` (`+0.1487`), `isolated` (`+0.0582`), `rising` (`+0.0456`)
- **Judge Report 2 (Non-Severe):** `"area safe water receding roads normal"` → `text_score = 0.144067` (`predicted_urgent = false`, `2.38 ms`)
  - Top terms (`tfidf × coef`): `safe` (`-0.6089`), `water` (`-0.4973`), `normal` (`-0.2566`), `roads` (`-0.0303`), `area` (`+0.0104`)

### 2.3 Top 3 Zones & Modality Ablation (vs `visakhapatnam_proxy_reference_v1` at `threshold = 0.50`)

**Named Reference:** `visakhapatnam_proxy_reference_v1` (benchmark proxy computed from real xBD cell severity, HumAID urgency, and WorldPop exposure — **not field validation**).

- **Top 3 Zones (Default `0.50/0.30/0.20`):**
  1. `Visakhapatnam (Urban)`: `priority = 0.997507`, `rank_score = 0.997507`, `confidence = 0.9500`, `CORROBORATED`
  2. `Gajuwaka`: `priority = 0.989919`, `rank_score = 0.989919`, `confidence = 0.9500`, `CORROBORATED`
  3. `Bheemunipatnam`: `priority = 0.798274`, `rank_score = 0.798274`, `confidence = 0.7580`, `CORROBORATED`
- **Fused Confusion Matrix @ `0.50`:** `TP = 3, FP = 0, FN = 3, TN = 2`, `disagreement_count = 3`

| Variant | Precision | Recall | F1 | Spearman ρ | Top Zone | Distinct Ranking Order (1→8) |
| :--- | ---: | ---: | ---: | ---: | :--- | :--- |
| `imagery` | `1.0000` | `0.6667` | `0.8000` | `0.7857` | `Visakhapatnam (Urban)` | Urban, Gajuwaka, Rural, Bheemunipatnam, Padmanabham, Anandapuram, Pendurthi, Pedagantyada |
| `text` | `1.0000` | `0.8333` | `0.9091` | `0.6667` | `Visakhapatnam (Urban)` | Urban, Gajuwaka, Pedagantyada, Bheemunipatnam, Pendurthi, Padmanabham, Anandapuram, Rural |
| `context` | `1.0000` | `0.5000` | `0.6667` | `0.7857` | `Visakhapatnam (Urban)` | Urban, Gajuwaka, Pedagantyada, Rural, Pendurthi, Bheemunipatnam, Padmanabham, Anandapuram |
| `fused` | `1.0000` | `0.5000` | `0.6667` | `1.0000` | `Visakhapatnam (Urban)` | Urban, Gajuwaka, Bheemunipatnam, Rural, Pendurthi, Pedagantyada, Padmanabham, Anandapuram |

### 2.4 Disagreement List (`|Imagery - Text| > 0.35`, `VERIFY FIRST`) & Judge Re-Rank

| Mandal (`zone_id`) | Imagery | Text | `\|Img - Txt\|` | Priority | `rankScore` (`×0.82`) | Conf Before → After Penalty | Explanation |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| `Visakhapatnam (Rural)` (`vzg-4866`) | `0.9925` | `0.0043` | `0.9882` | `0.595583` | `0.488378` | `0.5718` → `0.3518` (`-0.22`) | `VERIFY FIRST: Imagery score (0.993) and Text urgency (0.004) diverge by 0.988 (> 0.35). Priority 0.596 was discounted by 0.82x to rankScore 0.488. Human verification required before action.` |
| `Pendurthi` (`vzg-4862`) | `0.2426` | `0.7199` | `0.4773` | `0.431329` | `0.353690` | `0.7932` → `0.5732` (`-0.22`) | `VERIFY FIRST: Imagery score (0.243) and Text urgency (0.720) diverge by 0.477 (> 0.35). Priority 0.431 was discounted by 0.82x to rankScore 0.354. Human verification required before action.` |
| `Pedagantyada` (`vzg-4868`) | `0.0497` | `0.9911` | `0.9414` | `0.425530` | `0.348935` | `0.5921` → `0.3720` (`-0.22`) | `VERIFY FIRST: Imagery score (0.050) and Text urgency (0.991) diverge by 0.941 (> 0.35). Priority 0.426 was discounted by 0.82x to rankScore 0.349. Human verification required before action.` |

- **Injected Judge Disagreement (`Visakhapatnam (Urban)`, `report_overrides={"vzg-4867": "area safe water receding roads normal"}`):**
  - **Before:** `#1`, `text=0.9917`, `priority=0.997507`, `rankScore=0.997507`, `confidence=0.9500`, `CORROBORATED`
  - **After:** `#3`, `text=0.1441`, `priority=0.743220`, `rankScore=0.609440` (`0.82×`), `confidence=0.4091`, **`VERIFY FIRST`** (`|1.000 - 0.144| = 0.856`)
  - **Re-Ranked Top 4:** `#1 Gajuwaka (0.990)`, `#2 Bheemunipatnam (0.798)`, `#3 Visakhapatnam (Urban) (0.609)`, `#4 Visakhapatnam (Rural) (0.488)`

### 2.5 Confidence Filters & State-Aware Exports

| Filter / State Case | Ranking Zones | CSV Rows | GeoJSON Features | Real LGD Polygons (Vertex Counts) | Counts Match |
| :--- | ---: | ---: | ---: | :--- | :--- |
| `min_confidence = 0.70` (`70%`) | `5` | `5` | `5` | 5 `Polygon` (`700, 583, 1441, 1267, 1044`) | **Yes** |
| `min_confidence = 0.90` (`90%`) | `2` | `2` | `2` | 2 `Polygon` (`700, 583`) | **Yes** |
| Weights `0.6/0.3/0.2`, `text=false` (`0.75/0/0.25`), `min_confidence=0.55` | `7` | `7` | `7` | 7 `Polygon` (`700, 583, 992, 466, 1267, 1044, 126`) | **Yes** |

### 2.6 Performance, Storage & Suite Results

- **Storage:** `data/` = `7.57 MB` (`assessment_data.json` = `7.562 MB`, `sources.json` = `8,700` bytes); `~/.cache/trinetra-fusion` = `49.829 MB` (`damage_int8.onnx` = `24.538 MB`).
- **Backend RSS RAM (`uvicorn`):** `61.07 MB`
- **Live `POST /api/ranking` Latency:** `[124.56, 86.25, 62.68, 90.17, 83.23] ms` → **median `86.25 ms`**
- **Frontend Build (`tsc -p tsconfig.json --noEmit && vite build`):** `10,380 ms` total (`vite built in 8.68 s`), exit `0`
- **Automated Tests:**
  - `backend/tests/test_fusion.py`: `6 passed, 0 failed` (`3,788 ms` wall time; pytest `0.95 s`)
  - `backend/services/assessment/tests/test_assessment_engine.py`: `5 passed, 0 failed` (`0.42 s`)
  - `apps/command-centre` Vitest: `14 files, 31 passed, 0 failed` (`11,392 ms` wall time; Vitest `9.88 s`)

---

## 3. Proven vs Partial vs Failed

### Proven
- Real `damage_int8.onnx` GPU inference (`CUDAExecutionProvider`) matches all 3 xBD hero pair references within `0.000514` (`<< 0.02`).
- Real HumAID TF-IDF + Logistic Regression achieves `F1 = 0.8650` (`P = 0.8788, R = 0.8516`) on `15,160` held-out test tweets and scores severe reports (`0.551170`) substantially higher than safe reports (`0.144067`) with explainable TF-IDF × coefficient terms.
- Fusion calculation fixture (`0.890`) and all 8 zone contribution sums match `priority` with `0.0` drift (`<= 0.01`).
- Ablation proves single modalities change the ranking across 4 distinct orders, while the fused model achieves `Spearman = 1.0000` against `visakhapatnam_proxy_reference_v1`.
- Disagreement detection (`|Imagery - Text| > 0.35`) triggers `VERIFY FIRST`, `rankScore = priority * 0.82`, `-0.22` confidence penalty, and live judge-report re-ranking.
- Confidence filtering (`70%`, `90%`) and custom weight/toggle state propagate 1:1 across `/api/ranking`, `/api/export/csv`, and `/api/export/geojson` with real LGD polygons.
- All backend/frontend test suites (`6 + 5 + 31 = 42` tests) and production build pass with `0` failures.

### Partial
- **Ranking Precision/Recall/F1 at `threshold = 0.50` vs `visakhapatnam_proxy_reference_v1`:** Measured `P=1.0000, R=0.5000, F1=0.6667` (`TP=3, FP=0, FN=3, TN=2`, `Spearman=1.0000`). Marked partial because (1) `visakhapatnam_proxy_reference_v1` is a documented proxy benchmark reference, not field-validated ground truth, and (2) its positive reference flag was defined at `proxy_severity_score >= 0.34` (6 positives), yielding 3 false negatives when cut at `0.50` (`Visakhapatnam (Rural)` `0.4884`, `Pendurthi` `0.3537`, `Pedagantyada` `0.3489`).
- **Live UI Filter/Export Click Check:** Live browser verification exercised the dashboard workspace, `VERIFY FIRST` zone selection, and Ablation/Audit tabs, while the `70%`/`90%` confidence filter and CSV/GeoJSON export parity were proven via live HTTP API calls and automated tests rather than separate UI click captures in this test-only pass.

### Failed
- None (`0` failed test assertions across Tests 1–8, `0` pytest/Vitest failures, `0` build errors).
