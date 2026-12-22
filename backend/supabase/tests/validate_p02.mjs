import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTrinetraSupabaseClient } from '../../../packages/api-client/dist/index.js';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const migrationsDir = path.join(repoRoot, 'backend/supabase/migrations');
const seedPath = path.join(repoRoot, 'backend/supabase/seed/seed.sql');

const expectedMigrations = [
  '202612220001_extensions_and_helpers.sql',
  '202612220002_identity_and_rbac.sql',
  '202612220003_geography_foundation.sql',
  '202612220004_disasters_and_incidents.sql',
  '202612220005_evidence_media_and_datasets.sql',
  '202612220006_assessment_and_intelligence.sql',
  '202612220007_rls_policies.sql',
  '202612220008_storage_and_realtime.sql',
];

test('all 8 ordered SQL migrations and seed.sql exist and are valid', () => {
  for (const file of expectedMigrations) {
    const fullPath = path.join(migrationsDir, file);
    assert.ok(fs.existsSync(fullPath), `Missing migration: ${file}`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assert.ok(content.length > 100, `Migration too short: ${file}`);
  }
  assert.ok(fs.existsSync(seedPath), 'Missing seed.sql');

  const extSql = fs.readFileSync(path.join(migrationsDir, expectedMigrations[0]), 'utf8');
  assert.match(extSql, /CREATE EXTENSION IF NOT EXISTS postgis/i);

  const rlsSql = fs.readFileSync(path.join(migrationsDir, expectedMigrations[6]), 'utf8');
  for (const table of [
    'profiles',
    'user_roles',
    'incidents',
    'evidence_records',
    'incident_media',
    'external_datasets',
    'assessment_results',
    'response_priorities',
  ]) {
    assert.match(
      rlsSql,
      new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`, 'i'),
      `RLS not enabled on ${table}`,
    );
  }

  const storageSql = fs.readFileSync(path.join(migrationsDir, expectedMigrations[7]), 'utf8');
  for (const bucket of [
    'incident-photos',
    'incident-videos',
    'incident-audio',
    'satellite-data',
    'processed-geospatial',
    'assessment-exports',
  ]) {
    assert.match(storageSql, new RegExp(`'${bucket}'`), `Missing bucket: ${bucket}`);
  }
});

function loadEnvLocal() {
  const envPath = path.join(repoRoot, '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  const out = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      out[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
    }
  }
  return out;
}

test('live Supabase Auth & Storage connectivity (when .env.local and network available)', async (t) => {
  const env = loadEnvLocal();
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
    t.skip('.env.local not configured');
    return;
  }

  const anonClient = createTrinetraSupabaseClient({
    url: env.VITE_SUPABASE_URL,
    anonKey: env.VITE_SUPABASE_ANON_KEY,
  });

  // 1. Invalid credentials must be rejected by Supabase Auth
  const { error: authErr } = await anonClient.auth.signInWithPassword({
    email: 'nonexistent-test@trinetra.invalid',
    password: 'invalid-password-123',
  });
  if (authErr && authErr.message?.toLowerCase().includes('fetch failed')) {
    t.skip('Network disabled in sandbox; run outside sandbox to verify live Supabase');
    return;
  }
  assert.ok(authErr, 'Expected invalid credentials to fail');

  // 2. Service-role storage API check (does not leak key)
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    const adminClient = createTrinetraSupabaseClient({
      url: env.VITE_SUPABASE_URL,
      anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
    });
    const { data: buckets, error: bucketErr } = await adminClient.storage.listBuckets();
    assert.equal(bucketErr, null, `Storage API error: ${bucketErr?.message}`);
    assert.ok(Array.isArray(buckets), 'Expected buckets array from Storage API');

    // Check if P02 schema has been pushed to remote DB yet
    const { error: tableErr } = await adminClient.from('roles').select('code').limit(1);
    if (tableErr) {
      console.log(
        `[INFO] Remote DB migrations not yet pushed (${tableErr.message}). Push backend/supabase/migrations/ via supabase db push or SQL Editor.`,
      );
    } else {
      console.log('[INFO] Remote DB schema detected and accessible.');
    }
  }
});
