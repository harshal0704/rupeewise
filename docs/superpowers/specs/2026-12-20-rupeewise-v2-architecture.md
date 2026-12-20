# RupeeWise v2 — Complete Architecture Overview & Design Spec

**Date:** 2026-12-20
**Status:** Draft for Review
**Scope:** End-to-end redesign of RupeeWise across Database, Authentication, Backend API, Realistic Indian Financial Data, Onboarding, Jupiter-Style Mobile-First UI, PWA, and Capacitor Native Shell (Android & iOS).

---

## 1. Locked Product & Technical Decisions

All six foundational decisions were confirmed before designing this architecture:

| # | Decision | Choice |
|---|----------|--------|
| 1 | App compatibility ("like Jupiter") | **One codebase**: installable PWA + **Capacitor** native shell for Android & iOS (Play Store / App Store ready), mobile-first UI |
| 2 | Backend & secrets | **Vercel Serverless Functions (`/api/*`)** + `@neondatabase/serverless` — zero API keys in the browser, cached NSE/BSE/MF/news data, privileged server actions |
| 3 | Authentication (Neon Auth) | **Email + Password** (with verification & reset), **Google Sign-In**, and **Email OTP / magic code** (passwordless). No Phone OTP yet. |
| 4 | Existing Supabase data | **Fresh start on Neon** — no user/data migration required |
| 5 | Visual direction | Keep RupeeWise's **dark premium identity** (`Obsidian` gold/emerald/dark default), rebuilt as a **Jupiter-style mobile-first design system** with working **light + dark** themes |
| 6 | Invite code (`'blackrock'`) | **Removed** — open signup |

---

## 2. System Architecture Overview

```mermaid
flowchart TB
  subgraph Clients["Single Codebase (React 19 + Vite 6 + Tailwind v4)"]
    Web["Web Browser / Desktop"]
    PWA["Installable PWA (Workbox SW)"]
    Cap["Capacitor Native Shell (Android & iOS)"]
  end

  subgraph Edge["Vercel Platform"]
    Static["Static SPA Assets (Code-Split Chunks + /.well-known/*)"]
    API["Serverless API (/api/*) — Zod + Jose JWT"]
    Cron["Vercel Crons (Alert Eval, EOD Snapshots, Catalog Sync)"]
  end

  subgraph Neon["Neon Cloud (Branchable Postgres)"]
    Auth["Neon Auth (Managed Better Auth, neon_auth schema, JWKS)"]
    DB["Neon Postgres (public schema, RLS via auth.uid())"]
  end

  subgraph External["External Providers (Server-Only Secrets)"]
    Yahoo["Yahoo Finance v8/v1 (NSE/BSE Equities & Indices)"]
    MFAPI["api.mfapi.in (Official AMFI Mutual Fund NAVs)"]
    RSS["Indian Finance RSS (Moneycontrol, LiveMint, ET, BS, CNBC)"]
    AI["Groq & Gemini AI Gateway (Chat, Coach, OCR/Parsing)"]
    Blob["Vercel Blob / Signed Uploads (Avatars, ITR, Invoices)"]
    SMTP["Resend SMTP (OTP, Verification, Password Reset)"]
    OptData["Optional: Finnhub / EODHD (Global / Fallback)"]
  end

  Web --> Static
  PWA --> Static
  Cap --> Static

  Web --> Auth
  PWA --> Auth
  Cap -->|"System Browser + App/Universal Links"| Auth

  Web --> API
  PWA --> API
  Cap --> API

  API -->|"Verify EdDSA JWT via JWKS"| Auth
  API --> DB
  Cron --> DB
  Auth --> SMTP
  API --> Yahoo
  API --> MFAPI
  API --> RSS
  API --> AI
  API --> Blob
  API --> OptData
```

### Core Architectural Principles

1. **Zero secrets in client bundles.** All AI (`GROQ_API_KEY`, `GEMINI_API_KEY`), market-data (`FINNHUB_API_KEY`, `EODHD_API_TOKEN`, `ALPHAVANTAGE_API_KEY`), upload, and Neon admin (`DATABASE_URL`, `NEON_API_KEY`) credentials live strictly in Vercel environment variables.
2. **Zero public CORS proxies.** Remove `corsproxy.io`, `allorigins.win`, and `codetabs.com` completely. All cross-origin market and RSS fetches execute in `/api/*` with caching and timeouts.
3. **Zero fake live data.** If an upstream quote provider fails, APIs return `{ price: null, status: 'unavailable', lastKnown?: { price, asOf } }` — never silent hardcoded numbers (`23151.09`, `74563.92`, `1000`). Sample/demo data exists **only** behind an explicit, user-togglable `"Sample Data"` mode clearly labeled in the UI.
4. **Deterministic math over LLM guesses.** Tax estimation, SIP/XIRR, options payoff/breakeven, Monte Carlo, Sharpe ratio, and trade expectancy live in pure, Vitest-tested TypeScript modules under `lib/`. AI explains, advises, categorizes, and parses documents; it never invents numeric truth.
5. **Single source of truth for schema & types.** One ordered migration sequence under `db/migrations/`, strict `snake_case ↔ camelCase` mappers in `lib/mappers.ts`, and `ON DELETE CASCADE` on every `user_id` foreign key.
6. **Mobile-first, dual-theme parity.** Every component uses semantic CSS variables (`bg-surface-*`, `text-text-*`, `border-surface-*`, `--primary`, `--positive`, `--negative`) with zero hardcoded `text-white` / `bg-zinc-*` / `border-zinc-*` overrides.

---

## 3. Current State vs RupeeWise v2 Comparison

| Area | Current State (Verified in Repo) | RupeeWise v2 Target | Why It's Better |
|------|----------------------------------|---------------------|-----------------|
| **Build & Compile** | `components/Portfolio.tsx:272,366-473` has broken JSX (missing fragment); `index-DMmH2LAI.js` is **1.76 MB** un-split; Tailwind loaded from `cdn.tailwindcss.com` (`index.html:41`) | Clean `tsc --noEmit` + build-time Tailwind CSS v4 (`@tailwindcss/vite`) + `React.lazy()` route splitting (target `<250 KB` gzip initial chunk) | Fast mobile cold start, works offline, no CDN flicker or runtime CSS compile |
| **Database & Schema** | Supabase; 5 fragmented SQL files; `tax_records` missing; `user_profiles` typo in `Settings.tsx:100`; `courses` missing `UNIQUE(user_id,title)` & `UPDATE` policy; `chat_messages` missing `DELETE` policy; unused tables | Unified **Neon Postgres** (`db/migrations/0001_init.sql` + `0002_v2_features.sql`); all FKs `uuid` with `ON DELETE CASCADE`; complete RLS (`auth.uid()`); new tables for cache, preferences, notifications, budgets, recurring items, accounts, catalog, AI rate limits | Branchable DB, zero schema drift, atomic deletes, cross-device synced settings |
| **Auth** | Supabase email/password only; hardcoded `'blackrock'` invite gate (`Login.tsx:28`); Google button dead (`Login.tsx:214`); no OTP/reset/verify UI; `ProtectedRoute` bypassed when `profile === null` (`App.tsx:64`) | **Neon Auth (Managed Better Auth)** via `@neon/neon-js@0.10.3`; Email+Password (verify + reset), Google OAuth (Web + App/Universal Links), Email OTP; open signup; strict onboarding gate; real server-side account deletion | Modern passwordless UX matching fintech apps; branch-isolated auth testing |
| **Security** | Hardcoded Finnhub key (`services/finnhub.ts:3`); `vite.config.ts:13-17` inlines AI keys; API tokens sent through `corsproxy.io`; plaintext keys in `localStorage`; `javascript:` XSS risk in `markdownRenderer.tsx:41` & RSS links; destructive `localStorage.clear()` (`Settings.tsx:392`); misleading "Military Grade / SOC2 / Zero Knowledge" copy | Server-only secrets in Vercel `/api/*`; `jose` JWKS JWT verification; URL scheme allowlist (`http:`/`https:`); `zod` input validation; per-user AI rate limits; selective logout cleanup; honest privacy/security copy | Eliminates key theft, XSS, proxy leaks, and compliance liability |
| **Market Data** | `msnFinance.ts` hardcoded fallbacks (`23151.09`, `74563.92`, `53757.85`, `1000`); `eodhdService.ts` uses `'demo'` token & strips `.NS` for Finnhub; `yahooFinance.ts` uses 3 public CORS proxies (`codetabs` unencoded bug); `marketstack.ts` empty (0B); `MarketHub.tsx` defaults to `'AAPL'` → `NSE:AAPL` | Server-side `/api/market/*` calling Yahoo Finance v8/v1 (verified live for `RELIANCE.NS`, `^NSEI`, search) with Postgres `market_cache` TTL (60s market hours IST, 15m off-hours), optional server-key EODHD/Finnhub fallback; clear `asOf` timestamps & NSE/BSE/US currency handling | Real INR prices, reliable mobile latency, zero fake numbers |
| **Mutual Funds** | None (type option only in `portfolio_holdings`) | Official AMFI daily NAVs via `/api/mf/*` backed by `api.mfapi.in` (verified live!) + cached search + SIP XIRR calculator | Essential for realistic Indian wealth tracking |
| **News** | Browser fetches RSS through `corsproxy.io` (`newsService.ts`) + Finnhub global news with hardcoded key | Server-side `/api/news` parsing Indian finance RSS feeds via `fast-xml-parser` with URL sanitization, dedup, and 10m DB cache | Reliable, fast, XSS-safe Indian market news |
| **Tax Engine** | Outdated FY 2024-25 slabs used for FY 2025-26 (`geminiService.ts:1218-1380`); **87A rebate wrongly wipes out STCG/LTCG**; surcharge not capped at 15% on equity CG; missing marginal relief; `standardDeduction: 50000` hardcoded; `Math.random()` TDS bars (`TaxSimplifier.tsx:1231`); dead Export CSV button | Pure, tested `lib/taxEngine.ts` covering FY 2024-25, **FY 2025-26**, and **FY 2026-27** (Budget 2025 New Regime 0-4-8-12-16-20-24L slabs, ₹75k std deduction, ₹12L 87A rebate up to ₹60k + marginal relief, equity STCG 20% / LTCG 12.5% above ₹1.25L excluded from 87A, 15% CG surcharge cap, post-2023 debt MF slab rule, dynamic Advance Tax status, deterministic monthly TDS schedule, working CSV export) | Legally accurate calculations you can actually trust |
| **Simulators & Portfolio Math** | Fake Sharpe ratio, 10 MC paths (`SimulationSandbox.tsx:212,249`), broken multi-leg options maxProfit/maxLoss & empty breakevens (`OptionsSimulator.tsx:84-106`), short P&L & expectancy bugs (`PaperTradingJournal.tsx:168,283`), missing `-` sign on portfolio losses & zero-div (`Portfolio.tsx:359,457,461`), invalid SVG `%` paths (`FinancialTree.tsx:94`), unused `InvestmentSimulator` & `StockMarketSimulator` | Pure tested `lib/optionsMath.ts`, `lib/simulationMath.ts` (1,000+ MC paths, safe Box-Muller, real annualized Sharpe/Sortino/max drawdown), `lib/portfolioMath.ts` (XIRR, FIFO/weighted avg, signed P&L, long+short trading metrics); dead duplicate components removed | Accurate quantitative tools |
| **Onboarding** | 7-step flow begging for Groq/Gemini/Alpha Vantage keys (`Onboarding.tsx`); silent failures; `profiles.goals` never creates real goals | Streamlined **5-step Jupiter-style flow** (Identity → Monthly Money → Goals & Risk → Tax & Theme → Ready + optional Sample Data toggle); creates actual rows in `public.goals` & `user_preferences`; autosaved draft; visible errors | Time-to-value under 60 seconds; no API key friction |
| **UI & Themes** | 503 hardcoded `text-white` / `bg-zinc-*` / `border-zinc-*` classes break `porcelain` & `alabaster`; TradingView & TickerTape locked dark; mobile bell opens hidden desktop dropdown; decorative `⌘K`; hover-only tooltips; native `alert()`/`confirm()` across 11 components; missing assets `/ai_coach.png` & `/noise.png` | Semantic token system across all 5 themes (Obsidian dark default + Midnight/Aurora/Porcelain/Alabaster), tabular `en-IN` INR typography, 5-tab Jupiter-style mobile bottom bar (`Home`, `Money`, `Invest`, `Goals`, `Coach`), mobile notification sheet, working `⌘K` palette, toast/confirm sheet system | Cohesive, thumb-friendly, native-feeling fintech UX |
| **App / PWA / Offline** | Broken `public/sw.js` precaching nonexistent `/index.css` (404 breaks SW install); cache-first forever; `HashRouter` clashes with OAuth redirects; no native shell | `BrowserRouter` + `vite-plugin-pwa@2` Workbox caching + **Capacitor 9.2** (`android/`, `ios/`) with Universal Links / App Links, system-browser OAuth, status bar sync, haptics, splash screen, hardware back button | Real Play Store / App Store readiness from one codebase |
| **Alerts & Notifications** | `NotificationContext` is in-memory only; `PriceAlertManager` does CRUD with zero trigger engine | Persisted `public.notifications` table + Vercel Cron `/api/cron/check-alerts` evaluating `price_alerts` against cached live quotes + Web/Capacitor local notification surface | Alerts actually fire and persist |
| **Testing & Hygiene** | Zero tests, no linter/CI check, redundant `@google/genai` + `@google/generative-ai` and `react-markdown` + `markdownRenderer.tsx` | **Vitest 5** unit/integration suite covering tax, options, Monte Carlo, XIRR, mappers, auth guard, URL sanitizer, and API handlers; unused packages removed; `.gitattributes` LF normalization | Safe refactors and regression prevention |

---

## 4. Feature & UX Comparison: RupeeWise v2 vs Jupiter (and Indian Peers)

| Capability | Jupiter | Groww / Zerodha | INDmoney | RupeeWise v2 (Realistic Scope) |
|------------|---------|-----------------|----------|-------------------------------|
| Banking / Savings Account & Debit Card | Yes (Federal Bank partner) | No | No | **No** (no banking/NBFC license) — manual/CSV accounts & balances |
| Real UPI Payments | Yes (NPCI TPAP) | No | Partial | **No** — UPI transaction *tracking*, categorization & AI statement parsing |
| Account Aggregator (AA) Auto-Sync | Yes (RBI-licensed FIU) | Partial | Yes | **Deferred / Interface-Ready** — `bank_accounts` & transaction importer schema supports future Setu/Finvu AA adapter |
| Expense Insights, Budgets, Pots/Goals | Yes ("Money", "Pots") | No | Yes | **Yes** — upgraded `Money` hub (budgets, recurring SIPs/EMIs, anomalies) + `Goals` (Pots-style progress & projection) |
| Live NSE/BSE Stocks & Indices | Basic (MF focus) | Yes (Brokerage) | Yes | **Yes (Research & Paper Tracking)** — delayed/cached live quotes & TradingView charts, Watchlist, Alerts (no real-money execution) |
| Mutual Funds (Direct Plans / AMFI NAV) | Yes (Regular/Direct) | Yes | Yes | **Yes (Tracking & XIRR)** — official AMFI NAVs via `mfapi.in` |
| Paper Trading & Options / Backtest Sandbox | No | No (basic virtual) | No | **Yes — Differentiator** (fixed math, realistic brokerage/STT/GST charges) |
| AI Indian Tax Advisor (FY 25-26/26-27 + ITR/Invoice OCR) | No | No | Basic | **Yes — Differentiator** (accurate deterministic tax engine + AI CA coach) |
| Dark Premium + Light Themes | Light-first playful | Light/Dark clean | Light-first | **Yes** — Obsidian dark-gold default + 4 crisp light/dark themes |
| PWA + Native Android/iOS Shell | Native (Flutter/Native) | Native | Native | **Yes** — PWA + Capacitor 9.2 from one React/TS codebase |

> **Honest product positioning:** RupeeWise v2 is positioned as an **AI Financial Intelligence, Wealth Cockpit, Tax Planner & Trading Simulator for India** — not a regulated bank, broker, or SEBI RIA. Risk disclosures and privacy copy will explicitly reflect this.

### 4B. Complete Existing Feature Repair Matrix (Every Screen Covered)

| Existing File | What's Broken / Incomplete Today | Exact v2 Fix | Added Upgrade |
|---------------|----------------------------------|--------------|---------------|
| `LandingPage.tsx` | Missing `/ai_coach.png` (repo has `/coach.png`), dead `"View Dashboard"` & `#academy` links, `Math.random()` particles in render, hardcoded `"100% Success"`, misleading `"Military Grade"` / `"SOC2 Ready"` copy | Real `/coach.png`, wired links, memoized deterministic animations, honest security copy | Interactive INR tax-saving & SIP preview widget using real `lib/taxEngine.ts` + `lib/wealthTools.ts` |
| `legal/PrivacyStrategy.tsx`, `TermsOfUse.tsx`, `RiskDisclosure.tsx` | Claims `"Zero Knowledge"` / `"local device"` while storing plaintext keys & hitting CORS proxies; inconsistent theme styling | Accurate server-side Vercel/Neon privacy & SEBI-not-RIA disclosure; semantic tokens | Versioned last-updated dates & direct data-export/deletion links |
| `Login.tsx` | Hardcoded `'blackrock'` invite code, dead Google button, missing `/noise.png`, no OTP/reset/verification flows | Open signup, Neon Auth Email+Password (verify+reset), Google OAuth (Web + App Links), Email OTP | 6-digit OTP autofill (`one-time-code`), 60s resend cooldown, honest auth security copy |
| `Onboarding.tsx` | 7 steps begging for Groq/Gemini/Alpha Vantage keys; silent errors; `profiles.goals` never creates real goals | Streamlined 5-step flow writing `profiles`, `user_preferences`, and real `goals` rows; visible errors; draft autosave | `income_type` + `monthly_income` feeding Emergency Runway & FY 2026-27 Tax defaults + opt-in Sample Data toggle |
| `Layout.tsx` | Mobile bell opens hidden desktop popover, decorative `⌘K`, `primsary` typo, sidebar margin overlap, root `overflow-hidden` breaks sticky header, `user?.name` bug, `ui-avatars.com` external fallback | 5-slot mobile bottom bar (`Home`, `Money`, `Invest`, `Goals`, `Coach`), mobile notification sheet, working `⌘K` palette, fixed margins/sticky, initials avatar | **Privacy / Discrete Mode eye toggle** (blurs all ₹ figures instantly in public) + Live IST Market Status pill |
| `Dashboard.tsx` | Sums all-time txns as "Monthly Income/Expenses", chart keys collide across years, dead `6M/1Y` select, hardcoded `standardDeduction: 50000`, `window.location.hash` nav | True MTD vs prior month, year-safe keys, working timeframe switch, real FY 2026-27 Tax Pulse, semantic tokens, keyboard-accessible cards | **Safe-to-Spend card**, **Emergency Runway gauge**, **5-Pillar Financial Health Score (0–100)**, **AI Morning/EOD Brief**, dismissible Sample Data banner |
| `ExpenseBook.tsx` | Reversed sort shows oldest first, no edit/delete, allows `amount <= 0`, native `alert()`/`confirm()` | Fixed `date DESC`, search/category filter, edit/delete, validation, toast/confirm sheets | **Quick-Add NL / Paste-SMS parser** (no Android SMS permission!), **Subscription & Leak Detector**, **Split/Shared Tracker**, **Budgets**, **Recurring SIP/EMI calendar**, **HDFC/ICICI/SBI/Axis/Kotak CSV importer** w/ dedup |
| `GoalPlanner.tsx` | Dead `source.unsplash.com` headers, zero-div on `target_amount`, sub-month deadline bug, missing category/color fields | Reliable icon/gradient Pot cards, safe division, clamped dates, category/color/icon picker, contribution log | **Loan/EMI Prepayment & Avalanche/Snowball Optimizer**, **FIRE / Financial Freedom Calculator**, **Salary CTC → In-Hand Calculator** |
| `FinancialTree.tsx` | Invalid SVG `%` `<path d>` lines don't render, `min-w-[700px]` clipped on mobile, all nodes hardcoded `'unlocked'` | Valid pixel `viewBox` Bezier curves, responsive `overflow-x-auto` | Real **Habit Streaks & Money Challenges** driving actual unlocked wealth milestones |
| `MarketHub.tsx` | Defaults to `'AAPL'` → `NSE:AAPL`, ignores `?search=`, dead `compare` tab, null-crash on screener, unsafe RSS links, `₹` on US stocks, `alert()` | Default `RELIANCE.NS`, reads `?search=` & `location.state`, live cached indices/news/search, restored `Compare` tab, null-safe screener + AI badge, `safeUrl()` | **NSE/BSE Holiday Calendar + IST Market Status**, **AMFI Mutual Fund Explorer**, **Direct vs Regular MF Fee-Drag & Step-Up SIP Calculators**, **Dividends & Splits feed** |
| `Watchlist.tsx` | Broken `/market` route, hover-only Sandbox button, `₹` on US stocks, relies only on RLS on delete, native dialogs | Routes to `/stocks`, tap-friendly actions, currency-aware, server-scoped delete, custom sheets | Sparkline mini-charts + 1-tap **"Create Price Alert"** straight from watchlist row |
| `StockDetails.tsx` | Uses `msnFinance` hardcoded fallback (`1000`), `₹` on US stocks | Real `/api/market/quote`, `/api/market/history`, `/api/market/actions`, `/api/ai/screener`, currency-aware | Dividend/split history timeline + `"Simulate SIP"` / `"Add to Portfolio"` deep links |
| `Portfolio.tsx` | Broken JSX ternary (compile error!), missing `-` on losses, zero-div, Finnhub called for NSE symbols, no edit/delete | Valid JSX, live NSE/BSE/AMFI valuations + `FreshnessBadge`, signed P&L, `computeXIRR`, add/edit/delete | **Concentration & Sector Drift warnings**, **Rebalancing Suggestions**, **Zerodha/Groww tradebook CSV import** |
| `SimulationSandbox.tsx` & `SimulationSummary.tsx` | Fake Sharpe ratio, only 10 MC paths, unguarded `Math.log(0)`, ignores `location.state.ticker`, hardcoded `'india'`, fixed width/dark classes | Reads `location.state.ticker`, 1,000+ seeded Box-Muller MC paths, annualized Sharpe/Sortino/max drawdown, US/India toggle, responsive dual-theme summary | Save/compare strategies in `public.strategies` + inflation-adjusted (real ₹) wealth curve |
| `OptionsSimulator.tsx` | Wrong multi-leg `maxProfit`/`maxLoss`, empty `breakevens`, dead `Covered Call` button | Exact `lib/optionsMath.ts` payoff/breakeven/max profit-loss solver + working `Covered Call` | Greeks summary (Delta/Theta approximation) + brokerage/STT/GST net payoff toggle |
| `PaperTradingJournal.tsx` | `pieData` ignores `short` trades, unweighted expectancy formula, unused imports, native dialogs | Accurate long+short P&L & weighted expectancy (`P(w)*avgW - P(l)*avgL`), clean sheets | Strategy-tag win-rate breakdown + realistic charge deduction |
| `PriceAlertManager.tsx` | CRUD only — zero evaluator/trigger engine | Wired to `/api/cron/check-alerts` + persisted `notifications` | Alert cooldown, condition presets (`52W High`, `±5% Day Move`), last checked price |
| `TaxSimplifier.tsx` | Outdated FY24-25 slabs, **87A wipes out STCG/LTCG**, uncapped CG surcharge, missing marginal relief, `stdDed=50000` hardcoded, `Math.random()` TDS bars, hardcoded Advance Tax `'urgent'`, dead Export CSV, hover-only tooltips | `lib/taxEngine.ts` (FY 2024-25 / 2025-26 / 2026-27), dynamic Advance Tax, deterministic TDS schedule, working CSV export, tap tooltips | **₹1.25L LTCG Exemption Tracker & Tax-Loss Harvesting Scanner**, **Interactive HRA Calculator**, **Old vs New Breakeven Solver**, **ITR-1/2/3/4 Form Selector**, **Printable CA-Ready Tax Summary (PDF)** |
| `AICoach.tsx` | `"New Chat"` destructively wipes all DB history without confirmation; inconsistent ITR `extracted_data` casing | Threaded `session_id` chats, confirmation on delete, canonical `camelCase` data, server AI gateway | **Context-aware quick prompts** (pulls real Safe-to-Spend, top loser/gainer, tax room left) + inline action cards (`+ Log ₹500`, `Open Tax Plan`) |
| `Academy.tsx` | `courses` upsert missing `UNIQUE(user_id,title)` & `UPDATE` RLS policy; native `alert()`/`prompt()` | Fixed DB constraints + RLS, server-persisted progress, custom modals | **India-first curated tracks** (SIPs, Term vs Endowment, CIBIL 750+, Tax FY 26-27, F&O Risk Reality) + daily 3-question streak quiz |
| `Settings.tsx` | `user_profiles` delete typo, misses 10 tables & auth user, ephemeral `preferences`, broken Display Mode check, Groq IDs written to `gemini_model`, `localStorage.clear()`, dead Quick Links, `user?.name` bug | Full `DELETE /api/account` (DB + Blob + Neon Auth), full JSON export, DB-synced `user_preferences`, fixed Display Mode (`dark`/`light`/`system`), optional session-only BYOK, selective cache reset, real links | **Privacy Mode default toggle**, **Sample Data reset button**, **Haptics toggle** (mobile), **Notification channel preferences** |

### 4C. New High-Value Features Roadmap

To stay shippable and disciplined, new features are split cleanly into **Included in v2 Plan** vs **v2.5 Fast-Follow (Schema-Ready Only)**:

**Included in v2 (built in Tasks 2–15):**
1. **Safe-to-Spend & Monthly Burn-Rate Forecast** (`Home` + `Money`)
2. **Quick-Add Expense via Natural Language / Paste SMS** (regex-first, AI fallback — no invasive Android `READ_SMS` permission; works on Web, Android, and iOS!)
3. **Subscription & Leak Detector + Split/Shared Expense Tracker** (`Money`)
4. **Universal Bank & Broker CSV Importer** (HDFC, ICICI, SBI, Axis, Kotak + Zerodha/Groww presets w/ preview & `external_hash` dedup)
5. **Emergency Fund Runway Gauge + 5-Pillar Financial Health Score (0–100)** (`Home`)
6. **Privacy / Discrete Mode Toggle** (instant blur on all ₹ figures)
7. **Direct vs Regular MF Fee-Drag & Inflation-Adjusted Step-Up SIP Calculators** (`Invest`)
8. **Portfolio Concentration, Sector Drift & Rebalancing Hints + Dividends/Splits Timeline** (`Invest`)
9. **IST Market Status Pill & NSE/BSE Holiday Calendar + AI Portfolio Morning/EOD Brief** (`Home` + `Invest`)
10. **Tax-Loss Harvesting Scanner + ₹1.25L LTCG Room Tracker + Interactive HRA + Regime Breakeven + ITR Form Selector + Printable Tax Summary** (`Tax`)
11. **Loan / EMI Prepayment (Avalanche vs Snowball) + FIRE / Financial Freedom + Salary CTC → In-Hand Calculator** (`Goals`)
12. **Real Habit Streaks & Money Challenges** driving `FinancialTree` unlocks (`Goals` + `Academy`)

**v2.5 Fast-Follow (schema-ready, deferred until v2 ships):**
- **RBI Account Aggregator (Setu / Finvu) auto-sync** behind a `BankSyncProvider` interface (`bank_accounts` + `external_hash` already prepared).
- **Household / Family Read-Only View** (shared net worth / flatmate trip books).
- **Native FCM / APNs Push Notifications** (replacing poll/local notifications once Play Store / App Store signing is active).
- **Automated CAS PDF Parser** (CAMS/KFintech Consolidated Account Statement import into `portfolio_holdings`).
- **Regional Language Support** (`hi-IN`, `mr-IN`, `ta-IN` via `i18next` — `user_preferences.language` column ready).

---

## 5. Authentication & Security Architecture (Neon Auth)

### 5.1 SDK Adapter Choice (`@neon/neon-js@0.10.3`)

`@neon/neon-js@0.10.3` offers two auth modes:
1. `@neon/neon-js/supabase` (`SupabaseAuthAdapter`) — drop-in Supabase syntax (`signInWithPassword`), **but does not expose Better Auth's native Email OTP / plugin API directly**.
2. `@neon/neon-js` with **`BetterAuthReactAdapter()`** (from `@neon/neon-js/auth/react/adapters`) — gives native Better Auth APIs (`signIn.email`, `signUp.email`, `signIn.social`, `getSession`, `useSession`, email verification, password reset, and Managed Better Auth Email OTP).

**Decision:** Use **`BetterAuthReactAdapter()`** wrapped behind a single internal module `services/authClient.ts`.
- All DB reads/writes that go through `/api/*` attach `Authorization: Bearer <jwt>` (obtained from `authClient.getSession()` → `data.session.token`, refreshed when expired).
- Simple direct-from-client CRUD can optionally use Neon Data API with the same injected JWT + RLS, **OR** route everything through `/api/*` with `@neondatabase/serverless` for one uniform, testable, offline-friendly API layer.
- **Recommended clean boundary:** Route **all app data mutations and queries through `/api/*`** (Neon serverless driver + parameterized SQL scoped by verified `userId` **plus** Postgres RLS `SET LOCAL` / session claims where applicable — defense in depth!). This removes PostgREST quirks in Capacitor WebView, lets `/api/*` enforce Zod validation and rate limits, and keeps client bundle smaller.
  - Note: Neon Auth still uses `@neon/neon-js` (or `@neon/auth`) on the client solely for auth sessions, Google OAuth, Email OTP, verification, and password reset! (Confirm exact installed method names for `emailOtp`, `requestPasswordReset`, `resetPassword`, `sendVerificationEmail` right after `npm install @neon/neon-js@0.10.3` since Neon's managed Better Auth exports can wrap plugin routes.)

### 5.2 Sign-In Flows

1. **Email + Password**: Open signup (no invite code). Sends verification email via Resend SMTP configured in Neon Console. Friendly inline UI state for `"Check your email to verify"` (never throws an `Error` string like old `AuthContext.tsx:82`).
2. **Email OTP / Magic Code**: 6-digit passwordless sign-in code with resend cooldown timer (60s), rate limit message, and accessible OTP input (`autocomplete="one-time-code"`, numeric keyboard on mobile).
3. **Google OAuth**:
   - **Web / PWA:** `signIn.social({ provider: 'google', callbackURL: '/auth/callback' })`. Uses **`BrowserRouter`** (replacing `HashRouter`) so OAuth query/fragment params never collide with hash routes.
   - **Capacitor (Android / iOS):** Never run Google OAuth inside the WebView (Google blocks `disallowed_useragent`). Open system browser via `@capacitor/browser` → Google → HTTPS callback `https://<domain>/auth/callback` → **Android App Link** (`/.well-known/assetlinks.json`) / **iOS Universal Link** (`/apple-app-site-association`) intercepts and wakes the app → `@capacitor/app` `appUrlOpen` + `getLaunchUrl` hydrates session and routes to `/onboarding` or `/`. Also verify whether `better-auth-capacitor` supports `@capacitor/core@9.2` cleanly before adopting it; if not, implement the tiny ~80-line `@capacitor/browser` + `@capacitor/app` PKCE/callback bridge directly.
4. **Password Reset**: Forgot password form → sends reset link/code → `/reset-password` screen → sets new password and redirects to `/login` with toast confirmation.
5. **Session & Route Guards (`App.tsx`)**:
   - `ProtectedRoute`: `!user` → `/welcome`; `user && (!profile || !profile.onboarding_completed)` → `/onboarding`; else `<Layout />`. (Fixes the `profile === null` bypass!)
   - `PublicRoute`: if authenticated, redirect to `/onboarding` when `!profile?.onboarding_completed`, else `/`.
   - Selective storage cleanup on logout: remove only RupeeWise app keys (`rupeewise_draft_*`), never `localStorage.clear()`.

### 5.3 Server JWT Verification & Account Deletion

- **`api/_lib/auth.ts`**: Extracts `Bearer <token>`, verifies EdDSA/Ed25519 signature via `jose` `createRemoteJWKSet(new URL(`${NEON_AUTH_URL}/.well-known/jwks.json`))`, validates `iss`/`exp`, returns `{ userId: string (UUID), email?: string }`. Rejects missing/invalid tokens with `401`.
- **`DELETE /api/account`**:
  1. Verifies JWT (`userId`).
  2. Requires explicit confirmation token/body `{ confirm: 'DELETE' }`.
  3. Runs a Postgres transaction deleting user rows (all FKs also carry `ON DELETE CASCADE`) + any uploaded blobs.
  4. Calls Neon Auth Admin REST API: `DELETE https://console.neon.tech/api/v2/projects/${NEON_PROJECT_ID}/branches/${NEON_BRANCH_ID}/auth/users/${userId}` with server-only `Authorization: Bearer ${NEON_API_KEY}`.
  5. Returns `200 { deleted: true }`; client signs out and wipes user-scoped draft keys.

---

## 6. Unified Neon Postgres Schema

All tables live in `public` schema, use `uuid` primary keys (`gen_random_uuid()`), and `user_id uuid NOT NULL` referencing `neon_auth.user(id) ON DELETE CASCADE` (verify `neon_auth.user.id` column type in Neon branch before running migration; Neon docs confirm `uuid`). RLS enabled on every user-owned table using `auth.uid() = user_id` (and `auth.uid() = id` for `profiles` / `user_preferences`).

### Tables

| Table | Status | Key Columns / Fixes |
|-------|--------|---------------------|
| `profiles` | Reconciled | `id uuid PK`, `full_name`, `avatar_url`, `job_title`, `dream`, `primary_goal` (`wealth`/`retirement`/`tax`/`home`/`emergency`), `experience_level` (`beginner`/`intermediate`/`pro`), `income_type` (`salaried`/`freelance`/`business`/`student`), `monthly_income numeric(14,2)`, `default_fy text default '2026-27'`, `default_regime text default 'auto'`, `onboarding_completed boolean default false`, `is_sample_seeded boolean default false`, `created_at`, `updated_at` |
| `user_preferences` | **New** | `user_id uuid PK`, `theme text default 'obsidian'`, `display_mode text default 'dark'`, `currency text default 'INR'`, `language text default 'en'`, `preferred_exchange text default 'NSE'`, `refresh_interval_sec int default 60`, `price_alerts_enabled bool default true`, `daily_summary_enabled bool default false`, `privacy_mode bool default false`, `animations_enabled bool default true`, `haptics_enabled bool default true`, `updated_at` |
| `bank_accounts` | **New** | `id`, `user_id`, `name`, `institution`, `account_type` (`savings`/`current`/`credit_card`/`cash`/`fd`/`epf`/`ppf`), `balance numeric(14,2)`, `is_sample bool`, `last_synced_at`, `created_at`, `updated_at` |
| `loans` | **New** | `id`, `user_id`, `name`, `loan_type` (`home`/`car`/`personal`/`education`/`credit_card`), `principal numeric(14,2)`, `outstanding numeric(14,2)`, `interest_rate_pct numeric(5,2)`, `emi numeric(12,2)`, `remaining_months int`, `is_sample bool`, `updated_at` |
| `transactions` | Upgraded | Existing cols + `account_id uuid nullable FK`, `notes text`, `is_recurring bool`, `is_sample bool`, `external_hash text` (dedup for bank statement/CSV imports), `CHECK (amount > 0)`, index `(user_id, date DESC)` |
| `split_entries` | **New** | `id`, `user_id`, `transaction_id uuid FK ON DELETE CASCADE`, `person_name text`, `amount numeric(12,2) CHECK (amount > 0)`, `direction` (`owed_to_me`/`i_owe`), `settled bool default false`, `created_at` |
| `budgets` | **New** | `id`, `user_id`, `category text`, `monthly_limit numeric(12,2) CHECK (monthly_limit > 0)`, `UNIQUE(user_id, category)` |
| `recurring_transactions` | **New** | `id`, `user_id`, `merchant`, `amount numeric(12,2)`, `category`, `type` (`debit`/`credit`), `frequency` (`weekly`/`monthly`/`quarterly`/`yearly`), `next_due_date date`, `kind` (`sip`/`emi`/`bill`/`subscription`/`salary`), `is_active bool` |
| `goals` | Upgraded | Existing cols + `icon text`, `monthly_contribution numeric(12,2)`, `expected_return_pct numeric(5,2)`, `is_sample bool`, `CHECK (target_amount > 0)` |
| `portfolio_holdings` | Upgraded | Existing cols + `exchange` (`NSE`/`BSE`/`US`/`AMFI`), `scheme_code text` (for AMFI MFs), `sector text`, `isin text`, `acquired_at date` (for STCG vs LTCG holding period!), `target_allocation_pct numeric(5,2)`, `is_sample bool`, `UNIQUE(user_id, symbol, exchange)` |
| `portfolio_snapshots` | Kept & Wired | `id`, `user_id`, `total_value`, `total_invested`, `cash_balance`, `liabilities`, `net_worth`, `day_change`, `day_change_percent`, `snapshot_date`, `UNIQUE(user_id, snapshot_date)` |
| `challenges` | **New** | `id`, `user_id`, `slug text`, `title text`, `target_value numeric`, `progress_value numeric default 0`, `status` (`active`/`completed`/`abandoned`), `started_at`, `completed_at`, `UNIQUE(user_id, slug)` |
| `watchlist` | Upgraded | `id`, `user_id`, `symbol`, `exchange`, `name`, `asset_type` (`stock`/`etf`/`mf`/`index`/`crypto`), `UNIQUE(user_id, symbol, exchange)` |
| `price_alerts` | Wired to Cron | Existing cols + `exchange`, `last_checked_price`, `notes`, `ON DELETE CASCADE` |
| `paper_trades` | Kept & Fixed | Existing cols + `exchange`, `fees numeric(10,2)`, `strategy_tag text` |
| `strategies` | Wired | Kept for saved backtest strategies from `SimulationSandbox` |
| `tax_records` | **Added (Was Missing!)** | `id`, `user_id`, `financial_year text`, `income jsonb`, `deductions jsonb`, `regime_override text`, `updated_at`, `UNIQUE(user_id, financial_year)` |
| `itr_documents` | Standardized | Same shape, standardized `camelCase` JSON contract in `extracted_data` + `blob_key text` for server-managed deletion |
| `invoices` | Standardized | Same shape + `blob_key text` |
| `chat_messages` | Fixed RLS | Adds `DELETE` policy + `session_id uuid` (enabling real multi-thread chats instead of wiping history on "New Chat"!) |
| `courses` | Fixed Constraint/RLS | Adds `UNIQUE(user_id, title)` + `UPDATE` RLS policy |
| `notifications` | **New** | `id`, `user_id`, `title`, `message`, `type` (`info`/`success`/`warning`/`error`/`price_alert`/`tax`), `action_url text`, `is_read bool default false`, `created_at` |
| `market_cache` | **New (Shared, Non-PII)** | `cache_key text PK`, `payload jsonb`, `source text`, `fetched_at timestamptz`, `expires_at timestamptz` |
| `securities_catalog` | **New (Shared, Non-PII)** | `symbol text`, `exchange text`, `name text`, `asset_type`, `sector`, `scheme_code`, `PRIMARY KEY (exchange, symbol)` (GIN trigram index for instant autocomplete) |
| `ai_usage_log` | **New** | `id`, `user_id`, `endpoint text`, `provider text`, `model text`, `tokens_est int`, `created_at` (rate limiting window) |

---

## 7. Backend API Surface (`/api/*` Vercel Serverless Functions)

| Endpoint | Method(s) | Auth | Cache / Rate Limit | Purpose |
|----------|-----------|------|--------------------|---------|
| `/api/health` | `GET` | Public | None | DB connectivity + build version |
| `/api/bootstrap` | `GET` | JWT | None | Single cold-start fetch: `profile`, `preferences`, unread count, recent summary |
| `/api/profile` | `GET`, `PUT` | JWT | None | Profile read/update + onboarding completion (atomically creates selected `goals`) |
| `/api/preferences` | `GET`, `PUT` | JWT | None | Theme, exchange, notifications, display mode synced across devices |
| `/api/account` | `DELETE` | JWT | Strict | Full cascade delete (DB + Blob + Neon Auth user) |
| `/api/account/export` | `GET` | JWT | 1/min | Exports **all** user-owned tables as JSON/ZIP |
| `/api/accounts` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Manual/imported bank, cash, FD, EPF/PPF balances |
| `/api/loans` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Liabilities & loan balances feeding Net Worth + EMI Prepayment optimizer |
| `/api/transactions` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Paginated ledger CRUD + bulk CSV/SMS import (dedup via `external_hash`) |
| `/api/splits` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Shared/split expense tracking ("owed to me" / "I owe" settlement) |
| `/api/budgets` | `GET`, `PUT`, `DELETE` | JWT | None | Monthly category budgets + MTD spend & burn-rate forecast |
| `/api/recurring` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | SIPs, EMIs, bills, salary calendar + subscription leak detection |
| `/api/health-score` | `GET` | JWT | None | Safe-to-Spend, Emergency Runway, 5-Pillar Health Score (0–100) computed server-side |
| `/api/challenges` | `GET`, `POST`, `PATCH` | JWT | None | Habit streaks & money challenges feeding `FinancialTree` unlocks |
| `/api/goals` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Goals / Pots CRUD + contribution logging |
| `/api/portfolio` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Holdings CRUD enriched with cached live prices + XIRR |
| `/api/watchlist` | `GET`, `POST`, `DELETE` | JWT | None | Watchlist CRUD enriched with cached live quotes |
| `/api/paper-trades` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Paper trading journal CRUD + real brokerage charges |
| `/api/alerts` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Price alerts CRUD |
| `/api/strategies` | `GET`, `POST`, `DELETE` | JWT | None | Saved SimulationSandbox backtest strategies |
| `/api/tax/records` | `GET`, `PUT` | JWT | None | Per-FY tax profile persistence |
| `/api/tax/harvest` | `GET` | JWT | None | Tax-Loss Harvesting scanner + ₹1.25L equity LTCG exemption room using live/cached prices & `acquired_at` |
| `/api/tax/itr` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | ITR document metadata CRUD |
| `/api/tax/invoices` | `GET`, `POST`, `PATCH`, `DELETE` | JWT | None | Invoice CRUD |
| `/api/courses` | `GET`, `PUT`, `DELETE` | JWT | None | Academy courses & completion progress |
| `/api/chat` | `GET`, `POST`, `DELETE` | JWT | None | Threaded AI coach chat history |
| `/api/notifications` | `GET`, `PATCH`, `DELETE` | JWT | None | Persistent notification inbox (mark read / clear) |
| `/api/sample-data` | `POST`, `DELETE` | JWT | Strict | Opt-in `"Sample Data"` Indian salary profile seed / wipe (`is_sample = true` rows only) |
| `/api/market/indices` | `GET` | Public* | 60s IST / 15m off | `^NSEI`, `^BSESN`, `^NSEBANK`, `^CNXMIDCAP`, `^INDIAVIX` via Yahoo Finance |
| `/api/market/quote` | `GET` | Public* | 60s IST / 15m off | Single/batch NSE/BSE/US quote (`?symbols=RELIANCE.NS,TCS.NS`) |
| `/api/market/history` | `GET` | Public* | 1h–24h | Historical OHLCV candles (`period`, `interval`) |
| `/api/market/actions` | `GET` | Public* | 24h | Dividend & stock-split corporate actions via Yahoo `events=div,splits` |
| `/api/market/search` | `GET` | Public* | 24h | Unified NSE/BSE/US + AMFI MF search |
| `/api/mf/search` | `GET` | Public* | 24h | `https://api.mfapi.in/mf/search?q=...` |
| `/api/mf/[code]` | `GET` | Public* | 6h | Latest + historical AMFI NAV via `api.mfapi.in/mf/[code]` |
| `/api/news` | `GET` | Public* | 10m | Indian RSS aggregation (`fast-xml-parser`) + sanitized URLs |
| `/api/ai/chat` | `POST` | JWT | 30 req/hr | Server-side Groq/Gemini coaching, tax Q&A, quiz/course gen |
| `/api/ai/brief` | `GET` | JWT | 6/day | Opt-in AI Morning/EOD brief (holdings movers + alerts + upcoming SIPs + 3 news items) |
| `/api/ai/categorize` | `POST` | JWT | 60 req/hr | Transaction categorization & anomaly detection |
| `/api/ai/parse-document` | `POST` | JWT | 10 req/hr | Bank statement / ITR / Invoice OCR parsing |
| `/api/ai/screener` | `POST` | JWT | 20 req/hr | Natural-language screener + **clearly badged** AI research summary |
| `/api/uploads/sign` | `POST` | JWT | 20 req/hr | Signed avatar/document upload (Vercel Blob or Cloudinary signed preset) |
| `/api/cron/check-alerts` | `GET` | `CRON_SECRET` | Vercel Cron | Checks active `price_alerts`, inserts `notifications`, marks triggered |
| `/api/cron/snapshot-portfolio` | `GET` | `CRON_SECRET` | Vercel Cron | Daily EOD (16:00 IST / 10:30 UTC Mon–Fri) snapshot for all portfolios |

*\*Public read endpoints apply IP rate limits & `Cache-Control: s-maxage=...` CDN headers so anonymous landing/preview stays fast while protecting upstream providers.*

---

## 8. Realistic Indian Data & Financial Math Rules

1. **Verified Live Data Sources (tested during planning on 2026-12-20):**
   - **AMFI Mutual Funds (`api.mfapi.in`)**: Returns live `scheme_name`, `isin_growth`, `nav`, and historical NAV series with zero API key.
   - **Yahoo Finance (`query1.finance.yahoo.com/v8/finance/chart/...` & `/v1/finance/search?region=IN`)**: Returns live INR quotes, market time (`Asia/Kolkata`), OHLCV candles, and NSE/BSE symbols (`RELIANCE.NS`, `^NSEI`, `^BSESN`, `^NSEBANK`) with zero API key when called server-side.
   - **Indian Finance RSS**: Moneycontrol, LiveMint, Economic Times, Business Standard, CNBC-TV18 (parsed server-side with `fast-xml-parser`).
   - **Rate-limit resilience**: Every upstream response is cached in `market_cache`; on upstream 429/timeout, return the last cached entry flagged `isStale: true` with `asOf` ISO timestamp — never fabricated prices.
   - **Clear freshness badges**: Every price displays `Live`, `Delayed · 12m ago`, `Last close · 18 Dec`, or `Unavailable`.

2. **Tax Engine (`lib/taxEngine.ts`):**
   - Supports **FY 2024-25**, **FY 2025-26**, and **FY 2026-27** (default `'2026-27'`).
   - **FY 2025-26 / 2026-27 New Regime**: Slabs `0–4L: 0%`, `4–8L: 5%`, `8–12L: 10%`, `12–16L: 15%`, `16–20L: 20%`, `20–24L: 25%`, `>24L: 30%`; Standard Deduction `₹75,000` (salaried/pension); **Section 87A rebate up to ₹60,000** for normal taxable income `≤ ₹12,00,000` **with marginal relief** above ₹12L.
   - **Special-rate Capital Gains (excluded from 87A rebate!)**: Listed equity STCG (u/s 111A) = `20%` (15% for FY 2024-25); Listed equity LTCG (u/s 112A) = `12.5%` above `₹1,25,000` exemption (10% above ₹1L for pre-23 Jul 2024); Debt MF post-April 2023 taxed at slab rate; surcharge capped at **15%** on equity STCG/LTCG; `4%` Health & Education Cess applied last.
   - **Advance Tax deadlines**: Computed dynamically relative to the active FY & current date (`15 Jun` 15%, `15 Sep` 45%, `15 Dec` 75%, `15 Mar` 100%).
   - **Monthly TDS chart**: Deterministic equal monthly projection (or YTD-adjusted schedule), zero `Math.random()`.

3. **AI Model Registry (`api/_lib/ai.ts`)**:
   - Replace deprecated models (`llama-3.2-11b-vision-preview`, `mixtral-8x7b-32768`, `gemini-2.0-flash-lite-preview-02-05`, `gemini-1.5-*`) with env-configurable server defaults (`GROQ_MODEL`, `GEMINI_MODEL`, `GEMINI_VISION_MODEL`) and Zod validation of all JSON outputs.
   - Optional BYOK (`x-user-ai-key`) only in Settings → Advanced (session-memory only by default; explicit opt-in warning if persisted).

4. **Opt-In Sample Data (`POST /api/sample-data`)**:
   - Never auto-inserted silently! Offered during Onboarding Step 5 and on empty Dashboard states.
   - Seeds realistic Indian salaried user data marked `is_sample = true`:
     - Accounts: HDFC Savings (`₹1,84,500`), ICICI Credit Card (`₹18,420`), EPF (`₹4,12,000`)
     - 90 days of UPI/card transactions: Salary credit (`₹1,15,000`), Rent, Swiggy, Zomato, Zepto, Uber, BESCOM, Airtel Fiber, Cred, SIP debits
     - Holdings: `RELIANCE.NS`, `TCS.NS`, `HDFCBANK.NS`, `INFY.NS`, AMFI `122639` (Parag Parikh Flexi Cap Direct Growth), `120503` (Axis ELSS Direct Growth) — valued at **real live/cached prices**!
     - Goals: Emergency Fund (`₹3,00,000`), Goa Trip (`₹75,000`), Home Down Payment (`₹15,00,000`)
     - Budgets + recurring SIPs/EMIs + FY 2026-27 tax draft
   - Persistent dismissible banner `"Viewing sample data · Clear sample data"` triggers `DELETE /api/sample-data`.

---

## 9. Jupiter-Style Mobile-First Design System & Navigation

### Visual Language
- **Default Theme (`Obsidian`):** True dark surface hierarchy (`#08090a` → `#0f1012` → `#161719` → `#1e1f22`), warm gold primary (`#d4a853`), crisp emerald positive (`#34d399`), muted coral negative (`#f87171`).
- **4 Additional Themes (all fully WCAG AA contrast-verified):** `Midnight` (slate/sky), `Aurora` (forest/emerald), `Porcelain` (crisp light/blue), `Alabaster` (warm light/amber).
- **Typography & Numbers:** `Inter` with `tabular-nums`, Indian digit formatting utility `formatINR(amount, { compact?, signed? })` (`₹12,75,000`, `+₹42,180`, `-₹3,200`, `₹1.42Cr`).
- **Surface Rules:** Generous rounded cards (`rounded-3xl` hero, `rounded-2xl` items), single subtle hairline border, calm spacing (`p-4` mobile, `p-6` desktop), bottom-sheet modals on `<768px` instead of centered tiny dialogs, zero decorative hover-only controls.

### Information Architecture (5-Slot Mobile Bottom Nav)
```
Mobile Bottom Bar (safe-area aware + haptics):
  [ Home ]    [ Money ]    [ Invest ]    [ Goals ]    [ Coach ]
    /         /expenses     /stocks       /goals       /coach
```
- **Home (`/`)**: Hero Net Worth + Cash/Invested split + Safe-to-Spend ring + Monthly Cashflow (actual current month vs last month, never all-time!) + Quick Actions (`+ Expense`, `Log Trade`, `Tax Check`, `Ask Coach`) + Top Goals strip + YTD Tax Pulse (real FY 2026-27 calculation) + Recent 5 transactions.
- **Money (`/expenses`)**: Segmented tabs → `Transactions` (search, filter, edit/delete, date DESC fixed!), `Budgets` (MTD progress bars), `Recurring` (SIP/EMI/salary calendar), `Statement Import` (AI PDF/CSV parser with dedup & preview).
- **Invest (`/stocks`)**: Segmented tabs → `Overview` (live indices + Indian news), `Portfolio` (real live INR prices + AMFI MFs + XIRR + edit/delete + fixed JSX!), `Watchlist`, `Simulate` (Backtest, Options payoff, Paper Trading, Alerts), `Compare` (restored dead tab!). Stock details at `/stock/:symbol`.
- **Goals (`/goals`)**: Segmented tabs → `Goals` (Pots-style progress + SIP target calc + custom colors/categories, no dead Unsplash URLs!), `Tax Advisor` (`/tax` accessible directly too), `Wealth Tree` (fixed SVG curve coordinates).
- **Coach (`/coach`)**: Threaded AI Coach (non-destructive "New Chat"!) + `Academy` quick link + `Settings` & full drawer via header avatar / menu icon.
- **Global Desktop Chrome**: Collapsible sidebar aligned cleanly with main margin (`md:ml-[280px]` / `md:ml-[96px]`), sticky header without root `overflow-hidden`, working **`⌘K` / `Ctrl+K` Command Palette** (routes + live NSE/MF symbol search), responsive notification drawer (works on **both** mobile bottom sheet and desktop popover!).

---

## 10. PWA & Capacitor Native Shell Architecture

- **Packages (verified current npm versions):**
  - `@capacitor/core@9.2.0`, `@capacitor/cli@9.2.0`, `@capacitor/android@9.2.0`, `@capacitor/ios@9.2.0`
  - `@capacitor/app@9.0.2`, `@capacitor/browser@9.0.2`, `@capacitor/status-bar@9.0.2`, `@capacitor/splash-screen@9.0.2`, `@capacitor/haptics@9.0.0`, `@capacitor/preferences@9.0.2`
  - `vite-plugin-pwa@2.0.0`
- **Routing (`BrowserRouter`):** Replaces `HashRouter`. `vercel.json` rewrites SPA paths except `/api/*` and `/.well-known/*` to `/index.html`.
- **PWA Strategy:**
  - `registerType: 'prompt'` (shows non-intrusive "Update available" toast).
  - Precache hashed Vite JS/CSS/icons/manifest (eliminates broken `/index.css` 404!).
  - Runtime caching: `NetworkFirst` (5s timeout, 24h fallback) for `/api/market/*`, `/api/mf/*`, `/api/news`; `StaleWhileRevalidate` for fonts/avatars; **NetworkOnly** for `/api/auth/*`, `/api/account`, `/api/ai/*`.
- **Native Shell Bridge (`lib/native.ts`):**
  - Safe no-ops on web; activates on `Capacitor.isNativePlatform()`.
  - Syncs `StatusBar` style & background to active light/dark theme.
  - Registers `App.addListener('backButton')` on Android (closes open modal/sheet first, else pops history, else exits on root).
  - Registers `App.addListener('appUrlOpen')` + `App.getLaunchUrl()` for Google OAuth Universal/App Links.
  - Wraps `@capacitor/haptics` (`impact('light')`) for bottom tab switches, toggles, and transaction save confirmations.
- **Deep Link Domain Verification Files:**
  - `public/.well-known/assetlinks.json` (Android App Links — populated with Play App Signing SHA-256)
  - `public/.well-known/apple-app-site-association` (iOS Universal Links — `Content-Type: application/json`, no `.json` extension, populated with Apple Team ID + bundle ID)
- **Icons & Splash Assets:** Generate full Android adaptive icons, iOS 1024x1024 icon, PWA `192/512` maskable + `any` icons (separate files, not stretching `logo.png`).

---

## 11. Repository Layout (Incremental, Low-Churn)

Keep existing root folders (`components/`, `context/`, `services/`) to avoid massive rename diffs, while cleanly adding backend, DB, shared pure logic, native shells, and tests:

```
rupeewise/
├── api/                        # Vercel Serverless Functions
│   ├── _lib/                   # db.ts, auth.ts, cache.ts, ai.ts, http.ts, rateLimit.ts, marketProviders.ts
│   ├── health.ts, bootstrap.ts, profile.ts, preferences.ts, sample-data.ts
│   ├── account/ (index.ts, export.ts)
│   ├── accounts.ts, loans.ts, transactions.ts, splits.ts, budgets.ts, recurring.ts, goals.ts
│   ├── health-score.ts, challenges.ts
│   ├── portfolio.ts, watchlist.ts, paper-trades.ts, alerts.ts, strategies.ts
│   ├── courses.ts, chat.ts, notifications.ts
│   ├── tax/ (records.ts, harvest.ts, itr.ts, invoices.ts)
│   ├── market/ (indices.ts, quote.ts, history.ts, actions.ts, search.ts)
│   ├── mf/ (search.ts, [code].ts)
│   ├── news.ts
│   ├── ai/ (chat.ts, brief.ts, categorize.ts, parse-document.ts, screener.ts)
│   ├── uploads/sign.ts
│   └── cron/ (check-alerts.ts, snapshot-portfolio.ts)
├── db/
│   ├── migrations/             # 0001_init.sql, 0002_v2_features.sql, 0003_rls.sql
│   └── migrate.ts              # Ordered SQL runner using @neondatabase/serverless
├── lib/                        # Pure shared logic (zero browser/server secrets)
│   ├── format.ts               # en-IN INR formatter, safeUrl(), IST dates
│   ├── holidays.ts             # NSE/BSE trading holiday calendar & market status pill logic
│   ├── expenseParser.ts        # NL / pasted bank-SMS parser, subscription detector, bank/broker CSV presets
│   ├── taxEngine.ts            # FY 2024-25 / 2025-26 / 2026-27 tax, HRA, breakeven, ITR selector, TLH scanner
│   ├── wealthTools.ts          # Safe-to-Spend, Emergency Runway, Health Score, CTC->In-Hand, EMI, FIRE, MF fee drag, Step-Up SIP
│   ├── optionsMath.ts          # Multi-leg payoff, breakeven, max profit/loss
│   ├── simulationMath.ts       # CAGR, annualized Sharpe, drawdown, Box-Muller MC
│   ├── portfolioMath.ts        # XIRR, signed P&L, sector drift, rebalancing, expectancy
│   ├── mappers.ts              # snake_case <-> camelCase unified types
│   ├── validators.ts           # Shared Zod schemas
│   └── native.ts               # Capacitor safe web/native bridge
├── components/                 # Refactored mobile-first, dual-theme components
│   └── ui/                     # Sheet, Dialog, Toast, ConfirmSheet, CommandPalette, FreshnessBadge, AmountText, EmptyState, Skeleton
├── context/                    # AuthContext, ThemeContext, NotificationContext, DialogContext
├── services/                   # apiClient.ts (typed fetch w/ Bearer JWT), authClient.ts (Neon Auth)
├── tests/                      # Vitest 5 unit + API handler tests
├── public/.well-known/         # assetlinks.json, apple-app-site-association
├── android/ & ios/             # Generated by Capacitor 9.2
├── capacitor.config.ts
├── vercel.json                 # Rewrites + headers + cron schedule
└── vitest.config.ts
```

---

## 12. External Console Setup Checklist (Manual User Actions)

These cannot be automated from code alone and are required before production deployment:

1. **Rotate compromised Finnhub key** (`cpt0031r01qi49k7c800cpt0031r01qi49k7c80g`) immediately in the Finnhub dashboard.
2. **Create Neon project** (with branching: `main` + `dev`). Enable **Neon Auth (Managed Better Auth)** in Console.
   - Toggle ON: Email + Password, Email verification, Email OTP, Google OAuth.
   - Add Google Cloud Console OAuth Client ID/Secret & Authorized Redirect URI.
   - Add Trusted Domains (`http://localhost:3000`, production domain, Vercel preview pattern).
   - Configure custom SMTP (**Resend**) so OTP & verification emails deliver in production.
   - Create a Neon API key (for `DELETE /api/account` user removal) and note `NEON_PROJECT_ID` / `NEON_BRANCH_ID`.
3. **Configure Vercel Environment Variables**: `DATABASE_URL`, `NEON_AUTH_URL`, `NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `CRON_SECRET`, `GROQ_API_KEY`, `GEMINI_API_KEY`, optional `FINNHUB_API_KEY` / `EODHD_API_TOKEN` / `ALPHAVANTAGE_API_KEY`, `BLOB_READ_WRITE_TOKEN` (or Cloudinary signed keys), and public `VITE_NEON_AUTH_URL`, `VITE_API_BASE_URL` (for Capacitor pointing at deployed HTTPS API).
4. **Mobile store signing** (when ready for Play Store / App Store): add release keystore SHA-256 fingerprint to `assetlinks.json`, Apple Team ID to `apple-app-site-association`, and configure Xcode Associated Domains (`applinks:<domain>`).
