import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCoordinates,
  validateIncidentDraft,
  validateFieldObservationDraft,
} from '../dist/index.js';

test('validateCoordinates enforces WGS84 bounds and paired values', () => {
  assert.equal(validateCoordinates().valid, true);
  assert.equal(validateCoordinates('16.506', '80.648').valid, true);
  assert.equal(validateCoordinates('16.506', '').valid, false);
  assert.equal(validateCoordinates('95', '80.648').valid, false);
});

test('validateIncidentDraft rejects invalid inputs and accepts valid drafts', () => {
  const bad = validateIncidentDraft({
    title: 'Hi',
    categoryId: '',
    description: 'short',
    severity: 'high',
    observedAt: 'not-a-date',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.categoryId);
  assert.ok(bad.errors.description);
  assert.ok(bad.errors.observedAt);

  const good = validateIncidentDraft({
    title: 'Vijayawada Canal Overflow',
    categoryId: 'cat-1',
    description: 'Water level rising near main road culvert, traffic halted.',
    severity: 'high',
    observedAt: '2026-12-22T10:00:00Z',
    latitude: '16.506',
    longitude: '80.648',
  });
  assert.equal(good.valid, true);
});

test('validateFieldObservationDraft validates description and category', () => {
  const res = validateFieldObservationDraft({
    category: 'floodwater_presence',
    description: 'Standing water approx 0.5m on approach road.',
    recordedAt: '2026-12-22T10:00:00Z',
  });
  assert.equal(res.valid, true);
});
