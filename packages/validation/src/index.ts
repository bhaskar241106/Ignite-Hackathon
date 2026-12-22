/**
 * @trinetra/validation
 * Shared runtime validation rules for incidents, coordinates, and field observations.
 */

export interface IncidentDraftInput {
  title: string;
  categoryId: string;
  description: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  observedAt: string;
  latitude?: string | number | undefined;
  longitude?: string | number | undefined;
  estimatedAffectedPopulation?: string | number | undefined;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export const OBSERVATION_CATEGORIES = [
  'floodwater_presence',
  'road_accessibility',
  'building_damage_observation',
  'infrastructure_disruption',
  'population_evacuation',
  'rescue_relief_requirement',
  'other_ground_condition',
] as const;

export type ObservationCategory = (typeof OBSERVATION_CATEGORIES)[number];

export interface FieldObservationDraft {
  category: ObservationCategory;
  description: string;
  recordedAt: string;
  incidentId?: string | undefined;
  latitude?: string | number | undefined;
  longitude?: string | number | undefined;
}

export function validateCoordinates(
  latInput?: string | number,
  lonInput?: string | number,
): { valid: boolean; lat?: number; lon?: number; error?: string } {
  const latStr = latInput !== undefined ? String(latInput).trim() : '';
  const lonStr = lonInput !== undefined ? String(lonInput).trim() : '';

  if (!latStr && !lonStr) {
    return { valid: true };
  }
  if (!latStr || !lonStr) {
    return { valid: false, error: 'Both latitude and longitude are required when providing coordinates.' };
  }

  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90.' };
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180.' };
  }
  return { valid: true, lat, lon };
}

export function validateIncidentDraft(input: IncidentDraftInput): ValidationResult {
  const errors: Record<string, string> = {};

  const title = input.title.trim();
  if (title.length < 4 || title.length > 160) {
    errors.title = 'Incident title must be between 4 and 160 characters.';
  }

  if (!input.categoryId.trim()) {
    errors.categoryId = 'Please select a disaster category.';
  }

  const desc = input.description.trim();
  if (desc.length < 10 || desc.length > 2000) {
    errors.description = 'Description must be between 10 and 2000 characters.';
  }

  if (!['low', 'moderate', 'high', 'critical'].includes(input.severity)) {
    errors.severity = 'Select a valid severity level.';
  }

  const parsedDate = Date.parse(input.observedAt);
  if (Number.isNaN(parsedDate)) {
    errors.observedAt = 'Provide a valid observed date and time (ISO format).';
  }

  const coordCheck = validateCoordinates(input.latitude, input.longitude);
  if (!coordCheck.valid && coordCheck.error) {
    errors.coordinates = coordCheck.error;
  }

  if (
    input.estimatedAffectedPopulation !== undefined &&
    String(input.estimatedAffectedPopulation).trim() !== ''
  ) {
    const pop = Number(input.estimatedAffectedPopulation);
    if (!Number.isInteger(pop) || pop < 0) {
      errors.estimatedAffectedPopulation = 'Estimated affected population must be a non-negative integer.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateFieldObservationDraft(input: FieldObservationDraft): ValidationResult {
  const errors: Record<string, string> = {};

  if (!OBSERVATION_CATEGORIES.includes(input.category)) {
    errors.category = 'Select a valid observation category.';
  }
  const desc = input.description.trim();
  if (desc.length < 10 || desc.length > 1500) {
    errors.description = 'Observation description must be between 10 and 1500 characters.';
  }
  if (Number.isNaN(Date.parse(input.recordedAt))) {
    errors.recordedAt = 'Provide a valid observation timestamp.';
  }
  const coordCheck = validateCoordinates(input.latitude, input.longitude);
  if (!coordCheck.valid && coordCheck.error) {
    errors.coordinates = coordCheck.error;
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
