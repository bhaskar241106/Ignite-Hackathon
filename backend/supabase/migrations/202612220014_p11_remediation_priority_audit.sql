-- TRINETRA P11 Remediation 01 (Migration 0014):
-- Restore/verify authoritative 30/25/25/20 priority weights, 0-100 scale metadata,
-- historical configuration preservation, and configuration change auditing.

SET search_path TO public, extensions;

-- 1. Extend assessment_configurations with version, 0-100 scale bounds, and methodology notes
ALTER TABLE public.assessment_configurations
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS scale_min INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scale_max INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS methodology_notes TEXT NOT NULL DEFAULT '';

-- Preserve trinetra_default_v1 as historical v1 configuration (do not rewrite historical results)
UPDATE public.assessment_configurations
SET is_active = FALSE,
    methodology_notes = 'Historical v1 configuration preserved for prior assessments.'
WHERE config_name = 'trinetra_default_v1';

-- Insert authoritative v2 configuration (30% Human exposure, 25% Infrastructure exposure,
-- 25% Hazard severity, 20% Access difficulty on 0-100 scale)
INSERT INTO public.assessment_configurations (
  config_name,
  version,
  human_exposure_weight,
  infrastructure_impact_weight,
  hazard_severity_weight,
  access_difficulty_weight,
  scale_min,
  scale_max,
  methodology_notes,
  is_active
) VALUES (
  'trinetra_priority_v2',
  2,
  0.300,
  0.250,
  0.250,
  0.200,
  0,
  100,
  'Priority Score = (Human Exposure * 0.30) + (Infrastructure Exposure * 0.25) + (Hazard Severity * 0.25) + (Access Difficulty * 0.20) on a 0-100 scale. Missing factors are excluded from denominator rather than treated as zero risk.',
  TRUE
)
ON CONFLICT (config_name) DO UPDATE SET
  version = EXCLUDED.version,
  human_exposure_weight = EXCLUDED.human_exposure_weight,
  infrastructure_impact_weight = EXCLUDED.infrastructure_impact_weight,
  hazard_severity_weight = EXCLUDED.hazard_severity_weight,
  access_difficulty_weight = EXCLUDED.access_difficulty_weight,
  scale_min = EXCLUDED.scale_min,
  scale_max = EXCLUDED.scale_max,
  methodology_notes = EXCLUDED.methodology_notes,
  is_active = TRUE;

-- 2. Record weights snapshot and scoring methodology on each assessment_result
ALTER TABLE public.assessment_results
  ADD COLUMN IF NOT EXISTS weights_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS scoring_methodology TEXT;

-- 3. Audit trail for authorised configuration changes
CREATE TABLE IF NOT EXISTS public.assessment_configuration_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id UUID NOT NULL REFERENCES public.assessment_configurations(id) ON DELETE CASCADE,
  config_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE')),
  old_weights JSONB,
  new_weights JSONB NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assess_cfg_audit_cfg
  ON public.assessment_configuration_audit(configuration_id, changed_at DESC);

ALTER TABLE public.assessment_configuration_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assess_cfg_audit_select_auth"
  ON public.assessment_configuration_audit FOR SELECT TO authenticated
  USING (TRUE);

CREATE OR REPLACE FUNCTION public.log_assessment_configuration_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.assessment_configuration_audit (
    configuration_id,
    config_name,
    action,
    old_weights,
    new_weights,
    changed_by
  ) VALUES (
    NEW.id,
    NEW.config_name,
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN
      jsonb_build_object(
        'human_exposure', OLD.human_exposure_weight,
        'infrastructure_exposure', OLD.infrastructure_impact_weight,
        'hazard_severity', OLD.hazard_severity_weight,
        'access_difficulty', OLD.access_difficulty_weight,
        'is_active', OLD.is_active
      )
    ELSE NULL END,
    jsonb_build_object(
      'human_exposure', NEW.human_exposure_weight,
      'infrastructure_exposure', NEW.infrastructure_impact_weight,
      'hazard_severity', NEW.hazard_severity_weight,
      'access_difficulty', NEW.access_difficulty_weight,
      'is_active', NEW.is_active
    ),
    COALESCE(NEW.updated_by, auth.uid())
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assessment_configurations_audit ON public.assessment_configurations;
CREATE TRIGGER trg_assessment_configurations_audit
  AFTER INSERT OR UPDATE ON public.assessment_configurations
  FOR EACH ROW EXECUTE FUNCTION public.log_assessment_configuration_change();
