-- TRINETRA P02 Migration 0006: Assessment & Intelligence Foundation
-- Keeps confidence separate from response urgency/priority.

CREATE TABLE public.model_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  modality TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (model_name, model_version)
);

CREATE TABLE public.assessment_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disaster_event_id UUID NOT NULL REFERENCES public.disaster_events(id) ON DELETE CASCADE,
  assessment_version INTEGER NOT NULL DEFAULT 1 CHECK (assessment_version >= 1),
  model_id UUID REFERENCES public.model_registry(id) ON DELETE SET NULL,
  processing_method TEXT NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'queued' CHECK (
    processing_status IN ('queued', 'running', 'completed', 'failed')
  ),
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assessment_runs_event ON public.assessment_runs(disaster_event_id, assessment_version DESC);

CREATE TRIGGER trg_assessment_runs_updated_at
  BEFORE UPDATE ON public.assessment_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assessment_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_run_id UUID NOT NULL REFERENCES public.assessment_runs(id) ON DELETE CASCADE,
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  mandal_id UUID REFERENCES public.mandals(id) ON DELETE SET NULL,
  village_id UUID REFERENCES public.villages(id) ON DELETE SET NULL,
  zone_geom extensions.geometry(MultiPolygon, 4326),
  -- Confidence is strictly separate from response urgency/priority
  confidence_score NUMERIC(4, 3) CHECK (
    confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)
  ),
  has_conflicting_evidence BOOLEAN NOT NULL DEFAULT FALSE,
  findings JSONB NOT NULL DEFAULT '{}'::jsonb,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assessment_results_run ON public.assessment_results(assessment_run_id);
CREATE INDEX idx_assessment_results_geom ON public.assessment_results USING GIST (zone_geom);

CREATE TRIGGER trg_assessment_results_updated_at
  BEFORE UPDATE ON public.assessment_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assessment_evidence_links (
  assessment_result_id UUID NOT NULL REFERENCES public.assessment_results(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'supports' CHECK (
    relationship IN ('supports', 'contradicts', 'context')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (assessment_result_id, evidence_id)
);

CREATE TABLE public.response_priorities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_result_id UUID NOT NULL UNIQUE REFERENCES public.assessment_results(id) ON DELETE CASCADE,
  human_exposure_norm NUMERIC(5, 4) NOT NULL CHECK (human_exposure_norm >= 0 AND human_exposure_norm <= 1),
  infrastructure_impact_norm NUMERIC(5, 4) NOT NULL CHECK (infrastructure_impact_norm >= 0 AND infrastructure_impact_norm <= 1),
  hazard_severity_norm NUMERIC(5, 4) NOT NULL CHECK (hazard_severity_norm >= 0 AND hazard_severity_norm <= 1),
  access_difficulty_norm NUMERIC(5, 4) NOT NULL CHECK (access_difficulty_norm >= 0 AND access_difficulty_norm <= 1),
  composite_priority_score NUMERIC(5, 4) NOT NULL CHECK (composite_priority_score >= 0 AND composite_priority_score <= 1),
  priority_rank INTEGER CHECK (priority_rank IS NULL OR priority_rank >= 1),
  weights_used JSONB NOT NULL DEFAULT '{"human_exposure": 0.30, "infrastructure_impact": 0.25, "hazard_severity": 0.25, "access_difficulty": 0.20}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_response_priorities_updated_at
  BEFORE UPDATE ON public.response_priorities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
