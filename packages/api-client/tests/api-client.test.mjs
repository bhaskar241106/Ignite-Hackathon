import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTrinetraSupabaseClient,
  normalizePagination,
  TrinetraApiClient,
} from '../dist/index.js';

test('normalizePagination bounds limit and offset safely', () => {
  assert.deepEqual(normalizePagination(), { from: 0, to: 24 });
  assert.deepEqual(normalizePagination({ limit: 500, offset: -10 }), { from: 0, to: 99 });
  assert.deepEqual(normalizePagination({ limit: 10, offset: 20 }), { from: 20, to: 29 });
});

test('createTrinetraSupabaseClient validates public config', () => {
  assert.throws(
    () => createTrinetraSupabaseClient({ url: 'invalid-url', anonKey: 'abc' }),
    /Invalid Supabase URL/,
  );
  assert.throws(
    () => createTrinetraSupabaseClient({ url: 'https://example.supabase.co', anonKey: '' }),
    /Missing Supabase anonKey/,
  );

  const client = createTrinetraSupabaseClient({
    url: 'https://example.supabase.co',
    anonKey: 'test-anon-key',
  });
  const api = new TrinetraApiClient(client);
  assert.ok(api);
});

test('GIS helper methods validate coordinates and empty search queries', async () => {
  const client = createTrinetraSupabaseClient({
    url: 'https://example.supabase.co',
    anonKey: 'test-anon-key',
  });
  const api = new TrinetraApiClient(client);

  const badCoord = await api.locateAdminHierarchy(200, 16.5);
  assert.equal(badCoord.ok, false);

  const emptySearch = await api.searchAdminUnits('   ');
  assert.equal(emptySearch.ok, true);
  if (emptySearch.ok) {
    assert.deepEqual(emptySearch.data, []);
  }
});
