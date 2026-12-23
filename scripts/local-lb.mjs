/**
 * TRINETRA Local L7 Load Balancer (zero external dependencies).
 *
 * Balances two pools:
 *  - Frontend pool (default 127.0.0.1:5175) -> upstream Command Centre instances (5176, 5177)
 *  - Backend pool  (default 127.0.0.1:8010) -> upstream Fusion FastAPI workers (8005, 8006, 8007)
 *
 * Features:
 *  - Least-connections selection with round-robin tie-breaking
 *  - Active HTTP health checks + automatic recovery
 *  - Passive failover retry on upstream connection errors
 *  - Per-upstream metrics exposed at GET /_lb/status (frontend) and GET /lb/status (backend)
 */

import http from 'node:http';
import { URL } from 'node:url';

function parseTargets(raw, fallback) {
  const list = (raw || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.map((origin) => {
    const u = new URL(origin);
    return {
      origin: u.origin,
      host: u.hostname,
      port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)),
      healthy: true,
      consecutiveFailures: 0,
      activeConnections: 0,
      totalRequests: 0,
      totalErrors: 0,
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
    };
  });
}

class UpstreamPool {
  constructor({ name, listenHost, listenPort, targets, healthPath, upstreamHeader, statusPaths }) {
    this.name = name;
    this.listenHost = listenHost;
    this.listenPort = listenPort;
    this.targets = targets;
    this.healthPath = healthPath;
    this.upstreamHeader = upstreamHeader;
    this.statusPaths = new Set(statusPaths);
    this.rrCursor = 0;
    this.startedAt = new Date().toISOString();
    this.server = null;
    this.healthTimer = null;
  }

  pickTarget(excludeSet = new Set()) {
    const candidates = this.targets.filter((t) => t.healthy && !excludeSet.has(t.origin));
    if (candidates.length === 0) {
      // Fallback: if all are marked unhealthy, try any non-excluded node so recovery isn't blocked
      const fallback = this.targets.filter((t) => !excludeSet.has(t.origin));
      if (fallback.length === 0) return null;
      const idx = this.rrCursor % fallback.length;
      this.rrCursor += 1;
      return fallback[idx];
    }

    // Least-connections with round-robin tie-breaking
    let minActive = Infinity;
    for (const t of candidates) {
      if (t.activeConnections < minActive) minActive = t.activeConnections;
    }
    const tied = candidates.filter((t) => t.activeConnections === minActive);
    const chosen = tied[this.rrCursor % tied.length];
    this.rrCursor = (this.rrCursor + 1) % 1_000_000;
    return chosen;
  }

  checkOne(target) {
    return new Promise((resolve) => {
      const started = performance.now();
      const req = http.request(
        {
          hostname: target.host,
          port: target.port,
          path: this.healthPath,
          method: 'GET',
          timeout: 2000,
        },
        (res) => {
          res.resume();
          target.lastCheckedAt = new Date().toISOString();
          target.lastLatencyMs = Number((performance.now() - started).toFixed(2));
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
            target.healthy = true;
            target.consecutiveFailures = 0;
            target.lastError = null;
          } else {
            target.consecutiveFailures += 1;
            target.lastError = `HTTP ${res.statusCode}`;
            if (target.consecutiveFailures >= 2) target.healthy = false;
          }
          resolve();
        },
      );
      req.on('timeout', () => {
        req.destroy(new Error('health check timeout'));
      });
      req.on('error', (err) => {
        target.lastCheckedAt = new Date().toISOString();
        target.lastLatencyMs = Number((performance.now() - started).toFixed(2));
        target.consecutiveFailures += 1;
        target.lastError = err.message;
        if (target.consecutiveFailures >= 2) target.healthy = false;
        resolve();
      });
      req.end();
    });
  }

  async runHealthChecks() {
    await Promise.all(this.targets.map((t) => this.checkOne(t)));
  }

  snapshot() {
    return {
      pool: this.name,
      listen: `http://${this.listenHost}:${this.listenPort}`,
      strategy: 'least-connections + round-robin',
      health_path: this.healthPath,
      started_at: this.startedAt,
      healthy_count: this.targets.filter((t) => t.healthy).length,
      total_count: this.targets.length,
      upstreams: this.targets.map((t) => ({
        origin: t.origin,
        healthy: t.healthy,
        active_connections: t.activeConnections,
        total_requests: t.totalRequests,
        total_errors: t.totalErrors,
        last_latency_ms: t.lastLatencyMs,
        last_checked_at: t.lastCheckedAt,
        last_error: t.lastError,
      })),
    };
  }

  proxyRequest(req, res, bodyChunks, attempted = new Set()) {
    const target = this.pickTarget(attempted);
    if (!target) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          error: `All upstream nodes in pool "${this.name}" are unavailable.`,
        }),
      );
      return;
    }

    attempted.add(target.origin);
    target.activeConnections += 1;
    target.totalRequests += 1;
    const started = performance.now();
    let settled = false;

    const release = () => {
      if (!settled) {
        settled = true;
        target.activeConnections = Math.max(0, target.activeConnections - 1);
      }
    };

    const headers = { ...req.headers };
    headers['x-forwarded-host'] = req.headers.host || `${this.listenHost}:${this.listenPort}`;
    headers['x-forwarded-proto'] = 'http';
    headers['x-forwarded-for'] = req.socket.remoteAddress || '127.0.0.1';
    headers.host = `${target.host}:${target.port}`;

    const upstreamReq = http.request(
      {
        hostname: target.host,
        port: target.port,
        path: req.url,
        method: req.method,
        headers,
        timeout: 30_000,
      },
      (upstreamRes) => {
        target.lastLatencyMs = Number((performance.now() - started).toFixed(2));
        target.healthy = true;
        target.consecutiveFailures = 0;

        const respHeaders = { ...upstreamRes.headers };
        respHeaders['x-trinetra-lb'] = this.name;
        respHeaders[this.upstreamHeader] = `${target.host}:${target.port}`;

        res.writeHead(upstreamRes.statusCode || 502, respHeaders);
        upstreamRes.pipe(res);
        upstreamRes.on('end', release);
        upstreamRes.on('close', release);
      },
    );

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('upstream timeout'));
    });

    upstreamReq.on('error', (err) => {
      release();
      target.totalErrors += 1;
      target.consecutiveFailures += 1;
      target.healthy = false;
      target.lastError = err.message;

      if (!res.headersSent && attempted.size < this.targets.length) {
        this.proxyRequest(req, res, bodyChunks, attempted);
        return;
      }
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: `Upstream failure: ${err.message}` }));
      }
    });

    for (const chunk of bodyChunks) {
      upstreamReq.write(chunk);
    }
    upstreamReq.end();
  }

  start(getAllSnapshots) {
    this.server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (this.statusPaths.has(reqPath)) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ ok: true, pools: getAllSnapshots() }, null, 2));
        return;
      }

      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        this.proxyRequest(req, res, chunks);
      });
      req.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Malformed client request' }));
        }
      });
    });

    this.server.on('upgrade', (req, socket, head) => {
      const target = this.pickTarget();
      if (!target) {
        socket.destroy();
        return;
      }
      const proxyReq = http.request({
        hostname: target.host,
        port: target.port,
        path: req.url,
        method: req.method,
        headers: req.headers,
      });
      proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
        socket.write(
          `HTTP/1.1 101 Switching Protocols\r\n` +
            Object.entries(proxyRes.headers)
              .map(([k, v]) => `${k}: ${v}`)
              .join('\r\n') +
            '\r\n\r\n',
        );
        if (proxyHead.length > 0) socket.write(proxyHead);
        if (head.length > 0) proxySocket.write(head);
        proxySocket.pipe(socket);
        socket.pipe(proxySocket);
      });
      proxyReq.on('error', () => socket.destroy());
      proxyReq.end();
    });

    return new Promise((resolve) => {
      this.server.listen(this.listenPort, this.listenHost, async () => {
        await this.runHealthChecks();
        this.healthTimer = setInterval(() => {
          void this.runHealthChecks();
        }, 5000);
        resolve();
      });
    });
  }
}

async function main() {
  const backendPool = new UpstreamPool({
    name: 'fusion-backend-pool',
    listenHost: process.env.LB_HOST || '127.0.0.1',
    listenPort: Number(process.env.BACKEND_LB_PORT || 8010),
    targets: parseTargets(
      process.env.BACKEND_UPSTREAMS,
      'http://127.0.0.1:8005,http://127.0.0.1:8006,http://127.0.0.1:8007',
    ),
    healthPath: '/api/health',
    upstreamHeader: 'x-trinetra-backend-upstream',
    statusPaths: ['/lb/status', '/_lb/status'],
  });

  const frontendPool = new UpstreamPool({
    name: 'command-centre-pool',
    listenHost: process.env.LB_HOST || '127.0.0.1',
    listenPort: Number(process.env.FRONTEND_LB_PORT || 5175),
    targets: parseTargets(
      process.env.FRONTEND_UPSTREAMS,
      'http://127.0.0.1:5176,http://127.0.0.1:5177',
    ),
    healthPath: '/',
    upstreamHeader: 'x-trinetra-frontend-upstream',
    statusPaths: ['/_lb/status'],
  });

  const getAllSnapshots = () => ({
    frontend: frontendPool.snapshot(),
    backend: backendPool.snapshot(),
  });

  await Promise.all([
    backendPool.start(getAllSnapshots),
    frontendPool.start(getAllSnapshots),
  ]);

  console.log(
    `[TRINETRA LB] Backend LB listening on http://${backendPool.listenHost}:${backendPool.listenPort} -> ${backendPool.targets.map((t) => t.origin).join(', ')}`,
  );
  console.log(
    `[TRINETRA LB] Frontend LB listening on http://${frontendPool.listenHost}:${frontendPool.listenPort} -> ${frontendPool.targets.map((t) => t.origin).join(', ')}`,
  );
}

main().catch((err) => {
  console.error('[TRINETRA LB] Fatal startup error:', err);
  process.exit(1);
});
