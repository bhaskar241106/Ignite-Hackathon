import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTrinetraSupabaseClient } from '../../../packages/api-client/dist/index.js';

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
const url = env.SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

const expectedTables = [
  'profiles',
  'roles',
  'user_permissions',
  'role_permissions',
  'user_roles',
  'user_activity',
  'states',
  'districts',
  'mandals',
  'villages',
  'disaster_events',
  'incident_categories',
  'incidents',
  'incident_status_history',
  'incident_assignments',
  'evidence_records',
  'incident_media',
  'evidence_verification',
  'evidence_provenance',
  'external_datasets',
  'model_registry',
  'assessment_runs',
  'assessment_results',
  'assessment_evidence_links',
  'response_priorities',
];

const expectedBuckets = [
  'incident-photos',
  'incident-videos',
  'incident-audio',
  'satellite-data',
  'processed-geospatial',
  'assessment-exports',
];

test('1. All 25 expected tables exist and seed data is present', async () => {
  const res = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  assert.equal(res.status, 200);
  const spec = await res.json();
  const paths = new Set(Object.keys(spec.paths ?? {}));
  for (const tbl of expectedTables) {
    assert.ok(paths.has(`/${tbl}`), `Missing table in PostgREST schema: ${tbl}`);
  }

  const admin = createTrinetraSupabaseClient({ url, anonKey: serviceKey });
  const { data: roles, error: rolesErr } = await admin.from('roles').select('code');
  assert.equal(rolesErr, null);
  assert.equal(roles.length, 5);

  const { data: cats, error: catsErr } = await admin.from('incident_categories').select('code');
  assert.equal(catsErr, null);
  assert.equal(cats.length, 10);

  const { data: states, error: statesErr } = await admin.from('states').select('name');
  assert.equal(statesErr, null);
  assert.ok(states.some((s) => s.name === 'Andhra Pradesh'));
});

test('2. All 6 private storage buckets exist', async () => {
  const admin = createTrinetraSupabaseClient({ url, anonKey: serviceKey });
  const { data: buckets, error } = await admin.storage.listBuckets();
  assert.equal(error, null);
  for (const name of expectedBuckets) {
    const b = buckets.find((x) => x.id === name);
    assert.ok(b, `Missing bucket: ${name}`);
    assert.equal(b.public, false, `Bucket ${name} must be private`);
  }
});

test('3. Unauthenticated (anon) users cannot read operational tables or upload to storage', async () => {
  const anon = createTrinetraSupabaseClient({ url, anonKey });

  for (const tbl of ['profiles', 'user_roles', 'incidents', 'evidence_records', 'assessment_results']) {
    const { data, error } = await anon.from(tbl).select('*').limit(1);
    const blocked = Boolean(error) || (Array.isArray(data) && data.length === 0);
    assert.ok(blocked, `Unauthenticated access was not blocked on ${tbl}`);
  }

  const { error: uploadErr } = await anon.storage
    .from('incident-photos')
    .upload(`unauth-test-${Date.now()}.jpg`, new Uint8Array([0xff, 0xd8, 0xff]), {
      contentType: 'image/jpeg',
    });
  assert.ok(uploadErr, 'Unauthenticated storage upload must fail');
});

test('4. Live Auth, trigger auto-provisioning, PostGIS insert, RLS escalation & storage permissions', async () => {
  const admin = createTrinetraSupabaseClient({ url, anonKey: serviceKey });
  const ts = Date.now();
  const observerEmail = `trinetra-obs-${ts}@example.com`;
  const officerEmail = `trinetra-off-${ts}@example.com`;
  const password = `Trinetra!Test#${ts}`;

  let observerId = null;
  let officerId = null;
  let createdIncidentId = null;
  let uploadedPath = null;

  try {
    // Create observer user -> triggers handle_new_auth_user()
    const { data: obsUser, error: obsCreateErr } = await admin.auth.admin.createUser({
      email: observerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Test Observer' },
    });
    assert.equal(obsCreateErr, null);
    observerId = obsUser.user.id;

    // Verify profile and default 'observer' role were auto-provisioned by trigger
    const { data: obsProfile, error: profErr } = await admin
      .from('profiles')
      .select('id, full_name')
      .eq('id', observerId)
      .single();
    assert.equal(profErr, null);
    assert.equal(obsProfile.full_name, 'Test Observer');

    const { data: obsRoles } = await admin
      .from('user_roles')
      .select('roles(code)')
      .eq('user_id', observerId);
    assert.equal(obsRoles[0]?.roles?.code, 'observer');

    // Sign in as observer
    const obsClient = createTrinetraSupabaseClient({ url, anonKey });
    const { error: obsSignInErr } = await obsClient.auth.signInWithPassword({
      email: observerEmail,
      password,
    });
    assert.equal(obsSignInErr, null);

    // Observer MUST NOT be able to escalate themselves to state_admin
    const { data: adminRole } = await admin
      .from('roles')
      .select('id')
      .eq('code', 'state_admin')
      .single();
    const { error: escErr } = await obsClient.from('user_roles').insert({
      user_id: observerId,
      role_id: adminRole.id,
    });
    assert.ok(escErr, 'Ordinary user must NOT be able to assign themselves state_admin');

    // Observer MUST NOT be able to create incidents or upload to incident-photos
    const { data: floodCat } = await admin
      .from('incident_categories')
      .select('id')
      .eq('code', 'flooding')
      .single();
    const { error: obsIncErr } = await obsClient.from('incidents').insert({
      category_id: floodCat.id,
      title: 'Unauthorized Observer Incident',
      description: 'Should fail RLS',
      severity: 'low',
      location: { type: 'Point', coordinates: [80.648, 16.506] },
      reporter_id: observerId,
    });
    assert.ok(obsIncErr, 'Observer must NOT be able to insert incidents');

    const { error: obsUpErr } = await obsClient.storage
      .from('incident-photos')
      .upload(`obs-blocked-${ts}.jpg`, new Uint8Array([0xff, 0xd8, 0xff]), {
        contentType: 'image/jpeg',
      });
    assert.ok(obsUpErr, 'Observer must NOT be able to upload to incident-photos');

    // Create field_officer user
    const { data: offUser, error: offCreateErr } = await admin.auth.admin.createUser({
      email: officerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Test Field Officer' },
    });
    assert.equal(offCreateErr, null);
    officerId = offUser.user.id;

    const { data: officerRole } = await admin
      .from('roles')
      .select('id')
      .eq('code', 'field_officer')
      .single();
    const { error: assignErr } = await admin.from('user_roles').insert({
      user_id: officerId,
      role_id: officerRole.id,
    });
    assert.equal(assignErr, null);

    const offClient = createTrinetraSupabaseClient({ url, anonKey });
    const { error: offSignInErr } = await offClient.auth.signInWithPassword({
      email: officerEmail,
      password,
    });
    assert.equal(offSignInErr, null);

    // Field officer CAN create an incident with PostGIS Point geometry
    const testIncId = globalThis.crypto.randomUUID();
    const { data: incData, error: incErr } = await offClient
      .from('incidents')
      .insert({
        id: testIncId,
        category_id: floodCat.id,
        title: 'P02 Live Verification Test Incident',
        description: 'Automated PostGIS & RLS verification test',
        severity: 'low',
        location: { type: 'Point', coordinates: [80.648, 16.506] },
        reporter_id: officerId,
        idempotency_key: `p02-verify-${ts}`,
        is_simulated: true,
      })
      .select('id, location')
      .single();
    assert.equal(incErr, null, `Field officer insert failed: ${incErr?.message}`);
    createdIncidentId = incData.id;
    assert.equal(incData.location.type, 'Point');

    // Field officer CANNOT modify observer's profile
    const { data: updProf } = await offClient
      .from('profiles')
      .update({ full_name: 'Hacked' })
      .eq('id', observerId)
      .select();
    assert.equal(updProf?.length ?? 0, 0, 'User must NOT modify another user profile');

    // Field officer CAN upload JPEG to incident-photos, but CANNOT upload to satellite-data
    uploadedPath = `p02-test/test-${ts}.jpg`;
    const { error: goodUpErr } = await offClient.storage
      .from('incident-photos')
      .upload(uploadedPath, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        contentType: 'image/jpeg',
      });
    assert.equal(goodUpErr, null, `Authorized upload failed: ${goodUpErr?.message}`);

    const { error: satUpErr } = await offClient.storage
      .from('satellite-data')
      .upload(`p02-test/blocked-${ts}.json`, new Uint8Array([123, 125]), {
        contentType: 'application/json',
      });
    assert.ok(satUpErr, 'Field officer must NOT be able to upload to satellite-data');
  } finally {
    if (uploadedPath) await admin.storage.from('incident-photos').remove([uploadedPath]);
    if (createdIncidentId) await admin.from('incidents').delete().eq('id', createdIncidentId);
    if (officerId) await admin.auth.admin.deleteUser(officerId);
    if (observerId) await admin.auth.admin.deleteUser(observerId);
  }
});
