import type { LocalIncidentRow, SqliteLike, SyncConflictRow } from './sqliteDb';

export interface ServerIncidentSnapshot {
  id: string;
  title: string;
  description: string;
  severity: string;
  current_status: string;
  estimated_affected_population: number | null;
  updated_at: string;
}

export interface ConflictDetectionResult {
  hasConflict: boolean;
  conflictingFields: string[];
  safeMergePatch: Record<string, unknown> | null;
  requiresManualAttention: boolean;
}

/**
 * Evaluates whether a local incident draft conflicts with an existing server version.
 * Never silently overwrites critical fields (severity, title, description) if server
 * changed after the local record's known server_updated_at baseline.
 */
export function evaluateIncidentConflict(
  local: LocalIncidentRow,
  server: ServerIncidentSnapshot,
): ConflictDetectionResult {
  // No prior server baseline or server has not changed since baseline -> no conflict
  if (!local.server_updated_at || local.server_updated_at === server.updated_at) {
    return {
      hasConflict: false,
      conflictingFields: [],
      safeMergePatch: null,
      requiresManualAttention: false,
    };
  }

  const conflictingFields: string[] = [];
  if (local.title.trim() !== server.title.trim()) conflictingFields.push('title');
  if (local.severity !== server.severity) conflictingFields.push('severity');
  if (local.description.trim() !== server.description.trim()) conflictingFields.push('description');

  // Safe non-critical merge: e.g., local supplied estimated_affected_population when server had null
  const safeMergePatch: Record<string, unknown> = {};
  if (
    local.estimated_affected_population != null &&
    server.estimated_affected_population == null
  ) {
    safeMergePatch.estimated_affected_population = local.estimated_affected_population;
  }

  if (conflictingFields.length === 0) {
    return {
      hasConflict: Object.keys(safeMergePatch).length > 0,
      conflictingFields: [],
      safeMergePatch: Object.keys(safeMergePatch).length > 0 ? safeMergePatch : null,
      requiresManualAttention: false,
    };
  }

  return {
    hasConflict: true,
    conflictingFields,
    safeMergePatch: null,
    requiresManualAttention: true,
  };
}

export async function recordSyncConflict(
  db: SqliteLike,
  local: LocalIncidentRow,
  server: ServerIncidentSnapshot,
  conflictingFields: string[],
): Promise<SyncConflictRow> {
  const row: SyncConflictRow = {
    id: globalThis.crypto?.randomUUID?.() ?? `conf-${Date.now()}`,
    incident_id: local.id,
    conflicting_fields: JSON.stringify(conflictingFields),
    local_snapshot: JSON.stringify(local),
    server_snapshot: JSON.stringify(server),
    resolution_state: 'needs_attention',
    created_at: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO sync_conflicts (id, incident_id, conflicting_fields, local_snapshot, server_snapshot, resolution_state, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    row.id,
    row.incident_id,
    row.conflicting_fields,
    row.local_snapshot,
    row.server_snapshot,
    row.resolution_state,
    row.created_at,
  );
  return row;
}
