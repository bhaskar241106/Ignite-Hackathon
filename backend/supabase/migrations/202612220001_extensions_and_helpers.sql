-- TRINETRA P02 Migration 0001: Extensions & Core Helper Functions
-- Enables PostGIS and pgcrypto, and defines the standard updated_at trigger.

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Make PostGIS geometry/geography types easily resolvable
SET search_path TO public, extensions;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;
