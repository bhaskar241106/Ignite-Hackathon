-- TRINETRA P05 Migration 0010: Allow authorised verifiers to update evidence verification status
-- Original evidence metadata, timestamps, and storage paths remain preserved.

CREATE POLICY "evidence_records_update_verifiers" ON public.evidence_records
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst']));
