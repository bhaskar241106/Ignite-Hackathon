-- TRINETRA P11 Migration 0013: Multimodal AI Assessment, Confidence, Priority & Human Review
-- Extends P02 assessment_runs, assessment_results, and response_priorities without duplication.

SET search_path TO public, extensions;

-- 1. Configurable Priority Weights (default 30% / 25% / 25% / 20%)
CREATE TABLE IF NOT EXISTS public.assessment_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_name TEXT NOT NULL UNIQUE,
  human_exposure_weight NUMERIC(4, 3) NOT NULL DEFAULT 0.300,
  infrastructure_impact_weight NUMERIC(4, 3) NOT NULL DEFAULT 0.250,
  hazard_severity_weight NUMERIC(4, 3) NOT NULL DEFAULT 0.250,
  access_difficulty_weight NUMERIC(4, 3) NOT NULL DEFAULT 0.200,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    ABS(
      human_exposure_weight + infrastructure_impact_weight +
      hazard_severity_weight + access_difficulty_weight - 1.0
    ) < 0.001
  )
);

CREATE TRIGGER trg_assessment_configurations_updated_at
  BEFORE UPDATE ON public.assessment_configurations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.assessment_configurations (
  config_name, human_exposure_weight, infrastructure_impact_weight,
  hazard_severity_weight, access_difficulty_weight, is_active
) VALUES ('trinetra_default_v1', 0.300, 0.250, 0.250, 0.200, TRUE)
ON CONFLICT (config_name) DO NOTHING;

-- 2. Extend P02 assessment_runs and assessment_results
ALTER TABLE public.assessment_runs
  ADD COLUMN IF NOT EXISTS configuration_id UUID REFERENCES public.assessment_configurations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS input_evidence_ids UUID[] NOT NULL DEFAULT '{}';

ALTER TABLE public.assessment_results
  ADD COLUMN IF NOT EXISTS incident_id UUID REFERENCES public.incidents(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS disaster_type TEXT,
  ADD COLUMN IF NOT EXISTS hazard_severity TEXT CHECK (
    hazard_severity IN ('low', 'moderate', 'high', 'critical', 'insufficient_information') OR hazard_severity IS NULL
  ),
  ADD COLUMN IF NOT EXISTS confidence_category TEXT CHECK (
    confidence_category IN ('high', 'moderate', 'low', 'insufficient_evidence') OR confidence_category IS NULL
  ),
  ADD COLUMN IF NOT EXISTS data_completeness NUMERIC(4, 3) CHECK (
    data_completeness IS NULL OR (data_completeness >= 0 AND data_completeness <= 1)
  ),
  ADD COLUMN IF NOT EXISTS explanation JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS missing_evidence TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS uncertainty_factors TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (
    review_status IN ('pending_review', 'confirmed', 'rejected', 'needs_verification', 'escalated')
  ),
  ADD COLUMN IF NOT EXISTS configuration_id UUID REFERENCES public.assessment_configurations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_assessment_results_incident ON public.assessment_results(incident_id, assessed_at DESC);

-- 3. AI-derived Evidence Observations (strictly separated from raw evidence & human verification)
CREATE TABLE IF NOT EXISTS public.evidence_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES public.evidence_records(id) ON DELETE CASCADE,
  model_id UUID REFERENCES public.model_registry(id) ON DELETE SET NULL,
  assessment_run_id UUID REFERENCES public.assessment_runs(id) ON DELETE SET NULL,
  modality TEXT NOT NULL CHECK (modality IN ('image', 'text', 'satellite', 'geospatial')),
  observation_origin TEXT NOT NULL DEFAULT 'ai_derived' CHECK (observation_origin = 'ai_derived'),
  detected_labels JSONB NOT NULL DEFAULT '[]'::jsonb,
  structured_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence_score NUMERIC(4, 3) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  limitations TEXT,
  inferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_observations_evidence ON public.evidence_observations(evidence_id);

-- 4. Assessment Conflicts (preserves contradictory evidence for human review)
CREATE TABLE IF NOT EXISTS public.assessment_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_result_id UUID NOT NULL REFERENCES public.assessment_results(id) ON DELETE CASCADE,
  evidence_a_id UUID REFERENCES public.evidence_records(id) ON DELETE SET NULL,
  evidence_b_id UUID REFERENCES public.evidence_records(id) ON DELETE SET NULL,
  conflict_type TEXT NOT NULL,
  description TEXT NOT NULL,
  resolution_status TEXT NOT NULL DEFAULT 'open' CHECK (
    resolution_status IN ('open', 'acknowledged', 'resolved')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Human Assessment Reviews & Escalations (append-only audit trail)
CREATE TABLE IF NOT EXISTS public.assessment_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_result_id UUID NOT NULL REFERENCES public.assessment_results(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (
    decision IN ('confirmed', 'rejected', 'needs_verification', 'escalated')
  ),
  notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assessment_reviews_result ON public.assessment_reviews(assessment_result_id, created_at DESC);

-- 6. RLS Policies
ALTER TABLE public.assessment_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assess_config_select_auth" ON public.assessment_configurations FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "assess_config_admin_manage" ON public.assessment_configurations FOR ALL TO authenticated
  USING (public.is_state_admin()) WITH CHECK (public.is_state_admin());

CREATE POLICY "ev_obs_select_auth" ON public.evidence_observations FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "ev_obs_analyst_insert" ON public.evidence_observations FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "assess_conflicts_select_auth" ON public.assessment_conflicts FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "assess_conflicts_operator_manage" ON public.assessment_conflicts FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "assess_reviews_select_auth" ON public.assessment_reviews FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "assess_reviews_insert_authorized" ON public.assessment_reviews FOR INSERT TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator'])
  );

-- Allow authorised reviewers to update assessment_results.review_status
CREATE POLICY "assess_results_update_reviewers" ON public.assessment_results FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));
