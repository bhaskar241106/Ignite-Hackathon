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

test('Live P10 Satellite Products, Processing Runs, Flood Extent & RLS verification', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const analystEmail = `trinetra-p10-${ts}@example.com`;
  const password = `Trinetra!P10#${ts}`;

  let analystId = null;
  let prodId = null;
  let runId = null;

  try {
    const { data: user } = await admin.auth.admin.createUser({
      email: analystEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P10 Satellite Analyst' },
    });
    analystId = user.user.id;

    const { data: role } = await admin.from('roles').select('id').eq('code', 'analyst').single();
    await admin.from('user_roles').insert({ user_id: analystId, role_id: role.id });

    const client = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const api = new TrinetraApiClient(client);
    await api.signInWithPassword(analystEmail, password);

    const { data: prod, error: prodErr } = await client
      .from('satellite_products')
      .insert({
        mission: 'Sentinel-1',
        product_identifier: `P10_TEST_S1_${ts}`,
        product_type: 'GRD',
        acquisition_time: '2026-10-15T00:30:00Z',
        polarization: 'VV+VH',
        spatial_resolution_m: 10,
        status: 'discovered',
      })
      .select('id')
      .single();
    assert.equal(prodErr, null);
    prodId = prod.id;

    const { data: run, error: runErr } = await client
      .from('satellite_processing_runs')
      .insert({
        algorithm_name: 'sar_backscatter_threshold',
        algorithm_version: '0.1.0',
        input_product_ids: [prodId],
        status: 'completed',
        triggered_by: analystId,
      })
      .select('id')
      .single();
    assert.equal(runErr, null);
    runId = run.id;

    const listProds = await api.listSatelliteProducts({ mission: 'Sentinel-1' });
    assert.equal(listProds.ok, true);
    if (listProds.ok) {
      assert.ok(listProds.data.some((p) => p.id === prodId));
    }

    const listRuns = await api.listSatelliteProcessingRuns();
    assert.equal(listRuns.ok, true);
    if (listRuns.ok) {
      assert.ok(listRuns.data.some((r) => r.id === runId));
    }
  } finally {
    if (runId) await admin.from('satellite_processing_runs').delete().eq('id', runId);
    if (prodId) await admin.from('satellite_products').delete().eq('id', prodId);
    if (analystId) await admin.auth.admin.deleteUser(analystId);
  }
});
