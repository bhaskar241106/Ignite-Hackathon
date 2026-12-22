-- TRINETRA P02 Migration 0003: Geographical Hierarchy Foundation
-- Models states -> districts -> mandals -> villages as geographical units only.
-- Official administrative boundary geometries will be ingested in P04.

CREATE TABLE public.states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  lgd_code TEXT UNIQUE,
  centroid extensions.geometry(Point, 4326),
  boundary_geom extensions.geometry(MultiPolygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_states_updated_at
  BEFORE UPDATE ON public.states
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.districts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_id UUID NOT NULL REFERENCES public.states(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  lgd_code TEXT UNIQUE,
  centroid extensions.geometry(Point, 4326),
  boundary_geom extensions.geometry(MultiPolygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (state_id, name)
);

CREATE INDEX idx_districts_state_id ON public.districts(state_id);
CREATE INDEX idx_districts_boundary_geom ON public.districts USING GIST (boundary_geom);

CREATE TRIGGER trg_districts_updated_at
  BEFORE UPDATE ON public.districts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.mandals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  lgd_code TEXT UNIQUE,
  centroid extensions.geometry(Point, 4326),
  boundary_geom extensions.geometry(MultiPolygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (district_id, name)
);

CREATE INDEX idx_mandals_district_id ON public.mandals(district_id);
CREATE INDEX idx_mandals_boundary_geom ON public.mandals USING GIST (boundary_geom);

CREATE TRIGGER trg_mandals_updated_at
  BEFORE UPDATE ON public.mandals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.villages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mandal_id UUID NOT NULL REFERENCES public.mandals(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  lgd_code TEXT UNIQUE,
  centroid extensions.geometry(Point, 4326),
  boundary_geom extensions.geometry(MultiPolygon, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mandal_id, name)
);

CREATE INDEX idx_villages_mandal_id ON public.villages(mandal_id);
CREATE INDEX idx_villages_boundary_geom ON public.villages USING GIST (boundary_geom);

CREATE TRIGGER trg_villages_updated_at
  BEFORE UPDATE ON public.villages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
