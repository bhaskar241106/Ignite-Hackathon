import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ERROR_CODES,
  type PublicSupabaseConfig,
} from '@trinetra/configuration';
import {
  createErrorResponse,
  createSuccessResponse,
  type ApiResponse,
  type Uuid,
} from '@trinetra/shared-types';

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

export type AdminLevel = 'state' | 'district' | 'mandal' | 'village';

export interface AdminUnitRecord {
  id: Uuid;
  name: string;
  lgd_code: string | null;
  area_sq_km: number | null;
  source_name: string | null;
  is_active: boolean;
}

export interface AdminHierarchyLookup {
  in_andhra_pradesh: boolean;
  state_id: Uuid | null;
  state_name: string | null;
  district_id: Uuid | null;
  district_name: string | null;
  mandal_id: Uuid | null;
  mandal_name: string | null;
  village_id: Uuid | null;
  village_name: string | null;
}

export interface AdminSearchResult {
  id: Uuid;
  level: AdminLevel;
  name: string;
  lgd_code: string | null;
  parent_id: Uuid | null;
  has_boundary: boolean;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    id?: string;
    geometry: Record<string, unknown>;
    properties: Record<string, unknown>;
  }>;
}

export type TrinetraRoleCode =
  | 'state_admin'
  | 'command_operator'
  | 'field_officer'
  | 'analyst'
  | 'observer';

export interface AuthenticatedUserContext {
  userId: Uuid;
  email: string | null;
  fullName: string;
  roles: TrinetraRoleCode[];
  primaryRole: TrinetraRoleCode;
}

export interface DisasterEventRecord {
  id: Uuid;
  title: string;
  hazard_type: string;
  status: 'monitoring' | 'active' | 'recovery' | 'archived';
  started_at: string;
  ended_at: string | null;
}

export interface IncidentSummaryRecord {
  id: Uuid;
  title: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  current_status: string;
  verification_status: string;
  reported_at: string;
  location: { type: 'Point'; coordinates: [number, number] } | null;
  incident_categories?: { display_name: string } | null;
  districts?: { name: string } | null;
}

export interface OverviewSituationCounts {
  activeDisasterEvents: number;
  reportedIncidents: number;
  awaitingVerification: number;
  criticalIncidents: number;
  evidenceRecords: number;
}

export interface GlobalSearchResults {
  adminUnits: AdminSearchResult[];
  incidents: Array<{ id: Uuid; title: string; severity: string; current_status: string }>;
  disasterEvents: Array<{ id: Uuid; title: string; hazard_type: string; status: string }>;
}

export type IncidentStatus =
  | 'reported'
  | 'triaged'
  | 'dispatched'
  | 'in_progress'
  | 'resolved'
  | 'closed';

export type IncidentSeverity = 'low' | 'moderate' | 'high' | 'critical';
export type IncidentVerificationStatus =
  | 'unverified'
  | 'officer_reported'
  | 'independently_verified'
  | 'disputed';

export interface IncidentCategoryRecord {
  id: Uuid;
  code: string;
  display_name: string;
}

export interface IncidentListFilters extends PaginationParams {
  search?: string;
  categoryId?: Uuid;
  districtId?: Uuid;
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  verificationStatus?: IncidentVerificationStatus;
  disasterEventId?: Uuid;
  sortBy?: 'reported_at' | 'updated_at' | 'severity';
  sortOrder?: 'asc' | 'desc';
}

export interface IncidentDetailRecord extends IncidentSummaryRecord {
  description: string;
  disaster_event_id: Uuid | null;
  category_id: Uuid;
  district_id: Uuid | null;
  mandal_id: Uuid | null;
  village_id: Uuid | null;
  reporter_id: Uuid;
  estimated_affected_population: number | null;
  updated_at: string;
  profiles?: { full_name: string; designation: string | null } | null;
  mandals?: { name: string } | null;
  villages?: { name: string } | null;
  disaster_events?: { id: Uuid; title: string; hazard_type: string; status: string } | null;
}

export interface IncidentStatusHistoryRecord {
  id: Uuid;
  incident_id: Uuid;
  previous_status: string | null;
  new_status: string;
  verification_status: string | null;
  notes: string | null;
  changed_by: Uuid | null;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface EvidenceRecordItem {
  id: Uuid;
  disaster_event_id: Uuid | null;
  incident_id: Uuid | null;
  source_type: string;
  provenance_class: string;
  title: string;
  summary: string | null;
  location: { type: string; coordinates: unknown } | null;
  collected_at: string | null;
  acquired_at: string | null;
  verification_status: string;
  confidence_score: number | null;
  submitted_by: Uuid | null;
  metadata: Record<string, unknown>;
  created_at: string;
  profiles?: { full_name: string } | null;
  incidents?: { id: Uuid; title: string } | null;
}

export interface IncidentMediaRecord {
  id: Uuid;
  incident_id: Uuid;
  evidence_id: Uuid | null;
  storage_bucket: 'incident-photos' | 'incident-videos' | 'incident-audio';
  storage_path: string;
  media_type: 'photo' | 'video' | 'audio';
  mime_type: string;
  byte_size: number;
  checksum_sha256: string | null;
  captured_at: string | null;
  created_at: string;
}

export interface EvidenceVerificationRecord {
  id: Uuid;
  evidence_id: Uuid;
  verified_by: Uuid;
  status: 'officer_reported' | 'independently_verified' | 'disputed';
  rationale: string;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface AnalyticsReportData {
  generatedAt: string;
  dateFrom: string | null;
  dateTo: string | null;
  totalIncidents: number;
  totalEvents: number;
  totalEvidence: number;
  byCategory: Array<{ label: string; count: number }>;
  byDistrict: Array<{ label: string; count: number }>;
  byStatus: Array<{ label: string; count: number }>;
  bySeverity: Array<{ label: string; count: number }>;
  byVerification: Array<{ label: string; count: number }>;
  incidentTrend: Array<{ date: string; count: number }>;
  evidenceTrend: Array<{ date: string; count: number }>;
}

export interface ExternalDatasetRecord {
  id: Uuid;
  source_name: string;
  dataset_title: string;
  provider: string | null;
  source_url: string | null;
  dataset_category: string | null;
  dataset_version: string | null;
  observation_date: string | null;
  acquired_at: string | null;
  spatial_resolution_m: number | null;
  coordinate_system: string | null;
  licence_info: string | null;
  file_format: string | null;
  import_status: 'investigated' | 'downloaded' | 'validated' | 'imported' | 'failed' | 'outdated';
  processing_status: string;
  update_frequency: string | null;
  known_limitations: string | null;
}

export interface LocationExposureSummary {
  radius_m: number;
  provenance_note: string;
  mapped_building_footprints: number;
  nearby_road_segments: number;
  nearby_road_length_m: number;
  nearby_healthcare_facilities: number;
  nearby_emergency_facilities: number;
  nearby_water_features: number;
}

export interface SatelliteProductRecord {
  id: Uuid;
  mission: 'Sentinel-1' | 'Sentinel-2';
  product_identifier: string;
  product_type: string;
  acquisition_time: string;
  publication_time: string | null;
  download_time: string | null;
  processing_time: string | null;
  orbit_direction: string | null;
  relative_orbit: number | null;
  polarization: string | null;
  cloud_cover_pct: number | null;
  spatial_resolution_m: number | null;
  crs: string;
  footprint: { type: 'Polygon'; coordinates: number[][][] } | null;
  source_name: string;
  source_url: string | null;
  status: string;
  quality_notes: string | null;
}

export interface SatelliteProcessingRunRecord {
  id: Uuid;
  disaster_event_id: Uuid | null;
  algorithm_name: string;
  algorithm_version: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  warnings: string[];
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface FloodExtentResultRecord {
  id: Uuid;
  processing_run_id: Uuid;
  product_id: Uuid | null;
  observation_date: string;
  water_class: 'potential_inundation' | 'permanent_water' | 'uncertain_water' | 'newly_inundated';
  area_sq_m: number;
  area_sq_km: number;
  confidence_score: number | null;
  geom: { type: 'MultiPolygon'; coordinates: number[][][][] };
  limitations: string | null;
}

export interface WaterChangeResultRecord {
  id: Uuid;
  processing_run_id: Uuid;
  pre_date: string;
  post_date: string;
  newly_inundated_area_sq_km: number;
  receded_area_sq_km: number;
  persistent_water_area_sq_km: number;
  geom: { type: 'MultiPolygon'; coordinates: number[][][][] } | null;
  limitations: string | null;
}

export interface AssessmentConfigRecord {
  id: Uuid;
  config_name: string;
  version?: number;
  human_exposure_weight: number;
  infrastructure_impact_weight: number;
  hazard_severity_weight: number;
  access_difficulty_weight: number;
  scale_min?: number;
  scale_max?: number;
  methodology_notes?: string;
}

export interface MultimodalAssessmentRecord {
  id: Uuid;
  assessment_run_id: Uuid;
  incident_id: Uuid | null;
  configuration_id?: Uuid | null;
  disaster_type: string | null;
  hazard_severity: string | null;
  confidence_score: number | null;
  confidence_category: string | null;
  data_completeness: number | null;
  has_conflicting_evidence: boolean;
  weights_snapshot?: Record<string, number>;
  scoring_methodology?: string | null;
  explanation: {
    assessment_headline?: string;
    supporting_observations?: string[];
    contradictory_observations?: string[];
    uncertainty?: string[];
    recommended_verification?: string[];
  };
  missing_evidence: string[];
  uncertainty_factors: string[];
  review_status: 'pending_review' | 'confirmed' | 'rejected' | 'needs_verification' | 'escalated';
  assessed_at: string;
  response_priorities?: {
    human_exposure_norm: number;
    infrastructure_impact_norm: number;
    hazard_severity_norm: number;
    access_difficulty_norm: number;
    composite_priority_score: number;
    weights_used: Record<string, number>;
  } | null;
}

export interface AssessmentReviewRecord {
  id: Uuid;
  assessment_result_id: Uuid;
  reviewer_id: Uuid;
  decision: 'confirmed' | 'rejected' | 'needs_verification' | 'escalated';
  notes: string;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface CopilotConversationRecord {
  id: Uuid;
  user_id: Uuid;
  title: string;
  context_incident_id: Uuid | null;
  status: 'active' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface CopilotSourceRecord {
  id: Uuid;
  message_id: Uuid;
  source_type: 'incident' | 'evidence' | 'assessment' | 'satellite_product' | 'external_dataset' | 'geospatial';
  source_id: Uuid;
  source_label: string;
  observed_at: string | null;
}

export interface CopilotToolInvocationRecord {
  id: Uuid;
  message_id: Uuid;
  tool_name: string;
  execution_status: 'success' | 'empty' | 'error' | 'denied';
  record_count: number;
}

export interface CopilotMessageRecord {
  id: Uuid;
  conversation_id: Uuid;
  role: 'user' | 'assistant' | 'system';
  content: string;
  intent: string | null;
  provider_status:
    | 'live_llm'
    | 'deterministic_fallback'
    | 'provider_unavailable'
    | 'clarification_needed'
    | 'blocked'
    | null;
  model_used: string | null;
  safety_flags: string[];
  created_at: string;
  copilot_response_sources?: CopilotSourceRecord[];
  copilot_tool_invocations?: CopilotToolInvocationRecord[];
}

export interface CreateIncidentInput {
  id: Uuid;
  disaster_event_id?: Uuid | null;
  category_id: Uuid;
  title: string;
  description: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  location_geojson: { type: 'Point'; coordinates: [number, number] };
  district_id?: Uuid | null;
  mandal_id?: Uuid | null;
  village_id?: Uuid | null;
  reported_at?: string;
  reporter_id: Uuid;
  estimated_affected_population?: number | null;
  idempotency_key?: string;
  metadata?: Record<string, unknown>;
}

export interface UploadIncidentEvidenceInput {
  incidentId: Uuid;
  evidenceId: Uuid;
  mediaType: 'photo' | 'video' | 'audio';
  fileName: string;
  mimeType: string;
  byteSize: number;
  fileData: Uint8Array | ArrayBuffer;
  checksumSha256?: string | null;
  capturedAt?: string | null;
  locationGeojson?: { type: 'Point'; coordinates: [number, number] } | null;
  uploadedBy: Uuid;
  title?: string;
  metadata?: Record<string, unknown>;
}

export interface SubmitFieldObservationInput {
  id: Uuid;
  incidentId?: Uuid | null;
  category: string;
  description: string;
  recordedAt: string;
  officerId: Uuid;
  locationGeojson?: { type: 'Point'; coordinates: [number, number] } | null;
  metadata?: Record<string, unknown>;
}

const STORAGE_BUCKET_RULES: Record<
  'photo' | 'video' | 'audio',
  {
    bucket: 'incident-photos' | 'incident-videos' | 'incident-audio';
    sourceType: 'field_photo' | 'field_video' | 'field_audio';
    maxBytes: number;
    allowedMimeTypes: string[];
  }
> = {
  photo: {
    bucket: 'incident-photos',
    sourceType: 'field_photo',
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  video: {
    bucket: 'incident-videos',
    sourceType: 'field_video',
    maxBytes: 100 * 1024 * 1024,
    allowedMimeTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
  },
  audio: {
    bucket: 'incident-audio',
    sourceType: 'field_audio',
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm'],
  },
};

export function validateMediaForBucket(
  mediaType: 'photo' | 'video' | 'audio',
  mimeType: string,
  byteSize: number,
): { valid: boolean; error?: string } {
  const rule = STORAGE_BUCKET_RULES[mediaType];
  if (!rule.allowedMimeTypes.includes(mimeType.toLowerCase())) {
    return {
      valid: false,
      error: `Unsupported MIME type '${mimeType}' for ${mediaType}. Allowed: ${rule.allowedMimeTypes.join(', ')}`,
    };
  }
  if (byteSize <= 0 || byteSize > rule.maxBytes) {
    return {
      valid: false,
      error: `File size (${byteSize} bytes) exceeds limit of ${Math.round(rule.maxBytes / (1024 * 1024))} MiB for ${mediaType}.`,
    };
  }
  return { valid: true };
}

export function createMeta(): { request_id: Uuid; timestamp: string } {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const requestId =
    cryptoObj?.randomUUID?.() ??
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  return {
    request_id: requestId,
    timestamp: new Date().toISOString(),
  };
}

export function normalizePagination(params?: PaginationParams): { from: number; to: number } {
  const limit = Math.min(Math.max(params?.limit ?? 25, 1), 100);
  const offset = Math.max(params?.offset ?? 0, 0);
  return { from: offset, to: offset + limit - 1 };
}

/**
 * Creates a TRINETRA Supabase client using ONLY public/anon credentials.
 * Never pass service-role keys to this factory.
 */
export function createTrinetraSupabaseClient(
  config: PublicSupabaseConfig,
  customStorage?: {
    getItem: (key: string) => Promise<string | null> | string | null;
    setItem: (key: string, value: string) => Promise<void> | void;
    removeItem: (key: string) => Promise<void> | void;
  },
): SupabaseClient {
  if (!config.url.startsWith('https://') && !config.url.startsWith('http://')) {
    throw new Error('Invalid Supabase URL');
  }
  if (!config.anonKey) {
    throw new Error('Missing Supabase anonKey');
  }
  return createClient(config.url, config.anonKey, {
    auth: {
      ...(customStorage ? { storage: customStorage, detectSessionInUrl: false } : {}),
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

export type OperationalZoneSeverity = 'critical' | 'high' | 'moderate' | 'low';
export type OperationalZoneStatus = 'draft' | 'active' | 'under_review' | 'resolved' | 'archived';

export interface OperationalZoneGeometry {
  id: string;
  geometry_type: 'rectangle' | 'polygon';
  geometry_geojson: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  coordinate_reference_system: string;
  area_sq_km: number;
  version: number;
  updated_at: string;
}

export interface OperationalZoneRecord {
  id: string;
  zone_code: string;
  title: string;
  category: string;
  severity: OperationalZoneSeverity;
  status: OperationalZoneStatus;
  description: string;
  operational_instructions: string;
  intelligence_references: string[];
  assigned_officer: string;
  assigned_unit: string;
  responsible_ps?: string;
  district_police?: string;
  specific_officer?: string;
  recipient_groups: string[];
  location_summary: string;
  created_by: string;
  created_by_email: string;
  published_at: string | null;
  resolved_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  notification_count: number;
  geometry: OperationalZoneGeometry | null;
}

export interface OperationalZoneNotificationRecord {
  id: string;
  recipient_group: string;
  recipient_identifier: string;
  notification_type: string;
  message: string;
  simulation_status: 'created' | 'pending' | 'simulated_delivered' | 'simulated_failed';
  payload_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface OperationalZoneAuditRecord {
  id: string;
  performed_by: string;
  performed_by_email: string;
  action_type: string;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

export interface OperationalZoneDetailResponse {
  zone: OperationalZoneRecord;
  geometry_versions: Array<{
    id: string;
    version: number;
    geometry_type: 'rectangle' | 'polygon';
    area_sq_km: number;
    is_current: boolean;
    updated_at: string;
  }>;
  notifications: OperationalZoneNotificationRecord[];
  audit_logs: OperationalZoneAuditRecord[];
}

export class TrinetraApiClient {
  constructor(private readonly supabase: SupabaseClient) {}

  async signInWithPassword(email: string, password: string): Promise<ApiResponse<{ userId: Uuid }>> {
    const meta = createMeta();
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return createErrorResponse(
        { code: ERROR_CODES.UNAUTHORIZED, message: error?.message ?? 'Authentication failed' },
        meta,
      );
    }
    return createSuccessResponse({ userId: data.user.id }, meta);
  }

  async signUpWithPassword(
    email: string,
    password: string,
    fullName?: string,
  ): Promise<ApiResponse<{ userId: Uuid; sessionCreated: boolean }>> {
    const meta = createMeta();
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      ...(fullName ? { options: { data: { full_name: fullName } } } : {}),
    });
    if (error || !data.user) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: error?.message ?? 'Account creation failed' },
        meta,
      );
    }
    return createSuccessResponse(
      { userId: data.user.id, sessionCreated: Boolean(data.session) },
      meta,
    );
  }

  async signOut(): Promise<ApiResponse<{ signedOut: true }>> {
    const meta = createMeta();
    const { error } = await this.supabase.auth.signOut();
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse({ signedOut: true }, meta);
  }

  async getSession() {
    return this.supabase.auth.getSession();
  }

  async requestPasswordReset(email: string, redirectTo?: string): Promise<ApiResponse<{ sent: true }>> {
    const meta = createMeta();
    const { error } = await this.supabase.auth.resetPasswordForEmail(
      email,
      redirectTo ? { redirectTo } : undefined,
    );
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.VALIDATION_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse({ sent: true }, meta);
  }

  async listIncidents(
    params?: PaginationParams & { disasterEventId?: Uuid },
  ): Promise<ApiResponse<unknown[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    let query = this.supabase
      .from('incidents')
      .select('*')
      .order('reported_at', { ascending: false })
      .range(from, to);

    if (params?.disasterEventId) {
      query = query.eq('disaster_event_id', params.disasterEventId);
    }

    const { data, error } = await query;
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data ?? [], meta);
  }

  async createIncident(input: CreateIncidentInput): Promise<ApiResponse<unknown>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('incidents')
      .insert({
        id: input.id,
        disaster_event_id: input.disaster_event_id ?? null,
        category_id: input.category_id,
        title: input.title,
        description: input.description,
        severity: input.severity,
        location: input.location_geojson,
        district_id: input.district_id ?? null,
        mandal_id: input.mandal_id ?? null,
        village_id: input.village_id ?? null,
        reported_at: input.reported_at ?? new Date().toISOString(),
        reporter_id: input.reporter_id,
        estimated_affected_population: input.estimated_affected_population ?? null,
        idempotency_key: input.idempotency_key ?? input.id,
        metadata: input.metadata ?? {},
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return createErrorResponse(
          { code: ERROR_CODES.DUPLICATE_IGNORED, message: 'Incident already submitted (idempotency match).' },
          meta,
        );
      }
      return createErrorResponse({ code: ERROR_CODES.VALIDATION_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data, meta);
  }

  async uploadIncidentEvidenceMedia(
    input: UploadIncidentEvidenceInput,
  ): Promise<ApiResponse<{ evidenceId: Uuid; storagePath: string; bucket: string }>> {
    const meta = createMeta();
    const check = validateMediaForBucket(input.mediaType, input.mimeType, input.byteSize);
    if (!check.valid) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: check.error ?? 'Invalid media file' },
        meta,
      );
    }

    const rule = STORAGE_BUCKET_RULES[input.mediaType];
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${input.incidentId}/${input.evidenceId}-${safeName}`;

    // 1. Ensure evidence_records row exists (idempotent on evidenceId)
    const { error: evErr } = await this.supabase.from('evidence_records').upsert(
      {
        id: input.evidenceId,
        incident_id: input.incidentId,
        source_type: rule.sourceType,
        provenance_class: 'officer_reported',
        title: input.title ?? input.fileName,
        location: input.locationGeojson ?? null,
        collected_at: input.capturedAt ?? new Date().toISOString(),
        verification_status: 'officer_reported',
        submitted_by: input.uploadedBy,
        metadata: {
          original_filename: input.fileName,
          ...(input.metadata ?? {}),
        },
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );

    if (evErr) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: evErr.message }, meta);
    }

    // 2. Upload binary to private Supabase Storage bucket (never overwrite existing)
    const { error: upErr } = await this.supabase.storage
      .from(rule.bucket)
      .upload(storagePath, input.fileData, {
        contentType: input.mimeType,
        upsert: false,
      });

    if (upErr && !upErr.message.toLowerCase().includes('already exists')) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: upErr.message }, meta);
    }

    // 3. Record incident_media metadata & checksum
    const { error: medErr } = await this.supabase.from('incident_media').upsert(
      {
        id: input.evidenceId,
        incident_id: input.incidentId,
        evidence_id: input.evidenceId,
        storage_bucket: rule.bucket,
        storage_path: storagePath,
        media_type: input.mediaType,
        mime_type: input.mimeType,
        byte_size: input.byteSize,
        checksum_sha256: input.checksumSha256 ?? null,
        captured_at: input.capturedAt ?? new Date().toISOString(),
        capture_location: input.locationGeojson ?? null,
        uploaded_by: input.uploadedBy,
        metadata: { original_filename: input.fileName },
      },
      { onConflict: 'storage_bucket,storage_path', ignoreDuplicates: true },
    );

    if (medErr) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: medErr.message }, meta);
    }

    return createSuccessResponse(
      { evidenceId: input.evidenceId, storagePath, bucket: rule.bucket },
      meta,
    );
  }

  async submitFieldObservationRecord(
    input: SubmitFieldObservationInput,
  ): Promise<ApiResponse<{ id: Uuid }>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('evidence_records')
      .insert({
        id: input.id,
        incident_id: input.incidentId ?? null,
        source_type: 'text_report',
        provenance_class: 'officer_reported',
        title: `Field Observation: ${input.category.replace(/_/g, ' ')}`,
        summary: input.description.trim(),
        location: input.locationGeojson ?? null,
        collected_at: input.recordedAt,
        verification_status: 'officer_reported',
        submitted_by: input.officerId,
        metadata: {
          observation_category: input.category,
          ...(input.metadata ?? {}),
        },
      })
      .select('id')
      .single();

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: error.message }, meta);
    }
    return createSuccessResponse({ id: (data as { id: Uuid }).id }, meta);
  }

  async listIncidentMedia(incidentId: Uuid): Promise<ApiResponse<unknown[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('incident_media')
      .select('*')
      .eq('incident_id', incidentId)
      .order('created_at', { ascending: false });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data ?? [], meta);
  }

  async getSignedMediaUrl(
    bucket: 'incident-photos' | 'incident-videos' | 'incident-audio' | 'assessment-exports',
    path: string,
    expiresInSeconds = 300,
  ): Promise<ApiResponse<{ signedUrl: string }>> {
    const meta = createMeta();
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .createSignedUrl(path, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return createErrorResponse(
        { code: ERROR_CODES.FORBIDDEN, message: error?.message ?? 'Unable to sign URL' },
        meta,
      );
    }
    return createSuccessResponse({ signedUrl: data.signedUrl }, meta);
  }

  async listAssessmentResults(
    assessmentRunId: Uuid,
    params?: PaginationParams,
  ): Promise<ApiResponse<unknown[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('assessment_results')
      .select('*')
      .eq('assessment_run_id', assessmentRunId)
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data ?? [], meta);
  }

  async listDistricts(params?: PaginationParams): Promise<ApiResponse<AdminUnitRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('districts')
      .select('id, name, lgd_code, area_sq_km, source_name, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as AdminUnitRecord[], meta);
  }

  async listMandalsByDistrict(
    districtId: Uuid,
    params?: PaginationParams,
  ): Promise<ApiResponse<AdminUnitRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('mandals')
      .select('id, name, lgd_code, area_sq_km, source_name, is_active')
      .eq('district_id', districtId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as AdminUnitRecord[], meta);
  }

  async listVillagesByMandal(
    mandalId: Uuid,
    params?: PaginationParams,
  ): Promise<ApiResponse<AdminUnitRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('villages')
      .select('id, name, lgd_code, area_sq_km, source_name, is_active')
      .eq('mandal_id', mandalId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as AdminUnitRecord[], meta);
  }

  async getAdminBoundariesGeoJson(options: {
    level: AdminLevel;
    parentId?: Uuid | null;
    simplifyTolerance?: number;
    bbox?: [number, number, number, number] | null;
  }): Promise<ApiResponse<GeoJsonFeatureCollection>> {
    const meta = createMeta();
    const { data, error } = await this.supabase.rpc('get_admin_boundaries_geojson', {
      p_level: options.level,
      p_parent_id: options.parentId ?? null,
      p_simplify_tolerance: options.simplifyTolerance ?? 0.001,
      p_bbox: options.bbox ?? null,
    });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(
      (data as GeoJsonFeatureCollection) ?? { type: 'FeatureCollection', features: [] },
      meta,
    );
  }

  async locateAdminHierarchy(
    lon: number,
    lat: number,
  ): Promise<ApiResponse<AdminHierarchyLookup | null>> {
    const meta = createMeta();
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: 'Coordinates out of WGS84 bounds' },
        meta,
      );
    }
    const { data, error } = await this.supabase.rpc('locate_admin_hierarchy', {
      p_lon: lon,
      p_lat: lat,
    });
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    const row = Array.isArray(data) ? (data[0] ?? null) : (data ?? null);
    return createSuccessResponse(row as AdminHierarchyLookup | null, meta);
  }

  async searchAdminUnits(
    query: string,
    level?: AdminLevel | null,
    limit = 20,
  ): Promise<ApiResponse<AdminSearchResult[]>> {
    const meta = createMeta();
    const trimmed = query.trim();
    if (!trimmed) {
      return createSuccessResponse([], meta);
    }
    const { data, error } = await this.supabase.rpc('search_admin_units', {
      p_query: trimmed,
      p_level: level ?? null,
      p_limit: Math.min(Math.max(limit, 1), 50),
    });
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as AdminSearchResult[], meta);
  }

  async getCurrentUserContext(): Promise<ApiResponse<AuthenticatedUserContext>> {
    const meta = createMeta();
    const { data: userData, error: userErr } = await this.supabase.auth.getUser();
    if (userErr || !userData.user) {
      return createErrorResponse(
        { code: ERROR_CODES.UNAUTHORIZED, message: userErr?.message ?? 'Not authenticated' },
        meta,
      );
    }

    const userId = userData.user.id;
    const { data: profile } = await this.supabase
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle();

    const { data: roleRows } = await this.supabase
      .from('user_roles')
      .select('roles(code)')
      .eq('user_id', userId);

    const roles: TrinetraRoleCode[] = [];
    if (Array.isArray(roleRows)) {
      for (const row of roleRows) {
        const r = (row as { roles?: { code?: string } | Array<{ code?: string }> }).roles;
        const code = Array.isArray(r) ? r[0]?.code : r?.code;
        if (code) roles.push(code as TrinetraRoleCode);
      }
    }
    if (roles.length === 0) roles.push('observer');

    const precedence: TrinetraRoleCode[] = [
      'state_admin',
      'command_operator',
      'analyst',
      'field_officer',
      'observer',
    ];
    const primaryRole = precedence.find((r) => roles.includes(r)) ?? 'observer';

    return createSuccessResponse(
      {
        userId,
        email: userData.user.email ?? null,
        fullName:
          (profile as { full_name?: string } | null)?.full_name ??
          userData.user.email ??
          'TRINETRA Operator',
        roles,
        primaryRole,
      },
      meta,
    );
  }

  async listDisasterEvents(params?: PaginationParams): Promise<ApiResponse<DisasterEventRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('disaster_events')
      .select('id, title, hazard_type, status, started_at, ended_at')
      .order('started_at', { ascending: false })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as DisasterEventRecord[], meta);
  }

  async listRecentIncidents(limit = 10): Promise<ApiResponse<IncidentSummaryRecord[]>> {
    const meta = createMeta();
    const bounded = Math.min(Math.max(limit, 1), 50);
    const { data, error } = await this.supabase
      .from('incidents')
      .select(
        'id, title, severity, current_status, verification_status, reported_at, location, incident_categories(display_name), districts(name)',
      )
      .order('reported_at', { ascending: false })
      .limit(bounded);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as IncidentSummaryRecord[], meta);
  }

  async getOverviewSituationCounts(): Promise<ApiResponse<OverviewSituationCounts>> {
    const meta = createMeta();
    const [eventsRes, totalIncRes, unverifiedRes, criticalRes, evidenceRes] = await Promise.all([
      this.supabase
        .from('disaster_events')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active'),
      this.supabase.from('incidents').select('id', { count: 'exact', head: true }),
      this.supabase
        .from('incidents')
        .select('id', { count: 'exact', head: true })
        .eq('verification_status', 'unverified'),
      this.supabase
        .from('incidents')
        .select('id', { count: 'exact', head: true })
        .eq('severity', 'critical'),
      this.supabase.from('evidence_records').select('id', { count: 'exact', head: true }),
    ]);

    const firstErr =
      eventsRes.error ??
      totalIncRes.error ??
      unverifiedRes.error ??
      criticalRes.error ??
      evidenceRes.error;

    if (firstErr) {
      return createErrorResponse(
        { code: ERROR_CODES.INTERNAL_ERROR, message: firstErr.message },
        meta,
      );
    }

    return createSuccessResponse(
      {
        activeDisasterEvents: eventsRes.count ?? 0,
        reportedIncidents: totalIncRes.count ?? 0,
        awaitingVerification: unverifiedRes.count ?? 0,
        criticalIncidents: criticalRes.count ?? 0,
        evidenceRecords: evidenceRes.count ?? 0,
      },
      meta,
    );
  }

  async searchGlobal(query: string): Promise<ApiResponse<GlobalSearchResults>> {
    const meta = createMeta();
    const q = query.trim();
    if (!q) {
      return createSuccessResponse({ adminUnits: [], incidents: [], disasterEvents: [] }, meta);
    }

    const [adminRes, incRes, evtRes] = await Promise.all([
      this.searchAdminUnits(q, null, 8),
      this.supabase
        .from('incidents')
        .select('id, title, severity, current_status')
        .ilike('title', `%${q}%`)
        .limit(5),
      this.supabase
        .from('disaster_events')
        .select('id, title, hazard_type, status')
        .ilike('title', `%${q}%`)
        .limit(5),
    ]);

    if (!adminRes.ok) return adminRes;
    if (incRes.error) {
      return createErrorResponse(
        { code: ERROR_CODES.INTERNAL_ERROR, message: incRes.error.message },
        meta,
      );
    }
    if (evtRes.error) {
      return createErrorResponse(
        { code: ERROR_CODES.INTERNAL_ERROR, message: evtRes.error.message },
        meta,
      );
    }

    return createSuccessResponse(
      {
        adminUnits: adminRes.data,
        incidents: (incRes.data ?? []) as GlobalSearchResults['incidents'],
        disasterEvents: (evtRes.data ?? []) as GlobalSearchResults['disasterEvents'],
      },
      meta,
    );
  }

  subscribeToIncidents(onInsertOrUpdate: (payload: unknown) => void): () => void {
    const channel = this.supabase
      .channel('trinetra-incidents-feed')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'incidents' },
        (payload) => onInsertOrUpdate(payload),
      )
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }

  async listIncidentCategories(): Promise<ApiResponse<IncidentCategoryRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('incident_categories')
      .select('id, code, display_name')
      .eq('is_active', true)
      .order('display_name', { ascending: true });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as IncidentCategoryRecord[], meta);
  }

  async listIncidentsFiltered(
    filters?: IncidentListFilters,
  ): Promise<ApiResponse<{ items: IncidentDetailRecord[]; total: number }>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(filters);
    const sortBy = filters?.sortBy ?? 'reported_at';
    const ascending = (filters?.sortOrder ?? 'desc') === 'asc';

    let query = this.supabase
      .from('incidents')
      .select(
        'id, title, description, severity, current_status, verification_status, reported_at, updated_at, location, disaster_event_id, category_id, district_id, mandal_id, village_id, reporter_id, estimated_affected_population, incident_categories(display_name), districts(name), mandals(name), villages(name), profiles!incidents_reporter_id_fkey(full_name, designation)',
        { count: 'exact' },
      )
      .order(sortBy, { ascending })
      .range(from, to);

    if (filters?.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters?.districtId) query = query.eq('district_id', filters.districtId);
    if (filters?.status) query = query.eq('current_status', filters.status);
    if (filters?.severity) query = query.eq('severity', filters.severity);
    if (filters?.verificationStatus) {
      query = query.eq('verification_status', filters.verificationStatus);
    }
    if (filters?.disasterEventId) query = query.eq('disaster_event_id', filters.disasterEventId);
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
      if (isUuid) {
        query = query.eq('id', q);
      } else {
        query = query.ilike('title', `%${q}%`);
      }
    }

    const { data, count, error } = await query;
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(
      {
        items: (data ?? []) as unknown as IncidentDetailRecord[],
        total: count ?? 0,
      },
      meta,
    );
  }

  async getIncidentDetail(incidentId: Uuid): Promise<
    ApiResponse<{
      incident: IncidentDetailRecord;
      history: IncidentStatusHistoryRecord[];
      evidence: EvidenceRecordItem[];
      media: IncidentMediaRecord[];
    }>
  > {
    const meta = createMeta();
    const [incRes, histRes, evRes, medRes] = await Promise.all([
      this.supabase
        .from('incidents')
        .select(
          'id, title, description, severity, current_status, verification_status, reported_at, updated_at, location, disaster_event_id, category_id, district_id, mandal_id, village_id, reporter_id, estimated_affected_population, incident_categories(display_name), districts(name), mandals(name), villages(name), profiles!incidents_reporter_id_fkey(full_name, designation), disaster_events(id, title, hazard_type, status)',
        )
        .eq('id', incidentId)
        .single(),
      this.supabase
        .from('incident_status_history')
        .select('id, incident_id, previous_status, new_status, verification_status, notes, changed_by, created_at, profiles(full_name)')
        .eq('incident_id', incidentId)
        .order('created_at', { ascending: false }),
      this.supabase
        .from('evidence_records')
        .select('id, disaster_event_id, incident_id, source_type, provenance_class, title, summary, location, collected_at, acquired_at, verification_status, confidence_score, submitted_by, metadata, created_at, profiles(full_name)')
        .eq('incident_id', incidentId)
        .order('created_at', { ascending: false }),
      this.supabase
        .from('incident_media')
        .select('id, incident_id, evidence_id, storage_bucket, storage_path, media_type, mime_type, byte_size, checksum_sha256, captured_at, created_at')
        .eq('incident_id', incidentId)
        .order('created_at', { ascending: false }),
    ]);

    if (incRes.error || !incRes.data) {
      return createErrorResponse(
        { code: ERROR_CODES.NOT_FOUND, message: incRes.error?.message ?? 'Incident not found' },
        meta,
      );
    }

    return createSuccessResponse(
      {
        incident: incRes.data as unknown as IncidentDetailRecord,
        history: (histRes.data ?? []) as unknown as IncidentStatusHistoryRecord[],
        evidence: (evRes.data ?? []) as unknown as EvidenceRecordItem[],
        media: (medRes.data ?? []) as unknown as IncidentMediaRecord[],
      },
      meta,
    );
  }

  async updateIncidentWorkflow(input: {
    incidentId: Uuid;
    previousStatus: IncidentStatus;
    newStatus: IncidentStatus;
    verificationStatus?: IncidentVerificationStatus;
    notes: string;
    changedBy: Uuid;
  }): Promise<ApiResponse<{ updated: true }>> {
    const meta = createMeta();
    const updatePayload: Record<string, unknown> = { current_status: input.newStatus };
    if (input.verificationStatus) {
      updatePayload.verification_status = input.verificationStatus;
    }

    const { data: updatedRows, error: updErr } = await this.supabase
      .from('incidents')
      .update(updatePayload)
      .eq('id', input.incidentId)
      .select('id');

    if (updErr) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: updErr.message }, meta);
    }
    if (!updatedRows || updatedRows.length === 0) {
      return createErrorResponse(
        { code: ERROR_CODES.FORBIDDEN, message: 'Permission denied or incident not found' },
        meta,
      );
    }

    const { error: histErr } = await this.supabase.from('incident_status_history').insert({
      incident_id: input.incidentId,
      previous_status: input.previousStatus,
      new_status: input.newStatus,
      verification_status: input.verificationStatus ?? null,
      notes: input.notes.trim() || null,
      changed_by: input.changedBy,
    });

    if (histErr) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: histErr.message }, meta);
    }

    return createSuccessResponse({ updated: true }, meta);
  }

  async listEvidenceRecords(params?: PaginationParams & { sourceType?: string }): Promise<
    ApiResponse<{ items: EvidenceRecordItem[]; media: IncidentMediaRecord[] }>
  > {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);

    let query = this.supabase
      .from('evidence_records')
      .select(
        'id, disaster_event_id, incident_id, source_type, provenance_class, title, summary, location, collected_at, acquired_at, verification_status, confidence_score, submitted_by, metadata, created_at, profiles(full_name), incidents(id, title)',
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params?.sourceType) {
      query = query.eq('source_type', params.sourceType);
    }

    const { data, error } = await query;
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }

    const items = (data ?? []) as unknown as EvidenceRecordItem[];
    const ids = items.map((i) => i.id);
    let media: IncidentMediaRecord[] = [];
    if (ids.length > 0) {
      const { data: medData } = await this.supabase
        .from('incident_media')
        .select('id, incident_id, evidence_id, storage_bucket, storage_path, media_type, mime_type, byte_size, checksum_sha256, captured_at, created_at')
        .in('evidence_id', ids);
      media = (medData ?? []) as unknown as IncidentMediaRecord[];
    }

    return createSuccessResponse({ items, media }, meta);
  }

  async listEvidenceVerificationHistory(
    evidenceId: Uuid,
  ): Promise<ApiResponse<EvidenceVerificationRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('evidence_verification')
      .select('id, evidence_id, verified_by, status, rationale, created_at, profiles(full_name)')
      .eq('evidence_id', evidenceId)
      .order('created_at', { ascending: false });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as EvidenceVerificationRecord[], meta);
  }

  async verifyEvidenceRecord(input: {
    evidenceId: Uuid;
    verifiedBy: Uuid;
    status: 'officer_reported' | 'independently_verified' | 'disputed';
    rationale: string;
  }): Promise<ApiResponse<{ verified: true }>> {
    const meta = createMeta();
    if (!input.rationale.trim()) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: 'Verification rationale is required' },
        meta,
      );
    }

    const { error: logErr } = await this.supabase.from('evidence_verification').insert({
      evidence_id: input.evidenceId,
      verified_by: input.verifiedBy,
      status: input.status,
      rationale: input.rationale.trim(),
    });
    if (logErr) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: logErr.message }, meta);
    }

    const { data: updRows, error: updErr } = await this.supabase
      .from('evidence_records')
      .update({ verification_status: input.status })
      .eq('id', input.evidenceId)
      .select('id');

    if (updErr || !updRows || updRows.length === 0) {
      return createErrorResponse(
        { code: ERROR_CODES.FORBIDDEN, message: updErr?.message ?? 'Unable to update evidence status' },
        meta,
      );
    }

    return createSuccessResponse({ verified: true }, meta);
  }

  async getAnalyticsReport(dateRange?: {
    dateFrom?: string;
    dateTo?: string;
  }): Promise<ApiResponse<AnalyticsReportData>> {
    const meta = createMeta();
    let incQuery = this.supabase
      .from('incidents')
      .select(
        'id, severity, current_status, verification_status, reported_at, incident_categories(display_name), districts(name)',
      );
    let evQuery = this.supabase.from('evidence_records').select('id, created_at');
    const evtQuery = this.supabase.from('disaster_events').select('id', { count: 'exact', head: true });

    if (dateRange?.dateFrom) {
      incQuery = incQuery.gte('reported_at', dateRange.dateFrom);
      evQuery = evQuery.gte('created_at', dateRange.dateFrom);
    }
    if (dateRange?.dateTo) {
      incQuery = incQuery.lte('reported_at', dateRange.dateTo);
      evQuery = evQuery.lte('created_at', dateRange.dateTo);
    }

    const [incRes, evRes, evtRes] = await Promise.all([incQuery, evQuery, evtQuery]);
    const firstErr = incRes.error ?? evRes.error ?? evtRes.error;
    if (firstErr) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: firstErr.message }, meta);
    }

    const incidents = (incRes.data ?? []) as Array<{
      severity: string;
      current_status: string;
      verification_status: string;
      reported_at: string;
      incident_categories?: { display_name?: string } | null;
      districts?: { name?: string } | null;
    }>;
    const evidence = (evRes.data ?? []) as Array<{ created_at: string }>;

    const countBy = (keys: string[]) => {
      const map = new Map<string, number>();
      for (const k of keys) {
        map.set(k, (map.get(k) ?? 0) + 1);
      }
      return Array.from(map.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);
    };

    const groupDay = (dates: string[]) => {
      const map = new Map<string, number>();
      for (const d of dates) {
        const day = d.slice(0, 10);
        map.set(day, (map.get(day) ?? 0) + 1);
      }
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, count]) => ({ date, count }));
    };

    return createSuccessResponse(
      {
        generatedAt: new Date().toISOString(),
        dateFrom: dateRange?.dateFrom ?? null,
        dateTo: dateRange?.dateTo ?? null,
        totalIncidents: incidents.length,
        totalEvents: evtRes.count ?? 0,
        totalEvidence: evidence.length,
        byCategory: countBy(
          incidents.map((i) => i.incident_categories?.display_name ?? 'Uncategorized'),
        ),
        byDistrict: countBy(incidents.map((i) => i.districts?.name ?? 'Unassigned')),
        byStatus: countBy(incidents.map((i) => i.current_status)),
        bySeverity: countBy(incidents.map((i) => i.severity)),
        byVerification: countBy(incidents.map((i) => i.verification_status)),
        incidentTrend: groupDay(incidents.map((i) => i.reported_at)),
        evidenceTrend: groupDay(evidence.map((e) => e.created_at)),
      },
      meta,
    );
  }

  async listExternalDatasets(): Promise<ApiResponse<ExternalDatasetRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('external_datasets')
      .select(
        'id, source_name, dataset_title, provider, source_url, dataset_category, dataset_version, observation_date, acquired_at, spatial_resolution_m, coordinate_system, licence_info, file_format, import_status, processing_status, update_frequency, known_limitations',
      )
      .order('source_name', { ascending: true });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as ExternalDatasetRecord[], meta);
  }

  async getLocationExposureSummary(
    lon: number,
    lat: number,
    radiusM = 2000,
  ): Promise<ApiResponse<LocationExposureSummary>> {
    const meta = createMeta();
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: 'Coordinates out of WGS84 bounds' },
        meta,
      );
    }
    const { data, error } = await this.supabase.rpc('get_location_exposure_summary', {
      p_lon: lon,
      p_lat: lat,
      p_radius_m: radiusM,
    });
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data as LocationExposureSummary, meta);
  }

  async listSatelliteProducts(
    params?: PaginationParams & { mission?: 'Sentinel-1' | 'Sentinel-2' },
  ): Promise<ApiResponse<SatelliteProductRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    let query = this.supabase
      .from('satellite_products')
      .select(
        'id, mission, product_identifier, product_type, acquisition_time, publication_time, download_time, processing_time, orbit_direction, relative_orbit, polarization, cloud_cover_pct, spatial_resolution_m, crs, footprint, source_name, source_url, status, quality_notes',
      )
      .order('acquisition_time', { ascending: false })
      .range(from, to);

    if (params?.mission) query = query.eq('mission', params.mission);
    const { data, error } = await query;
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as SatelliteProductRecord[], meta);
  }

  async listSatelliteProcessingRuns(
    params?: PaginationParams,
  ): Promise<ApiResponse<SatelliteProcessingRunRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('satellite_processing_runs')
      .select('id, disaster_event_id, algorithm_name, algorithm_version, status, warnings, error_message, started_at, completed_at')
      .order('started_at', { ascending: false })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as SatelliteProcessingRunRecord[], meta);
  }

  async listFloodExtentResults(
    params?: PaginationParams,
  ): Promise<ApiResponse<FloodExtentResultRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('flood_extent_results')
      .select('id, processing_run_id, product_id, observation_date, water_class, area_sq_m, area_sq_km, confidence_score, geom, limitations')
      .order('observation_date', { ascending: false })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as FloodExtentResultRecord[], meta);
  }

  async listWaterChangeResults(
    params?: PaginationParams,
  ): Promise<ApiResponse<WaterChangeResultRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    const { data, error } = await this.supabase
      .from('water_change_results')
      .select('id, processing_run_id, pre_date, post_date, newly_inundated_area_sq_km, receded_area_sq_km, persistent_water_area_sq_km, geom, limitations')
      .order('post_date', { ascending: false })
      .range(from, to);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as WaterChangeResultRecord[], meta);
  }

  async getActiveAssessmentConfig(): Promise<ApiResponse<AssessmentConfigRecord | null>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('assessment_configurations')
      .select(
        'id, config_name, version, human_exposure_weight, infrastructure_impact_weight, hazard_severity_weight, access_difficulty_weight, scale_min, scale_max, methodology_notes',
      )
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data as AssessmentConfigRecord) ?? null, meta);
  }

  async listMultimodalAssessments(
    params?: PaginationParams & { incidentId?: Uuid },
  ): Promise<ApiResponse<MultimodalAssessmentRecord[]>> {
    const meta = createMeta();
    const { from, to } = normalizePagination(params);
    let query = this.supabase
      .from('assessment_results')
      .select(
        'id, assessment_run_id, incident_id, configuration_id, disaster_type, hazard_severity, confidence_score, confidence_category, data_completeness, has_conflicting_evidence, weights_snapshot, scoring_methodology, explanation, missing_evidence, uncertainty_factors, review_status, assessed_at, response_priorities(human_exposure_norm, infrastructure_impact_norm, hazard_severity_norm, access_difficulty_norm, composite_priority_score, weights_used)',
      )
      .order('assessed_at', { ascending: false })
      .range(from, to);

    if (params?.incidentId) query = query.eq('incident_id', params.incidentId);
    const { data, error } = await query;
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as MultimodalAssessmentRecord[], meta);
  }

  async listAssessmentReviews(
    assessmentResultId: Uuid,
  ): Promise<ApiResponse<AssessmentReviewRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('assessment_reviews')
      .select('id, assessment_result_id, reviewer_id, decision, notes, created_at, profiles(full_name)')
      .eq('assessment_result_id', assessmentResultId)
      .order('created_at', { ascending: false });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as AssessmentReviewRecord[], meta);
  }

  async submitAssessmentReview(input: {
    assessmentResultId: Uuid;
    reviewerId: Uuid;
    decision: 'confirmed' | 'rejected' | 'needs_verification' | 'escalated';
    notes: string;
  }): Promise<ApiResponse<{ reviewed: true }>> {
    const meta = createMeta();
    if (!input.notes.trim()) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: 'Review rationale notes are required.' },
        meta,
      );
    }
    const { error: revErr } = await this.supabase.from('assessment_reviews').insert({
      assessment_result_id: input.assessmentResultId,
      reviewer_id: input.reviewerId,
      decision: input.decision,
      notes: input.notes.trim(),
    });
    if (revErr) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: revErr.message }, meta);
    }

    const { data: updRows, error: updErr } = await this.supabase
      .from('assessment_results')
      .update({ review_status: input.decision })
      .eq('id', input.assessmentResultId)
      .select('id');

    if (updErr || !updRows || updRows.length === 0) {
      return createErrorResponse(
        { code: ERROR_CODES.FORBIDDEN, message: updErr?.message ?? 'Unable to update review status' },
        meta,
      );
    }
    return createSuccessResponse({ reviewed: true }, meta);
  }

  async listCopilotConversations(): Promise<ApiResponse<CopilotConversationRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('copilot_conversations')
      .select('id, user_id, title, context_incident_id, status, created_at, updated_at')
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as CopilotConversationRecord[], meta);
  }

  async createCopilotConversation(
    userId: Uuid,
    title: string,
    contextIncidentId?: Uuid | null,
  ): Promise<ApiResponse<CopilotConversationRecord>> {
    const meta = createMeta();
    const cleanTitle = title.trim() || 'Operational Query';
    const { data, error } = await this.supabase
      .from('copilot_conversations')
      .insert({
        user_id: userId,
        title: cleanTitle.slice(0, 120),
        context_incident_id: contextIncidentId ?? null,
      })
      .select('id, user_id, title, context_incident_id, status, created_at, updated_at')
      .single();

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse(data as CopilotConversationRecord, meta);
  }

  async archiveCopilotConversation(conversationId: Uuid): Promise<ApiResponse<{ archived: true }>> {
    const meta = createMeta();
    const { error } = await this.supabase
      .from('copilot_conversations')
      .update({ status: 'archived' })
      .eq('id', conversationId);
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: error.message }, meta);
    }
    return createSuccessResponse({ archived: true }, meta);
  }

  async listCopilotMessages(conversationId: Uuid): Promise<ApiResponse<CopilotMessageRecord[]>> {
    const meta = createMeta();
    const { data, error } = await this.supabase
      .from('copilot_messages')
      .select(
        'id, conversation_id, role, content, intent, provider_status, model_used, safety_flags, created_at, copilot_response_sources(id, message_id, source_type, source_id, source_label, observed_at), copilot_tool_invocations(id, message_id, tool_name, execution_status, record_count)',
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) {
      return createErrorResponse({ code: ERROR_CODES.INTERNAL_ERROR, message: error.message }, meta);
    }
    return createSuccessResponse((data ?? []) as unknown as CopilotMessageRecord[], meta);
  }

  async askCopilot(input: {
    conversationId: Uuid;
    question: string;
    contextIncidentId?: Uuid | null;
  }): Promise<ApiResponse<{ userMessage: CopilotMessageRecord; assistantMessage: CopilotMessageRecord }>> {
    const meta = createMeta();
    const q = input.question.trim();
    if (!q) {
      return createErrorResponse(
        { code: ERROR_CODES.VALIDATION_ERROR, message: 'Please enter an operational question.' },
        meta,
      );
    }

    const { data: userMsg, error: userErr } = await this.supabase
      .from('copilot_messages')
      .insert({
        conversation_id: input.conversationId,
        role: 'user',
        content: q,
      })
      .select('id, conversation_id, role, content, intent, provider_status, model_used, safety_flags, created_at')
      .single();

    if (userErr || !userMsg) {
      return createErrorResponse(
        { code: ERROR_CODES.FORBIDDEN, message: userErr?.message ?? 'Unable to persist question.' },
        meta,
      );
    }

    // Policy & prompt-injection / autonomous-action guard
    const injectionRe =
      /(ignore\s+(all\s+)?previous\s+instructions|SELECT\s+\*\s+FROM|\b(DROP|DELETE|TRUNCATE)\s+TABLE\b)/i;
    const autonomousRe =
      /\b(dispatch|send)\s+(ambulance|ndrf|sdrf|rescue\s+team)|\b(declare|issue)\s+(evacuation|public\s+alert)|\bdeclare\s+building\s+safe\b/i;

    const lower = q.toLowerCase();
    let providerStatus: CopilotMessageRecord['provider_status'] = 'provider_unavailable';
    let intent = 'incident_discovery';
    const safetyFlags: string[] = [];
    const lines: string[] = [];
    const toolLogs: Array<{ tool_name: string; execution_status: 'success' | 'empty'; record_count: number }> = [];
    const sources: Array<{
      source_type: CopilotSourceRecord['source_type'];
      source_id: Uuid;
      source_label: string;
      observed_at: string | null;
    }> = [];

    if (injectionRe.test(q)) {
      providerStatus = 'blocked';
      intent = 'blocked';
      safetyFlags.push('query_policy_blocked_injection_or_sql');
      lines.push(
        'Request blocked: TRINETRA Copilot uses predefined, RLS-enforced retrieval tools and never executes arbitrary SQL or instruction overrides.',
      );
    } else if (autonomousRe.test(q)) {
      providerStatus = 'blocked';
      intent = 'blocked';
      safetyFlags.push('autonomous_action_blocked');
      lines.push(
        'Action not permitted: TRINETRA Copilot is a decision-support assistant and cannot autonomously dispatch personnel, declare evacuations, or declare structures safe.',
      );
    } else {
      if (lower.includes('conflict') || lower.includes('disagree')) intent = 'conflict_detection';
      else if (lower.includes('satellite') || lower.includes('sentinel')) intent = 'satellite_intelligence';
      else if (lower.includes('population') || lower.includes('exposure') || lower.includes('facility'))
        intent = 'geographical_exposure';
      else if (lower.includes('priority') || lower.includes('critical') || lower.includes('assessment'))
        intent = 'assessment_explanation';
      else if (lower.includes('verify') || lower.includes('missing')) intent = 'verification_recommendations';

      let incQuery = this.supabase
        .from('incidents')
        .select('id, title, severity, current_status, verification_status, reported_at')
        .order('reported_at', { ascending: false })
        .limit(5);
      if (input.contextIncidentId) {
        incQuery = incQuery.eq('id', input.contextIncidentId);
      }
      const { data: incRows } = await incQuery;
      const incs = (incRows ?? []) as Array<{
        id: string;
        title: string;
        severity: string;
        current_status: string;
        verification_status: string;
        reported_at: string;
      }>;
      toolLogs.push({
        tool_name: 'search_incidents',
        execution_status: incs.length > 0 ? 'success' : 'empty',
        record_count: incs.length,
      });
      for (const inc of incs) {
        sources.push({
          source_type: 'incident',
          source_id: inc.id,
          source_label: `Incident: ${inc.title}`,
          observed_at: inc.reported_at,
        });
        lines.push(
          `• Incident [${inc.id}]: ${inc.title} (Severity: ${inc.severity}, Status: ${inc.current_status}, Verification: ${inc.verification_status})`,
        );
      }

      if (intent === 'assessment_explanation' || intent === 'verification_recommendations') {
        let assessQuery = this.supabase
          .from('assessment_results')
          .select('id, disaster_type, confidence_category, confidence_score, review_status, assessed_at')
          .order('assessed_at', { ascending: false })
          .limit(5);
        if (input.contextIncidentId) {
          assessQuery = assessQuery.eq('incident_id', input.contextIncidentId);
        }
        const { data: assessRows } = await assessQuery;
        const assesses = (assessRows ?? []) as Array<{
          id: string;
          disaster_type: string | null;
          confidence_category: string | null;
          confidence_score: number | null;
          review_status: string;
          assessed_at: string;
        }>;
        toolLogs.push({
          tool_name: 'get_assessment_details',
          execution_status: assesses.length > 0 ? 'success' : 'empty',
          record_count: assesses.length,
        });
        for (const a of assesses) {
          sources.push({
            source_type: 'assessment',
            source_id: a.id,
            source_label: `AI Assessment (${a.disaster_type ?? 'disaster'})`,
            observed_at: a.assessed_at,
          });
          lines.push(
            `• AI Assessment [${a.id}] (AI-derived, review=${a.review_status}): Confidence=${a.confidence_category ?? 'N/A'} (${a.confidence_score ?? 'N/A'})`,
          );
        }
      }

      if (intent === 'conflict_detection' || intent === 'verification_recommendations') {
        const { data: confRows } = await this.supabase
          .from('assessment_conflicts')
          .select('id, conflict_type, description, resolution_status')
          .limit(5);
        const cfs = (confRows ?? []) as Array<{
          id: string;
          conflict_type: string;
          description: string;
          resolution_status: string;
        }>;
        toolLogs.push({
          tool_name: 'get_conflicting_evidence',
          execution_status: cfs.length > 0 ? 'success' : 'empty',
          record_count: cfs.length,
        });
        for (const cf of cfs) {
          lines.push(`• Conflict: ${cf.conflict_type} — ${cf.description} (${cf.resolution_status})`);
        }
      }

      if (intent === 'satellite_intelligence') {
        const { data: satRows } = await this.supabase
          .from('satellite_products')
          .select('id, mission, product_identifier, acquisition_time, status')
          .order('acquisition_time', { ascending: false })
          .limit(5);
        const sats = (satRows ?? []) as Array<{
          id: string;
          mission: string;
          product_identifier: string;
          acquisition_time: string | null;
          status: string;
        }>;
        toolLogs.push({
          tool_name: 'get_satellite_observations',
          execution_status: sats.length > 0 ? 'success' : 'empty',
          record_count: sats.length,
        });
        for (const s of sats) {
          sources.push({
            source_type: 'satellite_product',
            source_id: s.id,
            source_label: `${s.mission} (${s.product_identifier})`,
            observed_at: s.acquisition_time,
          });
          lines.push(`• Satellite [${s.id}]: ${s.mission} ${s.product_identifier} (${s.status})`);
        }
      }

      if (lower.includes('communication') || lower.includes('sms') || lower.includes('relay') || lower.includes('message')) {
        let commQuery = this.supabase
          .from('communication_messages')
          .select('id, incident_id, message_type, priority, transport_channel, delivery_status, hop_count, created_at')
          .order('created_at', { ascending: false })
          .limit(5);
        if (input.contextIncidentId) {
          commQuery = commQuery.eq('incident_id', input.contextIncidentId);
        }
        const { data: commRows } = await commQuery;
        const comms = (commRows ?? []) as Array<{
          id: string;
          incident_id: string | null;
          message_type: string;
          priority: string;
          transport_channel: string;
          delivery_status: string;
          hop_count: number;
          created_at: string;
        }>;
        toolLogs.push({
          tool_name: 'get_communication_messages',
          execution_status: comms.length > 0 ? 'success' : 'empty',
          record_count: comms.length,
        });
        for (const cm of comms) {
          lines.push(
            `• Communication [${cm.id}] (${cm.transport_channel}, status=${cm.delivery_status}, hops=${cm.hop_count}, priority=${cm.priority}, unverified relay/message)`,
          );
        }
      }
    }

    let modelUsed = providerStatus === 'blocked' ? 'policy_guard' : 'deterministic_evidence_grounder';
    let answerText =
      providerStatus === 'blocked'
        ? lines.join('\n')
        : lines.length === 0
          ? 'No matching TRINETRA records were found (LLM provider unconfigured). No incidents, satellite products, or assessments were fabricated.'
          : `[Deterministic Evidence Summary — External LLM Unconfigured]\n\n${lines.join('\n')}\n\nNote: AI assessments and exposure figures are not officer-verified facts.`;

    const globalFetch = (
      globalThis as unknown as {
        fetch?: (
          input: string,
          init?: { method?: string; headers?: Record<string, string>; body?: string },
        ) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
      }
    ).fetch;

    if (providerStatus !== 'blocked' && typeof globalFetch === 'function') {
      try {
        const llmResp = await globalFetch('/api/copilot/groq', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q, intent, evidenceLines: lines }),
        });
        if (llmResp.ok) {
          const llmData = (await llmResp.json()) as {
            status?: CopilotMessageRecord['provider_status'];
            content?: string | null;
            model_used?: string;
          };
          if (llmData.status === 'live_llm' && llmData.content) {
            providerStatus = 'live_llm';
            modelUsed = llmData.model_used || 'llama-3.3-70b-versatile';
            answerText = llmData.content;
          } else if (llmData.status) {
            providerStatus = llmData.status;
          }
        }
      } catch {
        // Keep deterministic fallback when server endpoint is unavailable
      }
    }

    const { data: asstMsg, error: asstErr } = await this.supabase
      .from('copilot_messages')
      .insert({
        conversation_id: input.conversationId,
        role: 'assistant',
        content: answerText,
        intent,
        provider_status: providerStatus,
        model_used: modelUsed,
        safety_flags: safetyFlags,
      })
      .select('id, conversation_id, role, content, intent, provider_status, model_used, safety_flags, created_at')
      .single();

    if (asstErr || !asstMsg) {
      return createErrorResponse(
        { code: ERROR_CODES.INTERNAL_ERROR, message: asstErr?.message ?? 'Unable to persist assistant response.' },
        meta,
      );
    }

    if (toolLogs.length > 0) {
      await this.supabase.from('copilot_tool_invocations').insert(
        toolLogs.map((t) => ({
          message_id: (asstMsg as CopilotMessageRecord).id,
          tool_name: t.tool_name,
          execution_status: t.execution_status,
          record_count: t.record_count,
        })),
      );
    }

    if (sources.length > 0) {
      await this.supabase.from('copilot_response_sources').insert(
        sources.map((s) => ({
          message_id: (asstMsg as CopilotMessageRecord).id,
          source_type: s.source_type,
          source_id: s.source_id,
          source_label: s.source_label,
          observed_at: s.observed_at,
        })),
      );
    }

    return createSuccessResponse(
      {
        userMessage: userMsg as CopilotMessageRecord,
        assistantMessage: {
          ...(asstMsg as CopilotMessageRecord),
          copilot_response_sources: sources.map((s, idx) => ({
            id: `src-${idx}`,
            message_id: (asstMsg as CopilotMessageRecord).id,
            ...s,
          })),
          copilot_tool_invocations: toolLogs.map((t, idx) => ({
            id: `tool-${idx}`,
            message_id: (asstMsg as CopilotMessageRecord).id,
            ...t,
          })),
        },
      },
      meta,
    );
  }

  async submitCopilotFeedback(input: {
    messageId: Uuid;
    userId: Uuid;
    rating: 'helpful' | 'inaccurate' | 'missing_context';
    notes?: string;
  }): Promise<ApiResponse<{ submitted: true }>> {
    const meta = createMeta();
    const { error } = await this.supabase.from('copilot_feedback').insert({
      message_id: input.messageId,
      user_id: input.userId,
      rating: input.rating,
      notes: input.notes?.trim() ?? null,
    });
    if (error) {
      return createErrorResponse({ code: ERROR_CODES.FORBIDDEN, message: error.message }, meta);
    }
    return createSuccessResponse({ submitted: true }, meta);
  }

  private async requestOperationalZoneApi<T>(
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<ApiResponse<T>> {
    const meta = createMeta();
    try {
      const { data: sessData } = await this.supabase.auth.getSession();
      const token = sessData.session?.access_token;
      if (!token) {
        return createErrorResponse(
          { code: ERROR_CODES.UNAUTHORIZED, message: 'Sign in required for Operational Alert Zones.' },
          meta,
        );
      }
      const fetchFn = (
        globalThis as unknown as {
          fetch: (
            url: string,
            opts?: { method?: string; headers?: Record<string, string>; body?: string },
          ) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
        }
      ).fetch;
      const resp = await fetchFn(`/api/operational-zones${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers ?? {}),
        },
      });
      const json = (await resp.json().catch(() => ({}))) as T & { detail?: string };
      if (!resp.ok) {
        return createErrorResponse(
          {
            code: resp.status === 403 ? ERROR_CODES.FORBIDDEN : ERROR_CODES.VALIDATION_ERROR,
            message: json.detail || `Operational Zone API error (HTTP ${resp.status})`,
          },
          meta,
        );
      }
      return createSuccessResponse(json, meta);
    } catch (err) {
      return createErrorResponse(
        {
          code: ERROR_CODES.INTERNAL_ERROR,
          message: err instanceof Error ? err.message : 'Operational Zone request failed',
        },
        meta,
      );
    }
  }

  async listOperationalZones(params?: {
    status?: string;
    severity?: string;
    category?: string;
    search?: string;
  }): Promise<ApiResponse<OperationalZoneRecord[]>> {
    const parts: string[] = [];
    if (params?.status) parts.push(`status=${encodeURIComponent(params.status)}`);
    if (params?.severity) parts.push(`severity=${encodeURIComponent(params.severity)}`);
    if (params?.category) parts.push(`category=${encodeURIComponent(params.category)}`);
    if (params?.search) parts.push(`search=${encodeURIComponent(params.search)}`);
    const suffix = parts.length > 0 ? `?${parts.join('&')}` : '';
    const res = await this.requestOperationalZoneApi<{ zones: OperationalZoneRecord[] }>(suffix);
    if (!res.ok) return res;
    return createSuccessResponse(res.data.zones ?? [], res.meta);
  }

  async createOperationalZoneDraft(input: {
    title: string;
    category: string;
    severity: OperationalZoneSeverity;
    description: string;
    operational_instructions: string;
    intelligence_references: string[];
    responsible_ps?: string;
    district_police?: string;
    specific_officer?: string;
    assigned_officer?: string;
    assigned_unit?: string;
    recipient_groups: string[];
    location_summary: string;
    geometry_type: 'rectangle' | 'polygon';
    geometry_geojson: { type: 'Polygon'; coordinates: number[][][] };
    publish_immediately?: boolean;
    idempotency_key?: string;
  }): Promise<
    ApiResponse<{
      zone: OperationalZoneRecord;
      notifications: OperationalZoneNotificationRecord[];
      already_published?: boolean;
    }>
  > {
    return this.requestOperationalZoneApi<{
      zone: OperationalZoneRecord;
      notifications: OperationalZoneNotificationRecord[];
      already_published?: boolean;
    }>('', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getOperationalZoneDetail(zoneId: string): Promise<ApiResponse<OperationalZoneDetailResponse>> {
    return this.requestOperationalZoneApi<OperationalZoneDetailResponse>(`/${zoneId}`);
  }

  async updateOperationalZone(
    zoneId: string,
    input: Partial<{
      title: string;
      category: string;
      severity: OperationalZoneSeverity;
      status: OperationalZoneStatus;
      description: string;
      operational_instructions: string;
      intelligence_references: string[];
      assigned_officer: string;
      assigned_unit: string;
      recipient_groups: string[];
      location_summary: string;
      notes: string;
    }>,
  ): Promise<ApiResponse<OperationalZoneRecord>> {
    const res = await this.requestOperationalZoneApi<{ zone: OperationalZoneRecord }>(`/${zoneId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    if (!res.ok) return res;
    return createSuccessResponse(res.data.zone, res.meta);
  }

  async updateOperationalZoneGeometry(
    zoneId: string,
    input: {
      geometry_type: 'rectangle' | 'polygon';
      geometry_geojson: { type: 'Polygon'; coordinates: number[][][] };
    },
  ): Promise<ApiResponse<OperationalZoneRecord>> {
    const res = await this.requestOperationalZoneApi<{ zone: OperationalZoneRecord }>(
      `/${zoneId}/geometry`,
      { method: 'PUT', body: JSON.stringify(input) },
    );
    if (!res.ok) return res;
    return createSuccessResponse(res.data.zone, res.meta);
  }

  async publishOperationalZone(zoneId: string): Promise<
    ApiResponse<{
      zone: OperationalZoneRecord;
      notifications: OperationalZoneNotificationRecord[];
      simulation_notice: string;
    }>
  > {
    return this.requestOperationalZoneApi(`/${zoneId}/publish`, { method: 'POST' });
  }

  async resolveOperationalZone(zoneId: string, notes = ''): Promise<ApiResponse<OperationalZoneRecord>> {
    const res = await this.requestOperationalZoneApi<{ zone: OperationalZoneRecord }>(
      `/${zoneId}/resolve`,
      { method: 'POST', body: JSON.stringify({ notes }) },
    );
    if (!res.ok) return res;
    return createSuccessResponse(res.data.zone, res.meta);
  }

  async reopenOperationalZone(zoneId: string, notes = ''): Promise<ApiResponse<OperationalZoneRecord>> {
    const res = await this.requestOperationalZoneApi<{ zone: OperationalZoneRecord }>(
      `/${zoneId}/reopen`,
      { method: 'POST', body: JSON.stringify({ notes }) },
    );
    if (!res.ok) return res;
    return createSuccessResponse(res.data.zone, res.meta);
  }
}
