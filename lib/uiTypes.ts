/**
 * Shared frontend domain interfaces replacing loose `any` API shapes across screens.
 * Kept pure (zero runtime code, zero bundle weight).
 */

export type ExchangeCode = 'NSE' | 'BSE' | 'US' | 'AMFI';
export type HoldingAssetType = 'stock' | 'etf' | 'mutual_fund' | 'bond' | 'gold' | 'other';
export type PaymentMethodCode = 'UPI' | 'Card' | 'Cash' | 'NetBanking' | 'Other';
export type TxDirection = 'debit' | 'credit';
export type AlertCondition = 'above' | 'below';
export type LoanKind = 'home' | 'car' | 'personal' | 'education' | 'credit_card';
export type RecurringKind = 'sip' | 'emi' | 'bill' | 'subscription' | 'salary' | 'other';
export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface CandlePoint {
  date?: string;
  time?: string | number;
  close?: number;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
  nav?: number;
}

export interface QuoteSummary {
  symbol: string;
  name?: string | null;
  price: number | null;
  change?: number | null;
  changePercent?: number | null;
  previousClose?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
  volume?: number | null;
  marketCap?: number | null;
  pe?: number | null;
  currency?: string;
  exchange?: string;
  source?: string;
  asOf?: string | null;
  isStale?: boolean;
  status?: string;
}

export interface SearchResultItem {
  id?: string;
  symbol?: string;
  yahooSymbol?: string;
  schemeCode?: string | number;
  schemeName?: string;
  name?: string;
  exchange?: string;
  type?: string;
  assetType?: string;
  fundHouse?: string;
  category?: string;
  source?: string;
  price?: number | null;
  currency?: string;
}

export interface CorporateActionsData {
  dividends?: Array<{ date?: string; amount?: number }>;
  splits?: Array<{ date?: string; ratio?: string; numerator?: number; denominator?: number }>;
}

export interface AccountRecord {
  id: string;
  name: string;
  institution?: string;
  accountType: string;
  balance: number;
  isSample?: boolean;
}

export interface LoanRecord {
  id: string;
  name: string;
  loanType?: LoanKind | string;
  principal: number;
  outstanding: number;
  interestRatePct: number;
  emi: number;
  remainingMonths: number;
  isSample?: boolean;
}

export interface GoalRecord {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string | null;
  category?: string;
  icon?: string;
  monthlyContribution?: number;
  expectedReturnPct?: number;
  isSample?: boolean;
}

export interface TransactionRecord {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  category: string;
  type: TxDirection;
  paymentMethod: PaymentMethodCode | string;
  notes?: string | null;
  accountId?: string | null;
  isRecurring?: boolean;
  isSample?: boolean;
  externalHash?: string | null;
  createdAt?: string | null;
  [key: string]: unknown;
}

export interface BudgetRecord {
  id: string;
  category: string;
  monthlyLimit: number;
  spent?: number;
  remaining?: number;
  pct?: number;
  burnRatePerDay?: number;
  projectedSpend?: number;
  projectedOver?: boolean;
  [key: string]: unknown;
}

export interface BudgetSummary {
  totalLimit: number;
  totalSpent: number;
  totalRemaining: number;
  totalProjectedSpend?: number;
}

export interface RecurringRecord {
  id: string;
  merchant: string;
  amount: number;
  category?: string;
  type: TxDirection | string;
  frequency: RecurringFrequency | string;
  nextDueDate?: string | null;
  kind?: RecurringKind | string;
  isActive?: boolean;
  isSample?: boolean;
}

export interface DetectedSubscriptionRecord {
  merchant: string;
  amount?: number;
  avgAmount?: number;
  frequency?: string;
  cadence?: string;
  cadenceDays?: number;
  count?: number;
  occurrences?: number;
  nextExpectedDate?: string | null;
  lastDate?: string | null;
  isPriceHike?: boolean;
  priceChangePct?: number;
  priceHikedPct?: number;
  previousAmount?: number;
  latestAmount?: number;
  annualizedCost?: number;
  annualCost: number;
}

export interface RecurringSummary {
  monthlyCommitment?: number;
  monthlyIncome?: number;
  next30DaysTotal?: number;
  activeCount?: number;
  leakCount?: number;
  detectedCount?: number;
}

export interface SplitRecord {
  id: string;
  transactionId: string;
  personName: string;
  amount: number;
  direction: 'owed_to_me' | 'i_owe';
  settled: boolean;
  createdAt?: string | null;
}

export interface SplitSummary {
  owedToMe: number;
  iOwe: number;
  net: number;
  unsettledCount: number;
}

export interface WatchlistRecord {
  id: string;
  symbol: string;
  exchange: string;
  name?: string;
  assetType?: string;
  price?: number | null;
  changePercent?: number | null;
  currency?: string;
  isStale?: boolean;
  status?: string;
  asOf?: string | null;
  navDate?: string | null;
  source?: string;
}

export interface AlertRecord {
  id: string;
  symbol: string;
  exchange: ExchangeCode | string;
  condition: AlertCondition | string;
  targetPrice: number;
  threshold?: number;
  notes?: string | null;
  isActive: boolean;
  isTriggered: boolean;
  triggeredAt?: string | null;
  lastCheckedPrice?: number | null;
}

export interface AlertSummary {
  total: number;
  active: number;
  triggered: number;
}

export interface PaperTradeRecord {
  id: string;
  symbol: string;
  exchange: ExchangeCode | string;
  direction: 'long' | 'short';
  positionType?: 'long' | 'short';
  entryPrice: number;
  exitPrice?: number | null;
  quantity: number;
  entryDate: string;
  exitDate?: string | null;
  fees?: number;
  strategyTag?: string | null;
  status: 'open' | 'closed' | 'cancelled';
  notes?: string | null;
  pnl?: number | null;
  pnlPercent?: number | null;
}

export interface PaperTradeSummary {
  totalTrades: number;
  openTrades: number;
  closedTrades: number;
  totalPnl: number;
  totalFees: number;
  winRate?: number;
  expectancy?: number;
  profitFactor?: number | null;
  avgWin?: number;
  avgLoss?: number;
}

export interface HoldingRecord {
  id: string;
  symbol: string;
  name: string;
  type: HoldingAssetType | string;
  exchange: ExchangeCode | string;
  schemeCode?: string | null;
  sector?: string | null;
  isin?: string | null;
  quantity: number;
  avgPrice: number;
  acquiredAt?: string | null;
  targetAllocationPct?: number | null;
  currentPrice?: number | null;
  investedValue?: number;
  currentValue?: number | null;
  pnl?: number | null;
  pnlPct?: number | null;
  pnlPercent?: number | null;
  currency?: string;
  source?: string;
  priceStatus?: string;
  isStale?: boolean;
  status?: string;
  asOf?: string | null;
  isSample?: boolean;
}

export interface PortfolioSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalPnl: number;
  totalPnlPercent?: number;
  pnlPercent?: number;
  xirr?: number | null;
  xirrPct?: number | null;
  pricedCount?: number;
  unpricedCount?: number;
  count?: number;
  isStale?: boolean;
}

export interface ConcentrationData {
  warnings: string[];
  rebalanceHints: Array<{
    symbol?: string;
    name?: string;
    action?: string;
    currentPct: number;
    targetPct?: number;
    driftPct?: number;
    deltaAmount?: number;
    deltaInr: number;
    message?: string;
  }>;
  sectorWeights: Array<{
    sector: string;
    value?: number;
    weightPct?: number;
    pct: number;
  }>;
}

export interface SavedStrategyRecord {
  id: string;
  name: string;
  description?: string | null;
  config?: Record<string, unknown>;
  rules?: Record<string, unknown>;
  createdAt?: string | null;
}

export interface ChallengeRecord {
  id: string;
  slug: string;
  title: string;
  targetValue: number;
  progressValue: number;
  status: 'active' | 'completed' | 'abandoned' | string;
  completedAt?: string | null;
}

export interface SavedCourseRecord {
  id?: string;
  title: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  bg?: string | null;
  category?: string | null;
  lessons?: Array<{ title?: string; duration?: string; content?: string }>;
  content?: string | { content?: string; aiGenerated?: boolean; badge?: string } | null;
  progress?: number;
  isCompleted?: boolean;
  completed?: boolean;
}

export interface TaxHarvestCandidate {
  symbol: string;
  name?: string;
  assetType?: string;
  unrealizedGain?: number;
  unrealizedLoss?: number;
  gainType?: string;
  holdingTerm?: string;
  potentialSavings?: number;
  estimatedTaxSaved?: number;
  taxImpact?: number;
  suggestedAction?: string;
  reason?: string;
  quantity?: number;
  currentValue?: number;
}

export interface TaxHarvestResponse {
  candidates: TaxHarvestCandidate[];
  ltcgExemptionLimit?: number;
  ltcgExemptionUsed?: number;
  ltcgRoomRemaining?: number;
  totalPotentialSavings?: number;
  realizedLtcgYtd?: number;
  holdingsScanned?: number;
  pricedHoldings?: number;
  unpricedHoldings?: string[];
  isStale?: boolean;
}

export interface SavedTaxRecord {
  financialYear?: string;
  income?: {
    salary?: number;
    business?: number;
    houseProperty?: number;
    other?: number;
    capitalGains?: {
      stcg?: number;
      ltcg?: number;
      stcgDebt?: number;
      ltcgDebt?: number;
    };
  };
  deductions?: Record<string, number | undefined>;
  regimeOverride?: string | null;
}

export interface HealthScoreApiResponse {
  score?: number;
  total?: number;
  safeToSpend?: {
    amount?: number;
    daily?: number;
    monthlyIncome?: number;
    monthlyFixed?: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface NewsFeedItem {
  id?: string;
  title: string;
  link: string;
  source?: string;
  publishedAt?: string | null;
  summary?: string | null;
}

export interface MutualFundDetailResponse extends MutualFundResult {
  schemeType?: string;
  history?: Array<{ date: string; nav: number }>;
  navHistory?: Array<{ date: string; nav: number }>;
  status?: string;
  asOf?: string | null;
  isStale?: boolean;
}

export interface PortfolioListResponse {
  holdings: HoldingRecord[];
  portfolio?: HoldingRecord[];
  summary: PortfolioSummary | null;
  concentration: ConcentrationData;
  isStale?: boolean;
  asOf?: string | null;
}

export interface MarketHistoryResponse {
  candles?: CandlePoint[];
  history?: CandlePoint[];
  symbol?: string;
  isStale?: boolean;
  status?: string;
  asOf?: string | null;
}

export interface MarketIndicesResponse {
  indices: QuoteSummary[];
  asOf?: string | null;
  isStale?: boolean;
  status?: string;
}

export interface MarketSearchResponse {
  results: SearchResultItem[];
  status?: string;
}

export interface MfSearchResponse {
  funds?: MutualFundResult[];
  results?: MutualFundResult[];
}

export interface MutualFundResult {
  schemeCode: string | number;
  schemeName: string;
  fundHouse?: string;
  schemeCategory?: string;
  nav?: number | null;
  navDate?: string | null;
}

export type RouteLocationState = {
  search?: string;
  ticker?: string;
} | null;
