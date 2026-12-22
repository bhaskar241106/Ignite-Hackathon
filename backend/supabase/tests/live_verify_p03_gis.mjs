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
const url = env.SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

test('Live PostGIS RPCs & TrinetraApiClient GIS integration', async () => {
  const admin = createTrinetraSupabaseClient({ url, anonKey: serviceKey });
  const ts = Date.now();
  const email = `trinetra-gis-${ts}@example.com`;
  const password = `Trinetra!GIS#${ts}`;
  let userId = null;

  try {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'GIS Tester' },
    });
    assert.equal(createErr, null);
    userId = created.user.id;

    const client = createTrinetraSupabaseClient({ url, anonKey });
    const api = new TrinetraApiClient(client);
    const signInRes = await api.signInWithPassword(email, password);
    assert.equal(signInRes.ok, true);

    // 1. Search seeded Andhra Pradesh state
    const searchRes = await api.searchAdminUnits('Andhra', 'state', 10);
    assert.equal(searchRes.ok, true);
    if (searchRes.ok) {
      assert.ok(searchRes.data.some((r) => r.name === 'Andhra Pradesh' && r.lgd_code === '28'));
    }

    // 2. Out-of-state coordinate lookup (New Delhi) -> in_andhra_pradesh = false
    const outsideRes = await api.locateAdminHierarchy(77.209, 28.6139);
    assert.equal(outsideRes.ok, true);
    if (outsideRes.ok) {
      assert.equal(outsideRes.data?.in_andhra_pradesh, false);
    }

    // 3. GeoJSON boundary retrieval returns valid FeatureCollection (empty until official data imported)
    const fcRes = await api.getAdminBoundariesGeoJson({
      level: 'district',
      simplifyTolerance: 0.001,
      bbox: [76.5, 12.5, 85.0, 19.5],
    });
    assert.equal(fcRes.ok, true);
    if (fcRes.ok) {
      assert.equal(fcRes.data.type, 'FeatureCollection');
      assert.ok(Array.isArray(fcRes.data.features));
    }

    // 4. Hierarchy list endpoints respect RLS and return cleanly
    const distRes = await api.listDistricts({ limit: 50 });
    assert.equal(distRes.ok, true);
    if (distRes.ok) {
      assert.ok(Array.isArray(distRes.data));
    }
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId);
  }
});
