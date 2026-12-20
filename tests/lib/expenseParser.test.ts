import { describe, it, expect } from 'vitest';
import {
  parseQuickExpense,
  detectSubscriptions,
  parseBankCsv,
  computeTransactionHash,
  BANK_CSV_PRESETS,
} from '@/lib/expenseParser';
import type { Transaction } from '@/types';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  date: '2026-01-01',
  merchant: 'Test',
  amount: 100,
  category: 'Other',
  type: 'debit',
  paymentMethod: 'UPI',
  ...over,
});

describe('parseQuickExpense', () => {
  it('parses natural language "uber 280"', () => {
    const parsed = parseQuickExpense('uber 280');
    expect(parsed).not.toBeNull();
    expect(parsed!.amount).toBe(280);
    expect(parsed!.merchant.toLowerCase()).toBe('uber');
    expect(parsed!.type).toBe('debit');
    expect(parsed!.category).toBe('Transport');
  });

  it('parses Indian bank SMS debit messages', () => {
    const parsed = parseQuickExpense(
      'Rs.450.00 debited from A/c XX1234 to SWIGGY via UPI on 12-12-2026'
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.amount).toBe(450);
    expect(parsed!.merchant).toBe('Swiggy');
    expect(parsed!.paymentMethod).toBe('UPI');
    expect(parsed!.type).toBe('debit');
    expect(parsed!.category).toBe('Food');
    expect(parsed!.date).toBe('2026-12-12');
  });

  it('parses "Spent Rs.450.50 at Swiggy via UPI"', () => {
    const parsed = parseQuickExpense('Spent Rs.450.50 at Swiggy via UPI');
    expect(parsed).toEqual(
      expect.objectContaining({
        amount: 450.5,
        merchant: 'Swiggy',
        paymentMethod: 'UPI',
        type: 'debit',
        category: 'Food',
      })
    );
  });

  it('parses credits', () => {
    const parsed = parseQuickExpense('Rs.1,15,000.00 credited to A/c XX1234 from SALARY via NEFT');
    expect(parsed).not.toBeNull();
    expect(parsed!.type).toBe('credit');
    expect(parsed!.amount).toBe(115000);
    expect(parsed!.category).toBe('Income');
  });

  it('rejects OTP messages (never logs an OTP as money)', () => {
    expect(parseQuickExpense('Your OTP for HDFC login is 482910')).toBeNull();
    expect(parseQuickExpense('482910 is your one-time password. Do not share.')).toBeNull();
    expect(parseQuickExpense('Use verification code 123456 to complete payment')).toBeNull();
  });

  it('rejects balance-only alerts', () => {
    expect(parseQuickExpense('Your A/c XX1234 balance is Rs.12,345.00')).toBeNull();
  });

  it('rejects empty or amountless text', () => {
    expect(parseQuickExpense('')).toBeNull();
    expect(parseQuickExpense('hello world')).toBeNull();
  });
});

describe('detectSubscriptions', () => {
  it('detects a monthly Netflix subscription and annual cost', () => {
    const subs = detectSubscriptions([
      tx({ merchant: 'NETFLIX', amount: 649, date: '2026-01-05', category: 'Entertainment' }),
      tx({ merchant: 'NETFLIX', amount: 649, date: '2026-02-05', category: 'Entertainment' }),
      tx({ merchant: 'NETFLIX', amount: 649, date: '2026-03-05', category: 'Entertainment' }),
    ]);
    expect(subs).toHaveLength(1);
    expect(subs[0].merchant).toBe('NETFLIX');
    expect(subs[0].annualCost).toBe(7788);
    expect(subs[0].cadenceDays).toBeGreaterThanOrEqual(28);
    expect(subs[0].cadenceDays).toBeLessThanOrEqual(31);
    expect(subs[0].priceHikedPct).toBeNull();
  });

  it('flags a price hike', () => {
    const subs = detectSubscriptions([
      tx({ merchant: 'NETFLIX', amount: 649, date: '2026-01-05' }),
      tx({ merchant: 'NETFLIX', amount: 649, date: '2026-02-05' }),
      tx({ merchant: 'NETFLIX', amount: 799, date: '2026-03-05' }),
    ]);
    expect(subs[0].priceHikedPct).toBeCloseTo(23.11, 1);
    expect(subs[0].annualCost).toBe(9588);
  });

  it('ignores one-off purchases and credits', () => {
    const subs = detectSubscriptions([
      tx({ merchant: 'AMAZON', amount: 4999, date: '2026-01-05' }),
      tx({ merchant: 'SALARY', amount: 115000, date: '2026-01-01', type: 'credit', category: 'Income' }),
    ]);
    expect(subs).toHaveLength(0);
  });
});

describe('parseBankCsv', () => {
  it('parses an HDFC statement with quoted amounts and commas', () => {
    const csv = [
      'Date, Narration, Chq/Ref No, Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance',
      '01/12/2026,UPI-SWIGGY-123,123456,01/12/2026,"1,234.50",,50000.00',
      '02/12/2026,SALARY CREDIT,,02/12/2026,,115000.00,165000.00',
    ].join('\n');
    const rows = parseBankCsv(csv, 'hdfc');
    expect(rows).toHaveLength(2);
    expect(rows[0].amount).toBe(1234.5);
    expect(rows[0].type).toBe('debit');
    expect(rows[0].merchant).toContain('SWIGGY');
    expect(rows[0].date).toBe('2026-12-01');
    expect(rows[1].amount).toBe(115000);
    expect(rows[1].type).toBe('credit');
  });

  it('exposes presets for all supported Indian banks and brokers', () => {
    const ids = BANK_CSV_PRESETS.map((p) => p.id);
    for (const id of ['hdfc', 'icici', 'sbi', 'axis', 'kotak', 'zerodha_tradebook', 'groww_trades']) {
      expect(ids).toContain(id);
    }
  });

  it('produces deterministic dedup hashes', () => {
    const a = computeTransactionHash({ date: '2026-12-01', amount: 1234.5, merchant: 'SWIGGY', type: 'debit' });
    const b = computeTransactionHash({ date: '2026-12-01', amount: 1234.5, merchant: 'SWIGGY', type: 'debit' });
    const c = computeTransactionHash({ date: '2026-12-01', amount: 1234.5, merchant: 'ZOMATO', type: 'debit' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[a-f0-9]{16}$/);
  });
});
