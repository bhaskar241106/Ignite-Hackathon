import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TrinetraApiClient } from '@trinetra/api-client';
import {
  initializeDatabase,
  recoverInterruptedQueueItems,
  type LocalEvidenceRow,
  type LocalIncidentRow,
  type LocalObservationRow,
  type SqliteLike,
  type SyncConflictRow,
} from '../src/offline/sqliteDb';
import { evaluateIncidentConflict, recordSyncConflict } from '../src/offline/conflictResolver';
import { runSynchronisation } from '../src/offline/syncEngine';
import { SyncDashboardScreen } from '../src/screens/SyncDashboardScreen';

afterEach(() => {
  cleanup();
});

/**
 * Lightweight deterministic SQLite-compatible store for testing queue state machines,
 * restart recovery, dependency ordering, and conflict preservation.
 */
function createMockSqliteDb(): SqliteLike & {
  incidents: LocalIncidentRow[];
  observations: LocalObservationRow[];
  evidence: LocalEvidenceRow[];
  conflicts: SyncConflictRow[];
  queue: Array<{ id: string; entity_type: string; entity_id: string; state: string; last_error: string | null }>;
  mediaQueue: Array<{ evidence_id: string; state: string; last_error: string | null }>;
  schemaVersion: number;
} {
  const store = {
    schemaVersion: 0,
    incidents: [] as LocalIncidentRow[],
    observations: [] as LocalObservationRow[],
    evidence: [] as LocalEvidenceRow[],
    conflicts: [] as SyncConflictRow[],
    queue: [] as Array<{ id: string; entity_type: string; entity_id: string; state: string; last_error: string | null }>,
    mediaQueue: [] as Array<{ evidence_id: string; state: string; last_error: string | null }>,
    async execAsync(sql: string) {
      const m = sql.match(/PRAGMA user_version = (\d+)/i);
      if (m) store.schemaVersion = Number(m[1]);
    },
    async withTransactionAsync(task: () => Promise<void>) {
      await task();
    },
    async getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null> {
      if (sql.includes('PRAGMA user_version')) {
        return { user_version: store.schemaVersion } as T;
      }
      if (sql.includes('FROM local_evidence WHERE id = ?')) {
        return (store.evidence.find((e) => e.id === params[0]) ?? null) as T | null;
      }
      return null;
    },
    async getAllAsync<T>(sql: string): Promise<T[]> {
      if (sql.includes('FROM local_incidents WHERE sync_status IN')) {
        return store.incidents.filter((i) => i.sync_status === 'pending' || i.sync_status === 'failed') as T[];
      }
      if (sql.includes('FROM local_observations o')) {
        return store.observations.filter((o) => {
          if (o.sync_status !== 'pending' && o.sync_status !== 'failed') return false;
          if (!o.incident_id) return true;
          const parent = store.incidents.find((i) => i.id === o.incident_id);
          return parent?.sync_status === 'synced';
        }) as T[];
      }
      if (sql.includes('FROM local_evidence e')) {
        return store.evidence.filter((e) => {
          if (e.upload_status !== 'pending' && e.upload_status !== 'failed') return false;
          const parent = store.incidents.find((i) => i.id === e.incident_id);
          return parent?.sync_status === 'synced';
        }) as T[];
      }
      return [] as T[];
    },
    async runAsync(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
      if (sql.includes("UPDATE submission_queue SET state = 'pending'") && sql.includes("WHERE state = 'processing'")) {
        store.queue.forEach((q) => {
          if (q.state === 'processing') q.state = 'pending';
        });
      } else if (sql.includes("UPDATE local_incidents SET sync_status = 'pending'") && sql.includes("WHERE sync_status = 'processing'")) {
        store.incidents.forEach((i) => {
          if (i.sync_status === 'processing') i.sync_status = 'pending';
        });
      } else if (sql.includes('UPDATE local_incidents SET sync_status =')) {
        const id = params[params.length - 1] as string;
        const inc = store.incidents.find((i) => i.id === id);
        if (inc) {
          if (sql.includes("'processing'")) inc.sync_status = 'processing';
          else if (sql.includes("'synced'")) inc.sync_status = 'synced';
          else if (sql.includes("'failed'")) inc.sync_status = 'failed';
          else if (sql.includes("'needs_attention'")) inc.sync_status = 'needs_attention';
        }
      } else if (sql.includes('UPDATE local_observations SET sync_status =')) {
        const id = params[params.length - 1] as string;
        const obs = store.observations.find((o) => o.id === id);
        if (obs) {
          if (sql.includes("'processing'")) obs.sync_status = 'processing';
          else if (sql.includes("'synced'")) obs.sync_status = 'synced';
          else if (sql.includes("'failed'")) obs.sync_status = 'failed';
        }
      } else if (sql.includes('UPDATE local_evidence SET upload_status =')) {
        const id = params[params.length - 1] as string;
        const ev = store.evidence.find((e) => e.id === id);
        if (ev) {
          if (sql.includes("'uploading'")) ev.upload_status = 'uploading';
          else if (sql.includes("'uploaded'")) {
            ev.upload_status = 'uploaded';
            ev.remote_bucket = params[0] as string;
            ev.remote_path = params[1] as string;
          } else if (sql.includes("'failed'")) {
            ev.upload_status = 'failed';
            ev.last_error = params[0] as string;
          } else if (sql.includes("'needs_attention'")) {
            ev.upload_status = 'needs_attention';
            ev.last_error = params[0] as string;
          }
        }
      } else if (sql.includes('INSERT INTO sync_conflicts')) {
        store.conflicts.push({
          id: params[0] as string,
          incident_id: params[1] as string,
          conflicting_fields: params[2] as string,
          local_snapshot: params[3] as string,
          server_snapshot: params[4] as string,
          resolution_state: 'needs_attention',
          created_at: params[6] as string,
        });
      }
      return { changes: 1 };
    },
  };
  return store;
}

describe('P08 SQLite Migration & Restart Recovery', () => {
  it('initializes schema v1 and resets interrupted processing items on restart', async () => {
    const db = createMockSqliteDb();
    db.incidents.push({
      id: 'inc-1',
      server_id: null,
      title: 'Interrupted Incident',
      description: 'Saved before crash',
      category_id: 'cat-1',
      severity: 'high',
      observed_at: '2026-12-22T10:00:00Z',
      latitude: 16.5,
      longitude: 80.6,
      accuracy_m: 8,
      district_id: null,
      mandal_id: null,
      village_id: null,
      estimated_affected_population: null,
      reporter_id: 'off-1',
      server_updated_at: null,
      local_created_at: '2026-12-22T10:00:00Z',
      local_updated_at: '2026-12-22T10:00:00Z',
      sync_status: 'processing',
    });

    await initializeDatabase(db);
    expect(db.schemaVersion).toBe(1);
    expect(db.incidents[0]?.sync_status).toBe('pending');

    db.incidents[0]!.sync_status = 'processing';
    await recoverInterruptedQueueItems(db);
    expect(db.incidents[0]?.sync_status).toBe('pending');
  });
});

describe('P08 Synchronisation Engine & Idempotency', () => {
  it('preserves pending records when auth session expired', async () => {
    const db = createMockSqliteDb();
    db.incidents.push({
      id: 'inc-auth',
      server_id: null,
      title: 'Offline Report',
      description: 'Waiting for auth',
      category_id: 'cat-1',
      severity: 'moderate',
      observed_at: '2026-12-22T10:00:00Z',
      latitude: 16.5,
      longitude: 80.6,
      accuracy_m: 10,
      district_id: null,
      mandal_id: null,
      village_id: null,
      estimated_affected_population: null,
      reporter_id: 'off-1',
      server_updated_at: null,
      local_created_at: '2026-12-22T10:00:00Z',
      local_updated_at: '2026-12-22T10:00:00Z',
      sync_status: 'pending',
    });

    const mockApi = {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    } as unknown as TrinetraApiClient;

    const summary = await runSynchronisation({ db, api: mockApi });
    expect(summary.outcome).toBe('auth_required');
    expect(db.incidents[0]?.sync_status).toBe('pending');
  });

  it('syncs incident -> observation -> media in dependency order and handles repeated sync idempotently', async () => {
    const db = createMockSqliteDb();
    db.incidents.push({
      id: 'inc-sync-1',
      server_id: null,
      title: 'Canal Overflow',
      description: 'Offline created incident',
      category_id: 'cat-1',
      severity: 'high',
      observed_at: '2026-12-22T10:00:00Z',
      latitude: 16.5,
      longitude: 80.6,
      accuracy_m: 5,
      district_id: null,
      mandal_id: null,
      village_id: null,
      estimated_affected_population: null,
      reporter_id: 'off-1',
      server_updated_at: null,
      local_created_at: '2026-12-22T10:00:00Z',
      local_updated_at: '2026-12-22T10:00:00Z',
      sync_status: 'pending',
    });
    db.observations.push({
      id: 'obs-sync-1',
      incident_id: 'inc-sync-1',
      category: 'floodwater_presence',
      description: '0.5m standing water',
      recorded_at: '2026-12-22T10:01:00Z',
      latitude: 16.5,
      longitude: 80.6,
      officer_id: 'off-1',
      verification_status: 'officer_reported',
      local_updated_at: '2026-12-22T10:01:00Z',
      sync_status: 'pending',
    });
    db.evidence.push({
      id: 'ev-sync-1',
      incident_id: 'inc-sync-1',
      media_type: 'photo',
      local_uri: 'file:///mock/photo.jpg',
      original_filename: 'photo.jpg',
      mime_type: 'image/jpeg',
      byte_size: 4,
      checksum_sha256: 'sha256hex',
      captured_at: '2026-12-22T10:02:00Z',
      latitude: 16.5,
      longitude: 80.6,
      uploaded_by: 'off-1',
      upload_status: 'pending',
      remote_bucket: null,
      remote_path: null,
      last_error: null,
    });

    const mockApi = {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'off-1' } } } }),
      getIncidentDetail: vi.fn().mockResolvedValue({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }),
      createIncident: vi.fn().mockResolvedValue({ ok: true, data: { id: 'inc-sync-1' } }),
      submitFieldObservationRecord: vi.fn().mockResolvedValue({ ok: true, data: { id: 'obs-sync-1' } }),
      uploadIncidentEvidenceMedia: vi.fn().mockResolvedValue({
        ok: true,
        data: { evidenceId: 'ev-sync-1', bucket: 'incident-photos', storagePath: 'inc-sync-1/ev-sync-1-photo.jpg' },
      }),
    } as unknown as TrinetraApiClient;

    const first = await runSynchronisation({
      db,
      api: mockApi,
      verifyMediaExists: async () => ({ exists: true, size: 4 }),
      readMediaBytes: async () => new Uint8Array([1, 2, 3, 4]),
    });

    expect(first.outcome).toBe('completed');
    expect(first.itemsProcessed).toBe(3);
    expect(db.incidents[0]?.sync_status).toBe('synced');
    expect(db.observations[0]?.sync_status).toBe('synced');
    expect(db.evidence[0]?.upload_status).toBe('uploaded');

    // Repeated sync does NOT re-create or re-upload
    const second = await runSynchronisation({
      db,
      api: mockApi,
      verifyMediaExists: async () => ({ exists: true, size: 4 }),
      readMediaBytes: async () => new Uint8Array([1, 2, 3, 4]),
    });
    expect(second.itemsProcessed).toBe(0);
    expect(mockApi.createIncident).toHaveBeenCalledTimes(1);
    expect(mockApi.uploadIncidentEvidenceMedia).toHaveBeenCalledTimes(1);
  });
});

describe('P08 Conflict Detection & SyncDashboardScreen', () => {
  it('flags conflicting severity/title as needs_attention and preserves both snapshots', async () => {
    const db = createMockSqliteDb();
    const local: LocalIncidentRow = {
      id: 'inc-conf',
      server_id: 'inc-conf',
      title: 'Local Updated Title',
      description: 'Local desc',
      category_id: 'cat-1',
      severity: 'critical',
      observed_at: '2026-12-22T10:00:00Z',
      latitude: 16.5,
      longitude: 80.6,
      accuracy_m: 5,
      district_id: null,
      mandal_id: null,
      village_id: null,
      estimated_affected_population: null,
      reporter_id: 'off-1',
      server_updated_at: '2026-12-22T09:00:00Z',
      local_created_at: '2026-12-22T09:00:00Z',
      local_updated_at: '2026-12-22T10:00:00Z',
      sync_status: 'pending',
    };
    const server = {
      id: 'inc-conf',
      title: 'Server Updated Title',
      description: 'Local desc',
      severity: 'moderate',
      current_status: 'triaged',
      estimated_affected_population: null,
      updated_at: '2026-12-22T09:30:00Z',
    };

    const evalRes = evaluateIncidentConflict(local, server);
    expect(evalRes.requiresManualAttention).toBe(true);
    expect(evalRes.conflictingFields).toEqual(['title', 'severity']);

    const row = await recordSyncConflict(db, local, server, evalRes.conflictingFields);
    expect(row.resolution_state).toBe('needs_attention');
    expect(db.conflicts).toHaveLength(1);
  });

  it('renders SyncDashboardScreen counts and triggers manual sync', () => {
    const onSyncNow = vi.fn();
    render(
      <SyncDashboardScreen
        isConnected={false}
        snapshot={{
          lastSuccessfulSync: null,
          pendingIncidents: 2,
          pendingObservations: 1,
          pendingMedia: 3,
          syncedCount: 4,
          failedCount: 1,
          needsAttentionCount: 1,
          failedItems: [
            {
              localId: 'inc-1',
              title: 'Failed Upload',
              kind: 'evidence',
              syncState: 'failed',
              createdAt: '2026-12-22T10:00:00Z',
              lastError: 'Timeout',
            },
          ],
          conflicts: [],
        }}
        syncing={false}
        lastRun={null}
        onSyncNow={onSyncNow}
        onRefresh={() => {}}
        onOpenIncident={() => {}}
      />,
    );

    expect(screen.getByText(/Offline \(Local SQLite Active\)/i)).toBeTruthy();
    expect(screen.getByText(/Failed Upload/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Sync Now / Retry Failed'));
    expect(onSyncNow).toHaveBeenCalledTimes(1);
  });
});
