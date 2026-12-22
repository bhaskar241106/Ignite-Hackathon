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

test('Live P11 Multimodal Assessment, Priority Breakdown, Human Review & RLS verification', async () => {
  const admin = createTrinetraSupabaseClient({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const ts = Date.now();
  const analystEmail = `trinetra-p11-${ts}@example.com`;
  const password = `Trinetra!P11#${ts}`;

  let analystId = null;
  let eventId = null;
  let runId = null;
  let resultId = null;

  try {
    const { data: user } = await admin.auth.admin.createUser({
      email: analystEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'P11 Assessment Reviewer' },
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

    const cfgRes = await api.getActiveAssessmentConfig();
    assert.equal(cfgRes.ok, true);
    if (cfgRes.ok) {
      assert.equal(cfgRes.data?.config_name, 'trinetra_priority_v2');
      assert.equal(Number(cfgRes.data?.human_exposure_weight), 0.3);
      assert.equal(Number(cfgRes.data?.infrastructure_impact_weight), 0.25);
      assert.equal(Number(cfgRes.data?.hazard_severity_weight), 0.25);
      assert.equal(Number(cfgRes.data?.access_difficulty_weight), 0.2);
    }

    const { data: histCfg } = await admin
      .from('assessment_configurations')
      .select('config_name, is_active')
      .eq('config_name', 'trinetra_default_v1')
      .single();
    assert.equal(histCfg?.config_name, 'trinetra_default_v1');
    assert.equal(histCfg?.is_active, false);

    await admin
      .from('assessment_configurations')
      .update({ updated_by: analystId })
      .eq('config_name', 'trinetra_priority_v2');

    const { data: auditRows } = await admin
      .from('assessment_configuration_audit')
      .select('config_name, action')
      .eq('config_name', 'trinetra_priority_v2');
    assert.ok(Array.isArray(auditRows) && auditRows.length >= 1);

    const { data: ev } = await admin
      .from('disaster_events')
      .insert({ title: `P11 Test Event ${ts}`, hazard_type: 'flooding', status: 'active' })
      .select('id')
      .single();
    eventId = ev.id;

    const { data: run } = await admin
      .from('assessment_runs')
      .insert({
        disaster_event_id: eventId,
        assessment_version: 1,
        processing_method: 'multimodal_fusion_v1',
        processing_status: 'completed',
        triggered_by: analystId,
      })
      .select('id')
      .single();
    runId = run.id;

    const { data: resRow } = await admin
      .from('assessment_results')
      .insert({
        assessment_run_id: runId,
        configuration_id: cfgRes.ok ? cfgRes.data?.id ?? null : null,
        disaster_type: 'flooding',
        hazard_severity: 'high',
        confidence_score: 0.68,
        confidence_category: 'moderate',
        data_completeness: 0.75,
        weights_snapshot: {
          human_exposure: 0.3,
          infrastructure_exposure: 0.25,
          hazard_severity: 0.25,
          access_difficulty: 0.2,
        },
        scoring_methodology:
          'Priority Score = (Human Exposure * 0.30) + (Infrastructure Exposure * 0.25) + (Hazard Severity * 0.25) + (Access Difficulty * 0.20)',
        explanation: { assessment_headline: 'Potential flooding near canal' },
        review_status: 'pending_review',
      })
      .select('id')
      .single();
    resultId = resRow.id;

    await admin.from('response_priorities').insert({
      assessment_result_id: resultId,
      human_exposure_norm: 0.8,
      infrastructure_impact_norm: 0.7,
      hazard_severity_norm: 0.75,
      access_difficulty_norm: 0.5,
      composite_priority_score: 0.7025,
    });

    const listRes = await api.listMultimodalAssessments();
    assert.equal(listRes.ok, true);
    if (listRes.ok) {
      assert.ok(listRes.data.some((a) => a.id === resultId));
    }

    const revRes = await api.submitAssessmentReview({
      assessmentResultId: resultId,
      reviewerId: analystId,
      decision: 'needs_verification',
      notes: 'Requesting updated field verification.',
    });
    assert.equal(revRes.ok, true);
  } finally {
    if (resultId) await admin.from('assessment_results').delete().eq('id', resultId);
    if (runId) await admin.from('assessment_runs').delete().eq('id', runId);
    if (eventId) await admin.from('disaster_events').delete().eq('id', eventId);
    if (analystId) await admin.auth.admin.deleteUser(analystId);
  }
});
