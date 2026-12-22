-- TRINETRA P02 Reference Seed Data
-- Contains canonical roles, permissions, incident categories, and Andhra Pradesh state entry.
-- NO hardcoded production accounts/passwords, NO fake boundary geometries, NO simulated incidents.

INSERT INTO public.roles (code, display_name, description) VALUES
  ('state_admin', 'State Administrator', 'Full administrative control over the unified Andhra Pradesh State Command Centre.'),
  ('command_operator', 'Command Centre Operator', 'Manages disaster events, incident triage, assignments, and verification.'),
  ('field_officer', 'Field Officer', 'Submits geo-tagged incidents, field media, and verification updates.'),
  ('analyst', 'Geospatial & Assessment Analyst', 'Catalogues external datasets, triggers assessments, and verifies analytical evidence.'),
  ('observer', 'Read-Only Observer', 'Default least-privilege read-only access to authorised Command Centre views.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.user_permissions (code, description) VALUES
  ('incident:read', 'View incidents and status history'),
  ('incident:create', 'Submit new field or command incidents'),
  ('incident:verify', 'Verify or dispute incidents and evidence'),
  ('dataset:manage', 'Catalogue and manage external datasets'),
  ('assessment:run', 'Trigger and review multimodal assessments'),
  ('admin:roles', 'Assign and revoke user roles')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.incident_categories (code, display_name, description) VALUES
  ('flooding', 'Flood', 'Inundation, river overflow, or urban waterlogging'),
  ('road_blockage', 'Road Blockage', 'Submerged, washed-out, or obstructed road corridor'),
  ('bridge_damage', 'Bridge Damage', 'Structural damage or collapse of bridges/culverts'),
  ('building_damage', 'Building Damage', 'Residential, commercial, or public building damage'),
  ('landslide', 'Landslide', 'Slope failure, mudslide, or rockfall'),
  ('rescue_requirement', 'Rescue Requirement', 'Immediate search and rescue assistance needed'),
  ('medical_emergency', 'Medical Emergency', 'Urgent medical care or casualty evacuation needed'),
  ('missing_or_isolated_people', 'Missing or Isolated People', 'Stranded or unaccounted individuals'),
  ('shelter_requirement', 'Shelter Requirement', 'Temporary relief camp or shelter capacity needed'),
  ('other_infrastructure_damage', 'Other Infrastructure Damage', 'Power, telecom, water supply, or other utility damage')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.states (name, lgd_code) VALUES
  ('Andhra Pradesh', '28')
ON CONFLICT (name) DO NOTHING;
