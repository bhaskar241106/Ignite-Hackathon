-- TRINETRA P02 Migration 0005: Evidence, Media & External Dataset Catalogue
-- Keeps binaries in Supabase Storage; stores metadata & provenance in PostgreSQL.

CREATE TABLE public.evidence_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disaster_event_id UUID REFERENCES public.disaster_events(id) ON DELETE SET NULL,
  incident_id UUID REFERENCES public.incidents(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'field_photo',
      'field_video',
      'field_audio',
      'text_report',
      'satellite_dataset',
      'external_geospatial',
      'ai_analytical_result'
    )
  ),
  provenance_class TEXT NOT NULL CHECK (
    provenance_class IN (
      'observed',
      'ai_generated',
      'estimated',
      'officer_reported',
      'independently_verified'
    )
  ),
  title TEXT NOT NULL,
  summary TEXT,
  location extensions.geometry(Geometry, 4326),
  collected_at TIMESTAMPTZ,
  acquired_at TIMESTAMPTZ,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (
    verification_status IN ('unverified', 'officer_reported', 'independently_verified', 'disputed')
  ),
  confidence_score NUMERIC(4, 3) CHECK (
    confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)
  ),
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_evidence_records_location ON public.evidence_records USING GIST (location);
CREATE INDEX idx_evidence_records_incident ON public.evidence_records(incident_id);
CREATE INDEX idx_evidence_records_event ON public.evidence_records(disaster_event_id);

CREATE TRIGGER trg_evidence_records_updated_at
  BEFORE UPDATE ON public.evidence_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.incident_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES public.evidence_records(id) ON DELETE SET NULL,
  storage_bucket TEXT NOT NULL CHECK (
    storage_bucket IN ('incident-photos', 'incident-videos', 'incident-audio')
  ),
  storage_path TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video', 'audio')),
  mime_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL CHECK (byte_size > 0),
  checksum_sha256 TEXT,
  captured_at TIMESTAMPTZ,
  capture_location extensions.geometry(Point, 4326),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (storage_bucket, storage_path)
);

CREATE INDEX idx_incident_media_incident ON public.incident_media(incident_id);

CREATE TABLE public.evidence_verification (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  verified_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (
    status IN ('officer_reported', 'independently_verified', 'disputed')
  ),
  rationale TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_evidence_verification_evidence ON public.evidence_verification(evidence_id, created_at DESC);

CREATE TABLE public.evidence_provenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL CHECK (step_order >= 1),
  operation TEXT NOT NULL,
  actor_or_service TEXT NOT NULL,
  input_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (evidence_id, step_order)
);

CREATE TABLE public.external_datasets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name TEXT NOT NULL CHECK (
    source_name IN (
      'Sentinel-1',
      'Sentinel-2',
      'ISRO Bhuvan',
      'APSAC',
      'OpenStreetMap',
      'Microsoft Global Building Footprints',
      'WorldPop',
      'Copernicus DEM',
      'NASA GPM',
      'Other'
    )
  ),
  dataset_title TEXT NOT NULL,
  acquired_at TIMESTAMPTZ,
  coverage_geom extensions.geometry(MultiPolygon, 4326),
  spatial_resolution_m NUMERIC(10, 2),
  processing_status TEXT NOT NULL DEFAULT 'catalogued' CHECK (
    processing_status IN ('catalogued', 'queued', 'processing', 'ready', 'failed')
  ),
  storage_bucket TEXT,
  storage_path TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_external_datasets_source ON public.external_datasets(source_name, acquired_at DESC);
CREATE INDEX idx_external_datasets_coverage ON public.external_datasets USING GIST (coverage_geom);

CREATE TRIGGER trg_external_datasets_updated_at
  BEFORE UPDATE ON public.external_datasets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
