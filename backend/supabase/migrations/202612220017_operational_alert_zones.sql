-- TRINETRA Operational Alert Zones
-- Single source of truth for drawn operational alert zones, versioned PostGIS geometries,
-- backend-persisted notification simulations (HERO-ready), assignments, and audit logs.

CREATE TABLE IF NOT EXISTS public.operational_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other_operational_emergency',
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'moderate', 'low')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'active', 'under_review', 'resolved', 'archived')
  ),
  description TEXT NOT NULL DEFAULT '',
  operational_instructions TEXT NOT NULL DEFAULT '',
  intelligence_references TEXT[] NOT NULL DEFAULT '{}',
  assigned_officer TEXT NOT NULL DEFAULT '',
  assigned_unit TEXT NOT NULL DEFAULT '',
  recipient_groups TEXT[] NOT NULL DEFAULT '{}',
  location_summary TEXT NOT NULL DEFAULT '',
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  published_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operational_zones_status_sev
  ON public.operational_zones(status, severity);
CREATE INDEX IF NOT EXISTS idx_operational_zones_created_at
  ON public.operational_zones(created_at DESC);

DROP TRIGGER IF EXISTS trg_operational_zones_updated_at ON public.operational_zones;
CREATE TRIGGER trg_operational_zones_updated_at
  BEFORE UPDATE ON public.operational_zones
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.operational_zone_geometries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES public.operational_zones(id) ON DELETE CASCADE,
  geometry_type TEXT NOT NULL CHECK (geometry_type IN ('rectangle', 'polygon')),
  geometry_geojson JSONB NOT NULL,
  geom extensions.geometry(Polygon, 4326) NOT NULL,
  coordinate_reference_system TEXT NOT NULL DEFAULT 'EPSG:4326',
  area_sq_km DOUBLE PRECISION NOT NULL CHECK (area_sq_km >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_op_zone_geom_gist
  ON public.operational_zone_geometries USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_op_zone_geom_current
  ON public.operational_zone_geometries(zone_id, is_current);

CREATE TABLE IF NOT EXISTS public.operational_zone_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES public.operational_zones(id) ON DELETE CASCADE,
  recipient_group TEXT NOT NULL,
  recipient_identifier TEXT NOT NULL,
  notification_type TEXT NOT NULL DEFAULT 'simulated_hero_dispatch',
  message TEXT NOT NULL,
  simulation_status TEXT NOT NULL CHECK (
    simulation_status IN ('created', 'pending', 'simulated_delivered', 'simulated_failed')
  ),
  payload_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_op_zone_notif_zone
  ON public.operational_zone_notifications(zone_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.operational_zone_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES public.operational_zones(id) ON DELETE CASCADE,
  assigned_officer TEXT NOT NULL DEFAULT '',
  assigned_unit TEXT NOT NULL DEFAULT '',
  jurisdiction TEXT NOT NULL DEFAULT 'Andhra Pradesh',
  assignment_status TEXT NOT NULL DEFAULT 'assigned' CHECK (
    assignment_status IN ('assigned', 'acknowledged', 'completed', 'reassigned')
  ),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.operational_zone_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES public.operational_zones(id) ON DELETE CASCADE,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_op_zone_audit_zone
  ON public.operational_zone_audit_logs(zone_id, created_at DESC);

-- RLS Policies
ALTER TABLE public.operational_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_zone_geometries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_zone_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_zone_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_zone_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "op_zones_select_authenticated" ON public.operational_zones;
CREATE POLICY "op_zones_select_authenticated" ON public.operational_zones
  FOR SELECT TO authenticated
  USING (
    status <> 'draft'
    OR created_by = auth.uid()
    OR public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst', 'field_officer'])
  );

DROP POLICY IF EXISTS "op_zones_insert_authorized" ON public.operational_zones;
CREATE POLICY "op_zones_insert_authorized" ON public.operational_zones
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  );

DROP POLICY IF EXISTS "op_zones_update_authorized" ON public.operational_zones;
CREATE POLICY "op_zones_update_authorized" ON public.operational_zones
  FOR UPDATE TO authenticated
  USING (
    public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  )
  WITH CHECK (
    public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  );

DROP POLICY IF EXISTS "op_zone_geom_select_authenticated" ON public.operational_zone_geometries;
CREATE POLICY "op_zone_geom_select_authenticated" ON public.operational_zone_geometries
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "op_zone_geom_write_authorized" ON public.operational_zone_geometries;
CREATE POLICY "op_zone_geom_write_authorized" ON public.operational_zone_geometries
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']));

DROP POLICY IF EXISTS "op_zone_notif_select_authenticated" ON public.operational_zone_notifications;
CREATE POLICY "op_zone_notif_select_authenticated" ON public.operational_zone_notifications
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "op_zone_notif_write_authorized" ON public.operational_zone_notifications;
CREATE POLICY "op_zone_notif_write_authorized" ON public.operational_zone_notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']));

DROP POLICY IF EXISTS "op_zone_assign_select_authenticated" ON public.operational_zone_assignments;
CREATE POLICY "op_zone_assign_select_authenticated" ON public.operational_zone_assignments
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "op_zone_assign_write_authorized" ON public.operational_zone_assignments;
CREATE POLICY "op_zone_assign_write_authorized" ON public.operational_zone_assignments
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']));

DROP POLICY IF EXISTS "op_zone_audit_select_authenticated" ON public.operational_zone_audit_logs;
CREATE POLICY "op_zone_audit_select_authenticated" ON public.operational_zone_audit_logs
  FOR SELECT TO authenticated
  USING (
    public.has_any_role(ARRAY['state_admin', 'command_operator', 'analyst', 'field_officer'])
  );

DROP POLICY IF EXISTS "op_zone_audit_insert_authorized" ON public.operational_zone_audit_logs;
CREATE POLICY "op_zone_audit_insert_authorized" ON public.operational_zone_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst'])
  );

-- Helper RPC: Save Draft (or Create + Geometry) with PostGIS validation
CREATE OR REPLACE FUNCTION public.create_operational_zone_draft(
  p_title TEXT,
  p_category TEXT,
  p_severity TEXT,
  p_description TEXT,
  p_operational_instructions TEXT,
  p_intelligence_references TEXT[],
  p_assigned_officer TEXT,
  p_assigned_unit TEXT,
  p_recipient_groups TEXT[],
  p_location_summary TEXT,
  p_geometry_type TEXT,
  p_geometry_geojson JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_geom extensions.geometry(Polygon, 4326);
  v_area_sq_km DOUBLE PRECISION;
  v_zone_id UUID;
  v_zone_code TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']) THEN
    RAISE EXCEPTION 'Unauthorized: officer, analyst, operator, or admin role required' USING ERRCODE = '42501';
  END IF;

  IF p_title IS NULL OR length(trim(p_title)) < 2 THEN
    RAISE EXCEPTION 'Invalid incident title' USING ERRCODE = '22023';
  END IF;

  v_geom := extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(p_geometry_geojson::text), 4326);
  IF v_geom IS NULL OR NOT extensions.ST_IsValid(v_geom) OR extensions.ST_IsEmpty(v_geom) THEN
    RAISE EXCEPTION 'Invalid GeoJSON polygon geometry' USING ERRCODE = '22023';
  END IF;

  v_area_sq_km := ROUND((extensions.ST_Area(v_geom::extensions.geography) / 1000000.0)::numeric, 4)::double precision;
  IF v_area_sq_km <= 0 THEN
    RAISE EXCEPTION 'Polygon area must be greater than 0 sq km' USING ERRCODE = '22023';
  END IF;

  v_zone_code := 'OAZ-' || to_char(NOW() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  INSERT INTO public.operational_zones (
    zone_code, title, category, severity, status, description,
    operational_instructions, intelligence_references, assigned_officer,
    assigned_unit, recipient_groups, location_summary, created_by
  )
  VALUES (
    v_zone_code, trim(p_title), COALESCE(NULLIF(trim(p_category), ''), 'other_operational_emergency'),
    p_severity, 'draft', COALESCE(p_description, ''),
    COALESCE(p_operational_instructions, ''), COALESCE(p_intelligence_references, '{}'),
    COALESCE(p_assigned_officer, ''), COALESCE(p_assigned_unit, ''),
    COALESCE(p_recipient_groups, '{}'), COALESCE(p_location_summary, ''), v_uid
  )
  RETURNING id INTO v_zone_id;

  INSERT INTO public.operational_zone_geometries (
    zone_id, geometry_type, geometry_geojson, geom, area_sq_km, version, is_current, updated_by
  )
  VALUES (
    v_zone_id, p_geometry_type, p_geometry_geojson, v_geom, v_area_sq_km, 1, TRUE, v_uid
  );

  IF COALESCE(trim(p_assigned_officer), '') <> '' OR COALESCE(trim(p_assigned_unit), '') <> '' THEN
    INSERT INTO public.operational_zone_assignments (
      zone_id, assigned_officer, assigned_unit, assigned_by
    ) VALUES (
      v_zone_id, COALESCE(p_assigned_officer, ''), COALESCE(p_assigned_unit, ''), v_uid
    );
  END IF;

  INSERT INTO public.operational_zone_audit_logs (
    zone_id, performed_by, action_type, previous_value, new_value
  )
  VALUES (
    v_zone_id, v_uid, 'created_draft', NULL,
    jsonb_build_object('title', trim(p_title), 'severity', p_severity, 'status', 'draft', 'area_sq_km', v_area_sq_km)
  );

  RETURN jsonb_build_object('id', v_zone_id, 'zone_code', v_zone_code, 'area_sq_km', v_area_sq_km, 'status', 'draft');
END;
$$;

-- Helper RPC: Publish Operational Zone & Persist Simulated HERO-Ready Notifications
CREATE OR REPLACE FUNCTION public.publish_operational_zone(p_zone_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_zone public.operational_zones%ROWTYPE;
  v_geom public.operational_zone_geometries%ROWTYPE;
  v_grp TEXT;
  v_sim_status TEXT;
  v_notif_count INTEGER := 0;
  v_payload JSONB;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL OR NOT public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer']) THEN
    RAISE EXCEPTION 'Unauthorized: publishing requires field_officer, command_operator, or state_admin' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_zone FROM public.operational_zones WHERE id = p_zone_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Operational zone not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_geom FROM public.operational_zone_geometries
   WHERE zone_id = p_zone_id AND is_current = TRUE
   ORDER BY version DESC LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot publish operational zone without valid geometry' USING ERRCODE = '22023';
  END IF;

  UPDATE public.operational_zones
     SET status = 'active',
         published_at = COALESCE(published_at, v_now)
   WHERE id = p_zone_id;

  v_payload := jsonb_build_object(
    'incident_id', v_zone.id,
    'zone_code', v_zone.zone_code,
    'incident_title', v_zone.title,
    'severity', v_zone.severity,
    'status', 'active',
    'geojson', v_geom.geometry_geojson,
    'area_sq_km', v_geom.area_sq_km,
    'description', v_zone.description,
    'operational_instructions', v_zone.operational_instructions,
    'recipient_groups', v_zone.recipient_groups,
    'published_at', v_now
  );

  IF array_length(v_zone.recipient_groups, 1) IS NULL THEN
    v_zone.recipient_groups := ARRAY['District Command Desk'];
  END IF;

  FOREACH v_grp IN ARRAY v_zone.recipient_groups LOOP
    v_sim_status := CASE WHEN v_grp ILIKE '%backup%' THEN 'pending' ELSE 'simulated_delivered' END;
    INSERT INTO public.operational_zone_notifications (
      zone_id, recipient_group, recipient_identifier, notification_type,
      message, simulation_status, payload_snapshot, created_by
    ) VALUES (
      p_zone_id,
      v_grp,
      lower(regexp_replace(v_grp, '[^a-zA-Z0-9]+', '_', 'g')) || '@ap-sim.trinetra.internal',
      'simulated_hero_dispatch',
      format('[SIMULATED ALERT] %s (%s): %s. Instructions: %s', upper(v_zone.severity), v_zone.zone_code, v_zone.title, v_zone.operational_instructions),
      v_sim_status,
      v_payload,
      v_uid
    );
    v_notif_count := v_notif_count + 1;
  END LOOP;

  INSERT INTO public.operational_zone_audit_logs (
    zone_id, performed_by, action_type, previous_value, new_value
  ) VALUES (
    p_zone_id, v_uid, 'published',
    jsonb_build_object('status', v_zone.status),
    jsonb_build_object('status', 'active', 'notifications_generated', v_notif_count)
  );

  RETURN jsonb_build_object(
    'id', p_zone_id,
    'status', 'active',
    'published_at', v_now,
    'notifications_generated', v_notif_count,
    'hero_payload', v_payload
  );
END;
$$;

-- Helper RPC: Update Operational Zone Geometry (versioned)
CREATE OR REPLACE FUNCTION public.update_operational_zone_geometry(
  p_zone_id UUID,
  p_geometry_type TEXT,
  p_geometry_geojson JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_geom extensions.geometry(Polygon, 4326);
  v_area_sq_km DOUBLE PRECISION;
  v_prev_version INTEGER := 0;
  v_prev_area DOUBLE PRECISION := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']) THEN
    RAISE EXCEPTION 'Unauthorized to edit operational zone geometry' USING ERRCODE = '42501';
  END IF;

  v_geom := extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(p_geometry_geojson::text), 4326);
  IF v_geom IS NULL OR NOT extensions.ST_IsValid(v_geom) OR extensions.ST_IsEmpty(v_geom) THEN
    RAISE EXCEPTION 'Invalid GeoJSON polygon geometry' USING ERRCODE = '22023';
  END IF;

  v_area_sq_km := ROUND((extensions.ST_Area(v_geom::extensions.geography) / 1000000.0)::numeric, 4)::double precision;

  SELECT COALESCE(MAX(version), 0), COALESCE(MAX(area_sq_km), 0)
    INTO v_prev_version, v_prev_area
    FROM public.operational_zone_geometries
   WHERE zone_id = p_zone_id AND is_current = TRUE;

  UPDATE public.operational_zone_geometries
     SET is_current = FALSE
   WHERE zone_id = p_zone_id AND is_current = TRUE;

  INSERT INTO public.operational_zone_geometries (
    zone_id, geometry_type, geometry_geojson, geom, area_sq_km, version, is_current, updated_by
  ) VALUES (
    p_zone_id, p_geometry_type, p_geometry_geojson, v_geom, v_area_sq_km, v_prev_version + 1, TRUE, v_uid
  );

  UPDATE public.operational_zones SET updated_at = NOW() WHERE id = p_zone_id;

  INSERT INTO public.operational_zone_audit_logs (
    zone_id, performed_by, action_type, previous_value, new_value
  ) VALUES (
    p_zone_id, v_uid, 'geometry_updated',
    jsonb_build_object('version', v_prev_version, 'area_sq_km', v_prev_area),
    jsonb_build_object('version', v_prev_version + 1, 'area_sq_km', v_area_sq_km, 'geometry_type', p_geometry_type)
  );

  RETURN jsonb_build_object('zone_id', p_zone_id, 'version', v_prev_version + 1, 'area_sq_km', v_area_sq_km);
END;
$$;

-- Helper RPC: Transition Lifecycle Status / Severity (independent fields)
CREATE OR REPLACE FUNCTION public.transition_operational_zone(
  p_zone_id UUID,
  p_new_status TEXT DEFAULT NULL,
  p_new_severity TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_zone public.operational_zones%ROWTYPE;
  v_target_status TEXT;
  v_target_severity TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.has_any_role(ARRAY['state_admin', 'command_operator', 'field_officer', 'analyst']) THEN
    RAISE EXCEPTION 'Unauthorized to update operational zone' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_zone FROM public.operational_zones WHERE id = p_zone_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Operational zone not found' USING ERRCODE = 'P0002';
  END IF;

  v_target_status := COALESCE(NULLIF(trim(p_new_status), ''), v_zone.status);
  v_target_severity := COALESCE(NULLIF(trim(p_new_severity), ''), v_zone.severity);

  IF v_target_status = 'archived' AND NOT public.has_any_role(ARRAY['state_admin', 'command_operator']) THEN
    RAISE EXCEPTION 'Only state_admin or command_operator can archive operational zones' USING ERRCODE = '42501';
  END IF;

  IF v_zone.status = 'resolved' AND v_target_status = 'active' AND NOT public.has_any_role(ARRAY['state_admin', 'command_operator']) THEN
    RAISE EXCEPTION 'Only state_admin or command_operator can reopen resolved operational zones' USING ERRCODE = '42501';
  END IF;

  UPDATE public.operational_zones
     SET status = v_target_status,
         severity = v_target_severity,
         resolved_at = CASE WHEN v_target_status = 'resolved' THEN NOW() WHEN v_target_status = 'active' THEN NULL ELSE resolved_at END,
         archived_at = CASE WHEN v_target_status = 'archived' THEN NOW() ELSE archived_at END
   WHERE id = p_zone_id;

  INSERT INTO public.operational_zone_audit_logs (
    zone_id, performed_by, action_type, previous_value, new_value
  ) VALUES (
    p_zone_id, v_uid,
    CASE WHEN v_zone.status = 'resolved' AND v_target_status = 'active' THEN 'reopened' ELSE 'updated_status_or_severity' END,
    jsonb_build_object('status', v_zone.status, 'severity', v_zone.severity),
    jsonb_build_object('status', v_target_status, 'severity', v_target_severity, 'notes', COALESCE(p_notes, ''))
  );

  RETURN jsonb_build_object('id', p_zone_id, 'status', v_target_status, 'severity', v_target_severity);
END;
$$;
