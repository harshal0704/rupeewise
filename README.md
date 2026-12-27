<div align="center">
  <img src="./public/logo.png" alt="RupeeWise Logo" width="120" />
  <h1>RupeeWise v2</h1>
  <p><strong>AI Financial Intelligence, Wealth Cockpit, Tax Planner &amp; Trading Simulator for India</strong></p>
  <p>Installable PWA + Capacitor 9 Android/iOS shell from one React 19 + Vite + Tailwind v4 codebase.</p>
</div>

---

## Overview

RupeeWise v2 is a mobile-first Indian personal-finance app backed by **Neon Postgres**, **Neon Auth (managed Better Auth)** and **Vercel Serverless Functions (`/api/*`)**.

All provider secrets (AI, market data, uploads, Neon admin) live only in server environment variables. Browser bundles contain no API keys and no public CORS proxies. Deterministic financial maths lives in tested `lib/` modules; AI explains, summarizes, and parses — never gives investment advice and never invents prices or numeric truth.

> **Honest positioning:** RupeeWise is an AI financial intelligence, wealth-tracking, tax-planning and trading-simulation tool for India. It is **not** a bank, broker or SEBI-registered investment adviser, does not execute real trades and does not hold your money. Market prices may be delayed or cached and always show a freshness badge / as-of timestamp. Tax results are educational estimates — consult a Chartered Accountant before filing.

---

## Feature Tour

### Home (`/`)
- Hero net worth (cash + invested − liabilities), **Safe-to-Spend** ring, **Emergency Runway** gauge, **5-Pillar Financial Health Score (0–100)**.
- AI Morning Brief (server gateway; rule-based fallback when AI keys are absent) with movers, upcoming SIPs/EMIs and Indian headlines.
- True MTD vs prior-month cashflow with working **6M/1Y** switch and year-safe month keys.
- FY **2026-27** Tax Pulse (real deterministic engine), top goals, recent transactions, quick actions.
- Dismissible **Sample Data** banner with one-click clear.

### Money Hub (`/expenses`)
- Transactions: date-descending list, search, type/category filters, edit/delete, validation (`amount > 0`), toast + confirm sheets.
- **Quick-Add** from natural language or pasted Indian bank SMS (`uber 280`, `Rs.450 debited to SWIGGY via UPI`); OTP and balance-only alerts are rejected.
- **Budgets** with MTD progress, burn rate and projected overspend.
- **Recurring & Leaks**: SIP/EMI/bill/subscription calendar plus detected subscriptions and price-hike leaks.
- **Split/Shared** expense tracking ("owed to me" / "I owe").
- **Statement Import**: HDFC/ICICI/SBI/Axis/Kotak CSV presets with preview and `external_hash` dedup, plus an **AI statement parser** for messy text.

### Goals & Planning (`/goals`)
- Pots-style goals with icon/category pickers, safe-division progress, monthly-needed hints and contribution logging.
- **Loans & EMI**: prepayment simulator (extra monthly + extra EMIs/year) and **Avalanche vs Snowball** comparator.
- **FIRE Planner**: inflation-adjusted FIRE number, lean/fat targets, years to freedom.
- **CTC → In-Hand** calculator reusing the tax engine.
- **Wealth Tree**: valid pixel `viewBox` Bezier milestone path unlocked by real activity, plus habit streaks and money challenges.

### Invest Hub (`/stocks`)
- Live/cached NSE/BSE indices, quotes, history, corporate actions and search via server-side Yahoo Finance.
- Official **AMFI mutual fund NAVs** via `api.mfapi.in` with fund explorer and NAV sparkline.
- **Direct vs Regular fee-drag** and **Step-Up SIP** calculators.
- Compare two securities, natural-language AI screener with clearly badged AI summaries and live-priced results.
- **IST Market Status** pill and NSE/BSE holiday calendar.
- Portfolio: live/AMFI valuations, signed P&L, XIRR (from acquisition dates), concentration & sector-drift warnings, rebalancing hints, **Zerodha/Groww tradebook CSV import**.
- Watchlist: live quotes, sparklines, one-tap price alerts and simulator deep links.
- Stock details: quote, history chart, dividends/splits timeline and AI research note.
- Quant tools: seeded 1,000+ path Monte Carlo with real annualized Sharpe/drawdown and inflation-adjusted wealth, exact multi-leg **Options payoff lab** (payoff, breakeven, max profit/loss, charges, Greeks approximation), **Paper Trading Journal** with long+short P&L, weighted expectancy and strategy-tag win rates, and **Price Alerts** wired to server-side evaluation.

### Tax Advisor (`/tax`)
- FY **2024-25**, **2025-26**, **2026-27**, default **2026-27**.
- New Regime slabs (0-4-8-12-16-20-24L), ₹75,000 salaried standard deduction, ₹60,000 87A rebate with marginal relief.
- Equity STCG (20%) / LTCG (12.5% above ₹1.25L) excluded from 87A; surcharge on equity capital gains capped at 15%; 4% cess applied last.
- Dynamic advance tax schedule, deterministic monthly TDS projection, CSV export, printable CA-ready summary.
- **₹1.25L LTCG room & Tax-Loss Harvesting scanner**, interactive **HRA calculator**, Old vs New **breakeven solver** and **ITR-1/2/3/4 selector**.

### Coach, Academy, Settings
- **AI Coach**: threaded chats persisted with `session_id`; starting a new chat never deletes history; deleting a thread requires confirmation; context-aware prompts; session-only optional BYOK key.
- **Academy**: India-first curated tracks (SIPs, Term vs Endowment, CIBIL 750+, Tax FY 26-27, F&O Risk Reality) with persisted progress and a daily 3-question quiz.
- **Settings**: profile editing, DB-synced preferences, 5 themes (`obsidian`, `midnight`, `aurora`, `porcelain`, `alabaster`), working dark/light/system display mode, Privacy/Discrete mode, haptics and animation toggles, manual accounts, sample data controls, full JSON export, selective local cache reset, and typed-`DELETE` account deletion.

### Auth
- Open signup (no invite code): **Email + Password** (verification + reset), **Google OAuth** (system browser + App/Universal Links on native), and **Email OTP** passwordless sign-in with 60s resend cooldown.
- Strict route guards: authenticated user with missing/incomplete onboarding is always redirected to `/onboarding`; protected routes never render uninitialized screens.

### Design & Platforms
- Obsidian dark-gold default + Midnight/Aurora/Porcelain/Alabaster themes using semantic CSS tokens.
- Jupiter-style 5-slot mobile bottom nav (`Home`, `Markets`, `Goals`, `Coach`, `Menu`), mobile notification sheet, working `⌘K`/`Ctrl+K` command palette with live market search, Privacy Mode eye toggle, global toast/confirm sheets, and React ErrorBoundary recovery.
- Tabular en-IN INR formatting (`₹12,75,000`, `+₹42,180`, `₹1.42 Cr`) with `$` for US symbols.
- **PWA**: Workbox precache of hashed assets + icons, `NetworkFirst` for `/api/market|mf|news`, `NetworkOnly` for auth/account/AI, update prompt and offline banner.
- **Capacitor 9.2** Android & iOS projects (`android/`, `ios/`), status bar sync, splash screen, haptics, Android back button handling, and `@capacitor/browser` + `@capacitor/app` OAuth deep-link bridge.

---

## Architecture

```
React 19 + Vite 6 + Tailwind v4 (single codebase)
  ├─ Web / Installable PWA (Workbox)
  └─ Capacitor 9.2 (Android & iOS)

Vercel
  ├─ Static SPA assets + /.well-known/*
  └─ /api/* serverless functions (Zod + jose JWKS verification)

Neon Cloud
  ├─ Neon Auth (managed Better Auth, neon_auth schema, JWKS)
  └─ Neon Postgres (public schema, RLS via auth.uid())

Server-only providers
  ├─ Yahoo Finance (NSE/BSE quotes, history, actions, search)
  ├─ api.mfapi.in (official AMFI NAVs)
  ├─ Indian finance RSS (fast-xml-parser, URL allowlist)
  ├─ Groq / Gemini AI gateway
  ├─ Vercel Blob or Cloudinary signed uploads
  └─ Resend SMTP (via Neon Auth console)
```

### Repository layout

```
api/                  Vercel Serverless Functions + _lib helpers
db/migrations/        0001_init.sql, 0002_v2_features.sql, 0003_rls.sql, 0004_sample_flags.sql
db/migrate.ts         Idempotent migration runner
lib/                  Pure shared logic (taxEngine, wealthTools, portfolioMath,
                      optionsMath, simulationMath, expenseParser, format, holidays,
                      mappers, validators, routeGuards, native bridge)
components/           Mobile-first dual-theme screens + components/ui primitives
context/              Auth, Theme, Notification, Dialog providers
services/             authClient (Neon Auth), apiClient, api, aiClient, markdownRenderer
tests/                Vitest unit + API handler tests
public/.well-known/   assetlinks.json + apple-app-site-association (placeholders)
android/ & ios/       Capacitor 9.2 native projects
capacitor.config.ts   appId: app.rupeewise.mobile
vercel.json           SPA rewrites, security headers, cron schedules
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite 6, TypeScript 5.8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router 7 (`BrowserRouter`), lucide-react |
| Auth | Neon Auth (`@neon/neon-js@0.10.3` + `BetterAuthReactAdapter()`), `jose` JWKS EdDSA verification |
| Backend | Vercel Serverless Functions, `@neondatabase/serverless`, `zod`, `fast-xml-parser`, `@vercel/blob` |
| Database | Neon Postgres with RLS (`auth.uid()`), ordered SQL migrations |
| PWA / Native | `vite-plugin-pwa@2` (Workbox), Capacitor 9.2 (`core`, `cli`, `android`, `ios`, `app`, `browser`, `status-bar`, `splash-screen`, `haptics`, `preferences`) |
| Testing | Vitest 5 (362 passing tests across 44 suites + 1 opt-in live-DB RLS suite covering tax, wealth tools, options Greeks, portfolio quant, FIFO tax lots, cashflow forecast, anomaly engine, math, parsers, mappers, guards, API security, AI guardrails, batched market cache, parse-document v2, idempotency, rate limits, private blob read, bootstrap CTE, paper trades, offline outbox, client retries/timeouts, cron integrity, native bridge, audit regressions, and Phase 3 features) |

---

## Getting Started

### 1. Install

```bash
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local` for local Vite/Vercel development:

**Server-only (Vercel Functions — never prefix with `VITE_`)**
```bash
DATABASE_URL=postgresql://...                  # Neon pooled connection string
NEON_AUTH_URL=https://<auth-host>/<db>/auth    # Neon Auth base URL (JWKS + issuer)
NEON_AUTH_ISSUER=                             # optional override of the exact JWT issuer
NEON_API_KEY=                                 # Neon API key for account deletion
NEON_PROJECT_ID=                              # Neon project id
NEON_BRANCH_ID=                               # Neon branch id
CRON_SECRET=                                  # protects /api/cron/* (constant-time check)
ALLOWED_ORIGINS=                              # optional extra comma-separated CORS/proxy origins
AI_PROVIDER=groq                              # optional: groq | gemini
GROQ_API_KEY=                                 # optional — AI gateway
GROQ_MODEL=                                   # optional model override
GROQ_VISION_MODEL=                            # optional vision model override
GEMINI_API_KEY=                               # optional — AI gateway
GEMINI_MODEL=                                 # optional model override
GEMINI_VISION_MODEL=                          # optional vision model override
BLOB_READ_WRITE_TOKEN=                        # Vercel Blob uploads (private for itr/invoice/statement; read via /api/uploads/read)
CLOUDINARY_CLOUD_NAME=                        # optional alternative uploads
CLOUDINARY_API_KEY=                           # optional
CLOUDINARY_API_SECRET=                        # optional
```

**Public build-time values (browser)**
```bash
VITE_NEON_AUTH_URL=https://<auth-host>/<db>/auth
VITE_NEON_DATA_API_URL=https://<data-api-host>/<db>/rest/v1   # optional, derived if omitted
VITE_API_BASE_URL=                                             # leave empty on web; set to deployed HTTPS origin for Capacitor
VITE_USE_DIRECT_NEON_AUTH=false                                # optional: bypass /api/auth/* proxy
```

### 3. Database migrations

```bash
npm run db:migrate
```

The runner applies `db/migrations/*.sql` in order and records applied files in `schema_migrations`. It is idempotent.

### 4. Local development

```bash
npm run dev          # Vite dev server on http://localhost:3000 (proxies /api to :3001)
npm run lint         # static checks (no transition-all, overflow-x-hidden, empty catches, or secret leaks)
npm run typecheck    # tsc --noEmit (strict: true)
npm run test         # Vitest suite
npm run build        # production build + Workbox service worker + api/index.js bundle
npm run check        # lint + typecheck + test + build
```

For serverless functions locally:

```bash
vercel dev           # serves SPA + /api/* together (configure env vars in Vercel or .env)
```

### 5. External console setup checklist

1. **Rotate any previously exposed provider key** (e.g. old Finnhub key) in its dashboard.
2. **Neon project** with `main` + `dev` branches. Enable **Neon Auth (Better Auth)** in Console:
   - Enable Email + Password (verification + reset), Email OTP, and Google OAuth.
   - Add Google OAuth Client ID/Secret and authorized redirect URI.
   - Add trusted domains (`http://localhost:3000`, production domain, preview pattern).
   - Configure **Resend SMTP** for verification/OTP/reset deliverability.
   - Create a Neon API key (`NEON_API_KEY`) and note `NEON_PROJECT_ID` / `NEON_BRANCH_ID` for `DELETE /api/account`.
3. **Vercel project**: add env vars above, deploy, and verify crons in `vercel.json` (`/api/cron/check-alerts` weekdays at `11:00 UTC` / `16:30 IST`, `/api/cron/snapshot-portfolio` weekdays at `10:30 UTC` / `16:00 IST`).
4. **Mobile signing** (when shipping to stores):
   - Replace `REPLACE_WITH_PLAY_APP_SIGNING_SHA256_FINGERPRINT` in `public/.well-known/assetlinks.json`.
   - Replace `REPLACE_TEAM_ID` in `public/.well-known/apple-app-site-association` and `ios/App/App/App.entitlements`.
   - Update the App Links host in `android/app/src/main/AndroidManifest.xml` if your domain differs from your deployed production host (e.g. `rupeewise.harshal.pro` / `rupeewise.app`).
   - Set `VITE_API_BASE_URL` to your deployed HTTPS origin before `npx cap sync`.

---

## PWA & Capacitor Builds

### PWA
`npm run build` emits `dist/manifest.json`, `dist/sw.js`, `dist/workbox-*.js` and precaches hashed bundles, icons and fonts. `registerType: 'prompt'` shows a non-intrusive update toast.

### Capacitor (Android & iOS)

```bash
npm run build
npx cap sync
npx cap open android   # Android Studio (requires Android SDK/JDK)
npx cap open ios       # Xcode (requires macOS)
```

Native bridge (`lib/native.ts`):
- Syncs status bar style/background with light/dark mode.
- Hides splash screen once the shell is ready.
- Android hardware back closes open sheets/palettes first, then uses history, then exits.
- Google OAuth opens in the system browser via `@capacitor/browser`; returning via `https://<domain>/auth/callback` is handled by `appUrlOpen` / `getLaunchUrl` with an HTTPS host allowlist, preserving query parameters and hash.

---

## Opt-in Sample Data

Sample data is **never** auto-inserted silently. Enable it in Onboarding step 5 (or Settings → Sample data). It seeds a clearly badged Indian salaried profile (accounts, 90 days of UPI/card transactions, live-priced holdings, goals, budgets, recurring SIP/EMIs, FY 2026-27 tax draft) using `is_sample = true`. The Dashboard banner and Settings let you remove only sample rows in one click via `DELETE /api/sample-data`.

---

## Security & Compliance

- **Zero secrets in client bundles:** AI, market, upload and Neon admin credentials are server-only env vars. `vite.config.ts` injects no secret env values.
- **No CORS proxies:** all upstream market/MF/RSS fetches happen in `/api/*` with TTL caching, timeouts, last-known cache fallback and explicit freshness labels.
- **JWT verification:** `/api/*` verifies Neon Auth EdDSA JWTs against JWKS (`iss`, `exp`, UUID `sub`), then scopes every query by `userId` with Postgres RLS as defense in depth.
- **Input validation:** shared Zod schemas for every write; URL allowlist (`http:`/`https:`) for RSS and Markdown links.
- **No fake prices:** provider failure returns `{ price: null, status: 'unavailable' }` or a stale cached quote flagged `isStale: true` with `asOf` — never a fabricated number.
- **Privacy Mode:** instantly blurs all ₹ figures (`.amount-figure` / `[data-sensitive]`) for public viewing.
- **Account deletion:** requires typing `DELETE`, then removes DB rows (cascading), uploaded blobs and the Neon Auth user via the Neon Admin API.
- **Selective logout cleanup:** only `rupeewise_draft_*` keys are removed; the app never calls `localStorage.clear()`.
- **Compliance copy:** Privacy, Terms and Risk Disclosure state accurately that auth is handled by Neon Auth, data is processed on Vercel/Neon and third-party providers, and RupeeWise is **not** a SEBI-registered intermediary.

---

## Testing

```bash
npm run test
```

The Vitest suite covers:
- Indian tax engine (87A vs special-rate equity gains, marginal relief, surcharge cap, LTCG exemption, HRA, breakeven, ITR selector, TLH room).
- Wealth calculators (Safe-to-Spend, runway, health score, CTC, EMI, avalanche vs snowball, fee drag, step-up SIP, FIRE).
- Portfolio/options/simulation maths (XIRR, signed P&L, concentration, expectancy, payoff/breakevens, Sharpe/drawdown, seeded Monte Carlo).
- Expense parser (Quick-Add SMS/NL incl. OTP rejection, subscription detection, bank/broker CSV presets).
- API handlers (JWT auth, HTTP helpers, market cache/staleness, RSS sanitization, transactions dedup, account deletion, AI gateway fallback, crons, sample data).
- Route guards (null profile / incomplete onboarding redirects) and native deep-link allowlist.

---

## License

MIT
