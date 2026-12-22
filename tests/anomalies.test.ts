import { describe, expect, it } from 'vitest';

import {
  detectPaychecks,
  findSpendAnomalies,
  type IncomeTransactionRow,
  type SpendAnomalyInput,
} from '@/utils/anomalies';

const NOW = new Date(2026, 11, 20); // 20 Dec 2026

function incomeRow(overrides: Partial<IncomeTransactionRow> & { amount: number; date: string }): IncomeTransactionRow {
  return {
    id: `txn_${overrides.date}_${overrides.amount}`,
    merchant: 'Kotak Salary Credit',
    type: 'income',
    ...overrides,
  };
}

describe('findSpendAnomalies', () => {
  const items: SpendAnomalyInput[] = [
    { key: 'food', name: 'Food & Dining', current: 3000_00, baseline: [1000_00, 1000_00, 1000_00] },
    { key: 'transport', name: 'Transport', current: 1400_00, baseline: [1000_00, 1000_00, 1000_00] }, // +40% — below threshold
    { key: 'shopping', name: 'Shopping', current: 2000_00, baseline: [2000_00, 1000_00, 2000_00] }, // avg 1667, +20%
    { key: 'rare', name: 'Rare', current: 5000_00, baseline: [1000_00, 0, 0] }, // only one non-zero month
    { key: 'new', name: 'New', current: 5000_00, baseline: [0, 0, 0] },
    { key: 'down', name: 'Down', current: 500_00, baseline: [1000_00, 1000_00, 1000_00] },
  ];

  it('flags spend at least 50% above the three-period average', () => {
    const findings = findSpendAnomalies(items);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      key: 'food',
      name: 'Food & Dining',
      current: 3000_00,
      average: 1000_00,
      delta: 2000_00,
      ratio: 3,
    });
  });

  it('includes zero months in the average but requires two non-zero baseline periods', () => {
    const findings = findSpendAnomalies([
      { key: 'a', name: 'A', current: 3000_00, baseline: [1000_00, 0, 1000_00] },
      { key: 'b', name: 'B', current: 3000_00, baseline: [1000_00, 0, 0] },
    ]);
    expect(findings.map((finding) => finding.key)).toEqual(['a']);
    expect(findings[0]!.average).toBe(Math.round((1000_00 * 2) / 3));
  });

  it('ignores decreases, zero spend and empty baselines', () => {
    const findings = findSpendAnomalies([
      { key: 'a', name: 'A', current: 0, baseline: [1000_00, 1000_00, 1000_00] },
      { key: 'b', name: 'B', current: -500_00, baseline: [1000_00, 1000_00, 1000_00] },
      { key: 'c', name: 'C', current: 900_00, baseline: [] },
      { key: 'd', name: 'D', current: 500_00, baseline: [1000_00, 1000_00, 1000_00] },
    ]);
    expect(findings).toEqual([]);
  });

  it('honours custom thresholds and minimum absolute increase', () => {
    const base: SpendAnomalyInput[] = [
      { key: 'a', name: 'A', current: 1250_00, baseline: [1000_00, 1000_00, 1000_00] },
    ];
    expect(findSpendAnomalies(base, { threshold: 1.2 })).toHaveLength(1);
    expect(findSpendAnomalies(base, { threshold: 1.2, minDelta: 500_00 })).toHaveLength(0);
  });

  it('sorts findings by absolute increase, largest first', () => {
    const findings = findSpendAnomalies([
      { key: 'small', name: 'Small', current: 1600_00, baseline: [1000_00, 1000_00, 1000_00] },
      { key: 'big', name: 'Big', current: 5000_00, baseline: [1000_00, 1000_00, 1000_00] },
      { key: 'mid', name: 'Mid', current: 3000_00, baseline: [1000_00, 1000_00, 1000_00] },
    ]);
    expect(findings.map((finding) => finding.key)).toEqual(['big', 'mid', 'small']);
  });
});

describe('detectPaychecks', () => {
  const salaryRows: IncomeTransactionRow[] = [
    incomeRow({ amount: 60_000_00, date: '2026-09-01' }),
    incomeRow({ amount: 60_400_00, date: '2026-10-01' }),
    incomeRow({ amount: 59_800_00, date: '2026-11-01' }),
    incomeRow({ amount: 60_900_00, date: '2026-12-01' }),
  ];

  it('detects a stable monthly salary and projects the next expected date', () => {
    const paychecks = detectPaychecks(salaryRows, { now: NOW });
    expect(paychecks).toHaveLength(1);
    expect(paychecks[0]).toMatchObject({
      merchant: 'Kotak Salary Credit',
      typicalAmount: 60_000_00,
      lastAmount: 60_900_00,
      lastDate: '2026-12-01',
      count: 4,
      medianGapDays: 30,
      nextExpectedDate: '2026-12-31',
    });
  });

  it('needs at least two payments and ignores stale income', () => {
    expect(detectPaychecks([salaryRows[3]!], { now: NOW })).toEqual([]);
    const stale = [
      incomeRow({ amount: 60_000_00, date: '2026-09-01' }),
      incomeRow({ amount: 60_000_00, date: '2026-10-01' }),
    ];
    expect(detectPaychecks(stale, { now: NOW })).toEqual([]);
  });

  it('rejects irregular gaps and inconsistent amounts', () => {
    const irregular = [
      incomeRow({ amount: 60_000_00, date: '2026-11-01' }),
      incomeRow({ amount: 60_000_00, date: '2026-11-18' }),
      incomeRow({ amount: 60_000_00, date: '2026-12-05' }),
    ];
    expect(detectPaychecks(irregular, { now: NOW })).toEqual([]);

    const inconsistent = [
      incomeRow({ amount: 40_000_00, date: '2026-10-01' }),
      incomeRow({ amount: 80_000_00, date: '2026-11-01' }),
      incomeRow({ amount: 45_000_00, date: '2026-12-01' }),
    ];
    expect(detectPaychecks(inconsistent, { now: NOW })).toEqual([]);
  });

  it('ignores non-income rows, non-positive amounts and blank merchants', () => {
    const rows: IncomeTransactionRow[] = [
      incomeRow({ amount: 60_000_00, date: '2026-11-01', type: 'expense' }),
      incomeRow({ amount: -60_000_00, date: '2026-12-01' }),
      incomeRow({ amount: 60_000_00, date: '2026-12-01', merchant: '   ' }),
      incomeRow({ amount: 60_000_00, date: '2026-12-01', merchant: null }),
    ];
    expect(detectPaychecks(rows, { now: NOW })).toEqual([]);
  });

  it('supports custom rules and canonicalises aliased merchants', () => {
    const aliases = [{ pattern: 'kotak salary', displayName: 'Salary' }];
    const two = salaryRows.slice(2); // 30-day gap, 30-day gap? Nov 1 + Dec 1
    expect(detectPaychecks(two, { now: NOW, minCount: 3 })).toEqual([]);
    const detected = detectPaychecks(two, { now: NOW, aliases });
    expect(detected[0]!.merchant).toBe('Salary');
  });
});
