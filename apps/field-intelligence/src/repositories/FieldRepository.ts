import type {
  AdminHierarchyLookup,
  AdminUnitRecord,
  DisasterEventRecord,
  EvidenceRecordItem,
  IncidentCategoryRecord,
  IncidentDetailRecord,
  IncidentStatusHistoryRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import type { FieldObservationDraft, IncidentDraftInput } from '@trinetra/validation';
import { persistMediaFile } from '../offline/localMediaStore';
import {
  openFieldDatabase,
  type LocalEvidenceRow,
  type LocalIncidentRow,
  type LocalObservationRow,
  type QueueState,
  type SqliteLike,
  type SyncConflictRow,
} from '../offline/sqliteDb';
import { runSynchronisation, type SyncRunSummary } from '../offline/syncEngine';
import type { CapturedMediaAttachment } from '../services/mediaService';

export type SyncLifecycleState = 'synced' | 'pending_local' | 'failed' | 'needs_attention';

export interface QueuedSubmissionSummary {
  localId: string;
  title: string;
  kind: 'incident' | 'observation' | 'evidence';
  syncState: SyncLifecycleState;
  createdAt: string;
  lastError?: string | null;
}

export interface LocalFieldObservation extends FieldObservationDraft {
  id: string;
  officerId: string;
  verificationStatus: 'officer_reported';
  syncState: SyncLifecycleState;
}

export interface IncidentSubmissionMetadata {
  districtId?: string | null;
  mandalId?: string | null;
  villageId?: string | null;
  accuracyMeters?: number | null;
  locationAcquiredAt?: string | null;
}

export interface SyncDashboardSnapshot {
  lastSuccessfulSync: string | null;
  pendingIncidents: number;
  pendingObservations: number;
  pendingMedia: number;
  syncedCount: number;
  failedCount: number;
  needsAttentionCount: number;
  failedItems: QueuedSubmissionSummary[];
  conflicts: SyncConflictRow[];
}

export interface FieldDataRepository {
  getCategories(): Promise<IncidentCategoryRecord[]>;
  getDistricts(): Promise<AdminUnitRecord[]>;
  getDisasterEvents(): Promise<DisasterEventRecord[]>;
  getAssignedOrAccessibleIncidents(): Promise<IncidentDetailRecord[]>;
  getLocalIncidents(officerId: string): Promise<LocalIncidentRow[]>;
  getIncidentById(incidentId: string): Promise<{
    incident: IncidentDetailRecord;
    history: IncidentStatusHistoryRecord[];
    evidence: EvidenceRecordItem[];
  } | null>;
  lookupAdminByCoordinates(lon: number, lat: number): Promise<AdminHierarchyLookup | null>;
  saveIncidentOfflineFirst(
    draft: IncidentDraftInput,
    reporterId: string,
    clientUuid: string,
    attachments: CapturedMediaAttachment[],
    meta?: IncidentSubmissionMetadata,
  ): Promise<{ id: string; savedOffline: boolean; syncSummary?: SyncRunSummary }>;
  submitIncident(
    draft: IncidentDraftInput,
    reporterId: string,
    clientUuid: string,
    meta?: IncidentSubmissionMetadata,
  ): Promise<{ id: string; duplicateIgnored?: boolean }>;
  uploadMediaAttachment(
    incidentId: string,
    attachment: CapturedMediaAttachment,
    uploadedBy: string,
    location?: { latitude: number; longitude: number } | null,
  ): Promise<{ evidenceId: string; storagePath: string; bucket: string }>;
  submitFieldObservation(
    draft: FieldObservationDraft,
    officerId: string,
  ): Promise<LocalFieldObservation>;
  getEvidenceList(): Promise<EvidenceRecordItem[]>;
  getPendingSubmissions(): Promise<QueuedSubmissionSummary[]>;
  getSyncDashboardSnapshot(): Promise<SyncDashboardSnapshot>;
  triggerSync(): Promise<SyncRunSummary>;
}

function mapQueueStateToLifecycle(s: QueueState): SyncLifecycleState {
  if (s === 'synced') return 'synced';
  if (s === 'failed') return 'failed';
  if (s === 'needs_attention') return 'needs_attention';
  return 'pending_local';
}

export class OfflineFirstFieldRepository implements FieldDataRepository {
  private dbPromise: Promise<SqliteLike> | null = null;

  constructor(
    private readonly api: TrinetraApiClient,
    private readonly injectedDb?: SqliteLike,
  ) {}

  private async getDb(): Promise<SqliteLike> {
    if (this.injectedDb) return this.injectedDb;
    if (!this.dbPromise) {
      this.dbPromise = openFieldDatabase();
    }
    return this.dbPromise;
  }

  async getCategories(): Promise<IncidentCategoryRecord[]> {
    const db = await this.getDb();
    try {
      const res = await this.api.listIncidentCategories();
      if (res.ok) {
        await db.runAsync(
          `INSERT INTO app_metadata (key, value, updated_at) VALUES ('cached_categories', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          JSON.stringify(res.data),
          new Date().toISOString(),
        );
        return res.data;
      }
    } catch {
      // Fallback to cached categories when offline
    }
    const cached = await db.getFirstAsync<{ value: string }>(
      `SELECT value FROM app_metadata WHERE key = 'cached_categories'`,
    );
    return cached ? (JSON.parse(cached.value) as IncidentCategoryRecord[]) : [];
  }

  async getDistricts(): Promise<AdminUnitRecord[]> {
    try {
      const res = await this.api.listDistricts({ limit: 50 });
      if (res.ok) return res.data;
    } catch {
      // Offline fallback
    }
    return [];
  }

  async getDisasterEvents(): Promise<DisasterEventRecord[]> {
    try {
      const res = await this.api.listDisasterEvents({ limit: 20 });
      if (res.ok) return res.data;
    } catch {
      // Offline fallback
    }
    return [];
  }

  async getLocalIncidents(officerId: string): Promise<LocalIncidentRow[]> {
    const db = await this.getDb();
    return db.getAllAsync<LocalIncidentRow>(
      `SELECT * FROM local_incidents WHERE reporter_id = ? ORDER BY local_created_at DESC`,
      officerId,
    );
  }

  async getAssignedOrAccessibleIncidents(): Promise<IncidentDetailRecord[]> {
    const res = await this.api.listIncidentsFiltered({
      limit: 30,
      sortBy: 'updated_at',
      sortOrder: 'desc',
    });
    if (!res.ok) throw new Error(res.error.message);
    return res.data.items;
  }

  async getIncidentById(incidentId: string) {
    const res = await this.api.getIncidentDetail(incidentId);
    if (!res.ok) throw new Error(res.error.message);
    return {
      incident: res.data.incident,
      history: res.data.history,
      evidence: res.data.evidence,
    };
  }

  async lookupAdminByCoordinates(lon: number, lat: number): Promise<AdminHierarchyLookup | null> {
    try {
      const res = await this.api.locateAdminHierarchy(lon, lat);
      return res.ok ? res.data : null;
    } catch {
      return null;
    }
  }

  async saveIncidentOfflineFirst(
    draft: IncidentDraftInput,
    reporterId: string,
    clientUuid: string,
    attachments: CapturedMediaAttachment[],
    meta?: IncidentSubmissionMetadata,
  ): Promise<{ id: string; savedOffline: boolean; syncSummary?: SyncRunSummary }> {
    const db = await this.getDb();
    const now = new Date().toISOString();
    const lat =
      draft.latitude !== undefined && String(draft.latitude).trim() !== ''
        ? Number(draft.latitude)
        : null;
    const lon =
      draft.longitude !== undefined && String(draft.longitude).trim() !== ''
        ? Number(draft.longitude)
        : null;
    const pop =
      draft.estimatedAffectedPopulation !== undefined &&
      String(draft.estimatedAffectedPopulation).trim() !== ''
        ? Number(draft.estimatedAffectedPopulation)
        : null;

    // 1. Copy media into persistent app directory BEFORE writing SQLite transaction
    const persistedAttachments: Array<CapturedMediaAttachment & { persistentUri: string }> = [];
    for (const att of attachments) {
      const persistentUri = await persistMediaFile(
        att.uri,
        clientUuid,
        att.evidenceId,
        att.fileName,
      );
      persistedAttachments.push({ ...att, persistentUri });
    }

    // 2. Persist incident, evidence metadata, and outbox queue atomically in SQLite
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO local_incidents (
          id, server_id, title, description, category_id, severity, observed_at,
          latitude, longitude, accuracy_m, district_id, mandal_id, village_id,
          estimated_affected_population, reporter_id, local_created_at, local_updated_at, sync_status
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          severity = excluded.severity,
          local_updated_at = excluded.local_updated_at`,
        clientUuid,
        draft.title.trim(),
        draft.description.trim(),
        draft.categoryId,
        draft.severity,
        draft.observedAt,
        lat,
        lon,
        meta?.accuracyMeters ?? null,
        meta?.districtId ?? null,
        meta?.mandalId ?? null,
        meta?.villageId ?? null,
        pop,
        reporterId,
        now,
        now,
      );

      const qId = globalThis.crypto?.randomUUID?.() ?? `q-${clientUuid}`;
      await db.runAsync(
        `INSERT INTO submission_queue (id, entity_type, entity_id, depends_on_incident_id, state, attempts, created_at, updated_at)
         VALUES (?, 'incident', ?, NULL, 'pending', 0, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        qId,
        clientUuid,
        now,
        now,
      );

      for (const att of persistedAttachments) {
        await db.runAsync(
          `INSERT INTO local_evidence (
            id, incident_id, media_type, local_uri, original_filename, mime_type,
            byte_size, checksum_sha256, captured_at, latitude, longitude, uploaded_by, upload_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
          ON CONFLICT(id) DO NOTHING`,
          att.evidenceId,
          clientUuid,
          att.mediaType,
          att.persistentUri,
          att.fileName,
          att.mimeType,
          att.byteSize,
          att.checksumSha256,
          att.capturedAt,
          lat,
          lon,
          reporterId,
        );

        await db.runAsync(
          `INSERT INTO media_upload_queue (evidence_id, incident_id, state, attempts, updated_at)
           VALUES (?, ?, 'pending', 0, ?)
           ON CONFLICT(evidence_id) DO NOTHING`,
          att.evidenceId,
          clientUuid,
          now,
        );
      }
    });

    // 3. Best-effort immediate sync (never loses local SQLite data if offline)
    const syncSummary = await this.triggerSync();
    return {
      id: clientUuid,
      savedOffline: syncSummary.outcome !== 'completed',
      syncSummary,
    };
  }

  async submitIncident(
    draft: IncidentDraftInput,
    reporterId: string,
    clientUuid: string,
    meta?: IncidentSubmissionMetadata,
  ): Promise<{ id: string; duplicateIgnored?: boolean }> {
    const res = await this.saveIncidentOfflineFirst(draft, reporterId, clientUuid, [], meta);
    return { id: res.id };
  }

  async uploadMediaAttachment(
    incidentId: string,
    attachment: CapturedMediaAttachment,
    uploadedBy: string,
    location?: { latitude: number; longitude: number } | null,
  ): Promise<{ evidenceId: string; storagePath: string; bucket: string }> {
    const db = await this.getDb();
    const persistentUri = await persistMediaFile(
      attachment.uri,
      incidentId,
      attachment.evidenceId,
      attachment.fileName,
    );
    const now = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO local_evidence (
          id, incident_id, media_type, local_uri, original_filename, mime_type,
          byte_size, checksum_sha256, captured_at, latitude, longitude, uploaded_by, upload_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        ON CONFLICT(id) DO NOTHING`,
        attachment.evidenceId,
        incidentId,
        attachment.mediaType,
        persistentUri,
        attachment.fileName,
        attachment.mimeType,
        attachment.byteSize,
        attachment.checksumSha256,
        attachment.capturedAt,
        location?.latitude ?? null,
        location?.longitude ?? null,
        uploadedBy,
      );
      await db.runAsync(
        `INSERT INTO media_upload_queue (evidence_id, incident_id, state, attempts, updated_at)
         VALUES (?, ?, 'pending', 0, ?)
         ON CONFLICT(evidence_id) DO NOTHING`,
        attachment.evidenceId,
        incidentId,
        now,
      );
    });

    const summary = await this.triggerSync();
    if (summary.outcome !== 'completed') {
      throw new Error(summary.message);
    }
    const row = await db.getFirstAsync<LocalEvidenceRow>(
      `SELECT * FROM local_evidence WHERE id = ?`,
      attachment.evidenceId,
    );
    return {
      evidenceId: attachment.evidenceId,
      storagePath: row?.remote_path ?? '',
      bucket: row?.remote_bucket ?? 'incident-photos',
    };
  }

  async submitFieldObservation(
    draft: FieldObservationDraft,
    officerId: string,
  ): Promise<LocalFieldObservation> {
    const db = await this.getDb();
    const id =
      globalThis.crypto?.randomUUID?.() ??
      `00000000-0000-4000-8000-${Date.now().toString().slice(-12)}`;
    const now = new Date().toISOString();
    const hasCoords =
      draft.latitude !== undefined &&
      draft.longitude !== undefined &&
      String(draft.latitude).trim() !== '' &&
      String(draft.longitude).trim() !== '';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO local_observations (
          id, incident_id, category, description, recorded_at, latitude, longitude,
          officer_id, verification_status, local_updated_at, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'officer_reported', ?, 'pending')`,
        id,
        draft.incidentId ?? null,
        draft.category,
        draft.description.trim(),
        draft.recordedAt,
        hasCoords ? Number(draft.latitude) : null,
        hasCoords ? Number(draft.longitude) : null,
        officerId,
        now,
      );
      await db.runAsync(
        `INSERT INTO submission_queue (id, entity_type, entity_id, depends_on_incident_id, state, attempts, created_at, updated_at)
         VALUES (?, 'observation', ?, ?, 'pending', 0, ?, ?)`,
        `q-${id}`,
        id,
        draft.incidentId ?? null,
        now,
        now,
      );
    });

    const summary = await this.triggerSync();
    return {
      ...draft,
      id,
      officerId,
      verificationStatus: 'officer_reported',
      syncState: summary.outcome === 'completed' ? 'synced' : 'pending_local',
    };
  }

  async getEvidenceList(): Promise<EvidenceRecordItem[]> {
    const res = await this.api.listEvidenceRecords({ limit: 30 });
    if (!res.ok) throw new Error(res.error.message);
    return res.data.items;
  }

  async getPendingSubmissions(): Promise<QueuedSubmissionSummary[]> {
    const db = await this.getDb();
    const incs = await db.getAllAsync<LocalIncidentRow>(
      `SELECT * FROM local_incidents WHERE sync_status <> 'synced' ORDER BY local_created_at DESC`,
    );
    const obs = await db.getAllAsync<LocalObservationRow>(
      `SELECT * FROM local_observations WHERE sync_status <> 'synced' ORDER BY recorded_at DESC`,
    );
    const evs = await db.getAllAsync<LocalEvidenceRow>(
      `SELECT * FROM local_evidence WHERE upload_status <> 'uploaded' ORDER BY captured_at DESC`,
    );

    return [
      ...incs.map((i) => ({
        localId: i.id,
        title: i.title,
        kind: 'incident' as const,
        syncState: mapQueueStateToLifecycle(i.sync_status),
        createdAt: i.local_created_at,
      })),
      ...obs.map((o) => ({
        localId: o.id,
        title: `${o.category.replace(/_/g, ' ')} observation`,
        kind: 'observation' as const,
        syncState: mapQueueStateToLifecycle(o.sync_status),
        createdAt: o.recorded_at,
      })),
      ...evs.map((e) => ({
        localId: e.id,
        title: e.original_filename,
        kind: 'evidence' as const,
        syncState: (e.upload_status === 'failed'
          ? 'failed'
          : e.upload_status === 'needs_attention'
            ? 'needs_attention'
            : 'pending_local') as SyncLifecycleState,
        createdAt: e.captured_at,
        lastError: e.last_error,
      })),
    ];
  }

  async getSyncDashboardSnapshot(): Promise<SyncDashboardSnapshot> {
    const db = await this.getDb();
    const metaRow = await db.getFirstAsync<{ value: string }>(
      `SELECT value FROM app_metadata WHERE key = 'last_successful_sync'`,
    );
    const incs = await db.getAllAsync<LocalIncidentRow>(`SELECT * FROM local_incidents`);
    const obs = await db.getAllAsync<LocalObservationRow>(`SELECT * FROM local_observations`);
    const evs = await db.getAllAsync<LocalEvidenceRow>(`SELECT * FROM local_evidence`);
    const conflicts = await db.getAllAsync<SyncConflictRow>(
      `SELECT * FROM sync_conflicts ORDER BY created_at DESC`,
    );

    const pendingItems = await this.getPendingSubmissions();
    const failedItems = pendingItems.filter(
      (i) => i.syncState === 'failed' || i.syncState === 'needs_attention',
    );

    return {
      lastSuccessfulSync: metaRow?.value ?? null,
      pendingIncidents: incs.filter((i) => i.sync_status === 'pending' || i.sync_status === 'processing').length,
      pendingObservations: obs.filter((o) => o.sync_status === 'pending' || o.sync_status === 'processing').length,
      pendingMedia: evs.filter((e) => e.upload_status === 'pending' || e.upload_status === 'uploading').length,
      syncedCount:
        incs.filter((i) => i.sync_status === 'synced').length +
        obs.filter((o) => o.sync_status === 'synced').length +
        evs.filter((e) => e.upload_status === 'uploaded').length,
      failedCount:
        incs.filter((i) => i.sync_status === 'failed').length +
        obs.filter((o) => o.sync_status === 'failed').length +
        evs.filter((e) => e.upload_status === 'failed').length,
      needsAttentionCount:
        incs.filter((i) => i.sync_status === 'needs_attention').length +
        evs.filter((e) => e.upload_status === 'needs_attention').length,
      failedItems,
      conflicts,
    };
  }

  async triggerSync(): Promise<SyncRunSummary> {
    const db = await this.getDb();
    return runSynchronisation({ db, api: this.api });
  }
}

export { OfflineFirstFieldRepository as SupabaseFieldRepository };
