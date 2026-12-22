-- TRINETRA P02 Migration 0007: Row Level Security (RLS) Policies
-- Enforces least-privilege access across all sensitive tables.
-- Unauthenticated (anon) users have zero access to operational tables.

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.disaster_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_assignments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.evidence_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_provenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_datasets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.model_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.response_priorities ENABLE ROW LEVEL SECURITY;

-- 1. Identity & RBAC
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst']));

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_state_admin())
  WITH CHECK (id = auth.uid() OR public.is_state_admin());

CREATE POLICY "roles_select_authenticated" ON public.roles
  FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY "roles_admin_manage" ON public.roles
  FOR ALL TO authenticated
  USING (public.is_state_admin())
  WITH CHECK (public.is_state_admin());

CREATE POLICY "permissions_select_authenticated" ON public.user_permissions
  FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY "role_permissions_select_authenticated" ON public.role_permissions
  FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY "user_roles_select_own_or_admin" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_state_admin());

-- Prevent privilege escalation: only state_admin can assign/modify/remove roles
CREATE POLICY "user_roles_admin_insert" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_state_admin());

CREATE POLICY "user_roles_admin_update" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.is_state_admin())
  WITH CHECK (public.is_state_admin());

CREATE POLICY "user_roles_admin_delete" ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.is_state_admin());

CREATE POLICY "user_activity_select_admin_or_own" ON public.user_activity
  FOR SELECT TO authenticated
  USING (actor_id = auth.uid() OR public.is_state_admin());

CREATE POLICY "user_activity_insert_authenticated" ON public.user_activity
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());

-- 2. Geographical Foundation (Read-only for authenticated users; admin manages)
CREATE POLICY "states_select_authenticated" ON public.states FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "states_admin_manage" ON public.states FOR ALL TO authenticated
  USING (public.is_state_admin()) WITH CHECK (public.is_state_admin());

CREATE POLICY "districts_select_authenticated" ON public.districts FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "districts_admin_manage" ON public.districts FOR ALL TO authenticated
  USING (public.is_state_admin()) WITH CHECK (public.is_state_admin());

CREATE POLICY "mandals_select_authenticated" ON public.mandals FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "mandals_admin_manage" ON public.mandals FOR ALL TO authenticated
  USING (public.is_state_admin()) WITH CHECK (public.is_state_admin());

CREATE POLICY "villages_select_authenticated" ON public.villages FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "villages_admin_manage" ON public.villages FOR ALL TO authenticated
  USING (public.is_state_admin()) WITH CHECK (public.is_state_admin());

-- 3. Disasters & Incidents
CREATE POLICY "incident_categories_select_authenticated" ON public.incident_categories
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "disaster_events_select_authenticated" ON public.disaster_events
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "disaster_events_operator_manage" ON public.disaster_events
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator']));

CREATE POLICY "incidents_select_authenticated" ON public.incidents
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "incidents_insert_reporters" ON public.incidents
  FOR INSERT TO authenticated
  WITH CHECK (
    reporter_id = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer'])
  );

CREATE POLICY "incidents_update_operators_or_owner" ON public.incidents
  FOR UPDATE TO authenticated
  USING (
    reporter_id = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  )
  WITH CHECK (
    reporter_id = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  );

CREATE POLICY "incident_status_history_select_authenticated" ON public.incident_status_history
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "incident_status_history_insert_operators" ON public.incident_status_history
  FOR INSERT TO authenticated
  WITH CHECK (
    changed_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  );

CREATE POLICY "incident_assignments_select_involved_or_operator" ON public.incident_assignments
  FOR SELECT TO authenticated
  USING (
    assigned_to = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  );

CREATE POLICY "incident_assignments_operator_manage" ON public.incident_assignments
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator']));

-- 4. Evidence, Media & External Datasets
CREATE POLICY "evidence_records_select_authenticated" ON public.evidence_records
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "evidence_records_insert_authorized" ON public.evidence_records
  FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  );

CREATE POLICY "incident_media_select_authenticated" ON public.incident_media
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "incident_media_insert_uploader" ON public.incident_media
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer'])
  );

CREATE POLICY "evidence_verification_select_authenticated" ON public.evidence_verification
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "evidence_verification_insert_verifiers" ON public.evidence_verification
  FOR INSERT TO authenticated
  WITH CHECK (
    verified_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  );

CREATE POLICY "evidence_provenance_select_authenticated" ON public.evidence_provenance
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "external_datasets_select_authenticated" ON public.external_datasets
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "external_datasets_analyst_manage" ON public.external_datasets
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

-- 5. Assessment & Intelligence
CREATE POLICY "model_registry_select_authenticated" ON public.model_registry
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "assessment_runs_select_authenticated" ON public.assessment_runs
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "assessment_runs_analyst_insert" ON public.assessment_runs
  FOR INSERT TO authenticated
  WITH CHECK (
    triggered_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  );

CREATE POLICY "assessment_results_select_authenticated" ON public.assessment_results
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "assessment_evidence_links_select_authenticated" ON public.assessment_evidence_links
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "response_priorities_select_authenticated" ON public.response_priorities
  FOR SELECT TO authenticated USING (TRUE);
