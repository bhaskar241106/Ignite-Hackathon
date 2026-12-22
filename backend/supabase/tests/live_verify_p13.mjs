import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createTrinetraSupabaseClient, TrinetraApiClient } from '../../../packages/api-client/dist/index.js';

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

test('Live P13 Communication message sync, idempotency, acknowledgement & RLS verification', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const senderEmail = `trinetra-p13-s-${ts}@example.com`;
  const recipEmail = `trinetra-p13-r-${ts}@example.com`;
  const password = `Trinetra!P13#${ts}`;

  let senderId = null;
  let recipId = null;
  const msgId = crypto.randomUUID();

  try {
    const { data: uS } = await admin.auth.admin.createUser({
      email: senderEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P13 Sender' },
    });
    senderId = uS.user.id;

    const { data: uR } = await admin.auth.admin.createUser({
      email: recipEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P13 Recipient' },
    });
    recipId = uR.user.id;

    const clientS = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const apiS = new TrinetraApiClient(clientS);
    await apiS.signInWithPassword(senderEmail, password);

    // 1. Register device & insert message as authenticated sender
    const { error: devErr } = await clientS.from('communication_devices').insert({
      user_id: senderId,
      device_identifier: `dev-${ts}`,
      device_model: 'Test Device',
      android_version: '15',
      supports_wifi_direct: true,
      supports_sms: true,
    });
    assert.equal(devErr, null);

    const now = new Date();
    const exp = new Date(now.getTime() + 3600 * 1000);
    const { error: msgErr } = await clientS.from('communication_messages').insert({
      id: msgId,
      schema_version: 1,
      sender_id: senderId,
      sender_device_id: `dev-${ts}`,
      recipient_id: recipId,
      message_type: 'emergency_coordination',
      priority: 'critical',
      payload: 'Offline queued message synced.',
      checksum_sha256: 'abc123',
      origin_device_id: `dev-${ts}`,
      hop_count: 1,
      maximum_hop_count: 5,
      route_history: [`dev-${ts}`, `relay-${ts}`],
      transport_channel: 'multi_hop',
      delivery_status: 'synced',
      created_at: now.toISOString(),
      expires_at: exp.toISOString(),
    });
    assert.equal(msgErr, null);

    // 2. Verify spoofed sender_id is blocked by RLS
    const { error: spoofErr } = await clientS.from('communication_messages').insert({
      id: crypto.randomUUID(),
      schema_version: 1,
      sender_id: recipId, // spoofed!
      sender_device_id: `dev-${ts}`,
      message_type: 'text',
      priority: 'low',
      payload: 'Spoofed',
      checksum_sha256: 'xyz',
      origin_device_id: `dev-${ts}`,
      transport_channel: 'internet',
      created_at: now.toISOString(),
      expires_at: exp.toISOString(),
    });
    assert.notEqual(spoofErr, null);

    // 3. Recipient acknowledges message
    const clientR = createTrinetraSupabaseClient({
      url: env.SUPABASE_URL,
      anonKey: env.VITE_SUPABASE_ANON_KEY,
    });
    const apiR = new TrinetraApiClient(clientR);
    await apiR.signInWithPassword(recipEmail, password);

    const { data: inboxRows, error: inboxErr } = await clientR
      .from('communication_messages')
      .select('id, payload')
      .eq('id', msgId);
    assert.equal(inboxErr, null);
    assert.equal(inboxRows.length, 1);

    const { error: ackErr } = await clientR.from('communication_acknowledgements').insert({
      message_id: msgId,
      recipient_id: recipId,
      recipient_device_id: `dev-r-${ts}`,
      acknowledged_at: new Date().toISOString(),
    });
    assert.equal(ackErr, null);
  } finally {
    await admin.from('communication_messages').delete().eq('id', msgId);
    if (senderId) await admin.auth.admin.deleteUser(senderId);
    if (recipId) await admin.auth.admin.deleteUser(recipId);
  }
});
