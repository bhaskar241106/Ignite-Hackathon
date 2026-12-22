import * as SQLite from 'expo-sqlite';

export type QueueState = 'pending' | 'processing' | 'synced' | 'failed' | 'needs_attention';
export type MediaQueueState = 'pending' | 'uploading' | 'uploaded' | 'failed' | 'needs_attention';

export interface SqliteLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export interface LocalIncidentRow {
  id: string;
  server_id: string | null;
  title: string;
  description: string;
  category_id: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  observed_at: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  district_id: string | null;
  mandal_id: string | null;
  village_id: string | null;
  estimated_affected_population: number | null;
  reporter_id: string;
  server_updated_at: string | null;
  local_created_at: string;
  local_updated_at: string;
  sync_status: QueueState;
}

export interface LocalObservationRow {
  id: string;
  incident_id: string | null;
  category: string;
  description: string;
  recorded_at: string;
  latitude: number | null;
  longitude: number | null;
  officer_id: string;
  verification_status: 'officer_reported';
  local_updated_at: string;
  sync_status: QueueState;
}

export interface LocalEvidenceRow {
  id: string;
  incident_id: string;
  media_type: 'photo' | 'video' | 'audio';
  local_uri: string;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  checksum_sha256: string | null;
  captured_at: string;
  latitude: number | null;
  longitude: number | null;
  uploaded_by: string;
  upload_status: MediaQueueState;
  remote_bucket: string | null;
  remote_path: string | null;
  last_error: string | null;
}

export interface SubmissionQueueRow {
  id: string;
  entity_type: 'incident' | 'observation' | 'evidence';
  entity_id: string;
  depends_on_incident_id: string | null;
  state: QueueState;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface SyncConflictRow {
  id: string;
  incident_id: string;
  conflicting_fields: string;
  local_snapshot: string;
  server_snapshot: string;
  resolution_state: 'needs_attention' | 'merged' | 'resolved_local' | 'resolved_server';
  created_at: string;
}

export const CURRENT_SCHEMA_VERSION = 1;

const MIGRATION_V1_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_metadata (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_incidents (
  id TEXT PRIMARY KEY NOT NULL,
  server_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  accuracy_m REAL,
  district_id TEXT,
  mandal_id TEXT,
  village_id TEXT,
  estimated_affected_population INTEGER,
  reporter_id TEXT NOT NULL,
  server_updated_at TEXT,
  local_created_at TEXT NOT NULL,
  local_updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS local_observations (
  id TEXT PRIMARY KEY NOT NULL,
  incident_id TEXT,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  officer_id TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'officer_reported',
  local_updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  FOREIGN KEY (incident_id) REFERENCES local_incidents(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS local_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  incident_id TEXT NOT NULL,
  media_type TEXT NOT NULL,
  local_uri TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  checksum_sha256 TEXT,
  captured_at TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  uploaded_by TEXT NOT NULL,
  upload_status TEXT NOT NULL DEFAULT 'pending',
  remote_bucket TEXT,
  remote_path TEXT,
  last_error TEXT,
  FOREIGN KEY (incident_id) REFERENCES local_incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS submission_queue (
  id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  depends_on_incident_id TEXT,
  state TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_upload_queue (
  evidence_id TEXT PRIMARY KEY NOT NULL,
  incident_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (evidence_id) REFERENCES local_evidence(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sync_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  outcome TEXT NOT NULL,
  items_processed INTEGER NOT NULL DEFAULT 0,
  items_failed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY NOT NULL,
  incident_id TEXT NOT NULL,
  conflicting_fields TEXT NOT NULL,
  local_snapshot TEXT NOT NULL,
  server_snapshot TEXT NOT NULL,
  resolution_state TEXT NOT NULL DEFAULT 'needs_attention',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submission_queue_state ON submission_queue(state, created_at);
CREATE INDEX IF NOT EXISTS idx_local_incidents_sync ON local_incidents(sync_status);
CREATE INDEX IF NOT EXISTS idx_local_evidence_incident ON local_evidence(incident_id, upload_status);
`;

export async function initializeDatabase(db: SqliteLike): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATION_V1_SQL);
      await db.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
    });
  }

  // Recover interrupted operations after app restart/crash
  await recoverInterruptedQueueItems(db);
}

export async function recoverInterruptedQueueItems(db: SqliteLike): Promise<void> {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE submission_queue SET state = 'pending', updated_at = ? WHERE state = 'processing'`,
      now,
    );
    await db.runAsync(
      `UPDATE local_incidents SET sync_status = 'pending', local_updated_at = ? WHERE sync_status = 'processing'`,
      now,
    );
    await db.runAsync(
      `UPDATE local_observations SET sync_status = 'pending', local_updated_at = ? WHERE sync_status = 'processing'`,
      now,
    );
    await db.runAsync(
      `UPDATE media_upload_queue SET state = 'pending', updated_at = ? WHERE state = 'uploading'`,
      now,
    );
    await db.runAsync(
      `UPDATE local_evidence SET upload_status = 'pending' WHERE upload_status = 'uploading'`,
    );
  });
}

let cachedDb: SqliteLike | null = null;

export async function openFieldDatabase(): Promise<SqliteLike> {
  if (cachedDb) return cachedDb;
  const db = await SQLite.openDatabaseAsync('trinetra_field.db');
  await initializeDatabase(db);
  cachedDb = db;
  return db;
}
