import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INCIDENT_CATEGORIES,
  VERIFICATION_STATUSES,
  PROVENANCE_CLASSES,
  EVIDENCE_MODALITIES,
  createSuccessResponse,
  createErrorResponse,
} from '../dist/index.js';

test('canonical vocabularies are non-empty and complete', () => {
  assert.equal(INCIDENT_CATEGORIES.length, 10);
  assert.ok(VERIFICATION_STATUSES.includes('independently_verified'));
  assert.ok(PROVENANCE_CLASSES.includes('ai_generated'));
  assert.ok(EVIDENCE_MODALITIES.includes('sar_satellite'));
});

test('API envelope helpers produce standard shapes', () => {
  const meta = {
    request_id: '00000000-0000-4000-8000-000000000001',
    timestamp: '2026-12-22T10:00:00Z',
  };

  const ok = createSuccessResponse({ status: 'healthy' }, meta);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.data, { status: 'healthy' });

  const err = createErrorResponse(
    { code: 'VALIDATION_ERROR', message: 'Invalid input' },
    meta,
  );
  assert.equal(err.ok, false);
  assert.equal(err.error.code, 'VALIDATION_ERROR');
});
