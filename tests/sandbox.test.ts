import { describe, expect, it } from 'vitest';

import {
  budgetMonthlyEquivalent,
  compareSandbox,
  simulateSandbox,
  type SandboxBaseline,
  type SandboxEvent,
} from '@/utils/sandbox';

const R = (rupees: number) => rupees * 100;

function baseline(overrides: Partial<SandboxBaseline> = {}): SandboxBaseline {
  return {
    startingCash: R(50000),
    startingNetWorth: R(500000),
    monthlyIncome: R(100000),
    fixedExpenses: R(60000),
    subscriptions: R(1000),
    budgetSpending: 0,
    plannedSavings: 0,
    investmentContributions: 0,
    emergencyReserve: 0,
    ...overrides,
  };
}

function event(overrides: Partial<SandboxEvent> & { type: SandboxEvent['type']; amount: number }): SandboxEvent {
  return {
    id: `ev_${overrides.type}_${overrides.amount}`,
    startMonth: 0,
    durationMonths: null,
    ...overrides,
  };
}

describe('budgetMonthlyEquivalent', () => {
  it('normalises weekly, monthly, yearly and custom budgets to a month', () => {
    expect(budgetMonthlyEquivalent({ amount: R(1000), period: 'monthly', startDate: '2026-01-01' })).toBe(R(1000));
    expect(budgetMonthlyEquivalent({ amount: R(1200), period: 'yearly', startDate: '2026-01-01' })).toBe(R(100));
    expect(budgetMonthlyEquivalent({ amount: R(700), period: 'weekly', startDate: '2026-01-01' })).toBe(
      Math.round((R(700) * 52) / 12),
    );
    expect(
      budgetMonthlyEquivalent({ amount: R(900), period: 'custom', startDate: '2026-01-01', endDate: '2026-01-30' }),
    ).toBe(R(900));
    expect(budgetMonthlyEquivalent({ amount: R(900), period: 'custom', startDate: '2026-01-01', endDate: null })).toBe(
      R(900),
    );
  });
});

describe('simulateSandbox', () => {
  it('projects flat baseline cash and net worth month by month', () => {
    const result = simulateSandbox(baseline(), [], 3);
    expect(result.points.map((point) => point.month)).toEqual([0, 1, 2, 3]);
    expect(result.points[0]).toMatchObject({ cash: R(50000), netWorth: R(500000) });
    expect(result.points[1]).toMatchObject({
      cash: R(90000),
      netWorth: R(540000),
      savings: R(40000),
      cashFlow: R(40000),
    });
    expect(result.points[3]).toMatchObject({ cash: R(170000), netWorth: R(620000) });
    expect(result.monthlySavings).toBe(R(40000));
    expect(result.cumulativeSavings).toBe(R(120000));
    expect(result.endingNetWorth).toBe(R(620000));
    expect(result.warnings).toEqual([]);
  });

  it('treats planned savings and investment contributions as cash transfers, not expenses', () => {
    const result = simulateSandbox(
      baseline({ plannedSavings: R(5000), investmentContributions: R(10000) }),
      [],
      1,
    );
    expect(result.points[1]).toMatchObject({
      netWorth: R(540000),
      savings: R(40000),
      cashFlow: R(25000),
      cash: R(75000),
    });
  });

  it('applies salary changes, additional income and subscription cancellations', () => {
    const events = [
      event({ type: 'salary_change', amount: R(10000) }),
      event({ type: 'additional_income', amount: R(5000) }),
      event({ type: 'subscription_cancel', amount: R(1000) }),
    ];
    const result = simulateSandbox(baseline({ fixedExpenses: R(61000) }), events, 1);
    // baseline expenses 61,000 → after cancel 60,000; income 100,000 + 10,000 + 5,000 = 115,000
    expect(result.points[1]!.savings).toBe(R(55000));
    expect(result.monthlySavings).toBe(R(55000));
  });

  it('handles signed salary cuts and living expense changes', () => {
    const events = [
      event({ type: 'salary_change', amount: -R(10000) }),
      event({ type: 'living_expense_change', amount: R(2000) }),
    ];
    const result = simulateSandbox(baseline(), events, 1);
    expect(result.points[1]!.savings).toBe(R(28000));
  });

  it('applies job loss for its duration and restores income afterwards', () => {
    const result = simulateSandbox(baseline(), [event({ type: 'job_loss', amount: 0, durationMonths: 6 })], 7);
    expect(result.points[1]!.savings).toBe(-R(60000));
    expect(result.points[6]!.savings).toBe(-R(60000));
    expect(result.points[7]!.savings).toBe(R(40000));
    // Income override removes a specific amount instead of the whole baseline.
    const overridden = simulateSandbox(baseline(), [event({ type: 'job_loss', amount: R(80000), durationMonths: 1 })], 1);
    expect(overridden.points[1]!.savings).toBe(-R(40000));
  });

  it('applies a new loan EMI for its duration and reports peak monthly EMI', () => {
    const loan = event({ type: 'new_loan', amount: R(5000), durationMonths: 12 });
    const result = simulateSandbox(baseline(), [loan], 24);
    expect(result.points[1]!.savings).toBe(R(35000));
    expect(result.points[1]!.activeEmi).toBe(R(5000));
    expect(result.peakMonthlyEmi).toBe(R(5000));
    expect(result.points[12]!.savings).toBe(R(35000));
    expect(result.points[13]!.savings).toBe(R(40000));
    expect(result.points[13]!.activeEmi).toBe(0);
  });

  it('starts events at their month offset and applies durations precisely', () => {
    const extra = event({ type: 'additional_income', amount: R(10000), startMonth: 1, durationMonths: 2 });
    const result = simulateSandbox(baseline(), [extra], 4);
    expect(result.points[1]!.savings).toBe(R(40000));
    expect(result.points[2]!.savings).toBe(R(50000));
    expect(result.points[3]!.savings).toBe(R(50000));
    expect(result.points[4]!.savings).toBe(R(40000));
    expect(result.monthlySavings).toBe(R(40000));
  });

  it('charges a major purchase once in its chosen month', () => {
    const purchase = event({ type: 'major_purchase', amount: R(30000), startMonth: 2 });
    const result = simulateSandbox(baseline(), [purchase], 4);
    expect(result.points[1]!.savings).toBe(R(40000));
    expect(result.points[2]!.savings).toBe(R(40000));
    expect(result.points[3]!.savings).toBe(R(10000));
    expect(result.points[4]!.savings).toBe(R(40000));
    expect(result.cumulativeSavings).toBe(R(130000));
  });

  it('applies moving monthly costs and the one-time moving cost', () => {
    const move = event({ type: 'move_city', amount: R(3000), oneTimeAmount: R(20000), startMonth: 1 });
    const result = simulateSandbox(baseline(), [move], 3);
    expect(result.points[1]!.savings).toBe(R(40000));
    expect(result.points[2]!.savings).toBe(R(17000)); // 40,000 - 3,000 - 20,000
    expect(result.points[3]!.savings).toBe(R(37000));
  });

  it('treats investment contributions as cash out but net-worth neutral', () => {
    const invest = event({ type: 'investment_contribution', amount: R(15000) });
    const result = simulateSandbox(baseline(), [invest], 2);
    expect(result.points[1]!.savings).toBe(R(40000));
    expect(result.points[1]!.cashFlow).toBe(R(25000));
    expect(result.points[2]!.netWorth).toBe(R(580000));
    expect(result.points[2]!.cash).toBe(R(100000));
  });

  it('ignores events that start after the horizon', () => {
    const late = event({ type: 'major_purchase', amount: R(10000), startMonth: 12 });
    const result = simulateSandbox(baseline(), [late], 12);
    expect(result.cumulativeSavings).toBe(R(40000) * 12);
    expect(result.endingNetWorth).toBe(R(500000) + R(40000) * 12);
  });

  it('supports the 3/6/12/24/60-month horizons', () => {
    for (const horizon of [3, 6, 12, 24, 60]) {
      const result = simulateSandbox(baseline(), [], horizon);
      expect(result.points).toHaveLength(horizon + 1);
      expect(result.points[result.points.length - 1]!.month).toBe(horizon);
    }
  });
});

describe('sandbox warnings', () => {
  it('warns on projected negative cash with the first month below zero and deepest gap', () => {
    const jobLoss = event({ type: 'job_loss', amount: 0, durationMonths: 2 });
    // Baseline monthly savings -60,000; starting cash 50,000 → month1 -10,000, month2 -70,000 (lowest)
    const result = simulateSandbox(baseline(), [jobLoss], 3);
    expect(result.lowestCash).toBe(-R(70000));
    expect(result.lowestCashMonth).toBe(2);
    expect(result.warnings).toContainEqual({
      kind: 'cash_negative',
      month: 1,
      amount: R(70000),
      reserve: 0,
    });
    expect(result.warnings.some((warning) => warning.kind === 'negative_savings')).toBe(true);
  });

  it('warns when cash stays positive but dips below the emergency reserve', () => {
    const result = simulateSandbox(
      baseline({ emergencyReserve: R(100000) }),
      [event({ type: 'major_purchase', amount: R(20000), startMonth: 0 })],
      2,
    );
    // Month1 cash = 50,000 + 40,000 - 20,000 = 70,000 < 100,000 reserve
    expect(result.lowestCash).toBe(R(70000));
    expect(result.warnings).toContainEqual({
      kind: 'below_reserve',
      month: 1,
      amount: R(30000),
      reserve: R(100000),
    });
  });

  it('prefers the shortfall warning over the reserve warning when both would apply', () => {
    const result = simulateSandbox(
      baseline({ emergencyReserve: R(100000), startingCash: R(10000) }),
      [event({ type: 'major_purchase', amount: R(60000), startMonth: 0 })],
      1,
    );
    expect(result.warnings.filter((warning) => warning.kind !== 'negative_savings').map((warning) => warning.kind)).toEqual([
      'cash_negative',
    ]);
  });

  it('emits a negative savings warning for a month with outflows above income', () => {
    const result = simulateSandbox(
      baseline(),
      [event({ type: 'major_purchase', amount: R(50000), startMonth: 1 })],
      2,
    );
    expect(result.warnings).toContainEqual({ kind: 'negative_savings', month: 2, amount: R(10000) });
  });

  it('stays quiet when cash stays above zero and the reserve', () => {
    const result = simulateSandbox(
      baseline({ emergencyReserve: R(10000) }),
      [event({ type: 'salary_change', amount: R(5000) })],
      12,
    );
    expect(result.warnings).toEqual([]);
  });
});

describe('compareSandbox', () => {
  it('returns baseline, simulated trajectories and their deltas', () => {
    const events = [event({ type: 'new_loan', amount: R(5000), durationMonths: 12 })];
    const comparison = compareSandbox(baseline(), events, 12);
    expect(comparison.baseline.cumulativeSavings).toBe(R(40000) * 12);
    expect(comparison.simulated.cumulativeSavings).toBe(R(35000) * 12);
    expect(comparison.simulated.monthlySavings).toBe(R(35000));
    expect(comparison.deltas).toEqual({
      monthlySavings: -R(5000),
      cumulativeSavings: -R(5000) * 12,
      endingCash: -R(5000) * 12,
      endingNetWorth: -R(5000) * 12,
    });
  });

  it('matches the baseline trajectory when there are no events', () => {
    const comparison = compareSandbox(baseline(), [], 6);
    expect(comparison.deltas).toEqual({
      monthlySavings: 0,
      cumulativeSavings: 0,
      endingCash: 0,
      endingNetWorth: 0,
    });
    expect(comparison.simulated.points).toEqual(comparison.baseline.points);
  });
});
