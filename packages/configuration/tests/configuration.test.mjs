import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRS,
  INITIAL_PRIORITY_WEIGHTS,
  ERROR_CODES,
  getPublicSupabaseConfig,
} from '../dist/index.js';

test('CRS constants match Andhra Pradesh standards', () => {
  assert.equal(CRS.STORAGE, 'EPSG:4326');
  assert.equal(CRS.ANDHRA_PRADESH_METRIC, 'EPSG:32644');
});

test('INITIAL_PRIORITY_WEIGHTS sum to 1.0', () => {
  const sum =
    INITIAL_PRIORITY_WEIGHTS.humanExposure +
    INITIAL_PRIORITY_WEIGHTS.infrastructureImpact +
    INITIAL_PRIORITY_WEIGHTS.hazardSeverity +
    INITIAL_PRIORITY_WEIGHTS.accessDifficulty;
  assert.ok(Math.abs(sum - 1.0) < 1e-9);
});

test('getPublicSupabaseConfig validates required public vars', () => {
  assert.throws(() => getPublicSupabaseConfig({}), /VITE_SUPABASE_URL/);
  assert.throws(
    () => getPublicSupabaseConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' }),
    /VITE_SUPABASE_ANON_KEY/,
  );

  const cfg = getPublicSupabaseConfig({
    VITE_SUPABASE_URL: 'https://example.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'anon-key',
  });
  assert.equal(cfg.url, 'https://example.supabase.co');
  assert.equal(cfg.anonKey, 'anon-key');
  assert.equal(ERROR_CODES.VALIDATION_ERROR, 'VALIDATION_ERROR');
});
