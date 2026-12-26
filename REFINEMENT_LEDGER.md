# RupeeWise — Ruthless Adversarial Refinement Ledger (Round 3)

- **App Name:** RupeeWise
- **Vision & Target User:** Personal finance, tax planning (Old vs New FY 2026-27), portfolio tracking, and AI money coaching for Indian earners and beginners.
- **Tech Stack & Platforms:** React 19 + Vite + TypeScript (strict) + Tailwind v4 + Workbox PWA; Vercel Serverless ESM bundle (`api/index.js` via `esbuild`); Neon Postgres + Drizzle/SQL migrations (`db/migrations/0001..0004`); Groq/Gemini AI routes with deterministic fallbacks.
- **Mandatory Verification Commands:** `npm run check` (`lint` + `tsc --noEmit` + `vitest run` + `vite build` + `build:api`), `npm audit --omit=dev`, Hallmark `sloplint.mjs`, `impeccable detect --json`.
- **Active Conditional Pillars:** Pillar 18 (`AI / ML Quality & Guardrails`). Pillar 17 (`Payments/Credits`) excluded (no billing).
- **Protected Files (Untouched):** `db/migrations/0001_init.sql`, `0002_v2_features.sql`, `0003_rls.sql`, `0004_sample_flags.sql`.
- **Non-Negotiable Boundaries:** MIT/Apache-2.0/BSD deps only, zero breaking API changes, zero paid keys required for local dev, zero `TODO`/`FIXME`/stubs/empty `catch {}`, zero `any`/`@ts-ignore`/`eslint-disable` added in touched code.
- **Stop Conditions:** Total >= **1,530 / 1,700 (90%)** AND zero pillars `< 82/100` AND zero P0/P1 defects AND all builds/linters/tests pass — OR after **5 Waves**.
- **Session Stop Reason:** Completed **5 Waves** (`1,040 -> 1,303 / 1,700`, `76.6%`, `+263`). Stop threshold not met due to live-environment blockers (`DATABASE_URL` absent, no live Postgres migration/RLS CI run, no Playwright browser E2E, no live Groq/Gemini eval keys, no APM sink).

---

## Wave History

| Wave | Theme | Prev | Now | Delta | Verification Status |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Phase 0 | Ground-Truth Baseline (17 pillars) | — | 1,040 / 1,700 | — | Baseline audited (note: exact pillar sum `1,040`, replacing earlier rounded `1,030`) |
| Waves 1–5 | Security, Privacy, AI Guardrails, Observability, Offline/Draft UX, CSS Tokenization, Strict Typing & Adversarial Red-Team QA | 1,040 / 1,700 | 1,303 / 1,700 | +263 | `npm run check` exit `0` (`35/35` files, `316/316` tests), `0` prod audit vulns, `sloplint` `0 FAIL`, `impeccable` `[]` |

---

## Pillar Scorecard (Phase 0 -> Post Wave 5)

| # | Pillar | Prev | Now | Delta | Executed Proof (Files + Commands) | Brutal Remaining Flaws (>=2 if <92) |
| :-: | :--- | :-: | :-: | :-: | :--- | :--- |
| 1 | Core Functionality & Completeness | 68 | 78 | +10 | `api/_lib/rowMappers.ts` (`blobKey`), `components/AICoach.tsx` (private ITR file viewer via `aiClient.fetchPrivateDocument`), `api/_routes/chat.ts` (safe delete); `35/35` test files pass | No live Postgres/browser E2E run (`DATABASE_URL` absent); multi-step `ExpenseBook`/`GoalPlanner`/`TaxSimplifier` flows lack Playwright coverage |
| 2 | First-60-Seconds Onboarding & Activation | 70 | 74 | +4 | Sample-data seed/clear & onboarding draft recovery intact; `npm run check` exit `0` *(capped <=75: no fresh Red-Team onboarding run)* | No automated first-run activation test on empty DB; `Onboarding.tsx` 429 recovery on `profile-write` (30/hr) untested in UI |
| 3 | Visual Craft, Microcopy & UI Ergonomics | 66 | 78 | +12 | `index.css` `sloplint`: `54 FAIL, 6 REFLEX, 3 WARN -> 0 FAIL, 2 REFLEX, 3 WARN`; `impeccable detect --json` across 8 views = `[]`; `services/markdownRenderer.tsx` nested list & tracked-caps fixes | `2 REFLEX 2b` (`.gradient-text`, `.gradient-text-hero`) and `3 WARN` (`.glass-panel`, hover lift, `.bottom-dock`) remain; no live multi-viewport screenshot diff run |
| 4 | Differentiation, Delight & Retention Loops | 72 | 75 | +3 | Per-user `AICoach` draft autosave (`rupeewise_draft_coach_composer_${user.id}`), rules fallback on `ai/categorize` avoids wasting AI quota *(capped <=75)* | No offline mutation outbox replay on flaky mobile; no interactive what-if tax delta card inline in AI Coach |
| 5 | Architecture & Code Maintainability | 60 | 74 | +14 | New `api/_lib/logger.ts` & `api/_lib/aiGuardrails.ts`; `0` `: any` / `as any` in `Dashboard.tsx`, `AICoach.tsx`, `profile.ts` (repo total `86 -> 76`); strict `tsc --noEmit` exit `0` *(capped <=75)* | `76` legacy `: any`/`as any` casts remain in untouched files (`rowMappers.ts`, `chat.ts`, etc.); `Dashboard.tsx` and `ExpenseBook.tsx` remain large components |
| 6 | API Design, Contracts & Extensibility | 58 | 78 | +20 | Unified error envelope `{ error, message, code, requestId, details? }` across `api/_lib/http.ts`, `api/_entry.ts`, `api/_routes/auth/proxy.ts`; `DELETE /api/chat` bulk guard (`tests/api/http.test.ts`, `observability.test.ts`, `wave1RedTeam.test.ts`) | No `Idempotency-Key` header on financial writes (`POST /api/transactions`, `POST /api/paper-trades`); no exported OpenAPI schema generated from Zod |
| 7 | Data Modeling, State Integrity & Migrations | 70 | 73 | +3 | `db/migrations/*.sql` untouched (`git status --short db/` empty); `mapItrDocumentRow` exposes owner-scoped `blobKey` *(capped <=75)* | No live Postgres execution of `0001..0004` or RLS tests in CI; no real-DB concurrency/race test suite |
| 8 | Reliability, Fault Tolerance & Chaos Survival | 64 | 78 | +14 | `services/apiClient.ts` timeouts, GET-only retries with bounded jitter (`computeBackoffDelayMs`), single 401 refresh, `OFFLINE` fast-fail (`tests/services/apiClient.test.ts`); `ai/categorize` rules fallback skips DB rate insert | `api/_lib/marketProviders.ts` `fetchText` defaults to `retries = 0`; `checkPublicRateLimit` is in-memory per instance |
| 9 | Offline, Local-First & Sync Resilience | 52 | 68 | +16 | `apiClient.ts` fails fast with `ApiError(0, 'OFFLINE')` (tested, 0 fetch calls); `AICoach.tsx` composer draft autosave; PWA precache `75 entries (1752.49 KiB)` | No IndexedDB write-outbox queue/conflict resolution for offline edits; `AICoach.tsx` draft autosave lacks automated storage-quota / account-switch test |
| 10 | Performance, Latency & Resource Efficiency | 72 | 76 | +4 | `vite build` in `4.11s`, entry `index-BRjTXGwE.js` `49.74 kB` (`16.08 kB` gzip), `api/index.js` `329.7kb` (`22ms`); `health.ts` tracks `dbLatencyMs`; rules fallback avoids unnecessary DB writes | Large vendor chunks (`vendor-react` `236.31 kB`, `vendor-auth` `189.62 kB`, `vendor-motion` `131.14 kB`) and `ExpenseBook` (`53.41 kB`); no Lighthouse CI / Web Vitals trace |
| 11 | Security, Auth & Abuse Resistance | 50 | 79 | +29 | `https:`-only `avatarUrl` (`wave1RedTeam.test.ts`); write rate limits (`profile-write` 30/hr, `chat-write` 120/hr, `uploads-read` 60/hr, `transactions-write` 200/hr); `checkRateLimit` boundary tests; `markdownRenderer` XSS link blocking (`markdownRenderer.test.ts`); `npm audit --omit=dev` = `0` vulns | Remaining write routes (`accounts`, `loans`, `goals`, `budgets`, `tax/*`, `paper-trades`, `alerts`) lack uniform write rate limits; `11` dev-only npm advisories remain (upstream semver-major) |
| 12 | Privacy, Governance & User Trust | 54 | 78 | +24 | `redactPiiForAi` (PAN, Aadhaar, Indian phone, 13–19 digit card keeping last 4) tested across 5 AI routes (`aiGuardrails.test.ts`); `sanitizeLogString` secret redaction (`observability.test.ts`); `health.ts` 503 hides DB URLs | `ai/course` and `ai/quiz` not yet wired through `aiGuardrails.ts`; `localStorage` drafts are unencrypted on shared devices and email/address PII regexes absent |
| 13 | Observability, Diagnostics & Debuggability | 38 | 80 | +42 | `api/_lib/logger.ts` structured single-line JSON + `resolveRequestId` validation; `X-Request-Id` on `withHandler`, `_entry.ts` 404, `auth/proxy.ts`, `health.ts`; `health.ts` `dbLatencyMs` + `checks` (200/503 tested); `ApiError.requestId` on client; replaced raw `console.warn` in `blobs.ts`, `cache.ts`, `account/index.ts` | No external APM/error sink (Sentry/OTel) or `ErrorBoundary` telemetry hook; no structured access/latency summary log for 2xx/4xx responses |
| 14 | Accessibility & Device Compatibility | 62 | 76 | +14 | `markdownRenderer.tsx` `tabIndex={0}`, `role="region"`, `aria-label` on `<pre>` and table wrappers (`markdownRenderer.test.ts`); `index.css` `.reveal-section` visible by default + 4px scale spacing; `impeccable detect --json` = `[]` | No axe-core WCAG contrast audit or keyboard focus-trap E2E across `Sheet`/`ConfirmSheet`/`ExpenseBook`; mobile `min-height: 36px` below 44px touch target guideline |
| 15 | Adversarial QA & Automated Test Rigor | 60 | 80 | +20 | `31 files / 285 tests -> 35 files / 316 tests` passing in `1.77s` (added `aiGuardrails.test.ts`, `observability.test.ts`, `wave1RedTeam.test.ts`, `markdownRenderer.test.ts`, expanded `apiClient.test.ts`, strengthened `ai.test.ts` & `http.test.ts`) | Zero Playwright/browser E2E tests; zero live-Postgres integration tests for migrations `0001..0004`, RLS, or concurrent rate-limit races |
| 16 | Build, Packaging, DX & Production Readiness | 72 | 78 | +6 | `npm run check` exits `0`; tracked `api/index.js` rebuilt (`329.7kb`); `0` prod audit vulns; `.env.example` & `.github/workflows/ci.yml` present | `.github/workflows/ci.yml` not yet executed on GitHub Actions for these uncommitted edits and lacks a Postgres service job; no `Dockerfile` / `docker-compose.yml` |
| 18 | AI / ML Quality & Guardrails | 52 | 80 | +28 | `<untrusted_data>` XML fencing (escaped breakout tags, sanitized labels, truncation, `UNTRUSTED_DATA_SYSTEM_RULE`) + PII redaction verified via outbound `fetch` assertions on `ai/chat`, `ai/parse-document`, `ai/screener`, `ai/brief`, `ai/categorize`; rules fallback skips AI quota | `ai/course` and `ai/quiz` still lack `fenceUntrustedData` / `redactPiiForAi`; no live LLM eval harness measuring extraction accuracy, hallucination, or latency |

**Total:** `1,040 / 1,700 (61.2%) -> 1,303 / 1,700 (76.6%)` (**+263**).  
**Active Penalties:** None (0 regressions, 0 lint/type cheats introduced, 0 failing tests).

---

## Red-Team Attacks Run & Results

1. **Prompt-injection breakout (`</untrusted_data>`) & PII leak** across `ai/chat`, `ai/parse-document`, `ai/screener`, `ai/categorize`, `ai/brief` -> verified escaped `&lt;/untrusted_data>`, `UNTRUSTED_DATA_SYSTEM_RULE`, `[REDACTED_PAN]`, `[REDACTED_AADHAAR]`, `[REDACTED_PHONE]`, `[REDACTED_CARD_XXXX]` in outbound `fetch` payloads (`tests/api/aiGuardrails.test.ts`). Also confirmed `fetchNews` RSS sanitizer strips HTML/XML tags upstream (defense in depth), and added a DB `price_alerts.notes` breakout payload to prove `brief` escapes non-RSS untrusted inputs too.
2. **Unsafe `avatarUrl` injection** (`javascript:`, `data:`, `http:`) on `PUT /api/profile` -> rejected `400 VALIDATION_ERROR` with `0` DB writes and `profile-write` rate limit enforced (`tests/api/wave1RedTeam.test.ts`).
3. **Unconfirmed destructive bulk `DELETE /api/chat`** -> blocked `400 VALIDATION_ERROR` with `0` DB deletes; allowed only with `confirmAll: true`, `?all=1`, or valid UUID `?sessionId=` (`tests/api/wave1RedTeam.test.ts`).
4. **Rate-limit boundary checks** (`limit=0`, `countOnly`, at-limit `resetAt`) -> `limit=0` performs `0` DB queries, `countOnly` performs `0` inserts, at-limit returns exact `oldest + windowSeconds` (`tests/api/wave1RedTeam.test.ts`).
5. **Log/Header injection & secret leakage** (`\r\nX-Evil: 1`, oversized `x-request-id`, `Bearer`, `gsk_`, `AIza`, `sk-`, `postgres(ql)://`, DB failure on `/api/health`) -> rejected/replaced with UUIDv4, redacted in single-line JSON, hidden on 503 (`tests/api/observability.test.ts`).
6. **Markdown XSS & nested list corruption** (`javascript:`, `vbscript:`, `data:` links, nested ordered lists, unclosed code fences, table focusability) -> no `<a>` emitted on bad schemes, `rel="noopener noreferrer nofollow"` on `https:`, nested ordered lists emit `1.`/`2.`, code/table regions carry `tabindex="0" role="region" aria-label` (`tests/services/markdownRenderer.test.ts`).
7. **Offline hang & retry-storm checks** (`navigator.onLine === false`, `computeBackoffDelayMs` jitter bounds, `ApiError.requestId` header extraction) -> `0` fetch calls when offline, jitter bounded `0.5x..1.0x`, `requestId` attached (`tests/services/apiClient.test.ts`).
8. **AI quota waste on rules-only fallback** (`ai/categorize` when unconfigured) -> updated `tests/api/ai.test.ts` to assert `H.rateCalls` length `0` on pure rules fallback while still asserting `ai-categorize` 60/hr on AI-configured calls.

---

## Verification Transcript (Exact Commands)

- `npm run check` -> **exit 0**
  - `node scripts/lint-static.mjs`: `static lint ok (135 source files, 46 UI files checked)`
  - `tsc --noEmit`: `0` errors
  - `vitest run`: `Test Files  35 passed (35)`, `Tests  316 passed (316)`, `Duration  1.77s`
  - `vite build`: `built in 4.11s`, `PWA v2.0.0`, `precache 75 entries (1752.49 KiB)`, `dist/assets/index-BRjTXGwE.js 49.74 kB | gzip: 16.08 kB`
  - `npm run build:api`: `api/index.js  329.7kb` (`22ms`)
- `npm audit --omit=dev` -> `found 0 vulnerabilities`
- `node /home/harshal/.gemini/config/skills/hallmark/scripts/sloplint.mjs components/LandingPage.tsx components/ui/PageHeader.tsx components/Dashboard.tsx index.css --scope app` -> `sloplint: 0 FAIL, 2 REFLEX, 3 WARN across 4 file(s).`
- `/home/harshal/.gemini/antigravity-cli/skills/impeccable/scripts/impeccable detect --json components/LandingPage.tsx components/Dashboard.tsx components/ui/PageHeader.tsx components/ExpenseBook.tsx components/Layout.tsx components/FinancialTree.tsx components/Academy.tsx components/AICoach.tsx` -> `[]`
- `grep -rn ": any\b\|as any\b" components api lib services context --exclude-dir=node_modules --exclude="index.js" | wc -l` -> `76` (`0` in `Dashboard.tsx`, `AICoach.tsx`, `profile.ts`, `logger.ts`, `aiGuardrails.ts`, `http.ts`, `health.ts`, `apiClient.ts`, `markdownRenderer.tsx`)
- `git status --short db/` -> empty (migrations untouched)

---

## Defect Backlog

- **P0:** `0`
- **P1:** `0` (verified in unit/static/build scope; live DB/auth/browser E2E remain unverified until `DATABASE_URL` and test env are supplied)
- **P2:** `10`
  1. Wire `ai/course` and `ai/quiz` through `fenceUntrustedData` and `redactPiiForAi`.
  2. Apply sliding-window write rate limits uniformly to `accounts`, `loans`, `goals`, `budgets`, `tax/*`, `paper-trades`, `alerts`.
  3. Add `Idempotency-Key` support to financial mutation endpoints (`POST /api/transactions`, `POST /api/paper-trades`).
  4. Migrate remaining `76` legacy `: any`/`as any` casts and split large UI files (`Dashboard.tsx`, `ExpenseBook.tsx`).
  5. Add IndexedDB offline write-outbox + unit tests for `AICoach.tsx` draft storage quota / cross-user switch.
  6. Add Playwright E2E + axe-core WCAG audit + mobile 44px touch-target pass + Lighthouse CI.
  7. Add Postgres service job in `.github/workflows/ci.yml` to run migrations `0001..0004`, RLS checks, and concurrent rate-limit tests.
  8. Add external APM / `ErrorBoundary` telemetry hook and 2xx/4xx access latency log summary.
  9. Add `Dockerfile` / `docker-compose.yml` for one-command local Postgres dev stack.
  10. Remove `index.css` `2 REFLEX 2b` (`.gradient-text`, `.gradient-text-hero`) and `3 WARN` tokens, and address `11` dev-only npm advisories when upstream semver-major upgrades land.
