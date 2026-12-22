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

test('Live P07 Mobile Incident + Private Photo Upload + Field Observation visible in Web Command Centre', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const officerEmail = `trinetra-p07-off-${ts}@example.com`;
  const cmdEmail = `trinetra-p07-cmd-${ts}@example.com`;
  const password = `Trinetra!P07#${ts}`;

  let officerId = null;
  let cmdId = null;
  const incidentId = globalThis.crypto.randomUUID();
  const evidenceId = globalThis.crypto.randomUUID();
  const obsId = globalThis.crypto.randomUUID();
  let uploadedStoragePath = null;

  try {
    const { data: offUser } = await admin.auth.admin.createUser({
      email: officerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P07 Mobile Officer' },
    });
    officerId = offUser.user.id;

    const { data: cmdUser } = await admin.auth.admin.createUser({
      email: cmdEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P07 Web Operator' },
    });
    cmdId = cmdUser.user.id;

    const { data: offRole } = await admin.from('roles').select('id').eq('code', 'field_officer').single();
    const { data: cmdRole } = await admin.from('roles').select('id').eq('code', 'command_operator').single();
    await admin.from('user_roles').insert([
      { user_id: officerId, role_id: offRole.id },
      { user_id: cmdId, role_id: cmdRole.id },
    ]);

    const { data: floodCat } = await admin
      .from('incident_categories')
      .select('id')
      .eq('code', 'flooding')
      .single();

    // 1. Mobile officer signs in and submits incident + photo + observation
    const mobileClient = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const mobileApi = new TrinetraApiClient(mobileClient);
    await mobileApi.signInWithPassword(officerEmail, password);

    const incRes = await mobileApi.createIncident({
      id: incidentId,
      category_id: floodCat.id,
      title: `P07 Mobile Flood Report ${ts}`,
      description: 'Submitted from Field Intelligence integration test',
      severity: 'high',
      location_geojson: { type: 'Point', coordinates: [80.648, 16.5062] },
      reporter_id: officerId,
      idempotency_key: incidentId,
      metadata: { gps_accuracy_m: 6 },
    });
    assert.equal(incRes.ok, true);

    // Duplicate idempotency_key is cleanly rejected/ignored
    const dupRes = await mobileApi.createIncident({
      id: incidentId,
      category_id: floodCat.id,
      title: `P07 Mobile Flood Report ${ts}`,
      description: 'Duplicate retry',
      severity: 'high',
      location_geojson: { type: 'Point', coordinates: [80.648, 16.5062] },
      reporter_id: officerId,
      idempotency_key: incidentId,
    });
    assert.equal(dupRes.ok, false);
    if (!dupRes.ok) assert.equal(dupRes.error.code, 'DUPLICATE_IGNORED');

    // Upload photo to private incident-photos bucket
    const uploadRes = await mobileApi.uploadIncidentEvidenceMedia({
      incidentId,
      evidenceId,
      mediaType: 'photo',
      fileName: 'canal-overflow.jpg',
      mimeType: 'image/jpeg',
      byteSize: 4,
      fileData: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      checksumSha256: 'abc123sha256',
      locationGeojson: { type: 'Point', coordinates: [80.648, 16.5062] },
      uploadedBy: officerId,
    });
    assert.equal(uploadRes.ok, true);
    if (uploadRes.ok) uploadedStoragePath = uploadRes.data.storagePath;

    // Submit structured field observation
    const obsRes = await mobileApi.submitFieldObservationRecord({
      id: obsId,
      incidentId,
      category: 'floodwater_presence',
      description: 'Standing water approx 0.6m across approach road.',
      recordedAt: new Date().toISOString(),
      officerId,
      locationGeojson: { type: 'Point', coordinates: [80.648, 16.5062] },
    });
    assert.equal(obsRes.ok, true);

    // 2. Web Command Centre operator retrieves the mobile incident, evidence, and signed URL
    const webClient = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const webApi = new TrinetraApiClient(webClient);
    await webApi.signInWithPassword(cmdEmail, password);

    const detailRes = await webApi.getIncidentDetail(incidentId);
    assert.equal(detailRes.ok, true);
    if (detailRes.ok) {
      assert.equal(detailRes.data.incident.id, incidentId);
      assert.equal(detailRes.data.incident.profiles?.full_name, 'P07 Mobile Officer');
      assert.equal(detailRes.data.evidence.length, 2); // photo + field observation
      assert.equal(detailRes.data.media.length, 1);
      assert.equal(detailRes.data.media[0]?.checksum_sha256, 'abc123sha256');
    }

    const signedRes = await webApi.getSignedMediaUrl('incident-photos', uploadedStoragePath, 60);
    assert.equal(signedRes.ok, true);
  } finally {
    if (uploadedStoragePath) await admin.storage.from('incident-photos').remove([uploadedStoragePath]);
    await admin.from('evidence_records').delete().in('id', [evidenceId, obsId]);
    await admin.from('incidents').delete().eq('id', incidentId);
    if (officerId) await admin.auth.admin.deleteUser(officerId);
    if (cmdId) await admin.auth.admin.deleteUser(cmdId);
  }
});
