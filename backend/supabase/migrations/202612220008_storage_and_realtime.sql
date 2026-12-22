-- TRINETRA P02 Migration 0008: Storage Buckets, Storage RLS & Realtime Publication
-- Separates original field evidence from derived analytical outputs.

-- 1. Private Storage Buckets with strict size and MIME restrictions
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('incident-photos', 'incident-photos', FALSE, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('incident-videos', 'incident-videos', FALSE, 104857600, ARRAY['video/mp4', 'video/quicktime', 'video/webm']),
  ('incident-audio', 'incident-audio', FALSE, 26214400, ARRAY['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm']),
  ('satellite-data', 'satellite-data', FALSE, 524288000, ARRAY['image/tiff', 'application/octet-stream', 'application/json']),
  ('processed-geospatial', 'processed-geospatial', FALSE, 209715200, ARRAY['application/geo+json', 'application/json', 'image/tiff', 'application/octet-stream']),
  ('assessment-exports', 'assessment-exports', FALSE, 52428800, ARRAY['application/pdf', 'text/csv', 'application/geo+json', 'application/json'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Storage Object RLS Policies
CREATE POLICY "storage_incident_media_select_authenticated" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('incident-photos', 'incident-videos', 'incident-audio', 'satellite-data', 'processed-geospatial', 'assessment-exports'));

CREATE POLICY "storage_incident_media_insert_reporters" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('incident-photos', 'incident-videos', 'incident-audio')
    AND owner = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer'])
  );

CREATE POLICY "storage_analytical_outputs_insert_analysts" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('satellite-data', 'processed-geospatial', 'assessment-exports')
    AND owner = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst'])
  );

CREATE POLICY "storage_objects_delete_owner_or_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (owner = auth.uid() OR public.is_state_admin());

-- 3. Selective Realtime Publication (only operational live-update tables)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.incidents;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.incident_status_history;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.assessment_results;
  END IF;
END $$;
