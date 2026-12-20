import { describe, it, expect } from 'vitest';
import { mapExtractedItrData, toCamel, toSnake, mapRowKeys } from '@/lib/mappers';

describe('mapExtractedItrData', () => {
  it('normalizes snake_case keys to camelCase', () => {
    const raw = {
      gross_income: 1275000,
      total_income: 1200000,
      total_deductions: 75000,
      taxable_income: 1125000,
      tax_paid: 0,
      refund_amount: 0,
      regime: 'New',
      form_type: 'ITR-2',
      pan: 'ABCDE1234F',
      acknowledgement_number: 'ACK-123',
      filing_date: '2026-07-15',
      income_sources: {
        salary: 1275000,
        business: 0,
        capital_gains: { stcg: 0, ltcg: 0, stcg_debt: 0, ltcg_debt: 0 },
      },
      deductions: { section80_c: 0, section80_d: 0 },
    };
    const out = mapExtractedItrData(raw);
    expect(out.grossIncome).toBe(1275000);
    expect(out.totalIncome).toBe(1200000);
    expect(out.formType).toBe('ITR-2');
    expect(out.incomeSources).toBeDefined();
    expect(out.incomeSources?.capitalGains.stcg).toBe(0);
  });

  it('handles empty and unknown keys safely', () => {
    const out = mapExtractedItrData({});
    expect(out).toBeDefined();
    expect(out.grossIncome).toBeUndefined();
  });

  it('accepts already-camelCase input', () => {
    const out = mapExtractedItrData({ grossIncome: 500000, pan: 'AAAAA0000A' });
    expect(out.grossIncome).toBe(500000);
    expect(out.pan).toBe('AAAAA0000A');
  });
});

describe('toCamel / toSnake', () => {
  it('converts between cases', () => {
    expect(toCamel('gross_income')).toBe('grossIncome');
    expect(toSnake('grossIncome')).toBe('gross_income');
  });
  it('mapRowKeys deep-converts objects and arrays', () => {
    const mapped = mapRowKeys({ user_id: 'u1', meta_data: { is_sample: true } });
    expect(mapped).toEqual({ userId: 'u1', metaData: { isSample: true } });
  });
});
