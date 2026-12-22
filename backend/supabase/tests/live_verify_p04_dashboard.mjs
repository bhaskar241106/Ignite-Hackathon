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

test('Live P04 Command Centre API queries (user context, counts, events, incidents, global search)', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const email = `trinetra-p04-${ts}@example.com`;
  const password = `Trinetra!P04#${ts}`;
  let userId = null;

  try {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P04 Command Operator' },
    });
    assert.equal(createErr, null);
    userId = created.user.id;

    const client = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const api = new TrinetraApiClient(client);
    const signInRes = await api.signInWithPassword(email, password);
    assert.equal(signInRes.ok, true);

    const ctxRes = await api.getCurrentUserContext();
    assert.equal(ctxRes.ok, true);
    if (ctxRes.ok) {
      assert.equal(ctxRes.data.fullName, 'P04 Command Operator');
      assert.equal(ctxRes.data.primaryRole, 'observer');
    }

    const countsRes = await api.getOverviewSituationCounts();
    assert.equal(countsRes.ok, true);
    if (countsRes.ok) {
      assert.equal(typeof countsRes.data.reportedIncidents, 'number');
    }

    const incRes = await api.listRecentIncidents(5);
    assert.equal(incRes.ok, true);

    const evtRes = await api.listDisasterEvents({ limit: 5 });
    assert.equal(evtRes.ok, true);

    const searchRes = await api.searchGlobal('Andhra');
    assert.equal(searchRes.ok, true);
    if (searchRes.ok) {
      assert.ok(searchRes.data.adminUnits.some((u) => u.name === 'Andhra Pradesh'));
    }

    const signOutRes = await api.signOut();
    assert.equal(signOutRes.ok, true);
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId);
  }
});
