import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

/**
 * Honeypots: URLs, credentials and usernames no legitimate client ever uses.
 * Any hit is logged for review. Nothing is blocked, and request bodies, query
 * strings and real credentials are never recorded.
 */

export type HoneypotKind = 'decoy_path' | 'honeytoken' | 'decoy_username';

export interface HoneypotEvent {
  kind: HoneypotKind;
  detail: string;
  /** Honeytoken served or replayed; links a replay to the visit that leaked it. */
  token?: string;
}

export type HoneypotRecorder = (req: IncomingMessage, event: HoneypotEvent) => void;

// Recognised by prefix, so tokens handed out before a restart still trip the alarm.
const TOKEN_PATTERN = /trnadm_[0-9a-f]{40}/;
const MAX_LOG_BYTES = 5 * 1024 * 1024;

const DECOY_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'superuser',
  'sysadmin',
  'state_admin',
  'test',
]);

interface Decoy {
  type: string;
  body: (token: string) => string;
}

const decoyEnv: Decoy = {
  type: 'text/plain; charset=utf-8',
  body: (token) =>
    `NODE_ENV=production\nINTERNAL_API_URL=/api/internal\nINTERNAL_ADMIN_TOKEN=${token}\n`,
};

const decoyConfig: Decoy = {
  type: 'application/json',
  body: (token) =>
    JSON.stringify({ environment: 'production', admin: { endpoint: '/api/admin', token } }),
};

const decoyForbidden: Decoy = {
  type: 'application/json',
  body: () => JSON.stringify({ error: 'Administrator token required.' }),
};

const decoyLogin: Decoy = {
  type: 'text/html; charset=utf-8',
  body: () =>
    '<!doctype html><title>Log In</title><form method="post"><input name="log"><input name="pwd" type="password"><button>Log In</button></form>',
};

const DECOYS = new Map<string, Decoy & { status: number }>([
  ['/.env', { ...decoyEnv, status: 200 }],
  ['/.env.production', { ...decoyEnv, status: 200 }],
  ['/.env.backup', { ...decoyEnv, status: 200 }],
  ['/config.json', { ...decoyConfig, status: 200 }],
  ['/actuator/env', { ...decoyConfig, status: 200 }],
  ['/api/internal/config', { ...decoyConfig, status: 200 }],
  ['/api/internal', { ...decoyForbidden, status: 401 }],
  ['/api/admin', { ...decoyForbidden, status: 401 }],
  ['/api/admin/users', { ...decoyForbidden, status: 401 }],
  ['/wp-login.php', { ...decoyLogin, status: 200 }],
  ['/wp-admin', { ...decoyLogin, status: 200 }],
  ['/phpmyadmin', { ...decoyLogin, status: 200 }],
  ['/admin.php', { ...decoyLogin, status: 200 }],
]);

export function normalizePath(url: string): string {
  let pathname = url.split(/[?#]/, 1)[0] ?? '/';
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Malformed escapes are common in scans; match on the raw path instead.
  }
  return pathname.toLowerCase().replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
}

export function isDecoyUsername(username: string): boolean {
  return DECOY_USERNAMES.has(username.trim().toLowerCase());
}

function findHoneytoken(req: IncomingMessage): string | undefined {
  const sources = [req.headers.authorization, req.headers.apikey, req.headers['x-api-key'], req.url];
  return TOKEN_PATTERN.exec(sources.flat().join('\n'))?.[0];
}

export function createHoneypotRecorder(logFile: string): HoneypotRecorder {
  return (req, event) => {
    const forwarded = req.headers['x-forwarded-for'];
    const entry = {
      time: new Date().toISOString(),
      ...event,
      method: req.method,
      ip: req.socket?.remoteAddress ?? null,
      // Client-controlled unless a trusted proxy sets it.
      claimed_ip: forwarded ? String(forwarded).slice(0, 200) : null,
      user_agent: req.headers['user-agent']?.slice(0, 300) ?? null,
    };
    // JSON encoding escapes control characters, preventing log injection.
    const line = JSON.stringify(entry);
    console.warn(`[honeypot] ${line}`);
    try {
      mkdirSync(path.dirname(logFile), { recursive: true });
      const size = statSync(logFile, { throwIfNoEntry: false })?.size ?? 0;
      if (size > MAX_LOG_BYTES) renameSync(logFile, logFile.replace(/\.log$/, '.1.log'));
      appendFileSync(logFile, `${line}\n`, { mode: 0o600 });
    } catch (err) {
      console.error('[honeypot] could not write log:', err);
    }
  };
}

export function createHoneypotMiddleware(record: HoneypotRecorder) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const pathname = normalizePath(req.url ?? '/');
    const detail = pathname.replace(TOKEN_PATTERN, '<token>').slice(0, 300);

    const replayed = findHoneytoken(req);
    if (replayed) {
      record(req, { kind: 'honeytoken', detail, token: replayed });
      send(req, res, 401, 'application/json', JSON.stringify({ error: 'Invalid or expired token.' }));
      return;
    }

    const decoy = DECOYS.get(pathname);
    if (!decoy) {
      next();
      return;
    }
    const token = `trnadm_${randomBytes(20).toString('hex')}`;
    const body = decoy.body(token);
    record(req, { kind: 'decoy_path', detail, ...(body.includes(token) ? { token } : {}) });
    send(req, res, decoy.status, decoy.type, body);
  };
}

function send(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  type: string,
  body: string,
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function trinetraHoneypotPlugin(record: HoneypotRecorder): Plugin {
  const middleware = createHoneypotMiddleware(record);
  return {
    name: 'trinetra-honeypot',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
