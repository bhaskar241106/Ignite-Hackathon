# TRINETRA — Database Architecture

**Engine:** Supabase PostgreSQL + PostGIS (`extensions.postgis`, `extensions.pgcrypto`)  
**Primary Key Strategy:** UUID (`gen_random_uuid()` server-side, client-generated UUIDv4 for offline incidents)  
**Coordinate Reference Systems:** `EPSG:4326` (storage/interchange), `EPSG:32644` (metric calculations in AP)

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
  profiles ||--o{ user_roles : has
  roles ||--o{ user_roles : assigned_as
  roles ||--o{ role_permissions : grants
  user_permissions ||--o{ role_permissions : granted_by
  profiles ||--o{ user_activity : logs

  states ||--o{ districts : contains
  districts ||--o{ mandals : contains
  mandals ||--o{ villages : contains

  disaster_events ||--o{ incidents : groups
  incident_categories ||--o{ incidents : classifies
  profiles ||--o{ incidents : reports
  incidents ||--o{ incident_status_history : tracks
  incidents ||--o{ incident_assignments : assigns

  incidents ||--o{ incident_media : attaches
  incidents ||--o{ evidence_records : supported_by
  evidence_records ||--o{ incident_media : backs
  evidence_records ||--o{ evidence_verification : verified_by
  evidence_records ||--o{ evidence_provenance : traced_by

  disaster_events ||--o{ assessment_runs : triggers
  model_registry ||--o{ assessment_runs : uses
  assessment_runs ||--o{ assessment_results : produces
  assessment_results ||--o{ assessment_evidence_links : cites
  evidence_records ||--o{ assessment_evidence_links : linked_in
  assessment_results ||--|| response_priorities : ranked_by
```

---

## 2. Implemented Migrations (`backend/supabase/migrations/`)

1. `202612220001_extensions_and_helpers.sql` — Enables `postgis` and `pgcrypto` in `extensions`, defines `public.set_updated_at()`.
2. `202612220002_identity_and_rbac.sql` — `profiles`, `roles`, `user_permissions`, `role_permissions`, `user_roles`, `user_activity`, `SECURITY DEFINER` helpers (`has_role`, `has_any_role`, `is_state_admin`), and `handle_new_auth_user()` trigger (assigns default `observer` role).
3. `202612220003_geography_foundation.sql` — `states`, `districts`, `mandals`, `villages` with UUID PKs, FKs, `GIST` spatial indexes on `boundary_geom` (`geometry(MultiPolygon, 4326)`). No fake official boundaries inserted.
4. `202612220004_disasters_and_incidents.sql` — `disaster_events`, `incident_categories`, `incidents` (`location geometry(Point, 4326)`, `idempotency_key` unique, `estimated_affected_population`, `verification_status`, `sync_status`), `incident_status_history`, `incident_assignments`.
5. `202612220005_evidence_media_and_datasets.sql` — `evidence_records`, `incident_media`, `evidence_verification`, `evidence_provenance`, `external_datasets` (Sentinel-1/2, ISRO Bhuvan, APSAC, OSM, Microsoft Global Building Footprints, WorldPop, Copernicus DEM, NASA GPM).
6. `202612220006_assessment_and_intelligence.sql` — `model_registry`, `assessment_runs`, `assessment_results` (`confidence_score`, `has_conflicting_evidence`), `assessment_evidence_links`, `response_priorities` (normalised `human_exposure_norm`, `infrastructure_impact_norm`, `hazard_severity_norm`, `access_difficulty_norm`, `composite_priority_score`).
7. `202612220007_rls_policies.sql` — Enables RLS on all 25 tables and applies least-privilege policies.
8. `202612220008_storage_and_realtime.sql` — Configures 6 private Storage buckets, `storage.objects` RLS policies, and selective `supabase_realtime` publication (`incidents`, `incident_status_history`, `assessment_results`).
9. `202612220009_gis_spatial_functions.sql` — Adds provenance/metadata columns (`alternative_names`, `is_active`, `source_dataset_id`, `source_name`, `area_sq_km`, `metadata`) and `ST_IsValid` constraints to `states`, `districts`, `mandals`, `villages`; adds `GIST` index on `states(boundary_geom)`; and defines `SECURITY INVOKER` PostGIS RPCs (`locate_admin_hierarchy`, `get_admin_boundaries_geojson`, `search_admin_units`).
10. `202612220010_p05_evidence_update_policy.sql` — Grants `evidence_records` `UPDATE` RLS policy to `state_admin`, `command_operator`, and `analyst`.
11. `202612220011_p09_external_exposure_infrastructure.sql` — Extends `external_datasets` with provenance/freshness columns; creates `building_footprints`, `road_network`, `critical_facilities`, `water_features`, `population_exposure_summaries`, and `terrain_summaries` with `GIST` indexes, RLS policies, and `get_location_exposure_summary(p_lon, p_lat, p_radius_m)`.
12. `202612220012_p10_satellite_intelligence.sql` — Creates `satellite_products`, `satellite_processing_runs`, `satellite_raster_assets`, `flood_extent_results`, and `water_change_results` with `GIST` indexes and RLS policies.
13. `202612220013_p11_multimodal_assessment.sql` — Creates `assessment_configurations` (seeded with `trinetra_default_v1` weights `0.300/0.250/0.250/0.200`), `evidence_observations`, `assessment_conflicts`, and `assessment_reviews`; extends `assessment_runs` and `assessment_results` with model metadata, confidence/priority breakdown, and human review fields with RLS policies.
14. `202612220014_p11_remediation_priority_audit.sql` — Extends `assessment_configurations` (`version`, `scale_min=0`, `scale_max=100`, `methodology_notes`), preserves `trinetra_default_v1` as historical (`is_active=false`), activates `trinetra_priority_v2` (`0.300/0.250/0.250/0.200`), adds `weights_snapshot` & `scoring_methodology` to `assessment_results`, and creates `assessment_configuration_audit` with trigger `trg_assessment_configurations_audit`.
15. `202612220015_p12_copilot.sql` — Creates `copilot_conversations`, `copilot_messages`, `copilot_tool_invocations`, `copilot_response_sources`, and `copilot_feedback` with strict owner-only RLS policies (`user_id = auth.uid()`).
16. `202612220016_p13_communication.sql` — Creates `communication_devices`, `communication_messages` (idempotent client UUID PK, hop count, route history, delivery status, preserved `created_at`), `communication_delivery_events`, `communication_relay_events`, and `communication_acknowledgements` with sender/recipient RLS policies.

---

## 3. Seed Data (`backend/supabase/seed/seed.sql`)

Seeds only canonical reference vocabularies: 5 system roles, 6 permission keys, 10 incident categories, and the `Andhra Pradesh` state entry (`lgd_code = '28'`). No hardcoded accounts, fake boundaries, or simulated incidents.
