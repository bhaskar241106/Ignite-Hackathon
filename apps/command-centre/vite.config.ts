import { createHash, createHmac } from 'node:crypto';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  createHoneypotRecorder,
  isDecoyUsername,
  trinetraHoneypotPlugin,
  type HoneypotRecorder,
} from './server/honeypot';

const SELF_REGISTER_ROLES = new Set([
  'command_operator',
  'field_officer',
  'analyst',
  'observer',
]);

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function canonicalUsername(username: string): string {
  return username.trim().toLowerCase();
}

function deriveInternalEmail(canonicalUser: string): string {
  const safePrefix =
    canonicalUser
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 18) || 'officer';
  const userHash = createHash('sha256')
    .update(`trinetra-user-v1:${canonicalUser}`)
    .digest('hex')
    .slice(0, 16);
  return `officer.${safePrefix}.${userHash}@trinetra.internal`;
}

function deriveInternalPassword(serviceRoleKey: string, internalEmail: string): string {
  return createHmac('sha256', serviceRoleKey)
    .update(`trinetra-pw:${internalEmail}`)
    .digest('hex')
    .slice(0, 48);
}

function hashWord(canonicalUser: string, index: number, word: string): string {
  return createHash('sha256')
    .update(`trinetra-word-v1:${canonicalUser}:${index}:${word.trim().toLowerCase()}`)
    .digest('hex');
}

async function mintSupabaseSession(
  supabaseUrl: string,
  anonKey: string,
  email: string,
  password: string,
): Promise<{ access_token: string; refresh_token: string }> {
  const tokenRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error_description?: string;
    msg?: string;
  };
  if (!tokenRes.ok || !tokenData.access_token || !tokenData.refresh_token) {
    throw new Error(
      tokenData.error_description || tokenData.msg || 'Could not establish Supabase session.',
    );
  }
  return {
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
  };
}

interface AdminAuthUserRecord {
  id: string;
  email?: string;
  user_metadata?: { full_name?: string };
  app_metadata?: { word_hashes?: string[]; attestation_role?: string };
}

async function listAllAdminUsers(
  supabaseUrl: string,
  adminHeaders: Record<string, string>,
): Promise<AdminAuthUserRecord[]> {
  const all: AdminAuthUserRecord[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(
      `${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=100`,
      { headers: adminHeaders },
    );
    if (!res.ok) break;
    const data = (await res.json().catch(() => ({}))) as {
      users?: AdminAuthUserRecord[];
    };
    const users = data.users ?? [];
    all.push(...users);
    if (users.length < 100) break;
  }
  return all;
}

function trinetraAttestationAuthPlugin(
  supabaseUrl: string,
  anonKey: string,
  serviceRoleKey: string,
  recordHoneypot: HoneypotRecorder,
): Plugin {
  const attachMiddleware = (middlewares: {
    use: (path: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use('/api/auth/attestation-register', async (req, res, next) => {
      if (req.method !== 'POST') {
        next();
        return;
      }
      if (!supabaseUrl || !serviceRoleKey || !anonKey) {
        sendJson(res, 500, { error: 'Server Supabase admin configuration is missing.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const role = typeof body.role === 'string' ? body.role.trim() : 'observer';
        const words = Array.isArray(body.words)
          ? body.words.map((w) => (typeof w === 'string' ? w.trim().toLowerCase() : ''))
          : [];

        if (username.length < 2 || username.length > 64) {
          sendJson(res, 400, { error: 'Username must be between 2 and 64 characters.' });
          return;
        }
        if (!SELF_REGISTER_ROLES.has(role)) {
          sendJson(res, 400, { error: 'Unsupported role selection.' });
          return;
        }
        if (words.length !== 12 || words.some((w) => !w)) {
          sendJson(res, 400, { error: 'All 12 attestation words are required.' });
          return;
        }

        const canonicalUser = canonicalUsername(username);
        const internalEmail = deriveInternalEmail(canonicalUser);
        const internalPassword = deriveInternalPassword(serviceRoleKey, internalEmail);
        const wordHashes = words.map((w, idx) => hashWord(canonicalUser, idx, w));

        const adminHeaders = {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        };

        const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            email: internalEmail,
            password: internalPassword,
            email_confirm: true,
            user_metadata: {
              full_name: username,
              requested_role: role,
            },
            app_metadata: {
              attestation_role: role,
              word_hashes: wordHashes,
            },
          }),
        });

        const createdData = (await createRes.json().catch(() => ({}))) as {
          id?: string;
          msg?: string;
          message?: string;
          error_description?: string;
        };

        if (!createRes.ok || !createdData.id) {
          const msg =
            createRes.status === 422
              ? 'This username is already registered. Switch to Sign In to authenticate.'
              : createdData.msg ||
                createdData.message ||
                createdData.error_description ||
                'Could not register attestation account.';
          sendJson(res, createRes.status === 422 ? 409 : createRes.status || 400, { error: msg });
          return;
        }

        const userId = createdData.id;

        if (role !== 'observer') {
          const rolesRes = await fetch(
            `${supabaseUrl}/rest/v1/roles?code=in.(observer,${encodeURIComponent(role)})&select=id,code`,
            { headers: adminHeaders },
          );
          if (rolesRes.ok) {
            const roleRows = (await rolesRes.json()) as Array<{ id: string; code: string }>;
            const targetRole = roleRows.find((r) => r.code === role);
            const observerRole = roleRows.find((r) => r.code === 'observer');
            if (targetRole) {
              const assignRes = await fetch(`${supabaseUrl}/rest/v1/user_roles`, {
                method: 'POST',
                headers: {
                  ...adminHeaders,
                  Prefer: 'resolution=ignore-duplicates',
                },
                body: JSON.stringify({ user_id: userId, role_id: targetRole.id }),
              });
              if (assignRes.ok && observerRole) {
                await fetch(
                  `${supabaseUrl}/rest/v1/user_roles?user_id=eq.${userId}&role_id=eq.${observerRole.id}`,
                  { method: 'DELETE', headers: adminHeaders },
                );
              }
            }
          }
        }

        const session = await mintSupabaseSession(
          supabaseUrl,
          anonKey,
          internalEmail,
          internalPassword,
        );
        sendJson(res, 200, { ok: true, userId, role, session });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Unexpected attestation registration error.',
        });
      }
    });

    middlewares.use('/api/auth/attestation-signin', async (req, res, next) => {
      if (req.method !== 'POST') {
        next();
        return;
      }
      if (!supabaseUrl || !serviceRoleKey || !anonKey) {
        sendJson(res, 500, { error: 'Server Supabase admin configuration is missing.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const rawAnswers = Array.isArray(body.answers) ? body.answers : [];

        if (username.length < 2 || username.length > 64) {
          sendJson(res, 400, { error: 'Enter a valid account username.' });
          return;
        }

        const seenIndices = new Set<number>();
        const answers: Array<{ index: number; word: string }> = [];
        for (const item of rawAnswers) {
          const obj = item as { index?: unknown; word?: unknown };
          const index = typeof obj.index === 'number' ? obj.index : -1;
          const word = typeof obj.word === 'string' ? obj.word.trim().toLowerCase() : '';
          if (!Number.isInteger(index) || index < 0 || index > 11 || !word || seenIndices.has(index)) {
            sendJson(res, 400, { error: 'Each requested attestation box must contain a valid word.' });
            return;
          }
          seenIndices.add(index);
          answers.push({ index, word });
        }

        if (answers.length < 5) {
          sendJson(res, 400, { error: 'Verify at least 5 requested attestation boxes.' });
          return;
        }

        const canonicalUser = canonicalUsername(username);
        const internalEmail = deriveInternalEmail(canonicalUser);
        const adminHeaders = {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        };

        const allUsers = await listAllAdminUsers(supabaseUrl, adminHeaders);
        const enrolledByEmail = allUsers.find(
          (u) =>
            u.email?.toLowerCase() === internalEmail.toLowerCase() &&
            Array.isArray(u.app_metadata?.word_hashes) &&
            u.app_metadata.word_hashes.length === 12,
        );
        const enrolledByName =
          enrolledByEmail ??
          allUsers.find(
            (u) =>
              u.user_metadata?.full_name?.trim().toLowerCase() === canonicalUser &&
              Array.isArray(u.app_metadata?.word_hashes) &&
              u.app_metadata.word_hashes.length === 12,
          );

        if (!enrolledByName || !enrolledByName.email) {
          if (isDecoyUsername(canonicalUser)) {
            recordHoneypot(req, { kind: 'decoy_username', detail: canonicalUser });
          }
          const hasLegacyAccount = allUsers.some(
            (u) => u.user_metadata?.full_name?.trim().toLowerCase() === canonicalUser,
          );
          sendJson(res, 401, {
            error: hasLegacyAccount
              ? `Account "${username}" was registered before 5–6-box PDF key verification. Create a fresh account with "${username}" in Create New Account to enroll.`
              : 'Account not found or not enrolled in 12-word attestation sign-in.',
          });
          return;
        }

        const storedHashes = enrolledByName.app_metadata!.word_hashes!;
        for (const ans of answers) {
          if (hashWord(canonicalUser, ans.index, ans.word) !== storedHashes[ans.index]) {
            sendJson(res, 401, {
              error: `Box #${String(ans.index + 1).padStart(2, '0')} does not match your 12-word attestation key.`,
            });
            return;
          }
        }

        const internalPassword = deriveInternalPassword(serviceRoleKey, enrolledByName.email);
        const session = await mintSupabaseSession(
          supabaseUrl,
          anonKey,
          enrolledByName.email,
          internalPassword,
        );
        sendJson(res, 200, { ok: true, userId: enrolledByName.id, session });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Unexpected attestation sign-in error.',
        });
      }
    });
  };

  return {
    name: 'trinetra-attestation-auth',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

function trinetraGroqCopilotPlugin(
  groqKeysRaw: string,
  groqModel: string,
  groqBaseUrl: string,
): Plugin {
  const keys = groqKeysRaw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const model = groqModel.trim() || 'openai/gpt-oss-20b';
  const baseUrl = (groqBaseUrl.trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');

  const attach = (middlewares: {
    use: (
      path: string,
      handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    middlewares.use('/api/copilot/groq', (req, res, next) => {
      if (req.method !== 'POST') {
        next();
        return;
      }
      void (async () => {
        if (keys.length === 0) {
          sendJson(res, 200, {
            status: 'provider_unavailable',
            content: null,
            model_used: 'deterministic_evidence_grounder',
          });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const question = typeof body.question === 'string' ? body.question.trim() : '';
          const intent = typeof body.intent === 'string' ? body.intent : 'incident_discovery';
          const evidenceLines = Array.isArray(body.evidenceLines)
            ? body.evidenceLines.filter((x): x is string => typeof x === 'string')
            : [];

          const systemPrompt = [
            'You are TRINETRA Disaster Response Copilot for Andhra Pradesh State Command Centre.',
            'Rules: Be concise, operational, and strictly evidence-grounded.',
            'Never fabricate incidents, satellite observations, or assessments.',
            'If no TRINETRA database records match, clearly state that no matching records exist in the database while still answering general operational or greeting queries helpfully.',
            'Never issue autonomous emergency dispatches or declare structures safe.',
          ].join(' ');

          const evidenceBlock =
            evidenceLines.length > 0
              ? `Retrieved TRINETRA Records:\n${evidenceLines.join('\n')}`
              : 'Retrieved TRINETRA Records: None matching in current database.';

          const userPrompt = `Intent: ${intent}\n${evidenceBlock}\n\nUser Question: ${question}`;

          let lastStatus = 'provider_unavailable';
          for (const key of keys) {
            try {
              const resp = await fetch(`${baseUrl}/chat/completions`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${key}`,
                },
                body: JSON.stringify({
                  model,
                  temperature: 0.1,
                  max_tokens: 800,
                  messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                  ],
                }),
              });
              if (resp.status === 429) {
                lastStatus = 'rate_limited';
                continue;
              }
              if (resp.status === 401 || resp.status === 403) {
                lastStatus = 'auth_error';
                continue;
              }
              if (!resp.ok) {
                lastStatus = 'invalid_response';
                continue;
              }
              const data = (await resp.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const text = data.choices?.[0]?.message?.content?.trim();
              if (!text) {
                lastStatus = 'invalid_response';
                continue;
              }
              sendJson(res, 200, {
                status: 'live_llm',
                content: text,
                model_used: model,
              });
              return;
            } catch {
              lastStatus = 'timeout';
            }
          }

          sendJson(res, 200, {
            status: lastStatus,
            content: null,
            model_used: 'deterministic_evidence_grounder',
          });
        } catch {
          sendJson(res, 200, {
            status: 'invalid_response',
            content: null,
            model_used: 'deterministic_evidence_grounder',
          });
        }
      })();
    });

    middlewares.use('/api/vision/groq', (req, res, next) => {
      if (req.method !== 'POST') {
        next();
        return;
      }
      void (async () => {
        if (keys.length === 0) {
          sendJson(res, 200, {
            status: 'provider_unavailable',
            content: null,
            model_used: 'unconfigured',
          });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const question = typeof body.question === 'string' ? body.question.trim() : '';

          const rawImages: Array<{
            imageUrl?: string;
            imageDataUrl?: string;
            title?: string;
            description?: string;
          }> = Array.isArray(body.images)
            ? (body.images as Array<Record<string, unknown>>).slice(0, 5).map((item) => ({
                imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '',
                imageDataUrl: typeof item.imageDataUrl === 'string' ? item.imageDataUrl.trim() : '',
                title: typeof item.title === 'string' ? item.title.trim() : '',
                description: typeof item.description === 'string' ? item.description.trim() : '',
              }))
            : [
                {
                  imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '',
                  imageDataUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '',
                  title: typeof body.title === 'string' ? body.title.trim() : '',
                  description: typeof body.description === 'string' ? body.description.trim() : '',
                },
              ];

          const resolvedDataUrls: string[] = [];
          const contextNotes: string[] = [];

          for (const [idx, item] of rawImages.entries()) {
            let finalUrl = item.imageDataUrl || '';
            if (!finalUrl && item.imageUrl) {
              const imgResp = await fetch(item.imageUrl);
              if (imgResp.ok) {
                const mime = imgResp.headers.get('content-type') || 'image/jpeg';
                const buf = Buffer.from(await imgResp.arrayBuffer());
                finalUrl = `data:${mime};base64,${buf.toString('base64')}`;
              }
            }
            if (finalUrl) {
              resolvedDataUrls.push(finalUrl);
              const meta = [item.title, item.description].filter(Boolean).join(' — ');
              if (meta) contextNotes.push(`Image ${idx + 1}: ${meta}`);
            }
          }

          if (resolvedDataUrls.length === 0) {
            sendJson(res, 200, { status: 'invalid_image', content: null });
            return;
          }

          const visionModel = 'qwen/qwen3.8-27b';
          const contextBlock =
            contextNotes.length > 0 ? `\nContext:\n${contextNotes.join('\n')}` : '';

          const prompt = question
            ? `You are TRINETRA Disaster Image Analyst.${contextBlock}\nAnswer the officer's question based strictly on what is visible in the image(s): ${question}`
            : [
                `You are TRINETRA Disaster Image Analyst for Andhra Pradesh State Command Centre. Analyze the ${resolvedDataUrls.length > 1 ? `${resolvedDataUrls.length} field photographs together as one location/incident batch` : 'field photograph'}.${contextBlock}`,
                'Return ONLY valid JSON (no markdown code fences) matching this exact schema:',
                '{',
                '  "disaster_type": "Flooding | Structural Damage | Road Blockage | Landslide | Fire / Smoke | Medical / Casualty | Unclear / No Hazard",',
                '  "confidence_pct": <integer 0-100 representing DISASTER HAZARD EVIDENCE STRENGTH — NOT confidence that a scene is safe. Use this strict rubric: 0-15 = normal/calm scene or no visible hazard; 16-40 = minor or ambiguous anomaly; 41-70 = moderate visible hazard (localized water, partial blockage, minor damage); 71-95 = severe unmistakable disaster (deep flooding, collapsed structure, heavy debris, fire/smoke, blood/injury).>,',
                '  "severity": "critical | high | moderate | low | none",',
                '  "summary": "<2-3 sentence objective description of what is visible across the image(s)>",',
                '  "detected_signals": [',
                '    { "label": "Debris", "present": <boolean>, "detail": "<short note>" },',
                '    { "label": "Water / Flooding", "present": <boolean>, "detail": "<short note>" },',
                '    { "label": "Blood / Injury / Medical", "present": <boolean>, "detail": "<short note>" },',
                '    { "label": "Structural / Road Damage", "present": <boolean>, "detail": "<short note>" }',
                '  ],',
                '  "actionable_insights": ["<concrete response action 1>", "<concrete response action 2>"],',
                '  "disclaimer": "AI visual estimate from field imagery; verify with ground personnel."',
                '}',
              ].join('\n');

          const contentParts: Array<
            { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
          > = [{ type: 'text', text: prompt }];
          for (const url of resolvedDataUrls) {
            contentParts.push({ type: 'image_url', image_url: { url } });
          }

          let lastStatus = 'provider_unavailable';
          for (const key of keys) {
            try {
              const resp = await fetch(`${baseUrl}/chat/completions`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${key}`,
                },
                body: JSON.stringify({
                  model: visionModel,
                  temperature: 0.1,
                  max_tokens: 700,
                  messages: [{ role: 'user', content: contentParts }],
                }),
              });
              if (resp.status === 429) {
                lastStatus = 'rate_limited';
                continue;
              }
              if (resp.status === 401 || resp.status === 403) {
                lastStatus = 'auth_error';
                continue;
              }
              if (!resp.ok) {
                lastStatus = 'invalid_response';
                continue;
              }
              const data = (await resp.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const text = data.choices?.[0]?.message?.content?.trim();
              if (!text) {
                lastStatus = 'invalid_response';
                continue;
              }

              let parsedAnalysis: Record<string, unknown> | null = null;
              if (!question) {
                const cleaned = text
                  .replace(/^```(?:json)?\s*/i, '')
                  .replace(/\s*```$/i, '')
                  .trim();
                try {
                  parsedAnalysis = JSON.parse(cleaned) as Record<string, unknown>;
                  const signals = Array.isArray(parsedAnalysis.detected_signals)
                    ? (parsedAnalysis.detected_signals as Array<{ present?: boolean }>)
                    : [];
                  const presentCount = signals.filter((s) => s?.present === true).length;
                  const dtype = String(parsedAnalysis.disaster_type || '').toLowerCase();
                  const sev = String(parsedAnalysis.severity || '').toLowerCase();
                  let conf = Number(parsedAnalysis.confidence_pct ?? 0);
                  if (!Number.isFinite(conf)) conf = 0;
                  conf = Math.max(0, Math.min(100, Math.round(conf)));

                  if ((dtype.includes('no hazard') || dtype.includes('unclear') || sev === 'none') && presentCount === 0) {
                    conf = Math.min(conf, 10);
                  } else if (presentCount === 0 && sev === 'low') {
                    conf = Math.min(conf, 30);
                  } else if (presentCount === 1 && sev === 'moderate') {
                    conf = Math.min(conf, 70);
                  }
                  parsedAnalysis.confidence_pct = conf;
                } catch {
                  parsedAnalysis = null;
                }
              }

              sendJson(res, 200, {
                status: 'live_llm',
                content: text,
                analysis: parsedAnalysis,
                image_count: resolvedDataUrls.length,
                model_used: visionModel,
              });
              return;
            } catch {
              lastStatus = 'timeout';
            }
          }

          sendJson(res, 200, {
            status: lastStatus,
            content: null,
            model_used: visionModel,
          });
        } catch {
          sendJson(res, 200, {
            status: 'invalid_response',
            content: null,
            model_used: 'qwen/qwen3.8-27b',
          });
        }
      })();
    });
  };

  return {
    name: 'trinetra-groq-copilot',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootEnvDir = path.resolve(__dirname, '../..');
  const serverEnv = loadEnv(mode, rootEnvDir, '');
  const supabaseUrl = serverEnv.SUPABASE_URL || serverEnv.VITE_SUPABASE_URL || '';
  const anonKey = serverEnv.VITE_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = serverEnv.SUPABASE_SERVICE_ROLE_KEY || '';
  const groqKeys = serverEnv.GROQ_API_KEYS || serverEnv.TRINETRA_LLM_API_KEYS || serverEnv.GROQ_API_KEY || '';
  const groqModel = serverEnv.TRINETRA_LLM_MODEL || 'openai/gpt-oss-20b';
  const groqBaseUrl = serverEnv.TRINETRA_LLM_BASE_URL || 'https://api.groq.com/openai/v1';
  const fusionApiUrl = serverEnv.FUSION_API_URL || 'http://127.0.0.1:8000';

  const recordHoneypot = createHoneypotRecorder(path.join(rootEnvDir, 'logs/honeypot.log'));

  const fusionProxy = {
    '/api/ranking': { target: fusionApiUrl, changeOrigin: true },
    '/api/reports': { target: fusionApiUrl, changeOrigin: true },
    '/api/ablation': { target: fusionApiUrl, changeOrigin: true },
    '/api/export': { target: fusionApiUrl, changeOrigin: true },
    '/api/sources': { target: fusionApiUrl, changeOrigin: true },
    '/api/audit': { target: fusionApiUrl, changeOrigin: true },
    '/api/health': { target: fusionApiUrl, changeOrigin: true },
    '/api/operational-zones': { target: fusionApiUrl, changeOrigin: true },
  };

  return {
    envDir: '../..',
    plugins: [
      trinetraHoneypotPlugin(recordHoneypot),
      react(),
      tailwindcss(),
      trinetraAttestationAuthPlugin(supabaseUrl, anonKey, serviceRoleKey, recordHoneypot),
      trinetraGroqCopilotPlugin(groqKeys, groqModel, groqBaseUrl),
    ],
    server: {
      fs: {
        // Vite's defaults, plus logs: the dev server can otherwise serve workspace files.
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '*.log'],
      },
      proxy: {
        ...fusionProxy,
        '/bhuvan-wms': {
          target: 'https://bhuvan-vec1.nrsc.gov.in',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/bhuvan-wms/, '/bhuvan/gwc/service/wms'),
        },
      },
    },
    preview: {
      proxy: {
        ...fusionProxy,
        '/bhuvan-wms': {
          target: 'https://bhuvan-vec1.nrsc.gov.in',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/bhuvan-wms/, '/bhuvan/gwc/service/wms'),
        },
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // MapLibre GL JS and React Map GL
            if (id.includes('maplibre-gl') || id.includes('react-map-gl')) return 'maplibre';
            // Leaflet
            if (id.includes('leaflet')) return 'leaflet';
            // PDF generation
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'pdf';
            // Supabase
            if (id.includes('@supabase')) return 'supabase';
            // UI libraries
            if (id.includes('lucide-react')) return 'ui';
            if (id.includes('@radix-ui')) return 'ui';
            // Cesium loads via iframe, not bundled
            if (id.includes('cesium')) return 'cesium';
            return undefined;
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
    },
  };
});
