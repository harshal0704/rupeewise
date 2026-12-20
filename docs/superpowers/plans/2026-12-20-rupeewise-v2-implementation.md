# RupeeWise v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild RupeeWise into a secure, mobile-first, Jupiter-style Indian personal finance PWA + Capacitor Android/iOS app — fixing every existing bug across all 20 screens + legal pages and adding genuinely useful Indian wealth features (Safe-to-Spend, Quick-Add SMS/NL parser, Subscription & Leak Detector, Split Expenses, Bank/Broker CSV Importer, Emergency Runway, 5-Pillar Health Score, Privacy Mode, Direct-vs-Regular MF Drag, Step-Up SIP, Dividends/Splits, Rebalancing, Tax-Loss Harvesting & ₹1.25L LTCG room, HRA/Breakeven/ITR selector, Loan/EMI Avalanche/Snowball, FIRE, CTC→In-Hand, Habit Challenges, and AI Morning/EOD Brief) — backed by Neon Postgres, Neon Auth (Email/Password, Google OAuth, Email OTP), and Vercel Serverless `/api/*`.

**Architecture:** Single React 19 + Vite 6 + Tailwind v4 frontend packaged simultaneously as a Workbox PWA and Capacitor 9.2 native shell (`BrowserRouter`, code-split routes, semantic light/dark CSS tokens). All app data, external market/MF/RSS fetches, AI calls, signed uploads, account deletion, and alert crons execute in Vercel Serverless Functions (`/api/*`) using `@neondatabase/serverless` and `jose` JWKS JWT verification against Neon Auth (`@neon/neon-js` with `BetterAuthReactAdapter()`). Pure deterministic math lives in `lib/` and is verified with Vitest 5.

**Tech Stack:** React 19.2, TypeScript 5.8, Vite 6.2, Tailwind CSS 4.3.5 (`@tailwindcss/vite`), React Router 7.12 (`BrowserRouter`), Neon Postgres (`@neondatabase/serverless@1.2.2`), Neon Auth (`@neon/neon-js@0.10.3`), `@vercel/node@42.0.1`, `@vercel/blob@3.0.0`, `jose@6.3.1`, `zod@4.6.7`, `fast-xml-parser@5.12.1`, `vite-plugin-pwa@2.0.0`, `@capacitor/{core,cli,android,ios}@9.2.0`, `@capacitor/{app,browser,status-bar,splash-screen,preferences}@9.0.2`, `@capacitor/haptics@9.0.0`, `vitest@5.1.2`.

**Spec:** `docs/superpowers/specs/2026-12-20-rupeewise-v2-architecture.md`

## Global Constraints

- One codebase: installable PWA + Capacitor 9.2 native shell (`android/` + `ios/`), `appId: 'app.rupeewise.mobile'`, `server.androidScheme: 'https'`.
- Zero API keys or secrets in the browser bundle (`vite.config.ts` must not `define` secret env vars; grep `dist/` confirms zero key prefixes).
- Zero public CORS proxies (`corsproxy.io`, `allorigins.win`, `codetabs.com`).
- Zero fake live market prices — upstream failures return `{ price: null, status: 'unavailable', lastKnown?: { price, asOf } }`.
- Neon Auth supports: Email + Password (verification + reset), Google OAuth (Web + App/Universal Links), Email OTP. Open signup — no `'blackrock'` invite code.
- Fresh start on Neon (no Supabase migration script required).
- Default theme is `obsidian` (dark premium gold/emerald); all 5 themes (`obsidian`, `midnight`, `aurora`, `porcelain`, `alabaster`) must pass readable contrast with zero hardcoded `text-white` / `bg-zinc-*` / `border-zinc-*` classes in components.
- All currency figures use `en-IN` grouping and `tabular-nums`, respect global Privacy Mode blur, and display `$` for US stocks vs `₹` for Indian NSE/BSE/MF.
- All user-owned tables use `user_id uuid NOT NULL` with `ON DELETE CASCADE` and RLS policies using `auth.uid()`.
- No native `alert()`, `confirm()`, or `prompt()`; no `localStorage.clear()` anywhere; no invasive Android `READ_SMS` permission (paste/NL only).
- Sample data is strictly opt-in (`is_sample = true`), visibly badged, and 1-click removable.
- Initial gzipped JS bundle target: `<250 KB` via `React.lazy()` route splitting.

## Review Focus

1. **Equity capital gains + Section 87A rebate edge case:** A salaried user with ₹10,75,000 salary + ₹2,00,000 equity STCG (FY 2026-27) gets ₹0 slab tax after 87A rebate **but must still owe 20% STCG + 4% cess = ₹41,600** — 87A never wipes out special-rate gains (pinned in Task 3).
2. **Authenticated Neon Auth user with `profile === null` or `onboarding_completed = false`:** Refreshing `/` or deep-linking to `/portfolio` must deterministically redirect to `/onboarding`, never render an uninitialized Dashboard (pinned in Task 10).
3. **Upstream Yahoo Finance / `api.mfapi.in` timeout or HTTP 429 during market hours:** APIs must fall back to the last `market_cache` row marked `{ isStale: true, asOf }`, or `{ price: null, status: 'unavailable' }` on cache miss — never return fabricated numbers (pinned in Task 7).
4. **Malicious Markdown or RSS URLs (`javascript:alert(1)`, `data:text/html,...`):** Both `markdownRenderer.tsx` and `/api/news` must strip non-`http:`/`https:` schemes (pinned in Task 2 and Task 7).
5. **Cold-launch Google OAuth redirect & Android hardware back button in Capacitor:** Returning from Google via App Link (`https://<domain>/auth/callback?...`) must hydrate the session without losing the route, and back-button inside an open bottom sheet must close the sheet before popping history (pinned in Task 17).
6. **Pasted Indian bank SMS & HRA/LTCG edge cases:** `parseQuickExpense()` must reject OTP messages (`"Your OTP is 482910"`) so users never accidentally log an OTP as a ₹4,82,910 debit, and `calculateHRAExemption()` must return `0` when `rentPaid <= 0.1 * basicSalary` and apply `50%` metro vs `40%` non-metro correctly (pinned in Task 2 and Task 3).

---

### Task 1: Baseline Snapshot, Build Fix, Secret Removal & Tooling

**Files:**
- Create: `.gitattributes`, `vitest.config.ts`
- Modify: `package.json`, `vite.config.ts`, `index.html`, `index.tsx`, `tsconfig.json`
- Modify: `components/Portfolio.tsx:272-473` (fix broken JSX ternary fragment)
- Delete: `components/InvestmentSimulator.tsx`, `components/StockMarketSimulator.tsx`, `services/marketstack.ts`
- Modify: `services/finnhub.ts` (remove hardcoded key literal `'cpt0031r01qi49k7c800cpt0031r01qi49k7c80g'`)

**Interfaces:**
- Consumes: existing repo state (dirty uncommitted work in `App.tsx`, `README.md`, `components/Layout.tsx`, `components/Portfolio.tsx`, `components/Settings.tsx`, `index.css`, plus untracked `OptionsSimulator.tsx`, `PaperTradingJournal.tsx`, `PriceAlertManager.tsx`, `enhanced_schema.sql`).
- Produces: working `npm run test`, `npm run typecheck`, `npm run build` with Tailwind CSS v4 compiled at build time and zero leaked secrets in `vite.config.ts`.

- [ ] **Step 1: Snapshot existing uncommitted changes on a backup branch**

Create `backup/pre-v2-dirty` with current working tree committed (excluding `.serena/`), then branch `feat/rupeewise-v2` from `main` and bring over intentional changes (`OptionsSimulator.tsx`, `PaperTradingJournal.tsx`, `PriceAlertManager.tsx`, `enhanced_schema.sql`, `Portfolio.tsx`, `Settings.tsx`, `App.tsx`, `Layout.tsx`, `index.css`). Confirm before discarding anything in `README.md`.

- [ ] **Step 2: Add `.gitattributes` (`* text=auto eol=lf`) and install verified dependencies**

- Dependencies: `@neon/neon-js@0.10.3`, `@neondatabase/serverless@1.2.2`, `@vercel/blob@3.0.0`, `jose@6.3.1`, `zod@4.6.7`, `fast-xml-parser@5.12.1`
- DevDependencies: `tailwindcss@4.3.5`, `@tailwindcss/vite@4.3.5`, `@vercel/node@42.0.1`, `vitest@5.1.2`, `vite-plugin-pwa@2.0.0`
- Scripts: `"typecheck": "tsc --noEmit"`, `"test": "vitest run"`, `"test:watch": "vitest"`, `"db:migrate": "node --experimental-strip-types db/migrate.ts"`.

- [ ] **Step 3: Fix `vite.config.ts`, `index.html`, `index.tsx`, `vitest.config.ts`**

Remove the `define: { 'process.env.*' }` secret injection block in `vite.config.ts`, add `tailwindcss()` plugin and `/api` dev proxy (`http://localhost:3001`). Remove `cdn.tailwindcss.com`, inline `tailwind.config`, and `<link rel="stylesheet" href="/index.css">` from `index.html`; add `viewport-fit=cover`. Import `./index.css` in `index.tsx`. Configure `vitest.config.ts` with `@` alias.

- [ ] **Step 4: Fix `Portfolio.tsx:272-473` JSX fragment, delete dead duplicates, strip hardcoded Finnhub key**

Wrap the non-empty ternary branch in `<>...</>`. Delete `InvestmentSimulator.tsx`, `StockMarketSimulator.tsx`, `services/marketstack.ts`. Remove hardcoded key literal in `services/finnhub.ts:3`.

- [ ] **Step 5: Verify build & secret scan**

Run: `npm run typecheck && npm run build && grep -rn "cpt0031r01qi49k7c800\|GEMINI_API_KEY\|VITE_GROQ_API_KEY" dist/ || echo "CLEAN"`
Expected: `vite build` succeeds, grep prints `CLEAN`.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "chore: establish v2 build baseline, tailwind v4, vitest, remove secrets"
```

---

### Task 2: Pure Format, Security, Parsers, Holidays & Core Math Libraries (TDD)

**Files:**
- Create: `lib/format.ts`, `lib/holidays.ts`, `lib/expenseParser.ts`, `lib/mappers.ts`, `lib/validators.ts`, `lib/portfolioMath.ts`, `lib/optionsMath.ts`, `lib/simulationMath.ts`
- Modify: `services/markdownRenderer.tsx` (enforce `safeUrl()` + semantic theme tokens)
- Test: `tests/lib/format.test.ts`, `tests/lib/expenseParser.test.ts`, `tests/lib/portfolioMath.test.ts`, `tests/lib/optionsMath.test.ts`, `tests/lib/simulationMath.test.ts`, `tests/lib/mappers.test.ts`

**Interfaces:**
- Produces:
  - `formatINR(amount: number, opts?: { compact?: boolean; signed?: boolean; currency?: 'INR' | 'USD' }): string`
  - `safeUrl(raw: string): string | null` (allows only `http:` and `https:`)
  - `getNseMarketStatus(now?: Date): { status: 'open' | 'pre_open' | 'closed' | 'holiday'; label: string; nextOpenLabel: string }` (uses `lib/holidays.ts` NSE holiday list for 2025–2027)
  - `isMarketOpenIST(now?: Date): boolean`
  - `parseQuickExpense(text: string): { merchant: string; amount: number; type: 'debit' | 'credit'; paymentMethod: Transaction['paymentMethod']; category: string; date?: string } | null` (handles NL `"uber 280"` and Indian bank SMS `"Rs.450.00 debited from A/c XX1234 to SWIGGY via UPI"`, **rejects OTPs/balance-only alerts!**)
  - `detectSubscriptions(transactions: Transaction[]): { merchant: string; avgAmount: number; cadenceDays: number; annualCost: number; priceHikedPct: number | null; lastDate: string }[]`
  - `BANK_CSV_PRESETS` (`hdfc`, `icici`, `sbi`, `axis`, `kotak`, `zerodha_tradebook`, `groww_trades`) + `parseBankCsv(csvText: string, presetId: string): ParsedImportRow[]` + `computeTransactionHash(row): string`
  - `computeXIRR(cashflows: { amount: number; date: Date }[]): number | null`
  - `computeHoldingMetrics(h: { quantity: number; avgPrice: number; currentPrice: number | null }): HoldingMetrics`
  - `analyzePortfolioConcentration(holdings: EnrichedHolding[]): { sectorWeights: { sector: string; pct: number }[]; warnings: string[]; rebalanceHints: { symbol: string; currentPct: number; targetPct: number; deltaInr: number }[] }`
  - `computeTradeExpectancy(trades: PaperTrade[]): { winRate: number; avgWin: number; avgLoss: number; expectancy: number; totalPnl: number }` (`long` + `short`!)
  - `analyzeOptionsStrategy(legs: OptionLeg[], spot: number): { payoffSeries: { price: number; pnl: number }[]; maxProfit: number | 'Unlimited'; maxLoss: number | 'Unlimited'; breakevens: number[] }`
  - `computeBacktestMetrics(equityCurve: number[], riskFreeRateAnnual?: number): { totalReturnPct: number; cagrPct: number; annualizedSharpe: number; maxDrawdownPct: number }`
  - `runMonteCarlo(params: { startValue: number; driftAnnual: number; volAnnual: number; years: number; paths: number; seed?: number }): { p10: number[]; p50: number[]; p90: number[]; medianFinal: number }` (`paths` default `1000`, `u1 >= 1e-12`)
  - `mapExtractedItrData(raw: Record<string, unknown>): ITRDocument['extractedData']`
  - Zod schemas in `lib/validators.ts` covering all inputs incl. `loanInputSchema`, `splitInputSchema`, `challengeInputSchema`.

- [ ] **Step 1: Write failing tests across all 6 test files**

Pin **Review Focus #4** (`safeUrl('javascript:alert(1)') === null`, `data:` rejected), **Review Focus #6** (`parseQuickExpense('Your OTP for HDFC login is 482910') === null`, `parseQuickExpense('Spent Rs.450.50 at Swiggy via UPI')` returns `{ amount: 450.5, merchant: 'Swiggy', paymentMethod: 'UPI', type: 'debit', category: 'Food' }`, `parseQuickExpense('uber 280')` works), `detectSubscriptions` detects 3 monthly ₹649 Netflix debits (`annualCost === 7788`) and flags a hike to ₹799, `parseBankCsv` handles HDFC quoted amounts & commas, `getNseMarketStatus` flags Republic Day/Diwali/weekends `'holiday'`/`'closed'`, `computeHoldingMetrics` avoids zero-div NaN, `computeTradeExpectancy` handles short profits & weighted expectancy, `analyzeOptionsStrategy` matches Long Straddle (`-18`, `'Unlimited'`, `[82, 118]`) & Bull Call Spread (`-6`, `4`, `[106]`), `runMonteCarlo` produces deterministic finite quantiles, `mapExtractedItrData` normalizes `snake_case → camelCase`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/lib/`
Expected: FAIL.

- [ ] **Step 3: Implement all 8 `lib/` modules and harden `services/markdownRenderer.tsx`**

Use `safeUrl()` (render plain text when `null`) and semantic tokens in `services/markdownRenderer.tsx`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/lib/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/ services/markdownRenderer.tsx tests/lib/ && git commit -m "feat: add pure math, parsers, NSE holiday calendar, CSV presets, and safe markdown"
```

---

### Task 3: Deterministic Indian Tax Engine, HRA, Breakeven, ITR Selector & TLH Scanner (TDD)

**Files:**
- Create: `lib/taxEngine.ts`
- Modify: `types.ts` (align `TaxEstimate`, `ITRDocument.extractedData`, add `Loan`, `SplitEntry`, `Challenge`, `HealthScoreBreakdown`)
- Test: `tests/lib/taxEngine.test.ts`

**Interfaces:**
- Consumes: `IncomeBreakdown`, `DeductionBreakdown`, `EnrichedHolding` from `types.ts`.
- Produces:
  - `SUPPORTED_FYS = ['2024-25', '2025-26', '2026-27'] as const`, `DEFAULT_FY = '2026-27'`
  - `getStandardDeduction(fy, regime, isSalaried): number`
  - `calculateTaxEstimate(income, deductions, fy?, opts?): TaxComparisonResult`
  - `getAdvanceTaxSchedule(totalTax, fy, asOf?): AdvanceTaxInstallment[]`
  - `getMonthlyTdsSchedule(annualTax, fy): { month: string; tds: number; cumulative: number }[]`
  - `calculateHRAExemption(input: { basicSalaryAnnual: number; daAnnual?: number; hraReceivedAnnual: number; rentPaidAnnual: number; isMetro: boolean }): { exempt: number; taxable: number; rules: { label: string; value: number }[] }`
  - `findRegimeBreakevenDeduction(income: IncomeBreakdown, fy?: FinancialYear, isSalaried?: boolean): number | null` (binary search returning exact Old Regime deductions needed to beat New Regime!)
  - `recommendITRForm(answers: { hasSalary: boolean; hasBusiness: boolean; hasCapitalGains: boolean; hasMultipleProperties: boolean; hasForeignAssets: boolean; presumptive44AD: boolean; totalIncome: number }): { form: 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4'; reasons: string[]; checklist: string[] }`
  - `scanTaxLossHarvesting(holdings: { symbol: string; name: string; quantity: number; avgPrice: number; currentPrice: number | null; acquiredAt?: string; assetType: string }[], realizedLtcgYtd: number, asOf?: Date): { ltcgExemptionUsed: number; ltcgRoomRemaining: number; candidates: { symbol: string; holdingTerm: 'STCG' | 'LTCG' | 'unknown'; unrealizedLoss: number; estimatedTaxSaved: number }[]; totalPotentialSavings: number }`

- [ ] **Step 1: Write failing tests in `tests/lib/taxEngine.test.ts`**

Pin **Review Focus #1** & **#6**:
- Salaried ₹12,75,000 FY `2026-27` → New Regime `totalTax === 0`.
- Salaried ₹12,85,000 FY `2026-27` → marginal relief caps tax before cess at `₹10,000`.
- **Review Focus #1:** Salaried ₹10,75,000 + `stcg: 200000` FY `2026-27` → `slabTax === 0`, `stcgTax === 40000`, `cess === 1600`, `totalTax === 41600`.
- `ltcg: 225000` FY `2026-27` → `ltcgTax === 12500`; `ltcg: 100000` FY `2024-25` → `0`.
- Surcharge capped at `15%` on equity STCG/LTCG for ₹6Cr earner.
- `getAdvanceTaxSchedule(100000, '2026-27', new Date('2026-12-20'))` marks Q4 `'upcoming'`.
- `getMonthlyTdsSchedule(120005, '2026-27')` sums exactly to `120005`, deterministic.
- **Review Focus #6:** `calculateHRAExemption` returns `0` when `rentPaidAnnual <= 0.1 * basicSalaryAnnual`; computes `50%` metro vs `40%` non-metro properly.
- `findRegimeBreakevenDeduction` returns exact break-even deduction value where `oldTotalTax <= newTotalTax` for ₹18L salary.
- `recommendITRForm` picks `ITR-2` when `hasCapitalGains: true` (even if salary ≤ ₹50L), `ITR-3` for `hasBusiness: true` non-presumptive.
- `scanTaxLossHarvesting` computes `ltcgRoomRemaining === 82400` when `realizedLtcgYtd === 42600` and classifies `<365d` equity loss as `STCG` (`20%` offset) vs `>365d` as `LTCG` (`12.5%`).

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/lib/taxEngine.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/taxEngine.ts` and update `types.ts`**
- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/lib/taxEngine.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/taxEngine.ts types.ts tests/lib/taxEngine.test.ts && git commit -m "feat: add accurate Indian tax engine, HRA, breakeven, ITR selector, and TLH scanner"
```

---

### Task 4: Personal Wealth & Planning Calculators (TDD)

**Files:**
- Create: `lib/wealthTools.ts`
- Test: `tests/lib/wealthTools.test.ts`

**Interfaces:**
- Produces:
  - `computeSafeToSpend(input: { liquidCash: number; upcomingCommitments30d: number; remainingBudgets: number; bufferAmount?: number }): { amount: number; status: 'healthy' | 'tight' | 'deficit'; breakdown: { label: string; value: number }[] }`
  - `computeEmergencyRunway(liquidCash: number, avgMonthlyEssentialSpend: number, incomeType: 'salaried' | 'freelance' | 'business' | 'student'): { months: number; targetMonths: number; shortfall: number; pct: number }` (`6` months salaried, `9` freelance/business, `3` student)
  - `computeHealthScore(input: { savingsRatePct: number; runwayMonths: number; targetRunwayMonths: number; debtToIncomePct: number; topHoldingPct: number; taxOptimized: boolean }): { total: number; pillars: { id: string; label: string; score: number; max: number; action: string }[] }` (`0–100`, 5 × 20-point pillars)
  - `calculateCtcToInHand(input: { annualCtc: number; basicPct?: number; variablePct?: number; employerPfAnnual?: number; gratuityPct?: number; professionalTaxAnnual?: number; fy?: FinancialYear; regime?: 'Old' | 'New' }): { monthlyInHand: number; annualNet: number; deductions: { label: string; annual: number }[] }` (reuses `lib/taxEngine.ts`!)
  - `simulateLoanPayoff(input: { principal: number; annualRatePct: number; emi: number; extraMonthly?: number; extraEmisPerYear?: number }): { months: number; totalInterest: number; baseMonths: number; baseInterest: number; monthsSaved: number; interestSaved: number; schedule: { month: number; balance: number }[] }`
  - `compareDebtStrategies(loans: { name: string; balance: number; annualRatePct: number; minEmi: number }[], extraMonthlyBudget: number): { avalanche: { months: number; totalInterest: number; order: string[] }; snowball: { months: number; totalInterest: number; order: string[] }; interestSavedWithAvalanche: number }`
  - `computeDirectVsRegularDrag(input: { monthlySip: number; years: number; grossReturnPct: number; regularTerPct: number; directTerPct: number }): { directValue: number; regularValue: number; commissionLost: number }`
  - `computeStepUpSip(input: { initialMonthlySip: number; stepUpPctAnnual: number; years: number; expectedReturnPct: number; inflationPct: number }): { invested: number; flatFutureValue: number; stepUpFutureValue: number; realPurchasingPower: number; series: { year: number; invested: number; flat: number; stepUp: number; real: number }[] }`
  - `computeFirePlan(input: { monthlyExpenseToday: number; currentCorpus: number; monthlyInvestment: number; inflationPct: number; expectedReturnPct: number; safeWithdrawalRatePct?: number }): { fireNumberToday: number; leanFire: number; fatFire: number; yearsToFire: number | null; futureFireNumber: number }`

- [ ] **Step 1: Write failing tests in `tests/lib/wealthTools.test.ts`**

Assert exact scenarios: `computeSafeToSpend` handles deficit cleanly; `computeEmergencyRunway` targets `9` months for freelance vs `6` for salaried; `computeHealthScore` always clamps `0..100`; `calculateCtcToInHand` reconciles gross − PF − PT − Tax === annualNet; `simulateLoanPayoff` with `1 extra EMI/year` cuts a 20yr 8.5% ₹50L loan dramatically with exact `interestSaved > 0`; `compareDebtStrategies` guarantees `avalanche.totalInterest <= snowball.totalInterest`; `computeDirectVsRegularDrag` proves 1% TER drag on ₹15k/mo over 20yr at 12% costs > ₹15L; `computeFirePlan` handles already-FI (`yearsToFire === 0`) and unreachable (`null`).

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/lib/wealthTools.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/wealthTools.ts`**
- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/lib/wealthTools.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/wealthTools.ts tests/lib/wealthTools.test.ts && git commit -m "feat: add Safe-to-Spend, Health Score, CTC, EMI, MF drag, Step-Up SIP, and FIRE calculators"
```

---

### Task 5: Unified Neon Postgres Schema & Migration Runner

**Files:**
- Create: `db/migrations/0001_init.sql` (`profiles`, `user_preferences` [incl. `privacy_mode`], `bank_accounts`, `loans`, `transactions` [incl. `external_hash`, `is_sample`], `split_entries`, `budgets`, `recurring_transactions`, `goals`, `portfolio_holdings` [incl. `acquired_at`, `target_allocation_pct`, `scheme_code`], `portfolio_snapshots` [incl. `cash_balance`, `liabilities`, `net_worth`], `watchlist`, `price_alerts`, `paper_trades`, `strategies`)
- Create: `db/migrations/0002_v2_features.sql` (`tax_records`, `itr_documents`, `invoices`, `chat_messages` w/ `session_id`, `courses` w/ `UNIQUE(user_id, title)`, `challenges`, `notifications`, `market_cache`, `securities_catalog` w/ `pg_trgm`, `ai_usage_log`, `schema_migrations`)
- Create: `db/migrations/0003_rls.sql` (RLS + complete `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies via `auth.uid()`, incl. `chat_messages` DELETE & `courses` UPDATE; shared non-PII tables locked to server role)
- Create: `db/migrate.ts`
- Delete: `supabase_schema.sql`, `enhanced_schema.sql`, `ca_schema_update.sql`, `schema_repair.sql`, `schema_updates.sql`

**Interfaces:**
- Consumes: Neon Postgres `neon_auth.user(id)` (`uuid`). Verify column type on dev branch before running FK constraints.
- Produces: complete reconciled schema matching Spec Section 6.

- [ ] **Step 1: Write `db/migrations/0001_init.sql`, `0002_v2_features.sql`, `0003_rls.sql`**
- [ ] **Step 2: Write idempotent `db/migrate.ts` using `@neondatabase/serverless`**
- [ ] **Step 3: Validate SQL against Neon dev branch (`npm run db:migrate && npm run db:migrate`) or static table audit if DB URL not yet provisioned**
- [ ] **Step 4: Remove legacy Supabase SQL files and commit**

```bash
git rm supabase_schema.sql enhanced_schema.sql ca_schema_update.sql schema_repair.sql schema_updates.sql
git add db/ && git commit -m "feat: add unified Neon Postgres migrations, new v2 tables, and RLS policies"
```

---

### Task 6: Vercel API Foundation (`api/_lib/*`) & `vercel.json`

**Files:**
- Create: `api/_lib/db.ts`, `api/_lib/auth.ts`, `api/_lib/http.ts`, `api/_lib/cache.ts`, `api/_lib/rateLimit.ts`, `api/health.ts`
- Modify: `vercel.json` (exclude `/api/*` and `/.well-known/*` from SPA rewrite, set security headers + `application/json` for `apple-app-site-association`, define `crons`)
- Test: `tests/api/auth.test.ts`, `tests/api/http.test.ts`

**Interfaces:**
- Produces: `getDb()`, `verifyAuth()`, `requireAuth()`, `parseBody()`, `withHandler()`, `getCached()`, `setCached()`, `checkRateLimit()`.

- [ ] **Step 1: Write failing tests (`tests/api/auth.test.ts`, `tests/api/http.test.ts`) using ephemeral `jose` Ed25519 JWKS**
- [ ] **Step 2: Run tests to verify failure (`npx vitest run tests/api/`)**
- [ ] **Step 3: Implement `api/_lib/{db,auth,http,cache,rateLimit}.ts`, `api/health.ts`, and update `vercel.json`**
- [ ] **Step 4: Run tests to verify pass**
- [ ] **Step 5: Commit**

```bash
git add api/_lib/ api/health.ts vercel.json tests/api/ && git commit -m "feat: add Vercel API foundation with JWKS JWT verification and Neon cache"
```

---

### Task 7: Real Indian Market, Corporate Actions, AMFI MF & News APIs

**Files:**
- Create: `api/_lib/marketProviders.ts`
- Create: `api/market/indices.ts`, `api/market/quote.ts`, `api/market/history.ts`, `api/market/actions.ts`, `api/market/search.ts`
- Create: `api/mf/search.ts`, `api/mf/[code].ts`
- Create: `api/news.ts`
- Test: `tests/api/market.test.ts`, `tests/api/news.test.ts`

**Interfaces:**
- Consumes: `api/_lib/{http,cache,rateLimit}.ts`, `isMarketOpenIST` & `safeUrl` from `lib/format.ts`.
- Produces: standardized quote payload (with `asOf`, `source`, `isStale`, `status: 'live' | 'delayed' | 'last_close' | 'unavailable'`), corporate actions (`dividends[]`, `splits[]` from Yahoo `events=div,splits`), official AMFI NAVs (`api.mfapi.in`), and sanitized RSS news (`fast-xml-parser`).

- [ ] **Step 1: Write failing tests covering Review Focus #3 (429 stale fallback + empty cache `unavailable`, zero fake numbers) and Review Focus #4 (XSS RSS link stripping & headline dedup)**
- [ ] **Step 2: Run tests to verify failure**
- [ ] **Step 3: Implement `api/_lib/marketProviders.ts` and all 8 endpoints**
- [ ] **Step 4: Run tests to verify pass (`npx vitest run tests/api/market.test.ts tests/api/news.test.ts`)**
- [ ] **Step 5: Commit**

```bash
git add api/_lib/marketProviders.ts api/market/ api/mf/ api/news.ts tests/api/ && git commit -m "feat: add cached NSE/BSE, corporate actions, AMFI MF, and sanitized RSS news APIs"
```

---

### Task 8: Core Personal Finance, Loans, Splits, Health Score, Challenges, Tax Harvest & Account APIs

**Files:**
- Create: `api/bootstrap.ts`, `api/profile.ts`, `api/preferences.ts`, `api/sample-data.ts`
- Create: `api/account/index.ts`, `api/account/export.ts`
- Create: `api/accounts.ts`, `api/loans.ts`, `api/transactions.ts`, `api/splits.ts`, `api/budgets.ts`, `api/recurring.ts`, `api/goals.ts`
- Create: `api/health-score.ts`, `api/challenges.ts`
- Create: `api/portfolio.ts`, `api/watchlist.ts`, `api/paper-trades.ts`, `api/alerts.ts`, `api/strategies.ts`
- Create: `api/tax/records.ts`, `api/tax/harvest.ts`, `api/tax/itr.ts`, `api/tax/invoices.ts`
- Create: `api/courses.ts`, `api/chat.ts`, `api/notifications.ts`
- Test: `tests/api/account.test.ts`, `tests/api/transactions.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `parseBody`, `getDb`, `lib/validators.ts`, `lib/mappers.ts`, `lib/wealthTools.ts`, `lib/taxEngine.ts`, `api/_lib/marketProviders.ts`.
- Produces: complete authenticated REST API in Spec Section 7. `DELETE /api/account` requires `{ confirm: 'DELETE' }`, deletes DB rows & blobs, and calls Neon Auth Admin REST API. `POST /api/sample-data` seeds realistic 90-day Indian salary profile incl. accounts, loan, transactions, subscriptions, holdings w/ `acquired_at`, goals, budgets, recurring SIPs/EMIs, and FY 2026-27 tax draft (`is_sample = true`).

- [ ] **Step 1: Write failing tests for `DELETE /api/account`, `POST /api/transactions` (spoofed `userId` ignored, bulk `external_hash` dedup), and `GET /api/tax/harvest`**
- [ ] **Step 2: Run tests to verify failure**
- [ ] **Step 3: Implement all CRUD and domain aggregation handlers**
- [ ] **Step 4: Run tests and typecheck (`npx vitest run tests/api/ && npm run typecheck`)**
- [ ] **Step 5: Commit**

```bash
git add api/ tests/api/ && git commit -m "feat: add authenticated Neon CRUD, loans, splits, health score, TLH, and account APIs"
```

---

### Task 9: Server-Side AI Gateway, Morning/EOD Brief, Document Parsing, Signed Uploads & Cron Jobs

**Files:**
- Create: `api/_lib/ai.ts`
- Create: `api/ai/chat.ts`, `api/ai/brief.ts`, `api/ai/categorize.ts`, `api/ai/parse-document.ts`, `api/ai/screener.ts`
- Create: `api/uploads/sign.ts`
- Create: `api/cron/check-alerts.ts`, `api/cron/snapshot-portfolio.ts`
- Test: `tests/api/ai.test.ts`, `tests/api/crons.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `checkRateLimit`, `getDb`, `getQuotes` / `getMutualFundNav` / `fetchNews`.
- Produces: server-side Groq/Gemini gateway (non-deprecated env-configurable models, Zod-validated JSON, `ai_usage_log` rate limiting, optional session-only `x-user-ai-key` BYOK header); `/api/ai/brief` synthesizing holdings movers + triggered alerts + upcoming SIPs/EMIs + 3 Indian headlines; `/api/cron/snapshot-portfolio` persisting `cash_balance`, `liabilities`, and `net_worth`; `/api/cron/check-alerts` evaluating `price_alerts` and inserting `notifications`.

- [ ] **Step 1: Write failing tests for cron `CRON_SECRET` guard + alert trigger transitions and AI rate limit (`429`)**
- [ ] **Step 2: Run tests to verify failure**
- [ ] **Step 3: Implement AI gateway, brief, upload signing, and cron endpoints**
- [ ] **Step 4: Run tests to verify pass**
- [ ] **Step 5: Commit**

```bash
git add api/_lib/ai.ts api/ai/ api/uploads/ api/cron/ tests/api/ && git commit -m "feat: add server AI gateway, morning brief, signed uploads, and alert/net-worth crons"
```

---

### Task 10: Client Auth Layer (Neon Auth), Typed API Client & Strict Route Guards

**Files:**
- Create: `services/authClient.ts` (`@neon/neon-js` + `BetterAuthReactAdapter()`), `services/apiClient.ts`, `services/aiClient.ts`
- Delete: `services/supabaseClient.ts`, `services/yahooFinance.ts`, `services/eodhdService.ts`, `services/msnFinance.ts`, `services/alphaVantage.ts`, `services/finnhub.ts`, `services/cloudinaryService.ts`, `services/newsService.ts`, `services/screenerService.ts`, `services/geminiService.ts`
- Rewrite: `services/api.ts` (typed wrapper over `/api/*`)
- Modify: `context/AuthContext.tsx`, `context/NotificationContext.tsx` (persisted via `/api/notifications`), `context/ThemeContext.tsx` (synced w/ `/api/preferences`, `<meta name="theme-color">`, privacy-mode state!)
- Modify: `App.tsx` (`BrowserRouter`, route-level `React.lazy()` + `Suspense`, strict `ProtectedRoute` / `PublicRoute`, `/auth/callback`, `/reset-password`)
- Test: `tests/components/routeGuards.test.ts`

**Interfaces:**
- Produces: `authClient`, `apiClient`, `resolveRouteGuard()`, `useAuth()` (incl. `privacyMode` & `togglePrivacyMode`).

- [ ] **Step 1: Inspect installed `@neon/neon-js@0.10.3` exports for exact OTP/reset/verify method names; write failing tests for `resolveRouteGuard()` (Review Focus #2)**
- [ ] **Step 2: Run test to verify failure**
- [ ] **Step 3: Implement auth/API/AI clients, update contexts & `App.tsx`, delete legacy browser-secret/CORS-proxy files**
- [ ] **Step 4: Uninstall `@supabase/supabase-js`, `@google/generative-ai`, `react-markdown`, `remark-gfm`; verify `grep -rn "supabase" components/ context/ services/ App.tsx` is empty and tests/typecheck pass**
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: migrate auth to Neon Auth (Better Auth), add typed API client, and split routes"
```

---

### Task 11: Auth Screens & 5-Step Jupiter-Style Onboarding

**Files:**
- Modify: `components/Login.tsx` (open signup, Email+Password, Google OAuth, Email OTP tab w/ 6-digit code & 60s resend cooldown, Forgot Password, honest copy, no `'blackrock'` or `/noise.png`)
- Create: `components/AuthCallback.tsx`, `components/ResetPassword.tsx`
- Modify: `components/Onboarding.tsx` (5 steps: 1. Identity & Photo → 2. Monthly Money Snapshot [`income_type`, `monthly_income`, optional cash balance] → 3. Goals & Risk Level → 4. Tax FY `2026-27`/Regime & Theme → 5. Ready Launchpad w/ opt-in Sample Data toggle + Notification prompt; autosaved draft per `user.id`; visible error feedback; zero API-key inputs)

- [ ] **Step 1: Rewrite `Login.tsx`, add `AuthCallback.tsx` and `ResetPassword.tsx`**
- [ ] **Step 2: Rewrite `Onboarding.tsx` into 5 mobile-first steps wired to `PUT /api/profile` & optional `POST /api/sample-data`**
- [ ] **Step 3: Verify `npm run typecheck && npm run build` and `grep -rn "blackrock" components/` is empty**
- [ ] **Step 4: Commit**

```bash
git add components/Login.tsx components/AuthCallback.tsx components/ResetPassword.tsx components/Onboarding.tsx && git commit -m "feat: implement open Neon Auth flows (password, Google, OTP) and 5-step onboarding"
```

---

### Task 12: Jupiter-Style Design System, UI Primitives & App Shell

**Files:**
- Modify: `index.css` (Tailwind v4 `@import "tailwindcss";`, `@theme` semantic variables for all 5 themes, `.tabular-nums`, `.privacy-blur` utility, light-theme overrides for inputs/scrollbars/bottom dock, safe-area helpers)
- Create: `lib/native.ts` (minimal no-op web stub exporting `triggerHaptic`, `syncNativeChrome`, replaced with Capacitor 9.2 implementation in Task 17)
- Create: `components/ui/Sheet.tsx`, `ConfirmSheet.tsx`, `Toast.tsx`, `CommandPalette.tsx`, `FreshnessBadge.tsx`, `AmountText.tsx`, `MarketStatusPill.tsx`, `EmptyState.tsx`, `Skeleton.tsx`
- Create: `context/DialogContext.tsx` (`toast`, `confirm`)
- Modify: `components/Layout.tsx` (5-slot mobile bottom bar: `Home`, `Money`, `Invest`, `Goals`, `Coach`; mobile notification bottom sheet; desktop notification popover; working `⌘K`/`Ctrl+K` Command Palette; **Privacy Mode eye toggle**; **Live IST Market Status pill**; fix `primsary` typo, sidebar margins, root `overflow-hidden` sticky bug, `user?.name` bug, replace `ui-avatars.com` w/ initials avatar)
- Modify: `components/TradingViewChart.tsx`, `components/TickerTape.tsx`, `components/Logo.tsx` (sync chart/ticker theme, remove unused `hideText`)

- [ ] **Step 1: Upgrade `index.css` to Tailwind v4 semantic tokens for all 5 themes + `.privacy-blur`**
- [ ] **Step 2: Create `lib/native.ts` stub, `components/ui/*`, and `context/DialogContext.tsx`**
- [ ] **Step 3: Refactor `Layout.tsx`, `TradingViewChart.tsx`, `TickerTape.tsx`, `Logo.tsx`**
- [ ] **Step 4: Verify `npm run typecheck && npm run build`**
- [ ] **Step 5: Commit**

```bash
git add index.css lib/native.ts components/ui/ context/DialogContext.tsx components/Layout.tsx components/TradingViewChart.tsx components/TickerTape.tsx components/Logo.tsx && git commit -m "feat: build Jupiter-style Tailwind v4 design system, privacy blur, and 5-tab shell"
```

---

### Task 13: Home (`Dashboard`) & Money Hub (`ExpenseBook` + Quick-Add + Subscriptions + Splits + CSV)

**Files:**
- Modify: `components/Dashboard.tsx` (Hero Net Worth + **Safe-to-Spend card** + **Emergency Runway gauge** + **5-Pillar Financial Health Score** + **AI Morning/EOD Brief card** + real MTD vs prior month + year-safe chart keys + working `6M/1Y` selector + FY 2026-27 Tax Pulse + dismissible `"Sample Data"` banner + keyboard-accessible Quick Actions, no `window.location.hash`)
- Modify: `components/ExpenseBook.tsx` (4-tab Money Hub: `Transactions` [DESC fixed, search/filter, edit/delete, `amount > 0`, **Quick-Add NL / Paste-SMS sheet** + **Split/Shared expense toggle**], `Budgets` [MTD bars + burn-rate forecast], `Recurring & Leaks` [SIP/EMI/bill calendar + **Subscription & Leak Detector**], `Import` [**HDFC/ICICI/SBI/Axis/Kotak CSV importer** + AI statement parser w/ preview & dedup])

- [ ] **Step 1: Rebuild `Dashboard.tsx` wired to `/api/bootstrap`, `/api/health-score`, `/api/ai/brief`, and `lib/taxEngine.ts`**
- [ ] **Step 2: Rebuild `ExpenseBook.tsx` with Quick-Add SMS/NL, Subscriptions, Splits, Budgets, Recurring, and Bank CSV Importer**
- [ ] **Step 3: Verify `npm run typecheck` and clean grep (`alert(`, `confirm(`, `text-white`, `bg-zinc-`, `border-zinc-`)**
- [ ] **Step 4: Commit**

```bash
git add components/Dashboard.tsx components/ExpenseBook.tsx && git commit -m "feat: rebuild Home and Money Hub with Safe-to-Spend, Quick-Add, Subscriptions, Splits, and CSV import"
```

---

### Task 14: Goals Hub, Planning Calculators & Gamified FinancialTree

**Files:**
- Modify: `components/GoalPlanner.tsx` (tabs: `Pots/Goals` [icon/gradient cards, no dead Unsplash URLs, category/color/icon picker, zero-div guard, clamped dates, contribution log], `Loans & EMI` [Prepayment simulator + Avalanche vs Snowball comparator via `/api/loans`], `FIRE Planner` [inflation-adjusted Indian Lean/Standard/Fat FIRE], `CTC → In-Hand` [exact take-home breakdown])
- Modify: `components/FinancialTree.tsx` (valid pixel `viewBox` Bezier curves, mobile `overflow-x-auto`, milestones unlocked by real profile/goals/holdings + active **Habit Streaks & Money Challenges** via `/api/challenges`)

- [ ] **Step 1: Rebuild `GoalPlanner.tsx` with Pots, Loans/EMI optimizer, FIRE, and CTC→In-Hand calculators**
- [ ] **Step 2: Fix `FinancialTree.tsx` SVG paths, mobile scrolling, and wire real `/api/challenges` streaks**
- [ ] **Step 3: Verify `npm run typecheck` and clean grep (`source.unsplash`, `alert(`, `confirm(`, `text-white`, `bg-zinc-`)**
- [ ] **Step 4: Commit**

```bash
git add components/GoalPlanner.tsx components/FinancialTree.tsx && git commit -m "feat: upgrade Goals Hub with EMI optimizer, FIRE, CTC calculator, and live FinancialTree challenges"
```

---

### Task 15: Invest Hub, Mutual Fund Tools, Portfolio & Quant Simulators

**Files:**
- Modify: `components/MarketHub.tsx` (default `RELIANCE.NS`, reads `?search=` & `location.state`, live indices + **IST Market Status & NSE Holiday calendar**, Indian news w/ `safeUrl()`, **AMFI Mutual Fund Explorer** + **Direct vs Regular Fee Drag** + **Step-Up SIP** calculators, restored `Compare` tab, null-safe screener + AI badge, `₹`/`$`)
- Modify: `components/Portfolio.tsx` (live NSE/BSE/AMFI valuations + `FreshnessBadge`, signed P&L, `computeXIRR`, add/edit/delete, **Concentration warnings & Rebalancing Hints**, **Zerodha/Groww tradebook CSV import**)
- Modify: `components/Watchlist.tsx` (fix `/market` → `/stocks`, sparklines, 1-tap Create Price Alert, tap-friendly Sandbox action, `₹`/`$`)
- Modify: `components/StockDetails.tsx` (real quote + history + **Dividends & Splits timeline** + AI screener, `₹`/`$`, remove `msnFinance` fallback)
- Modify: `components/SimulationSandbox.tsx` & `components/SimulationSummary.tsx` (read `location.state.ticker`, 1,000+ MC paths, real annualized Sharpe, US/India selector, save/load `strategies`, responsive dual-theme summary)
- Modify: `components/OptionsSimulator.tsx` (`lib/optionsMath.ts` exact payoff/breakeven/max profit-loss, working `Covered Call`, brokerage/STT/GST toggle)
- Modify: `components/PaperTradingJournal.tsx` (long+short P&L, weighted expectancy, strategy tags, remove unused imports)
- Modify: `components/PriceAlertManager.tsx` (wired to `/api/alerts` + cron-triggered notifications, condition presets, last checked price)

- [ ] **Step 1: Rebuild `MarketHub`, `Portfolio`, `Watchlist`, `StockDetails`**
- [ ] **Step 2: Rebuild `SimulationSandbox`, `SimulationSummary`, `OptionsSimulator`, `PaperTradingJournal`, `PriceAlertManager`**
- [ ] **Step 3: Verify `npm run typecheck` and clean grep (`alert(`, `confirm(`, `text-white`, `bg-zinc-`, `border-zinc-`)**
- [ ] **Step 4: Commit**

```bash
git add components/MarketHub.tsx components/Portfolio.tsx components/Watchlist.tsx components/StockDetails.tsx components/SimulationSandbox.tsx components/SimulationSummary.tsx components/OptionsSimulator.tsx components/PaperTradingJournal.tsx components/PriceAlertManager.tsx && git commit -m "feat: rebuild Invest Hub, MF intelligence, rebalancing, dividends, and fixed quant simulators"
```

---

### Task 16: Tax Advisor, Coach, Academy, Settings, Landing & Legal Pages

**Files:**
- Modify: `components/TaxSimplifier.tsx` (`lib/taxEngine.ts` FY 2024-25–2026-27, dynamic Advance Tax, deterministic TDS [no `Math.random()`!], **₹1.25L LTCG Room & Tax-Loss Harvesting Scanner**, **Interactive HRA Calculator**, **Old vs New Breakeven Solver**, **ITR-1/2/3/4 Form Selector**, working **Export CSV & Printable CA-Ready Summary PDF**, tap tooltips, fix FY label)
- Modify: `components/AICoach.tsx` (threaded `session_id` chats, confirmation on delete, canonical `camelCase` ITR data, context-aware quick prompts & action cards)
- Modify: `components/Academy.tsx` (fixed `/api/courses` upsert/update, **India-first curated tracks** [SIPs, Term vs Endowment, CIBIL 750+, Tax FY 26-27, F&O Risk Reality], daily 3-question streak quiz, no `alert()`/`prompt()`)
- Modify: `components/Settings.tsx` (DB-synced `user_preferences`, fixed Display Mode [`dark`/`light`/`system`], Privacy Mode default toggle, Haptics toggle, Sample Data reset, optional session-only BYOK under Advanced, full export via `/api/account/export`, typed-`DELETE` modal calling `DELETE /api/account`, selective cache reset, real Quick Links, `user?.name` fix)
- Modify: `components/LandingPage.tsx` (fix `/ai_coach.png` → `/coach.png`, wire `"View Dashboard"` & `#academy`, interactive real Tax/SIP preview widget, memoized particles without `Math.random()` in render, honest compliance copy)
- Modify: `components/legal/PrivacyStrategy.tsx`, `components/legal/TermsOfUse.tsx`, `components/legal/RiskDisclosure.tsx` (accurate Vercel/Neon privacy + SEBI-not-RIA disclosure + semantic dual-theme tokens)

- [ ] **Step 1: Rebuild `TaxSimplifier.tsx` with TLH, LTCG room, HRA, Breakeven, ITR selector, and printable/CSV exports**
- [ ] **Step 2: Rebuild `AICoach.tsx`, `Academy.tsx`, and `Settings.tsx`**
- [ ] **Step 3: Rebuild `LandingPage.tsx` and all 3 `components/legal/*.tsx` pages**
- [ ] **Step 4: Run full clean-code audit**

Run: `npm run typecheck && grep -rnE "\balert\(|\bconfirm\(|\bprompt\(|localStorage\.clear\(|Math\.random\(\)|text-white|bg-zinc-|border-zinc-|ai_coach\.png|noise\.png|Military Grade|SOC2 Ready|Zero Knowledge" components/ services/ || echo "CLEAN"`
Expected: `CLEAN`.

- [ ] **Step 5: Commit**

```bash
git add components/TaxSimplifier.tsx components/AICoach.tsx components/Academy.tsx components/Settings.tsx components/LandingPage.tsx components/legal/ && git commit -m "feat: upgrade Tax Advisor (TLH/HRA/ITR), Coach, Academy, Settings, Landing, and legal pages"
```

---

### Task 17: PWA (Workbox) + Capacitor 9.2 Native Shell (Android & iOS)

**Files:**
- Modify: `vite.config.ts` (`vite-plugin-pwa@2.0.0` Workbox: `registerType: 'prompt'`, hashed asset precaching, `NetworkFirst` for `/api/market/*`, `/api/mf/*`, `/api/news`, `NetworkOnly` for `/api/auth/*`, `/api/account`, `/api/ai/*`, `StaleWhileRevalidate` for images/fonts)
- Create: `components/ui/PwaUpdatePrompt.tsx`, `components/ui/OfflineBanner.tsx`
- Modify: `public/manifest.json` (`192x192`, `512x512` `any` + separate `maskable` icons, `theme_color: "#08090a"`, app shortcuts for `+ Expense`, `Markets`, `AI Coach`)
- Delete: `public/sw.js`
- Create: `public/.well-known/assetlinks.json`, `public/.well-known/apple-app-site-association`
- Create: `capacitor.config.ts`
- Replace stub: `lib/native.ts` (real Capacitor 9.2 `StatusBar`, `SplashScreen`, `Haptics`, Android `backButton`, `appUrlOpen` + `getLaunchUrl` OAuth bridge with `@capacitor/browser`)
- Generate: `android/` and `ios/` via `npx cap add android && npx cap add ios`
- Test: `tests/lib/native.test.ts`

- [ ] **Step 1: Write failing test (`tests/lib/native.test.ts`) covering Review Focus #5 (`parseDeepLinkPath` host allowlist + query preservation, safe web no-ops)**
- [ ] **Step 2: Run test to verify failure**
- [ ] **Step 3: Install Capacitor 9.2 packages, check `better-auth-capacitor@0.4.0` peer compatibility (use direct `@capacitor/browser` + `@capacitor/app` bridge if incompatible), configure `vite-plugin-pwa`, delete `public/sw.js`, create `.well-known/*`, `capacitor.config.ts`, real `lib/native.ts`, and PWA icons**
- [ ] **Step 4: Run `npx vitest run tests/lib/native.test.ts && npm run build && npx cap sync`**
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add Workbox PWA, Capacitor 9.2 native shell, and deep-link OAuth bridge"
```

---

### Task 18: End-to-End Verification, Bundle Budget & Release Readiness

**Files:**
- Modify: `README.md` (document Neon Auth, Vercel env vars, `vercel dev`, Capacitor builds, opt-in sample data, feature tour, and accurate security/compliance overview)

- [ ] **Step 1: Run full static, unit, build, and bundle-size verification**

```bash
npm run typecheck
npm run test
npm run build
ls -lh dist/assets/*.js | sort -k5 -h
gzip -c dist/assets/index-*.js | wc -c
grep -rnE "corsproxy\.io|allorigins\.win|codetabs\.com|cpt0031r01qi49k7c800|blackrock|23151\.09|74563\.92|source\.unsplash|cdn\.tailwindcss\.com|supabase" dist/ components/ context/ services/ api/ lib/ 2>/dev/null || echo "AUDIT_CLEAN"
```
Expected: 0 type errors, 100% passing Vitest suite, initial `index-*.js` gzip `< 256000` bytes, `AUDIT_CLEAN`.

- [ ] **Step 2: Smoke test locally (`vercel dev` + Neon dev branch)**

Verify `/api/health`, `/api/market/indices`, `/api/market/actions`, `/api/mf/122639`, `/api/news`; open signup (Password, Google OAuth via `/auth/callback`, Email OTP); 5-step onboarding + opt-in sample data; Home Safe-to-Spend / Runway / Health Score / Brief / Privacy blur; Money Quick-Add SMS/NL (including OTP rejection), Subscriptions, Splits, CSV import; Goals EMI/FIRE/CTC; Invest MF drag/Step-Up SIP/Rebalancing/Dividends; Tax TLH/₹1.25L LTCG room/HRA/Breakeven/ITR/PDF+CSV; mobile viewport `390×844` across dark (`obsidian`) and light (`porcelain`/`alabaster`); `DELETE /api/account` confirmation.

- [ ] **Step 3: Commit README**

```bash
git add README.md && git commit -m "docs: update README with RupeeWise v2 features, Neon, Vercel, and Capacitor setup"
```
