import type { TrinetraApiClient } from '@trinetra/api-client';
import {
  evaluateIncidentConflict,
  recordSyncConflict,
  type ServerIncidentSnapshot,
} from './conflictResolver';
import {
  readPersistedMediaBytes,
  verifyPersistedMediaExists,
} from './localMediaStore';
import type {
  LocalEvidenceRow,
  LocalIncidentRow,
  LocalObservationRow,
  SqliteLike,
} from './sqliteDb';

export interface SyncRunSummary {
  syncAttemptId: string;
  outcome: 'completed' | 'partial' | 'auth_required' | 'offline' | 'failed';
  itemsProcessed: number;
  itemsFailed: number;
  conflictsDetected: number;
  message: string;
}

export interface SyncDependencies {
  db: SqliteLike;
  api: TrinetraApiClient;
  verifyMediaExists?: typeof verifyPersistedMediaExists;
  readMediaBytes?: typeof readPersistedMediaBytes;
}

export async function runSynchronisation(deps: SyncDependencies): Promise<SyncRunSummary> {
  const {
    db,
    api,
    verifyMediaExists = verifyPersistedMediaExists,
    readMediaBytes = readPersistedMediaBytes,
  } = deps;

  const attemptId = globalThis.crypto?.randomUUID?.() ?? `sync-${Date.now()}`;
  const startedAt = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO sync_attempts (id, started_at, outcome, items_processed, items_failed) VALUES (?, ?, 'running', 0, 0)`,
    attemptId,
    startedAt,
  );

  // 1. Verify active authenticated session (never discard offline data if session expired)
  const sessionRes = await api.getSession();
  if (!sessionRes.data?.session) {
    await db.runAsync(
      `UPDATE sync_attempts SET completed_at = ?, outcome = 'auth_required', error_message = ? WHERE id = ?`,
      new Date().toISOString(),
      'Authentication required before uploading pending records.',
      attemptId,
    );
    return {
      syncAttemptId: attemptId,
      outcome: 'auth_required',
      itemsProcessed: 0,
      itemsFailed: 0,
      conflictsDetected: 0,
      message: 'Session expired or not signed in. Pending local data is preserved; sign in to sync.',
    };
  }

  let processed = 0;
  let failed = 0;
  let conflicts = 0;

  try {
    // 2. Process pending/failed incidents FIRST (dependency parent)
    const pendingIncidents = await db.getAllAsync<LocalIncidentRow>(
      `SELECT * FROM local_incidents WHERE sync_status IN ('pending', 'failed') ORDER BY local_created_at ASC`,
    );

    for (const inc of pendingIncidents) {
      const now = new Date().toISOString();
      await db.runAsync(
        `UPDATE local_incidents SET sync_status = 'processing', local_updated_at = ? WHERE id = ?`,
        now,
        inc.id,
      );
      await db.runAsync(
        `UPDATE submission_queue SET state = 'processing', attempts = attempts + 1, updated_at = ? WHERE entity_id = ? AND entity_type = 'incident'`,
        now,
        inc.id,
      );

      // Check if incident already exists remotely (conflict or duplicate retry check)
      const existingRes = await api.getIncidentDetail(inc.id);
      if (existingRes.ok) {
        const serverInc = existingRes.data.incident as unknown as ServerIncidentSnapshot;
        const conflict = evaluateIncidentConflict(inc, serverInc);

        if (conflict.requiresManualAttention) {
          await recordSyncConflict(db, inc, serverInc, conflict.conflictingFields);
          await db.runAsync(
            `UPDATE local_incidents SET sync_status = 'needs_attention', server_id = ?, server_updated_at = ? WHERE id = ?`,
            serverInc.id,
            serverInc.updated_at,
            inc.id,
          );
          await db.runAsync(
            `UPDATE submission_queue SET state = 'needs_attention', last_error = ?, updated_at = ? WHERE entity_id = ? AND entity_type = 'incident'`,
            `Conflict on fields: ${conflict.conflictingFields.join(', ')}`,
            new Date().toISOString(),
            inc.id,
          );
          conflicts++;
          failed++;
          continue;
        }

        // Safe idempotent confirmation (already created remotely, no conflict)
        await db.runAsync(
          `UPDATE local_incidents SET sync_status = 'synced', server_id = ?, server_updated_at = ? WHERE id = ?`,
          serverInc.id,
          serverInc.updated_at,
          inc.id,
        );
        await db.runAsync(
          `UPDATE submission_queue SET state = 'synced', last_error = NULL, updated_at = ? WHERE entity_id = ? AND entity_type = 'incident'`,
          new Date().toISOString(),
          inc.id,
        );
        processed++;
        continue;
      }

      const createRes = await api.createIncident({
        id: inc.id,
        category_id: inc.category_id,
        title: inc.title,
        description: inc.description,
        severity: inc.severity,
        location_geojson: {
          type: 'Point',
          coordinates: [inc.longitude ?? 80.648, inc.latitude ?? 16.5062],
        },
        district_id: inc.district_id,
        mandal_id: inc.mandal_id,
        village_id: inc.village_id,
        reported_at: inc.observed_at,
        reporter_id: inc.reporter_id,
        estimated_affected_population: inc.estimated_affected_population,
        idempotency_key: inc.id,
        metadata: { gps_accuracy_m: inc.accuracy_m },
      });

      if (createRes.ok || (!createRes.ok && createRes.error.code === 'DUPLICATE_IGNORED')) {
        await db.runAsync(
          `UPDATE local_incidents SET sync_status = 'synced', server_id = ?, local_updated_at = ? WHERE id = ?`,
          inc.id,
          new Date().toISOString(),
          inc.id,
        );
        await db.runAsync(
          `UPDATE submission_queue SET state = 'synced', last_error = NULL, updated_at = ? WHERE entity_id = ? AND entity_type = 'incident'`,
          new Date().toISOString(),
          inc.id,
        );
        processed++;
      } else {
        await db.runAsync(
          `UPDATE local_incidents SET sync_status = 'failed', local_updated_at = ? WHERE id = ?`,
          new Date().toISOString(),
          inc.id,
        );
        await db.runAsync(
          `UPDATE submission_queue SET state = 'failed', last_error = ?, updated_at = ? WHERE entity_id = ? AND entity_type = 'incident'`,
          createRes.error.message,
          new Date().toISOString(),
          inc.id,
        );
        failed++;
      }
    }

    // 3. Process dependent field observations (only if unlinked OR parent incident is synced)
    const pendingObs = await db.getAllAsync<LocalObservationRow>(
      `SELECT o.* FROM local_observations o
       LEFT JOIN local_incidents i ON o.incident_id = i.id
       WHERE o.sync_status IN ('pending', 'failed')
         AND (o.incident_id IS NULL OR i.sync_status = 'synced')
       ORDER BY o.recorded_at ASC`,
    );

    for (const obs of pendingObs) {
      await db.runAsync(
        `UPDATE local_observations SET sync_status = 'processing' WHERE id = ?`,
        obs.id,
      );
      const res = await api.submitFieldObservationRecord({
        id: obs.id,
        incidentId: obs.incident_id,
        category: obs.category,
        description: obs.description,
        recordedAt: obs.recorded_at,
        officerId: obs.officer_id,
        locationGeojson:
          obs.latitude != null && obs.longitude != null
            ? { type: 'Point', coordinates: [obs.longitude, obs.latitude] }
            : null,
      });

      if (res.ok) {
        await db.runAsync(`UPDATE local_observations SET sync_status = 'synced' WHERE id = ?`, obs.id);
        await db.runAsync(
          `UPDATE submission_queue SET state = 'synced', last_error = NULL, updated_at = ? WHERE entity_id = ? AND entity_type = 'observation'`,
          new Date().toISOString(),
          obs.id,
        );
        processed++;
      } else {
        await db.runAsync(`UPDATE local_observations SET sync_status = 'failed' WHERE id = ?`, obs.id);
        await db.runAsync(
          `UPDATE submission_queue SET state = 'failed', last_error = ?, updated_at = ? WHERE entity_id = ? AND entity_type = 'observation'`,
          res.error.message,
          new Date().toISOString(),
          obs.id,
        );
        failed++;
      }
    }

    // 4. Process media upload queue (only for synced parent incidents)
    const pendingMedia = await db.getAllAsync<LocalEvidenceRow>(
      `SELECT e.* FROM local_evidence e
       JOIN local_incidents i ON e.incident_id = i.id
       WHERE e.upload_status IN ('pending', 'failed')
         AND i.sync_status = 'synced'`,
    );

    for (const ev of pendingMedia) {
      const fileCheck = await verifyMediaExists(ev.local_uri);
      if (!fileCheck.exists) {
        await db.runAsync(
          `UPDATE local_evidence SET upload_status = 'needs_attention', last_error = ? WHERE id = ?`,
          'Local media file missing from persistent storage.',
          ev.id,
        );
        await db.runAsync(
          `UPDATE media_upload_queue SET state = 'needs_attention', last_error = ?, updated_at = ? WHERE evidence_id = ?`,
          'Local media file missing from persistent storage.',
          new Date().toISOString(),
          ev.id,
        );
        failed++;
        continue;
      }

      await db.runAsync(
        `UPDATE local_evidence SET upload_status = 'uploading' WHERE id = ?`,
        ev.id,
      );
      await db.runAsync(
        `UPDATE media_upload_queue SET state = 'uploading', attempts = attempts + 1, updated_at = ? WHERE evidence_id = ?`,
        new Date().toISOString(),
        ev.id,
      );

      try {
        const bytes = await readMediaBytes(ev.local_uri);
        const upRes = await api.uploadIncidentEvidenceMedia({
          incidentId: ev.incident_id,
          evidenceId: ev.id,
          mediaType: ev.media_type,
          fileName: ev.original_filename,
          mimeType: ev.mime_type,
          byteSize: bytes.byteLength || ev.byte_size,
          fileData: bytes,
          checksumSha256: ev.checksum_sha256,
          capturedAt: ev.captured_at,
          locationGeojson:
            ev.latitude != null && ev.longitude != null
              ? { type: 'Point', coordinates: [ev.longitude, ev.latitude] }
              : null,
          uploadedBy: ev.uploaded_by,
        });

        if (upRes.ok) {
          await db.runAsync(
            `UPDATE local_evidence SET upload_status = 'uploaded', remote_bucket = ?, remote_path = ?, last_error = NULL WHERE id = ?`,
            upRes.data.bucket,
            upRes.data.storagePath,
            ev.id,
          );
          await db.runAsync(
            `UPDATE media_upload_queue SET state = 'uploaded', last_error = NULL, updated_at = ? WHERE evidence_id = ?`,
            new Date().toISOString(),
            ev.id,
          );
          processed++;
        } else {
          await db.runAsync(
            `UPDATE local_evidence SET upload_status = 'failed', last_error = ? WHERE id = ?`,
            upRes.error.message,
            ev.id,
          );
          await db.runAsync(
            `UPDATE media_upload_queue SET state = 'failed', last_error = ?, updated_at = ? WHERE evidence_id = ?`,
            upRes.error.message,
            new Date().toISOString(),
            ev.id,
          );
          failed++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Media upload error';
        await db.runAsync(
          `UPDATE local_evidence SET upload_status = 'failed', last_error = ? WHERE id = ?`,
          msg,
          ev.id,
        );
        await db.runAsync(
          `UPDATE media_upload_queue SET state = 'failed', last_error = ?, updated_at = ? WHERE evidence_id = ?`,
          msg,
          new Date().toISOString(),
          ev.id,
        );
        failed++;
      }
    }

    const nowDone = new Date().toISOString();
    const outcome = failed === 0 ? 'completed' : 'partial';
    await db.runAsync(
      `UPDATE sync_attempts SET completed_at = ?, outcome = ?, items_processed = ?, items_failed = ? WHERE id = ?`,
      nowDone,
      outcome,
      processed,
      failed,
      attemptId,
    );
    if (failed === 0) {
      await db.runAsync(
        `INSERT INTO app_metadata (key, value, updated_at) VALUES ('last_successful_sync', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        nowDone,
        nowDone,
      );
    }

    return {
      syncAttemptId: attemptId,
      outcome,
      itemsProcessed: processed,
      itemsFailed: failed,
      conflictsDetected: conflicts,
      message:
        failed === 0
          ? `Synchronised ${processed} item(s).`
          : `Synchronised ${processed} item(s); ${failed} failed or need attention.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Synchronisation interrupted';
    await db.runAsync(
      `UPDATE sync_attempts SET completed_at = ?, outcome = 'failed', items_processed = ?, items_failed = ?, error_message = ? WHERE id = ?`,
      new Date().toISOString(),
      processed,
      failed,
      msg,
      attemptId,
    );
    return {
      syncAttemptId: attemptId,
      outcome: 'failed',
      itemsProcessed: processed,
      itemsFailed: failed,
      conflictsDetected: conflicts,
      message: msg,
    };
  }
}
