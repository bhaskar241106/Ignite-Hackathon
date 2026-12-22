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

test('Live P09 External Dataset Catalogue, PostGIS Exposure RPC & RLS verification', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const email = `trinetra-p09-${ts}@example.com`;
  const password = `Trinetra!P09#${ts}`;
  let userId = null;

  try {
    const { data: user } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P09 Analyst' },
    });
    userId = user.user.id;

    const client = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const api = new TrinetraApiClient(client);
    await api.signInWithPassword(email, password);

    const dsRes = await api.listExternalDatasets();
    assert.equal(dsRes.ok, true);
    if (dsRes.ok) {
      assert.ok(dsRes.data.length >= 5);
      assert.ok(dsRes.data.some((d) => d.source_name === 'WorldPop' && d.import_status === 'investigated'));
    }

    const expRes = await api.getLocationExposureSummary(80.648, 16.5062, 2000);
    assert.equal(expRes.ok, true);
    if (expRes.ok) {
      assert.equal(expRes.data.radius_m, 2000);
      assert.equal(typeof expRes.data.mapped_building_footprints, 'number');
      assert.match(expRes.data.provenance_note, /Estimated spatial exposure/i);
    }
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId);
  }
});
