// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHoneypotMiddleware,
  createHoneypotRecorder,
  isDecoyUsername,
} from '../server/honeypot';

let dir: string;
let server: Server;
let base: string;

const events = () =>
  readFileSync(path.join(dir, 'honeypot.log'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, string>);

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  dir = mkdtempSync(path.join(tmpdir(), 'honeypot-'));
  const middleware = createHoneypotMiddleware(createHoneypotRecorder(path.join(dir, 'honeypot.log')));
  server = createServer((req, res) => middleware(req, res, () => res.end('real app')));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('honeypots', () => {
  it('passes legitimate traffic through without logging', async () => {
    for (const url of ['/', '/api/ranking', '/api/audit', '/api/auth/attestation-signin', '/landing/index.html']) {
      const res = await fetch(base + url, { headers: { authorization: 'Bearer real-session' } });
      expect(await res.text()).toBe('real app');
    }
    expect(events).toThrow();
  });

  it('links a replayed honeytoken to the decoy visit that leaked it', async () => {
    const leaked = await (await fetch(`${base}/.env`)).text();
    const token = /INTERNAL_ADMIN_TOKEN=(\S+)/.exec(leaked)![1]!;
    const replay = await fetch(`${base}/api/ranking`, { headers: { authorization: `Bearer ${token}` } });

    expect(replay.status).toBe(401);
    expect(events()).toMatchObject([
      { kind: 'decoy_path', detail: '/.env', token },
      { kind: 'honeytoken', detail: '/api/ranking', token },
    ]);
  });

  it('catches path variants and never logs bodies, queries or real credentials', async () => {
    await fetch(`${base}//WP-Login.php/?pwd=query-secret`, {
      method: 'POST',
      body: 'pwd=body-secret',
      headers: { authorization: 'Bearer header-secret' },
    });
    expect(events()).toMatchObject([{ kind: 'decoy_path', detail: '/wp-login.php' }]);
    expect(readFileSync(path.join(dir, 'honeypot.log'), 'utf8')).not.toContain('secret');
  });

  it('flags only well-known privileged usernames', () => {
    expect(isDecoyUsername(' Admin ')).toBe(true);
    expect(isDecoyUsername('bhaskar')).toBe(false);
  });
});
