# TRINETRA — API Contract Strategy

---

## 1. Shared API Client (`@trinetra/api-client`)

Frontend (`apps/command-centre`) and mobile (`apps/field-intelligence`) applications access Supabase through `@trinetra/api-client`:

- **Factory:** `createTrinetraSupabaseClient({ url, anonKey }, customStorage?)` — accepts **only** public `anon` credentials (with optional `AsyncStorage` adapter for React Native); never `service_role`.
- **Client Wrapper (`TrinetraApiClient`):**
  - **Auth:** `signInWithPassword`, `signOut`, `getSession`, `requestPasswordReset`
  - **Incidents:** `listIncidents({ limit, offset, disasterEventId })`, `createIncident(input)`
  - **Evidence & Media:** `listIncidentMedia(incidentId)`, `getSignedMediaUrl(bucket, path, expiresInSeconds)`
  - **Assessments:** `listAssessmentResults(assessmentRunId, { limit, offset })`
  - **Geography & Spatial RPCs (P03):** `listDistricts`, `listMandalsByDistrict`, `listVillagesByMandal`, `getAdminBoundariesGeoJson({ level, parentId, simplifyTolerance, bbox })`, `locateAdminHierarchy(lon, lat)`, `searchAdminUnits(query, level, limit)`
  - **Command Centre Overview & Realtime (P04):** `getCurrentUserContext()`, `getOverviewSituationCounts()`, `listRecentIncidents(limit)`, `listDisasterEvents(params)`, `searchGlobal(query)`, `subscribeToIncidents(onEvent)`
  - **Incident Management, Evidence & Analytics (P05):** `listIncidentCategories()`, `listIncidentsFiltered(filters)`, `getIncidentDetail(incidentId)`, `updateIncidentWorkflow(input)`, `listEvidenceRecords(params)`, `listEvidenceVerificationHistory(evidenceId)`, `verifyEvidenceRecord(input)`, `getAnalyticsReport(dateRange)`
  - **Field Intelligence Media & Observations (P07):** `validateMediaForBucket(mediaType, mimeType, byteSize)`, `uploadIncidentEvidenceMedia(input)` (private Storage + `evidence_records` + `incident_media`), `submitFieldObservationRecord(input)` (`evidence_records` with `source_type: 'text_report'`)
  - **External Datasets & Spatial Exposure (P09):** `listExternalDatasets()`, `getLocationExposureSummary(lon, lat, radiusM)`
  - **Satellite Intelligence (P10):** `listSatelliteProducts(params)`, `listSatelliteProcessingRuns(params)`, `listFloodExtentResults(params)`, `listWaterChangeResults(params)`; Python FastAPI `backend/services/satellite`: `GET /health`, `POST /discover`
  - **Multimodal AI Assessment (P11):** `getActiveAssessmentConfig()`, `listMultimodalAssessments(params)`, `listAssessmentReviews(resultId)`, `submitAssessmentReview(input)`; Python FastAPI `backend/services/assessment` (`v0.2.0`): `GET /health`, `POST /assess` (0–100 priority factor scores, `factor_contributions`, `missing_factors`, `confidence_breakdown`, `scoring_methodology`).
  - **AI Disaster Response Copilot (P12):** `listCopilotConversations()`, `createCopilotConversation(userId, title, contextIncidentId?)`, `archiveCopilotConversation(conversationId)`, `listCopilotMessages(conversationId)`, `askCopilot(input)`, `submitCopilotFeedback(input)`; Python FastAPI `backend/services/ai`: `GET /health`, `POST /copilot/query`.
  - **Emergency Communication Sync (P13):** Native Android Kotlin `InternetSyncTransport` -> Supabase REST `/rest/v1/communication_messages` with `Prefer: resolution=ignore-duplicates` idempotency, `communication_devices`, `communication_delivery_events`, `communication_relay_events`, and `communication_acknowledgements`.

---

## 2. Standard API Envelope & Pagination

All wrapper methods return `ApiResponse<T>` from `@trinetra/shared-types`:

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "request_id": "uuid",
    "timestamp": "2026-12-22T10:00:00Z"
  }
}
```

Errors use `ERROR_CODES` from `@trinetra/configuration` (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `DUPLICATE_IGNORED`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`).

Pagination is bounded via `normalizePagination({ limit, offset })` (`limit` clamped to `1..100`, default `25`; `offset >= 0`).
