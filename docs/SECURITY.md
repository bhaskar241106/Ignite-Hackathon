# TRINETRA — Security Architecture

---

## 1. Authentication & Role Model

- **Provider:** Supabase Auth (JWT sessions, email/password, password recovery).
- **Auto-Provisioning:** `handle_new_auth_user()` trigger creates a `profiles` row and assigns the least-privilege `observer` role on signup.
- **Roles (`public.roles`):**
  - `state_admin` — Full administrative control over the unified State Command Centre.
  - `command_operator` — Manages disaster events, incident triage, assignments, and verification.
  - `field_officer` — Submits geo-tagged incidents, field media, and updates.
  - `analyst` — Catalogues external datasets, triggers assessments, verifies analytical evidence.
  - `observer` — Read-only access to authorised views.
- **Privilege Escalation Prevention:** `user_roles` `INSERT`/`UPDATE`/`DELETE` RLS policies strictly require `public.is_state_admin()`. Ordinary users cannot grant themselves elevated roles.

---

## 2. Row Level Security (RLS)

- RLS is enabled on all 25 operational tables (`202612220007_rls_policies.sql`).
- Unauthenticated (`anon`) requests have zero access to operational tables.
- Role checks use `SECURITY DEFINER` helpers (`has_role`, `has_any_role`, `is_state_admin`) to prevent recursive policy evaluation.

---

## 3. Storage Buckets & Permissions

All 6 buckets in `202612220008_storage_and_realtime.sql` are **private (`public = false`)** with MIME and size limits:

- `incident-photos` (15 MiB; JPEG/PNG/WebP) — uploadable by `field_officer`, `command_operator`, `state_admin`
- `incident-videos` (100 MiB; MP4/QuickTime/WebM) — uploadable by `field_officer`, `command_operator`, `state_admin`
- `incident-audio` (25 MiB; MPEG/MP4/WAV/OGG/WebM) — uploadable by `field_officer`, `command_operator`, `state_admin`
- `satellite-data` (500 MiB; TIFF/binary/JSON) — uploadable by `analyst`, `command_operator`, `state_admin`
- `processed-geospatial` (200 MiB; GeoJSON/JSON/TIFF/binary) — uploadable by `analyst`, `command_operator`, `state_admin`
- `assessment-exports` (50 MiB; PDF/CSV/GeoJSON/JSON) — uploadable by `analyst`, `command_operator`, `state_admin`

Media access uses short-lived signed URLs via `TrinetraApiClient.getSignedMediaUrl()`.

---

## 4. Secret Management & Limitations

- Real Supabase credentials for project `xmscczztguunzmykogun` reside only in gitignored `.env.local`.
- Mobile (`apps/field-intelligence`) uses `AsyncStorage` session persistence with `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` only, requests foreground location/camera/gallery permissions at point of use, and validates MIME types & file sizes prior to private Storage upload.
- **Current Limitation:** Remote DB migrations `0001`–`0016` are deployed to `xmscczztguunzmykogun`. Copilot LLM provider credentials (`TRINETRA_LLM_PROVIDER`, `TRINETRA_LLM_API_KEY`) are intentionally unconfigured in the repository; retrieved evidence is wrapped in `<untrusted_evidence_data>` delimiters, PII-redacted, and checked for prompt-injection, arbitrary SQL, and autonomous-action requests. Native Android communication (`apps/communication`) enforces SHA-256 + optional HMAC-SHA256 integrity on `MessageEnvelope`, explicit `SEND_SMS`/`RECEIVE_SMS` and `NEARBY_WIFI_DEVICES`/`ACCESS_FINE_LOCATION` permission checks, and Supabase RLS `sender_id = auth.uid()` anti-spoofing; SMS payloads are not end-to-end encrypted.

---

## 5. Honeypots

`apps/command-centre/server/honeypot.ts` runs in front of the Command Centre's Vite dev and preview servers. Legitimate clients never touch these traps, so every hit deserves a look:

- **`decoy_path`** — scanner targets such as `/.env`, `/api/internal/config`, `/api/admin`, and `/wp-login.php` return fake content.
- **`honeytoken`** — decoy files contain a unique fake `trnadm_…` token that grants nothing. Replaying it is logged with the same token value, linking it to the original visit.
- **`decoy_username`** — sign-in attempts for unenrolled names such as `admin` or `root`. The response is the same as for any unknown user.

Events go to the server console and gitignored `logs/honeypot.log` (JSON lines, rotated at 5 MB with one older file kept). Request bodies, query strings, and real credentials are not recorded. IP addresses and user agents are; treat the log as personal data.

**Limitations:** Detection only: nothing is blocked and no notifications are sent. A static deployment of `dist/`, the Python services, and Supabase are not covered. Behind a reverse proxy, `ip` is the proxy's address and `claimed_ip` (`X-Forwarded-For`) can be spoofed unless that proxy overwrites it.
