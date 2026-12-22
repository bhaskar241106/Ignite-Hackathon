-- TRINETRA P10 Migration 0012: Satellite Intelligence, Processing Runs & Flood Extent
-- Stores product metadata, processing provenance, and derived vector polygons in PostGIS.
-- Large raster assets reside in Supabase Storage ('satellite-data' / 'processed-geospatial').

SET search_path TO public, extensions;

CREATE TABLE IF NOT EXISTS public.satellite_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id UUID REFERENCES public.external_datasets(id) ON DELETE SET NULL,
  mission TEXT NOT NULL CHECK (mission IN ('Sentinel-1', 'Sentinel-2')),
  product_identifier TEXT NOT NULL UNIQUE,
  product_type TEXT NOT NULL,
  acquisition_time TIMESTAMPTZ NOT NULL,
  publication_time TIMESTAMPTZ,
  download_time TIMESTAMPTZ,
  processing_time TIMESTAMPTZ,
  orbit_direction TEXT CHECK (orbit_direction IN ('ASCENDING', 'DESCENDING') OR orbit_direction IS NULL),
  relative_orbit INTEGER,
  polarization TEXT,
  cloud_cover_pct NUMERIC(5, 2) CHECK (cloud_cover_pct IS NULL OR (cloud_cover_pct >= 0 AND cloud_cover_pct <= 100)),
  spatial_resolution_m NUMERIC(8, 2),
  crs TEXT NOT NULL DEFAULT 'EPSG:4326',
  footprint extensions.geometry(Polygon, 4326) CHECK (footprint IS NULL OR extensions.ST_IsValid(footprint)),
  source_name TEXT NOT NULL DEFAULT 'Copernicus Data Space Ecosystem',
  source_url TEXT,
  licence_info TEXT NOT NULL DEFAULT 'Copernicus Open Access',
  status TEXT NOT NULL DEFAULT 'discovered' CHECK (
    status IN ('discovered', 'metadata_retrieved', 'downloaded', 'validated', 'processed', 'published', 'failed')
  ),
  quality_notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_satellite_products_mission_acq ON public.satellite_products(mission, acquisition_time DESC);
CREATE INDEX IF NOT EXISTS idx_satellite_products_footprint ON public.satellite_products USING GIST (footprint);

CREATE TRIGGER trg_satellite_products_updated_at
  BEFORE UPDATE ON public.satellite_products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.satellite_processing_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disaster_event_id UUID REFERENCES public.disaster_events(id) ON DELETE SET NULL,
  algorithm_name TEXT NOT NULL,
  algorithm_version TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_product_ids UUID[] NOT NULL DEFAULT '{}',
  software_versions JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'running', 'completed', 'failed')
  ),
  warnings TEXT[] NOT NULL DEFAULT '{}',
  error_message TEXT,
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sat_runs_event ON public.satellite_processing_runs(disaster_event_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.satellite_raster_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processing_run_id UUID REFERENCES public.satellite_processing_runs(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.satellite_products(id) ON DELETE SET NULL,
  asset_type TEXT NOT NULL,
  storage_bucket TEXT NOT NULL CHECK (storage_bucket IN ('satellite-data', 'processed-geospatial')),
  storage_path TEXT NOT NULL,
  crs TEXT NOT NULL DEFAULT 'EPSG:4326',
  nodata_value DOUBLE PRECISION,
  byte_size BIGINT,
  checksum_sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (storage_bucket, storage_path)
);

CREATE TABLE IF NOT EXISTS public.flood_extent_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processing_run_id UUID NOT NULL REFERENCES public.satellite_processing_runs(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.satellite_products(id) ON DELETE SET NULL,
  observation_date TIMESTAMPTZ NOT NULL,
  water_class TEXT NOT NULL CHECK (
    water_class IN ('potential_inundation', 'permanent_water', 'uncertain_water', 'newly_inundated')
  ),
  area_sq_m NUMERIC(16, 2) NOT NULL CHECK (area_sq_m >= 0),
  area_sq_km NUMERIC(14, 4) NOT NULL CHECK (area_sq_km >= 0),
  confidence_score NUMERIC(4, 3) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  geom extensions.geometry(MultiPolygon, 4326) NOT NULL CHECK (extensions.ST_IsValid(geom)),
  limitations TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flood_extent_geom ON public.flood_extent_results USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_flood_extent_obs ON public.flood_extent_results(observation_date DESC);

CREATE TABLE IF NOT EXISTS public.water_change_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processing_run_id UUID NOT NULL REFERENCES public.satellite_processing_runs(id) ON DELETE CASCADE,
  pre_product_id UUID REFERENCES public.satellite_products(id) ON DELETE SET NULL,
  post_product_id UUID REFERENCES public.satellite_products(id) ON DELETE SET NULL,
  pre_date TIMESTAMPTZ NOT NULL,
  post_date TIMESTAMPTZ NOT NULL,
  newly_inundated_area_sq_km NUMERIC(14, 4) NOT NULL DEFAULT 0,
  receded_area_sq_km NUMERIC(14, 4) NOT NULL DEFAULT 0,
  persistent_water_area_sq_km NUMERIC(14, 4) NOT NULL DEFAULT 0,
  geom extensions.geometry(MultiPolygon, 4326) CHECK (geom IS NULL OR extensions.ST_IsValid(geom)),
  limitations TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_water_change_geom ON public.water_change_results USING GIST (geom);

-- Enable RLS on all P10 tables
ALTER TABLE public.satellite_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.satellite_processing_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.satellite_raster_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flood_extent_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_change_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sat_products_select_auth" ON public.satellite_products FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "sat_products_analyst_manage" ON public.satellite_products FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "sat_runs_select_auth" ON public.satellite_processing_runs FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "sat_runs_analyst_manage" ON public.satellite_processing_runs FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "sat_assets_select_auth" ON public.satellite_raster_assets FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "sat_assets_analyst_manage" ON public.satellite_raster_assets FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "flood_extent_select_auth" ON public.flood_extent_results FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "flood_extent_analyst_manage" ON public.flood_extent_results FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));

CREATE POLICY "water_change_select_auth" ON public.water_change_results FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "water_change_analyst_manage" ON public.water_change_results FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']))
  WITH CHECK (public.has_any_role(ARRAY['state_admin', 'analyst', 'command_operator']));
