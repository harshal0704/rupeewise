# RupeeWise `v2.5+` Deployment & Release Guide

This is the single authoritative deployment guide for RupeeWise (`app.rupeewise.mobile`). Legacy v1 Render/Netlify deployment files have been retired.

## Architecture Overview

- **Frontend / PWA:** Static React 19 + Vite 6 + Tailwind v4 SPA with Workbox service worker, deployed on Vercel.
- **API:** Single ESM serverless entrypoint (`api/_entry.ts` compiled to `api/index.js`, budgeted `<= 380 kB`).
- **Database & Auth:** Neon Postgres 16 (RLS via `auth.uid()`) + Neon Auth (same-origin `/api/auth/*` proxy, EdDSA Ed25519 JWKS).
- **Private Uploads:** Vercel Blob (`private` access store for `itr`, `invoice`, and `statement` objects verified via `/api/uploads/read`).
- **Native Shells:** Capacitor 9.2 Android (`android/`) and iOS (`ios/`) projects sharing `dist/`.

## Environment Variables

Configure all server secrets in **Vercel Project Settings -> Environment Variables** (never prefix secrets with `VITE_`).

### Required Server Variables
- `DATABASE_URL` — Neon pooled Postgres connection string
- `NEON_AUTH_URL` — Neon Auth base URL (`https://<auth-host>/<db>/auth`)
- `CRON_SECRET` — Random high-entropy secret protecting `/api/cron/*`

### Optional Server Variables
- `NEON_AUTH_ISSUER` — Exact JWT issuer override if different from `NEON_AUTH_URL`
- `NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_BRANCH_ID` — Account deletion integration
- `AI_PROVIDER` — `groq` or `gemini`
- `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_VISION_MODEL`
- `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_VISION_MODEL`
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob private document uploads
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` — Optional shared rate-limit tier (defaults to Neon `public.rate_limit_buckets` with in-memory fail-open)
- `RATE_LIMIT_SALT` — Salt used when SHA-256 hashing public client IPs before DB storage
- `SENTRY_DSN` or `OTLP_ENDPOINT` — Optional PII-scrubbed telemetry sink (structured JSON stdout when unset)
- `ALLOWED_ORIGINS` — Extra comma-separated CORS origins beyond Capacitor defaults

## Database Migrations (Zero-Downtime Expand/Contract)

1. Test on a Neon branch first:
   ```bash
   DATABASE_URL="postgres://..." npm run db:migrate
   DATABASE_URL="postgres://..." npm run db:migrate # confirms idempotency
   ```
2. Apply migrations (`0001`–`0007`) to production Neon **before** promoting a new Vercel production build.
3. Verify RLS isolation across all user tables with `tests/dbRls.integration.test.ts` (CI `db-rls` job runs this automatically against Postgres 16).

## Vercel Deployment Checklist

1. Run local gates:
   ```bash
   npm run check
   node scripts/check-budgets.mjs
   git diff --exit-code api/index.js
   npm audit --omit=dev
   ```
2. Deploy preview -> verify `/api/health`, `/api/bootstrap` (`Server-Timing` header), `/api/market/indices`, `/api/ai/chat`, CSP/HSTS headers, and `/.well-known/*` serving `Content-Type: application/json`.
3. Promote production alias and monitor telemetry/error logs.

## Capacitor 9.2 Native Store Release

1. Populate production signing identifiers:
   - `public/.well-known/assetlinks.json` — Play App Signing SHA-256 fingerprint(s) for `app.rupeewise.mobile`.
   - `public/.well-known/apple-app-site-association` — 10-character Apple Developer Team ID (`<TEAM_ID>.app.rupeewise.mobile`).
2. Run the release gate:
   ```bash
   npm run check:release
   ```
3. Build and sync native projects:
   ```bash
   npm run build
   npx cap sync android
   npx cap sync ios
   ```
4. Verify App Links / Universal Links, Biometric App Lock on resume, Share-Sheet capture, and Offline Outbox sync on physical devices before staged rollout (10% -> 50% -> 100%).

## Local Development Parity (Docker)

```bash
docker compose up --build
```
Starts `postgres:16-alpine` (with local dev `neon_auth."user"` shim), runs `npm run db:migrate`, serves `/api/*` via `scripts/dev-api-server.mjs` on `:3001`, and Vite on `:3000`.
