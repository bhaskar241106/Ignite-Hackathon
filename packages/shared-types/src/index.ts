/**
 * @trinetra/shared-types
 * Canonical foundational types, enums, and API envelope contracts shared
 * across TRINETRA applications and Edge Functions.
 */

export type Uuid = string;
export type IsoTimestamp = string;

export const INCIDENT_CATEGORIES = [
  'flooding',
  'road_blockage',
  'bridge_damage',
  'building_damage',
  'landslide',
  'rescue_requirement',
  'medical_emergency',
  'missing_or_isolated_people',
  'shelter_requirement',
  'other_infrastructure_damage',
] as const;

export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

export const VERIFICATION_STATUSES = [
  'unverified',
  'officer_reported',
  'independently_verified',
  'disputed',
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const PROVENANCE_CLASSES = [
  'observed',
  'ai_generated',
  'estimated',
  'officer_reported',
  'independently_verified',
] as const;

export type ProvenanceClass = (typeof PROVENANCE_CLASSES)[number];

export const EVIDENCE_MODALITIES = [
  'optical_satellite',
  'sar_satellite',
  'ground_photo',
  'aerial_imagery',
  'field_report',
  'weather_observation',
  'gis_dataset',
  'population_dataset',
  'infrastructure_info',
] as const;

export type EvidenceModality = (typeof EVIDENCE_MODALITIES)[number];

export interface ApiEnvelopeMeta {
  request_id: Uuid;
  timestamp: IsoTimestamp;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export type ApiResponse<T> =
  | {
      ok: true;
      data: T;
      meta: ApiEnvelopeMeta;
    }
  | {
      ok: false;
      error: ApiErrorPayload;
      meta: ApiEnvelopeMeta;
    };

export function createSuccessResponse<T>(
  data: T,
  meta: ApiEnvelopeMeta,
): ApiResponse<T> {
  return { ok: true, data, meta };
}

export function createErrorResponse(
  error: ApiErrorPayload,
  meta: ApiEnvelopeMeta,
): ApiResponse<never> {
  return { ok: false, error, meta };
}
