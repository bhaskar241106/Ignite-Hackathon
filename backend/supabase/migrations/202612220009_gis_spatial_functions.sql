-- TRINETRA P03 Migration 0009: GIS Provenance Columns, Geometry Validation & PostGIS Spatial Functions
-- Extends P02 states/districts/mandals/villages without duplicating tables.

SET search_path TO public, extensions;

-- 1. Add provenance, alternative names, active flag, and area columns
ALTER TABLE public.states
  ADD COLUMN IF NOT EXISTS alternative_names TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS source_dataset_id UUID REFERENCES public.external_datasets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_name TEXT,
  ADD COLUMN IF NOT EXISTS area_sq_km NUMERIC(14, 4),
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.districts
  ADD COLUMN IF NOT EXISTS alternative_names TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS source_dataset_id UUID REFERENCES public.external_datasets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_name TEXT,
  ADD COLUMN IF NOT EXISTS area_sq_km NUMERIC(14, 4),
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.mandals
  ADD COLUMN IF NOT EXISTS alternative_names TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS source_dataset_id UUID REFERENCES public.external_datasets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_name TEXT,
  ADD COLUMN IF NOT EXISTS area_sq_km NUMERIC(14, 4),
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.villages
  ADD COLUMN IF NOT EXISTS alternative_names TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS source_dataset_id UUID REFERENCES public.external_datasets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_name TEXT,
  ADD COLUMN IF NOT EXISTS area_sq_km NUMERIC(14, 4),
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Spatial index on states + geometry validity constraints
CREATE INDEX IF NOT EXISTS idx_states_boundary_geom ON public.states USING GIST (boundary_geom);

ALTER TABLE public.states
  ADD CONSTRAINT chk_states_geom_valid CHECK (boundary_geom IS NULL OR extensions.ST_IsValid(boundary_geom));
ALTER TABLE public.districts
  ADD CONSTRAINT chk_districts_geom_valid CHECK (boundary_geom IS NULL OR extensions.ST_IsValid(boundary_geom));
ALTER TABLE public.mandals
  ADD CONSTRAINT chk_mandals_geom_valid CHECK (boundary_geom IS NULL OR extensions.ST_IsValid(boundary_geom));
ALTER TABLE public.villages
  ADD CONSTRAINT chk_villages_geom_valid CHECK (boundary_geom IS NULL OR extensions.ST_IsValid(boundary_geom));

-- 3. Point-in-polygon administrative hierarchy lookup (handles out-of-state coordinates cleanly)
CREATE OR REPLACE FUNCTION public.locate_admin_hierarchy(
  p_lon DOUBLE PRECISION,
  p_lat DOUBLE PRECISION
)
RETURNS TABLE (
  in_andhra_pradesh BOOLEAN,
  state_id UUID,
  state_name TEXT,
  district_id UUID,
  district_name TEXT,
  mandal_id UUID,
  mandal_name TEXT,
  village_id UUID,
  village_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  pt extensions.geometry(Point, 4326);
  v_state_id UUID;
  v_state_name TEXT;
  v_district_id UUID;
  v_district_name TEXT;
  v_mandal_id UUID;
  v_mandal_name TEXT;
  v_village_id UUID;
  v_village_name TEXT;
BEGIN
  IF p_lon < -180 OR p_lon > 180 OR p_lat < -90 OR p_lat > 90 THEN
    RAISE EXCEPTION 'Coordinates out of WGS84 bounds: (%, %)', p_lon, p_lat;
  END IF;

  pt := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326);

  SELECT s.id, s.name INTO v_state_id, v_state_name
  FROM public.states s
  WHERE s.is_active = TRUE
    AND s.boundary_geom IS NOT NULL
    AND extensions.ST_Contains(s.boundary_geom, pt)
  LIMIT 1;

  SELECT d.id, d.name INTO v_district_id, v_district_name
  FROM public.districts d
  WHERE d.is_active = TRUE
    AND d.boundary_geom IS NOT NULL
    AND extensions.ST_Contains(d.boundary_geom, pt)
  LIMIT 1;

  SELECT m.id, m.name INTO v_mandal_id, v_mandal_name
  FROM public.mandals m
  WHERE m.is_active = TRUE
    AND m.boundary_geom IS NOT NULL
    AND extensions.ST_Contains(m.boundary_geom, pt)
  LIMIT 1;

  SELECT v.id, v.name INTO v_village_id, v_village_name
  FROM public.villages v
  WHERE v.is_active = TRUE
    AND v.boundary_geom IS NOT NULL
    AND extensions.ST_Contains(v.boundary_geom, pt)
  LIMIT 1;

  RETURN QUERY SELECT
    (v_state_id IS NOT NULL OR v_district_id IS NOT NULL OR v_mandal_id IS NOT NULL OR v_village_id IS NOT NULL),
    v_state_id,
    v_state_name,
    v_district_id,
    v_district_name,
    v_mandal_id,
    v_mandal_name,
    v_village_id,
    v_village_name;
END;
$$;

-- 4. GeoJSON FeatureCollection boundary retrieval with optional simplification & bbox filtering
CREATE OR REPLACE FUNCTION public.get_admin_boundaries_geojson(
  p_level TEXT,
  p_parent_id UUID DEFAULT NULL,
  p_simplify_tolerance DOUBLE PRECISION DEFAULT 0.001,
  p_bbox DOUBLE PRECISION[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  bbox_geom extensions.geometry(Polygon, 4326);
  features JSONB;
BEGIN
  IF p_level NOT IN ('state', 'district', 'mandal', 'village') THEN
    RAISE EXCEPTION 'Invalid administrative level: %', p_level;
  END IF;

  IF p_bbox IS NOT NULL THEN
    IF array_length(p_bbox, 1) <> 4 THEN
      RAISE EXCEPTION 'p_bbox must be [minLon, minLat, maxLon, maxLat]';
    END IF;
    bbox_geom := extensions.ST_MakeEnvelope(p_bbox[1], p_bbox[2], p_bbox[3], p_bbox[4], 4326);
  END IF;

  IF p_level = 'state' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'id', s.id,
      'geometry', extensions.ST_AsGeoJSON(
        CASE WHEN p_simplify_tolerance > 0
          THEN extensions.ST_SimplifyPreserveTopology(s.boundary_geom, p_simplify_tolerance)
          ELSE s.boundary_geom
        END
      )::jsonb,
      'properties', jsonb_build_object(
        'id', s.id, 'level', 'state', 'name', s.name, 'lgd_code', s.lgd_code,
        'area_sq_km', s.area_sq_km, 'source_name', s.source_name
      )
    )), '[]'::jsonb) INTO features
    FROM public.states s
    WHERE s.is_active = TRUE
      AND s.boundary_geom IS NOT NULL
      AND (bbox_geom IS NULL OR extensions.ST_Intersects(s.boundary_geom, bbox_geom));

  ELSIF p_level = 'district' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'id', d.id,
      'geometry', extensions.ST_AsGeoJSON(
        CASE WHEN p_simplify_tolerance > 0
          THEN extensions.ST_SimplifyPreserveTopology(d.boundary_geom, p_simplify_tolerance)
          ELSE d.boundary_geom
        END
      )::jsonb,
      'properties', jsonb_build_object(
        'id', d.id, 'level', 'district', 'parent_id', d.state_id, 'name', d.name,
        'lgd_code', d.lgd_code, 'area_sq_km', d.area_sq_km, 'source_name', d.source_name
      )
    )), '[]'::jsonb) INTO features
    FROM public.districts d
    WHERE d.is_active = TRUE
      AND d.boundary_geom IS NOT NULL
      AND (p_parent_id IS NULL OR d.state_id = p_parent_id)
      AND (bbox_geom IS NULL OR extensions.ST_Intersects(d.boundary_geom, bbox_geom));

  ELSIF p_level = 'mandal' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'id', m.id,
      'geometry', extensions.ST_AsGeoJSON(
        CASE WHEN p_simplify_tolerance > 0
          THEN extensions.ST_SimplifyPreserveTopology(m.boundary_geom, p_simplify_tolerance)
          ELSE m.boundary_geom
        END
      )::jsonb,
      'properties', jsonb_build_object(
        'id', m.id, 'level', 'mandal', 'parent_id', m.district_id, 'name', m.name,
        'lgd_code', m.lgd_code, 'area_sq_km', m.area_sq_km, 'source_name', m.source_name
      )
    )), '[]'::jsonb) INTO features
    FROM public.mandals m
    WHERE m.is_active = TRUE
      AND m.boundary_geom IS NOT NULL
      AND (p_parent_id IS NULL OR m.district_id = p_parent_id)
      AND (bbox_geom IS NULL OR extensions.ST_Intersects(m.boundary_geom, bbox_geom));

  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'id', v.id,
      'geometry', extensions.ST_AsGeoJSON(
        CASE WHEN p_simplify_tolerance > 0
          THEN extensions.ST_SimplifyPreserveTopology(v.boundary_geom, p_simplify_tolerance)
          ELSE v.boundary_geom
        END
      )::jsonb,
      'properties', jsonb_build_object(
        'id', v.id, 'level', 'village', 'parent_id', v.mandal_id, 'name', v.name,
        'lgd_code', v.lgd_code, 'area_sq_km', v.area_sq_km, 'source_name', v.source_name
      )
    )), '[]'::jsonb) INTO features
    FROM public.villages v
    WHERE v.is_active = TRUE
      AND v.boundary_geom IS NOT NULL
      AND (p_parent_id IS NULL OR v.mandal_id = p_parent_id)
      AND (bbox_geom IS NULL OR extensions.ST_Intersects(v.boundary_geom, bbox_geom));
  END IF;

  RETURN jsonb_build_object('type', 'FeatureCollection', 'features', features);
END;
$$;

-- 5. Administrative name / LGD code search across hierarchy
CREATE OR REPLACE FUNCTION public.search_admin_units(
  p_query TEXT,
  p_level TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  level TEXT,
  name TEXT,
  lgd_code TEXT,
  parent_id UUID,
  has_boundary BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  q TEXT := '%' || COALESCE(TRIM(p_query), '') || '%';
  lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
BEGIN
  IF LENGTH(TRIM(COALESCE(p_query, ''))) < 1 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT * FROM (
    SELECT s.id, 'state'::TEXT AS level, s.name, s.lgd_code, NULL::UUID AS parent_id, (s.boundary_geom IS NOT NULL) AS has_boundary
    FROM public.states s
    WHERE s.is_active = TRUE
      AND (p_level IS NULL OR p_level = 'state')
      AND (s.name ILIKE q OR s.lgd_code ILIKE q OR EXISTS (SELECT 1 FROM unnest(s.alternative_names) a WHERE a ILIKE q))
    UNION ALL
    SELECT d.id, 'district'::TEXT, d.name, d.lgd_code, d.state_id, (d.boundary_geom IS NOT NULL)
    FROM public.districts d
    WHERE d.is_active = TRUE
      AND (p_level IS NULL OR p_level = 'district')
      AND (d.name ILIKE q OR d.lgd_code ILIKE q OR EXISTS (SELECT 1 FROM unnest(d.alternative_names) a WHERE a ILIKE q))
    UNION ALL
    SELECT m.id, 'mandal'::TEXT, m.name, m.lgd_code, m.district_id, (m.boundary_geom IS NOT NULL)
    FROM public.mandals m
    WHERE m.is_active = TRUE
      AND (p_level IS NULL OR p_level = 'mandal')
      AND (m.name ILIKE q OR m.lgd_code ILIKE q OR EXISTS (SELECT 1 FROM unnest(m.alternative_names) a WHERE a ILIKE q))
    UNION ALL
    SELECT v.id, 'village'::TEXT, v.name, v.lgd_code, v.mandal_id, (v.boundary_geom IS NOT NULL)
    FROM public.villages v
    WHERE v.is_active = TRUE
      AND (p_level IS NULL OR p_level = 'village')
      AND (v.name ILIKE q OR v.lgd_code ILIKE q OR EXISTS (SELECT 1 FROM unnest(v.alternative_names) a WHERE a ILIKE q))
  ) results
  ORDER BY results.level, results.name
  LIMIT lim;
END;
$$;
