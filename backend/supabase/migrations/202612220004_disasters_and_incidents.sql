-- TRINETRA P02 Migration 0004: Disaster Events & Incident Foundation
-- Supports client-generated UUIDs and idempotency keys for offline-first sync.

CREATE TABLE public.disaster_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('monitoring', 'active', 'recovery', 'archived')
  ),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  affected_area extensions.geometry(MultiPolygon, 4326),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_disaster_events_status ON public.disaster_events(status);
CREATE INDEX idx_disaster_events_area ON public.disaster_events USING GIST (affected_area);

CREATE TRIGGER trg_disaster_events_updated_at
  BEFORE UPDATE ON public.disaster_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.incident_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disaster_event_id UUID REFERENCES public.disaster_events(id) ON DELETE SET NULL,
  category_id UUID NOT NULL REFERENCES public.incident_categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
  location extensions.geometry(Point, 4326) NOT NULL,
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  mandal_id UUID REFERENCES public.mandals(id) ON DELETE SET NULL,
  village_id UUID REFERENCES public.villages(id) ON DELETE SET NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  current_status TEXT NOT NULL DEFAULT 'reported' CHECK (
    current_status IN ('reported', 'triaged', 'dispatched', 'in_progress', 'resolved', 'closed')
  ),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (
    verification_status IN ('unverified', 'officer_reported', 'independently_verified', 'disputed')
  ),
  -- Explicitly an estimate, never treated as a confirmed live headcount
  estimated_affected_population INTEGER CHECK (
    estimated_affected_population IS NULL OR estimated_affected_population >= 0
  ),
  idempotency_key TEXT UNIQUE,
  sync_status TEXT NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending', 'synced', 'conflict')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_incidents_location ON public.incidents USING GIST (location);
CREATE INDEX idx_incidents_event_status ON public.incidents(disaster_event_id, current_status);
CREATE INDEX idx_incidents_reporter ON public.incidents(reporter_id);
CREATE INDEX idx_incidents_reported_at ON public.incidents(reported_at DESC);

CREATE TRIGGER trg_incidents_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.incident_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  verification_status TEXT,
  notes TEXT,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_incident_status_history_incident ON public.incident_status_history(incident_id, created_at DESC);

CREATE TABLE public.incident_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assignment_type TEXT NOT NULL DEFAULT 'verification' CHECK (
    assignment_type IN ('verification', 'response', 'assessment')
  ),
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (
    status IN ('assigned', 'accepted', 'completed', 'cancelled')
  ),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_incident_assignments_assignee ON public.incident_assignments(assigned_to, status);

CREATE TRIGGER trg_incident_assignments_updated_at
  BEFORE UPDATE ON public.incident_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
