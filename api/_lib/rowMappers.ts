import {
  mapExtractedItrData,
  mapGoalRow,
  mapHoldingRow,
  mapPreferenceRow,
  mapProfileRow,
  mapRowKeys,
  type HoldingRow,
  type PreferenceRow,
  type ProfileRow,
  type TransactionRow,
} from '../../lib/mappers';
import {
  asBoolean,
  asNullableNumber,
  asNumber,
  asString,
  parseJsonArray,
  parseJsonObject,
  toIsoDate,
  toIsoDateTime,
} from './rest';

type Row = Record<string, unknown>;

export function mapAccountRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: String(r.id ?? ''),
    userId: String(r.userId ?? ''),
    name: String(r.name ?? ''),
    institution: String(r.institution ?? 'Manual'),
    accountType: String(r.accountType ?? 'savings'),
    balance: asNumber(r.balance),
    isSample: asBoolean(r.isSample),
    lastSyncedAt: toIsoDateTime(r.lastSyncedAt),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapLoanRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    loanType: r.loanType ?? 'personal',
    principal: asNumber(r.principal),
    outstanding: asNumber(r.outstanding),
    interestRatePct: asNumber(r.interestRatePct),
    emi: asNumber(r.emi),
    remainingMonths: Math.round(asNumber(r.remainingMonths)),
    isSample: asBoolean(r.isSample),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

import { mapTransactionRow } from '../../lib/mappers';
export { mapTransactionRow };

export function mapTransactionView(row: Row) {
  const r = row as unknown as TransactionRow;
  return mapTransactionRow(r);
}

export function mapSplitRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    transactionId: r.transactionId,
    personName: r.personName,
    amount: asNumber(r.amount),
    direction: r.direction,
    settled: asBoolean(r.settled),
    createdAt: toIsoDateTime(r.createdAt),
  };
}

export function mapBudgetRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: String(r.id ?? ''),
    userId: String(r.userId ?? ''),
    category: String(r.category ?? 'Other'),
    monthlyLimit: asNumber(r.monthlyLimit),
    isSample: asBoolean(r.isSample),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapRecurringRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: String(r.id ?? ''),
    userId: String(r.userId ?? ''),
    merchant: String(r.merchant ?? ''),
    amount: asNumber(r.amount),
    category: String(r.category ?? 'Other'),
    type: String(r.type ?? 'debit'),
    frequency: String(r.frequency ?? 'monthly'),
    nextDueDate: toIsoDate(r.nextDueDate),
    kind: String(r.kind ?? 'bill'),
    isActive: r.isActive !== false,
    isSample: asBoolean(r.isSample),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapGoalView(row: Row) {
  const base = mapGoalRow(row);
  const r = mapRowKeys<Row>(row);
  return {
    ...base,
    userId: base.userId ?? r.userId,
    color: r.color ?? null,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapHoldingView(row: Row) {
  const base = mapHoldingRow(row as unknown as HoldingRow);
  return {
    ...base,
    currency: base.exchange === 'US' ? 'USD' : 'INR',
  };
}

export function mapWatchlistRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    symbol: r.symbol,
    exchange: r.exchange ?? 'NSE',
    name: r.name ?? r.symbol,
    assetType: r.assetType ?? 'stock',
    createdAt: toIsoDateTime(r.createdAt),
  };
}

export function mapAlertRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  const threshold = asNumber(r.threshold);
  return {
    id: r.id,
    userId: r.userId,
    symbol: r.symbol,
    exchange: r.exchange ?? 'NSE',
    condition: r.condition ?? 'above',
    targetPrice: threshold,
    threshold,
    notes: r.notes ?? null,
    isActive: r.isActive !== false,
    isTriggered: asBoolean(r.isTriggered),
    triggeredAt: toIsoDateTime(r.triggeredAt),
    notificationSent: asBoolean(r.notificationSent),
    lastCheckedPrice: asNullableNumber(r.lastCheckedPrice),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapPaperTradeRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  const entryPrice = asNumber(r.entryPrice);
  const exitPrice = asNullableNumber(r.exitPrice);
  const quantity = asNumber(r.quantity);
  const fees = asNumber(r.fees);
  const positionType = r.positionType === 'short' ? 'short' : 'long';
  let pnl: number | null = null;
  let pnlPercent: number | null = null;
  if (exitPrice !== null && quantity > 0 && entryPrice > 0) {
    const gross =
      positionType === 'short'
        ? (entryPrice - exitPrice) * quantity
        : (exitPrice - entryPrice) * quantity;
    pnl = Math.round((gross - fees) * 100) / 100;
    pnlPercent =
      Math.round((pnl / (entryPrice * quantity)) * 10000) / 100;
  }
  return {
    id: r.id,
    userId: r.userId,
    symbol: r.symbol,
    exchange: r.exchange ?? 'NSE',
    positionType,
    direction: positionType,
    entryPrice,
    quantity,
    entryDate: toIsoDateTime(r.entryDate) ?? toIsoDate(r.entryDate),
    exitPrice,
    exitDate: toIsoDateTime(r.exitDate) ?? toIsoDate(r.exitDate),
    stopLoss: asNullableNumber(r.stopLoss),
    targetPrice: asNullableNumber(r.targetPrice),
    optionType: r.optionType ?? null,
    strikePrice: asNullableNumber(r.strikePrice),
    premium: asNullableNumber(r.premium),
    fees,
    pnl,
    pnlPercent,
    strategyTag: r.strategyTag ?? null,
    status: r.status ?? 'open',
    notes: r.notes ?? null,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapStrategyRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  const rules = parseJsonObject(r.rules);
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    description: r.description ?? null,
    config: rules,
    rules,
    isActive: asBoolean(r.isActive),
    backtestResults: r.backtestResults ?? null,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapTaxRecordRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    financialYear: r.financialYear,
    income: parseJsonObject(r.income),
    deductions: parseJsonObject(r.deductions),
    regimeOverride: r.regimeOverride ?? null,
    isSample: asBoolean(r.isSample),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapItrDocumentRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    assessmentYear: r.assessmentYear,
    financialYear: r.financialYear ?? '',
    fileName: r.fileName,
    fileSize: r.fileSize === null || r.fileSize === undefined ? undefined : asNumber(r.fileSize),
    fileType: r.fileType ?? undefined,
    fileUrl: r.fileUrl ?? undefined,
    blobKey: r.blobKey ?? undefined,
    filingStatus: r.filingStatus ?? 'Pending',
    extractedData: mapExtractedItrData(parseJsonObject(r.extractedData)),
    aiSummary: r.aiSummary ?? undefined,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapInvoiceRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    fileName: r.fileName,
    fileUrl: r.fileUrl ?? undefined,
    fileType: r.fileType ?? undefined,
    vendorName: r.vendorName ?? undefined,
    invoiceNumber: r.invoiceNumber ?? undefined,
    invoiceDate: toIsoDate(r.invoiceDate) ?? undefined,
    dueDate: toIsoDate(r.dueDate) ?? undefined,
    subtotal: r.subtotal === null || r.subtotal === undefined ? undefined : asNumber(r.subtotal),
    taxAmount: r.taxAmount === null || r.taxAmount === undefined ? undefined : asNumber(r.taxAmount),
    totalAmount: r.totalAmount === null || r.totalAmount === undefined ? undefined : asNumber(r.totalAmount),
    currency: r.currency ?? 'INR',
    gstNumber: r.gstNumber ?? undefined,
    lineItems: parseJsonArray(r.lineItems),
    category: r.category ?? undefined,
    expenseType: r.expenseType ?? 'Personal',
    status: r.status ?? 'Draft',
    journalEntry: r.journalEntry ?? undefined,
    anomalyFlag: asBoolean(r.anomalyFlag),
    anomalyReason: r.anomalyReason ?? undefined,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapCourseRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  const progress = Math.min(100, Math.max(0, Math.round(asNumber(r.progress))));
  const isCompleted = asBoolean(r.isCompleted) || progress >= 100;
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    description: r.description ?? null,
    category: r.category ?? null,
    icon: r.icon ?? null,
    color: r.color ?? null,
    bg: r.bg ?? null,
    lessons: parseJsonArray(r.lessons),
    content: r.content ?? null,
    progress,
    isCompleted,
    completed: isCompleted,
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapChatMessageRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: String(r.id ?? ''),
    userId: String(r.userId ?? ''),
    sessionId: String(r.sessionId ?? ''),
    role: String(r.role ?? 'user'),
    text: String(r.text ?? ''),
    timestamp: toIsoDateTime(r.timestamp),
  };
}

export function mapNotificationRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    message: r.message,
    type: r.type ?? 'info',
    actionUrl: r.actionUrl ?? null,
    isRead: asBoolean(r.isRead),
    createdAt: toIsoDateTime(r.createdAt),
  };
}

export function mapChallengeRow(row: Row) {
  const r = mapRowKeys<Row>(row);
  return {
    id: r.id,
    userId: r.userId,
    slug: r.slug,
    title: r.title,
    targetValue: asNumber(r.targetValue),
    progressValue: asNumber(r.progressValue),
    status: r.status ?? 'active',
    startedAt: toIsoDateTime(r.startedAt),
    completedAt: toIsoDateTime(r.completedAt),
    createdAt: toIsoDateTime(r.createdAt),
    updatedAt: toIsoDateTime(r.updatedAt),
  };
}

export function mapProfileView(row: Row) {
  return mapProfileRow(row as unknown as ProfileRow);
}

export function mapPreferenceView(row: Row) {
  return mapPreferenceRow(row as unknown as PreferenceRow);
}

export function stringValue(value: unknown): string | null {
  return asString(value);
}
