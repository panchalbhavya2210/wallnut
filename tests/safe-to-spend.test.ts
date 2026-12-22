import { describe, expect, it } from 'vitest';

import {
  computeSafeToSpendMath,
  confirmedIncomeBeforeHorizon,
  creditCardObligationsDue,
  nextPaymentDueDate,
  pickPrimaryIncomeSchedule,
  type IncomeScheduleLike,
} from '@/utils/safe-to-spend';

const R = (rupees: number) => rupees * 100;

function income(overrides: Partial<IncomeScheduleLike> = {}): IncomeScheduleLike {
  return {
    id: 'inc_salary',
    merchant: 'Salary',
    amount: R(60000),
    frequency: 'monthly',
    interval: 1,
    nextDate: '2027-01-01',
    autoPost: true,
    isPaused: false,
    isActive: true,
    ...overrides,
  };
}

describe('computeSafeToSpendMath', () => {
  it('adds confirmed income and deducts reserve, card dues and commitments', () => {
    const result = computeSafeToSpendMath({
      available: R(50000),
      expectedIncome: R(5000),
      emergencyReserve: R(10000),
      upcomingBills: R(12000),
      creditCardObligations: R(4000),
      plannedSavings: R(3000),
      budgetCommitments: R(6000),
      days: 10,
    });
    // 50,000 + 5,000 − 10,000 − 12,000 − 4,000 − 3,000 − 6,000 = 20,000
    expect(result.safe).toBe(R(20000));
    expect(result.perDay).toBe(R(2000));
  });

  it('clamps to zero and never divides by fewer than one day', () => {
    const result = computeSafeToSpendMath({
      available: R(1000),
      expectedIncome: 0,
      emergencyReserve: R(5000),
      upcomingBills: 0,
      creditCardObligations: 0,
      plannedSavings: 0,
      budgetCommitments: 0,
      days: 0,
    });
    expect(result.safe).toBe(0);
    expect(result.perDay).toBe(0);
  });

  it('rounds the per-day figure to integer minor units', () => {
    const result = computeSafeToSpendMath({
      available: 1000_00,
      expectedIncome: 0,
      emergencyReserve: 0,
      upcomingBills: 0,
      creditCardObligations: 0,
      plannedSavings: 0,
      budgetCommitments: 0,
      days: 3,
    });
    expect(result.safe).toBe(1000_00);
    expect(result.perDay).toBe(Math.round(1000_00 / 3));
  });
});

describe('pickPrimaryIncomeSchedule', () => {
  it('picks the largest monthly equivalent among future active schedules', () => {
    const schedules = [
      income({ id: 'freelance', amount: R(5000), nextDate: '2026-12-25' }),
      income({ id: 'salary', amount: R(60000), nextDate: '2027-01-01' }),
      income({ id: 'yearly', amount: R(120000), frequency: 'yearly', nextDate: '2027-03-01' }),
    ];
    // Yearly 120,000 = 10,000/month < salary 60,000/month.
    expect(pickPrimaryIncomeSchedule(schedules, '2026-12-20')?.id).toBe('salary');
  });

  it('ignores paused, inactive and overdue schedules and breaks ties by date', () => {
    const schedules = [
      income({ id: 'paused', amount: R(90000), isPaused: true }),
      income({ id: 'inactive', amount: R(90000), isActive: false }),
      income({ id: 'overdue', amount: R(90000), nextDate: '2026-12-01' }),
      income({ id: 'later', amount: R(60000), nextDate: '2027-01-05' }),
      income({ id: 'sooner', amount: R(60000), nextDate: '2027-01-01' }),
    ];
    expect(pickPrimaryIncomeSchedule(schedules, '2026-12-20')?.id).toBe('sooner');
  });

  it('returns null when nothing is scheduled ahead', () => {
    expect(pickPrimaryIncomeSchedule([income({ nextDate: '2026-12-01' })], '2026-12-20')).toBeNull();
    expect(pickPrimaryIncomeSchedule([], '2026-12-20')).toBeNull();
  });
});

describe('confirmedIncomeBeforeHorizon', () => {
  it('counts only auto-post income strictly before payday', () => {
    const schedules = [
      income({ id: 'salary', amount: R(60000), nextDate: '2027-01-01' }),
      income({ id: 'freelance', amount: R(8000), autoPost: true, nextDate: '2026-12-25' }),
      income({ id: 'manual', amount: R(4000), autoPost: false, nextDate: '2026-12-24' }),
      income({ id: 'payday_extra', amount: R(2000), autoPost: true, nextDate: '2027-01-01' }),
      income({ id: 'after', amount: R(9000), autoPost: true, nextDate: '2027-01-03' }),
      income({ id: 'paused', amount: R(9000), autoPost: true, nextDate: '2026-12-23', isPaused: true }),
      income({ id: 'overdue', amount: R(9000), autoPost: true, nextDate: '2026-12-19' }),
    ];
    expect(confirmedIncomeBeforeHorizon(schedules, 'salary', '2026-12-20', '2027-01-01')).toBe(R(8000));
  });

  it('returns zero without a primary payday too', () => {
    const schedules = [income({ id: 'a', amount: R(1000), nextDate: '2026-12-25' })];
    expect(confirmedIncomeBeforeHorizon(schedules, null, '2026-12-20', '2026-12-31')).toBe(R(1000));
  });
});

describe('nextPaymentDueDate', () => {
  it('uses this month while the due day is ahead or today', () => {
    expect(nextPaymentDueDate(25, '2026-12-20')).toBe('2026-12-25');
    expect(nextPaymentDueDate(20, '2026-12-20')).toBe('2026-12-20');
  });

  it('rolls to next month once the due day has passed', () => {
    expect(nextPaymentDueDate(5, '2026-12-20')).toBe('2027-01-05');
    expect(nextPaymentDueDate(31, '2026-12-31')).toBe('2026-12-31');
    expect(nextPaymentDueDate(31, '2027-01-31')).toBe('2027-01-31');
    expect(nextPaymentDueDate(31, '2027-02-01')).toBe('2027-02-28');
  });

  it('clamps to the month end and rejects invalid days', () => {
    expect(nextPaymentDueDate(31, '2026-12-01')).toBe('2026-12-31');
    expect(nextPaymentDueDate(31, '2026-02-01')).toBe('2026-02-28');
    expect(nextPaymentDueDate(0, '2026-12-20')).toBeNull();
    expect(nextPaymentDueDate(Number.NaN, '2026-12-20')).toBeNull();
  });
});

describe('creditCardObligationsDue', () => {
  const accounts = [
    { type: 'credit_card', currentBalance: -R(4500), paymentDueDay: 25 },
    { type: 'credit_card', currentBalance: -R(9000), paymentDueDay: 5 }, // rolls past horizon
    { type: 'credit_card', currentBalance: -R(2000), paymentDueDay: null },
    { type: 'credit_card', currentBalance: 0, paymentDueDay: 22 },
    { type: 'bank', currentBalance: -R(1000), paymentDueDay: 22 },
    { type: 'loan', currentBalance: -R(8000), paymentDueDay: 22 },
  ];

  it('sums full card balances due on or before the horizon', () => {
    // asOf 20 Dec, horizon 31 Dec: card with due 25 counts; due 5 Jan does not.
    expect(creditCardObligationsDue(accounts, '2026-12-20', '2026-12-31')).toBe(R(4500));
  });

  it('includes a rolled-over due date when the horizon reaches next month', () => {
    expect(creditCardObligationsDue(accounts, '2026-12-20', '2027-01-10')).toBe(R(4500) + R(9000));
  });

  it('returns zero when no card has a known due obligation', () => {
    expect(creditCardObligationsDue([], '2026-12-20', '2026-12-31')).toBe(0);
    expect(
      creditCardObligationsDue([{ type: 'credit_card', currentBalance: -R(100), paymentDueDay: 31 }], '2026-12-20', '2026-12-24'),
    ).toBe(0);
  });
});
