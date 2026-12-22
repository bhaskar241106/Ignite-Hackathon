-- TRINETRA P09 Migration 0011: External Dataset Provenance, Exposure & Infrastructure Layers
-- Extends existing public.external_datasets (no duplicate catalogue) and adds PostGIS exposure tables.

SET search_path TO public, extensions;

-- 1. Extend existing external_datasets table with full provenance & freshness tracking
ALTER TABLE public.external_datasets
  ADD COLUMN IF NOT EXISTS provider TEXT,
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS dataset_category TEXT CHECK (
    dataset_category IN (
      'administrative_boundary',
      'population',
      'building_footprints',
      'roads_transport',
      'critical_infrastructure',
      'elevation_terrain',
      'hydrography',
      'satellite'
    )
  ),
  ADD COLUMN IF NOT EXISTS dataset_version TEXT,
  ADD COLUMN IF NOT EXISTS observation_date DATE,
  ADD COLUMN IF NOT EXISTS coordinate_system TEXT DEFAULT 'EPSG:4326',
  ADD COLUMN IF NOT EXISTS licence_info TEXT,
  ADD COLUMN IF NOT EXISTS file_format TEXT,
  ADD COLUMN IF NOT EXISTS import_status TEXT NOT NULL DEFAULT 'investigated' CHECK (
    import_status IN ('investigated', 'downloaded', 'validated', 'imported', 'failed', 'outdated')
  ),
  ADD COLUMN IF NOT EXISTS last_validated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS update_frequency TEXT,
  ADD COLUMN IF NOT EXISTS known_limitations TEXT;

-- 2. Mapped Building Footprints (represents mapped geometries only, NOT damage confirmation)
CREATE TABLE IF NOT EXISTS public.building_footprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  source_feature_id TEXT NOT NULL,
  geom extensions.geometry(MultiPolygon, 4326) NOT NULL CHECK (extensions.ST_IsValid(geom)),
  area_sq_m NUMERIC(12, 2),
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, source_feature_id)
);

CREATE INDEX IF NOT EXISTS idx_building_footprints_geom ON public.building_footprints USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_building_footprints_district ON public.building_footprints(district_id);

-- 3. Road & Transport Network (mapped geometry only, NOT live road accessibility)
CREATE TABLE IF NOT EXISTS public.road_network (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  source_feature_id TEXT NOT NULL,
  highway_class TEXT NOT NULL,
  name TEXT,
  geom extensions.geometry(MultiLineString, 4326) NOT NULL CHECK (extensions.ST_IsValid(geom)),
  length_m NUMERIC(12, 2),
  osm_tags JSONB NOT NULL DEFAULT '{}'::jsonb,
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, source_feature_id)
);

CREATE INDEX IF NOT EXISTS idx_road_network_geom ON public.road_network USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_road_network_class ON public.road_network(highway_class);

-- 4. Critical Infrastructure & Facilities
CREATE TABLE IF NOT EXISTS public.critical_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  source_feature_id TEXT NOT NULL,
  facility_category TEXT NOT NULL CHECK (
    facility_category IN ('healthcare', 'emergency_service', 'public_infrastructure', 'utility_transport')
  ),
  facility_type TEXT NOT NULL,
  name TEXT,
  -- Unverified OSM facilities must never be auto-classified as official emergency shelters
  is_verified_shelter BOOLEAN NOT NULL DEFAULT FALSE,
  location extensions.geometry(Point, 4326) NOT NULL CHECK (extensions.ST_IsValid(location)),
  tags JSONB NOT NULL DEFAULT '{}'::jsonb,
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, source_feature_id)
);

CREATE INDEX IF NOT EXISTS idx_critical_facilities_loc ON public.critical_facilities USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_critical_facilities_cat ON public.critical_facilities(facility_category, facility_type);

-- 5. Water Bodies & Hydrographic Infrastructure (permanent mapped features)
CREATE TABLE IF NOT EXISTS public.water_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  source_feature_id TEXT NOT NULL,
  water_type TEXT NOT NULL,
  name TEXT,
  is_permanent BOOLEAN NOT NULL DEFAULT TRUE,
  geom extensions.geometry(Geometry, 4326) NOT NULL CHECK (extensions.ST_IsValid(geom)),
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, source_feature_id)
);

CREATE INDEX IF NOT EXISTS idx_water_features_geom ON public.water_features USING GIST (geom);

-- 6. Population Exposure & Terrain Summaries (aggregated from raster pipelines)
CREATE TABLE IF NOT EXISTS public.population_exposure_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  admin_level TEXT NOT NULL CHECK (admin_level IN ('state', 'district', 'mandal', 'village')),
  admin_unit_id UUID NOT NULL,
  reference_year INTEGER NOT NULL,
  estimated_population NUMERIC(14, 2) NOT NULL CHECK (estimated_population >= 0),
  source_name TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, admin_level, admin_unit_id)
);

CREATE TABLE IF NOT EXISTS public.terrain_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID NOT NULL REFERENCES public.external_datasets(id) ON DELETE CASCADE,
  admin_level TEXT NOT NULL CHECK (admin_level IN ('state', 'district', 'mandal', 'village')),
  admin_unit_id UUID NOT NULL,
  min_elevation_m NUMERIC(8, 2),
  max_elevation_m NUMERIC(8, 2),
  mean_elevation_m NUMERIC(8, 2),
  mean_slope_deg NUMERIC(6, 2),
  elevation_unit TEXT NOT NULL DEFAULT 'metres',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, admin_level, admin_unit_id)
);

-- 7. Enable RLS on all new P09 tables
ALTER TABLE public.building_footprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_network ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.critical_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.population_exposure_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terrain_summaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "building_footprints_select_auth" ON public.building_footprints FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "building_footprints_analyst_manage" ON public.building_footprints FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

CREATE POLICY "road_network_select_auth" ON public.road_network FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "road_network_analyst_manage" ON public.road_network FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

CREATE POLICY "critical_facilities_select_auth" ON public.critical_facilities FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "critical_facilities_analyst_manage" ON public.critical_facilities FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

CREATE POLICY "water_features_select_auth" ON public.water_features FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "water_features_analyst_manage" ON public.water_features FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

CREATE POLICY "population_summaries_select_auth" ON public.population_exposure_summaries FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "population_summaries_analyst_manage" ON public.population_exposure_summaries FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

CREATE POLICY "terrain_summaries_select_auth" ON public.terrain_summaries FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "terrain_summaries_analyst_manage" ON public.terrain_summaries FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst'])) WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst']));

-- 8. Spatial Exposure Summary RPC (SECURITY INVOKER, keeps estimated exposure separate from verified damage)
CREATE OR REPLACE FUNCTION public.get_location_exposure_summary(
  p_lon DOUBLE PRECISION,
  p_lat DOUBLE PRECISION,
  p_radius_m DOUBLE PRECISION DEFAULT 2000
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  pt_geog extensions.geography;
  bldg_count INTEGER;
  road_count INTEGER;
  road_len_m NUMERIC;
  healthcare_count INTEGER;
  emergency_count INTEGER;
  water_count INTEGER;
BEGIN
  IF p_lon < -180 OR p_lon > 180 OR p_lat < -90 OR p_lat > 90 THEN
    RAISE EXCEPTION 'Coordinates out of WGS84 bounds';
  END IF;

  pt_geog := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography;

  SELECT COUNT(*) INTO bldg_count
  FROM public.building_footprints b
  WHERE extensions.ST_DWithin(b.geom::extensions.geography, pt_geog, p_radius_m);

  SELECT COUNT(*), COALESCE(SUM(r.length_m), 0) INTO road_count, road_len_m
  FROM public.road_network r
  WHERE extensions.ST_DWithin(r.geom::extensions.geography, pt_geog, p_radius_m);

  SELECT
    COUNT(*) FILTER (WHERE f.facility_category = 'healthcare'),
    COUNT(*) FILTER (WHERE f.facility_category = 'emergency_service')
  INTO healthcare_count, emergency_count
  FROM public.critical_facilities f
  WHERE extensions.ST_DWithin(f.location::extensions.geography, pt_geog, p_radius_m);

  SELECT COUNT(*) INTO water_count
  FROM public.water_features w
  WHERE extensions.ST_DWithin(w.geom::extensions.geography, pt_geog, p_radius_m);

  RETURN jsonb_build_object(
    'radius_m', p_radius_m,
    'provenance_note', 'Estimated spatial exposure from mapped baseline datasets; not confirmed damage or live accessibility.',
    'mapped_building_footprints', bldg_count,
    'nearby_road_segments', road_count,
    'nearby_road_length_m', ROUND(road_len_m, 2),
    'nearby_healthcare_facilities', healthcare_count,
    'nearby_emergency_facilities', emergency_count,
    'nearby_water_features', water_count
  );
END;
$$;
