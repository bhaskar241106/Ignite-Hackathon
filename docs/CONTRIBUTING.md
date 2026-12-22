# TRINETRA — Six-Person Engineering Conventions & Workflow

## 1. Six-Person Parallel Ownership Model

| Developer Role | Primary Ownership |
| --- | --- |
| **Dev 1 — Platform & Backend Lead** | `backend/supabase/` (migrations, RLS, Auth, Storage, Edge Functions), `packages/configuration` |
| **Dev 2 — Web Command Centre Lead** | `apps/command-centre/`, `packages/shared-ui`, MapLibre GL JS integration |
| **Dev 3 — Shared Contracts & Sync Engineer** | `packages/shared-types`, `packages/validation`, `packages/api-client`, offline sync engine |
| **Dev 4 — Field Mobile Engineer** | `apps/field-intelligence/` (React Native, TypeScript, SQLite, camera/GPS) |
| **Dev 5 — Resilient Comms Engineer** | `apps/communication/` (Native Android Kotlin, Wi-Fi Direct, SMS, store-and-forward) |
| **Dev 6 — Geospatial, Satellite & AI Engineer** | `backend/services/` (`geospatial`, `satellite`, `assessment`, `ai` in Python/FastAPI) |

---

## 2. Git Branching & Pull Request Conventions

- `main`: Always deployable, protected branch. Direct commits prohibited during feature development.
- Feature branches: `feat/P<nn>-<module>-<short-desc>` (e.g., `feat/P02-supabase-core-schema`).
- Bugfix branches: `fix/<module>-<short-desc>`.
- Every PR modifying `backend/supabase/migrations/` must update `docs/DATABASE.md` and include RLS verification tests.
- Every PR modifying shared contracts must pass `pnpm typecheck` and `pnpm test` across the monorepo.

---

## 3. Naming & Language Conventions

- **TypeScript (`apps/command-centre`, `apps/field-intelligence`, `packages/*`):**
  - `strict: true`, `noUncheckedIndexedAccess: true`.
  - Files: `kebab-case.ts` / `PascalCase.tsx` for React components.
  - Packages: `@trinetra/<package-name>`.
- **SQL / PostgreSQL (`backend/supabase/`):**
  - `snake_case` for all tables, columns, indexes, and functions.
  - Ordered migrations: `YYYYMMDDHHMMSS_<description>.sql`.
- **Python (`backend/services/*`):**
  - Target **Python 3.12** via `uv` (`backend/services/.python-version`).
  - `snake_case` modules/functions, `PascalCase` Pydantic models, type hints required on all public functions.
  - Formatting/linting: `ruff` (line length 100).
- **Kotlin (`apps/communication/`):**
  - Standard Kotlin style (`ktlint`), package namespace `in.gov.ap.trinetra.communication`.

---

## 4. Error Handling & Structured Logging

- **API Responses:** Always use the standard `{ ok, data | error, meta: { request_id, timestamp } }` envelope.
- **Error Codes:** Use canonical `ERROR_CODES` from `@trinetra/configuration`.
- **Structured Logging:** Log JSON with `timestamp`, `level`, `service`, `request_id`, and `event`. Never log credentials, JWTs, `SUPABASE_SERVICE_ROLE_KEY`, or raw PII/private incident media URLs.

---

## 5. Testing Conventions

- **TypeScript packages:** Node built-in test runner (`node --test`) or Vitest (when introduced in P03) via `pnpm test`.
- **Database / RLS:** pgTAP or SQL/Edge test suite in `backend/supabase/tests/`.
- **Python services:** `pytest` + `httpx` TestClient per service.
- **Android:** Jest/React Native Testing Library (`field-intelligence`), JUnit/Instrumented tests (`communication`).
