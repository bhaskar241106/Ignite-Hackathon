import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createTrinetraSupabaseClient,
  TrinetraApiClient,
} from '../../../packages/api-client/dist/index.js';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

function loadEnvLocal() {
  const envPath = path.join(repoRoot, '.env.local');
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  const out = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) out[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
  }
  return out;
}

const env = loadEnvLocal();

test('Live P05 Incident workflow, Evidence verification, Storage signed URL, Analytics & RLS', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const opEmail = `trinetra-op-${ts}@example.com`;
  const obsEmail = `trinetra-obs-p05-${ts}@example.com`;
  const password = `Trinetra!P05#${ts}`;

  let opId = null;
  let obsId = null;
  let incidentId = null;
  let evidenceId = null;
  let mediaPath = null;

  try {
    const { data: opUser } = await admin.auth.admin.createUser({
      email: opEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P05 Operator' },
    });
    opId = opUser.user.id;

    const { data: obsUser } = await admin.auth.admin.createUser({
      email: obsEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P05 Observer' },
    });
    obsId = obsUser.user.id;

    const { data: opRole } = await admin
      .from('roles')
      .select('id')
      .eq('code', 'command_operator')
      .single();
    await admin.from('user_roles').insert({ user_id: opId, role_id: opRole.id });

    const { data: floodCat } = await admin
      .from('incident_categories')
      .select('id')
      .eq('code', 'flooding')
      .single();

    const opClient = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const opApi = new TrinetraApiClient(opClient);
    await opApi.signInWithPassword(opEmail, password);

    // 1. Create incident + evidence + media
    incidentId = globalThis.crypto.randomUUID();
    const createRes = await opApi.createIncident({
      id: incidentId,
      category_id: floodCat.id,
      title: `P05 Test Flood ${ts}`,
      description: 'P05 live workflow & evidence verification test',
      severity: 'high',
      location_geojson: { type: 'Point', coordinates: [80.648, 16.506] },
      reporter_id: opId,
    });
    assert.equal(createRes.ok, true);

    const { data: evRow, error: evErr } = await opClient
      .from('evidence_records')
      .insert({
        incident_id: incidentId,
        source_type: 'field_photo',
        provenance_class: 'officer_reported',
        title: 'P05 Test Photo Evidence',
        submitted_by: opId,
      })
      .select('id')
      .single();
    assert.equal(evErr, null);
    evidenceId = evRow.id;

    mediaPath = `p05-test/${incidentId}.jpg`;
    const { error: upErr } = await opClient.storage
      .from('incident-photos')
      .upload(mediaPath, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
    assert.equal(upErr, null);

    await opClient.from('incident_media').insert({
      incident_id: incidentId,
      evidence_id: evidenceId,
      storage_bucket: 'incident-photos',
      storage_path: mediaPath,
      media_type: 'photo',
      mime_type: 'image/jpeg',
      byte_size: 4,
      uploaded_by: opId,
    });

    // 2. Signed URL access succeeds for authenticated user
    const signedRes = await opApi.getSignedMediaUrl('incident-photos', mediaPath, 60);
    assert.equal(signedRes.ok, true);

    // 3. Status workflow transition & history preservation
    const wfRes = await opApi.updateIncidentWorkflow({
      incidentId,
      previousStatus: 'reported',
      newStatus: 'triaged',
      verificationStatus: 'officer_reported',
      notes: 'Triaged in P05 test',
      changedBy: opId,
    });
    assert.equal(wfRes.ok, true);

    const detailRes = await opApi.getIncidentDetail(incidentId);
    assert.equal(detailRes.ok, true);
    if (detailRes.ok) {
      assert.equal(detailRes.data.incident.current_status, 'triaged');
      assert.equal(detailRes.data.history[0]?.previous_status, 'reported');
      assert.equal(detailRes.data.evidence.length, 1);
      assert.equal(detailRes.data.media.length, 1);
    }

    // 4. Evidence verification succeeds for operator, blocked for observer
    const verRes = await opApi.verifyEvidenceRecord({
      evidenceId,
      verifiedBy: opId,
      status: 'independently_verified',
      rationale: 'Verified in P05 live test',
    });
    assert.equal(verRes.ok, true);

    const obsClient = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const obsApi = new TrinetraApiClient(obsClient);
    await obsApi.signInWithPassword(obsEmail, password);

    const obsWfRes = await obsApi.updateIncidentWorkflow({
      incidentId,
      previousStatus: 'triaged',
      newStatus: 'closed',
      notes: 'Unauthorized',
      changedBy: obsId,
    });
    assert.equal(obsWfRes.ok, false, 'Observer must NOT update incident status');

    const obsVerRes = await obsApi.verifyEvidenceRecord({
      evidenceId,
      verifiedBy: obsId,
      status: 'disputed',
      rationale: 'Unauthorized',
    });
    assert.equal(obsVerRes.ok, false, 'Observer must NOT verify evidence');

    // 5. Analytics aggregation query succeeds
    const analyticsRes = await opApi.getAnalyticsReport();
    assert.equal(analyticsRes.ok, true);
    if (analyticsRes.ok) {
      assert.ok(analyticsRes.data.totalIncidents >= 1);
    }
  } finally {
    if (mediaPath) await admin.storage.from('incident-photos').remove([mediaPath]);
    if (evidenceId) await admin.from('evidence_records').delete().eq('id', evidenceId);
    if (incidentId) await admin.from('incidents').delete().eq('id', incidentId);
    if (opId) await admin.auth.admin.deleteUser(opId);
    if (obsId) await admin.auth.admin.deleteUser(obsId);
  }
});
