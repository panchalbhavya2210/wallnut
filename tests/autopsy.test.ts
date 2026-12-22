import { describe, expect, it } from 'vitest';

import {
  AUTOPSY_BUCKETS,
  classifyExpenseBucket,
  computeFinancialAutopsy,
  type AutopsyBucketTotals,
  type AutopsyInput,
  type AutopsyPeriodInput,
} from '@/utils/autopsy';

const R = (rupees: number) => rupees * 100;

function period(overrides: Partial<AutopsyPeriodInput> = {}): AutopsyPeriodInput {
  return {
    income: R(60000),
    incomeCount: 1,
    categories: [
      { categoryId: 'food', name: 'Food & Dining', color: '#f00', spending: R(10000), count: 5, bucket: 'discretionary' },
      { categoryId: 'rent', name: 'Rent', color: '#0f0', spending: R(12000), count: 1, bucket: 'recurring' },
      { categoryId: 'health', name: 'Health', color: '#00f', spending: R(2000), count: 1, bucket: 'exceptional' },
    ],
    merchants: [
      { name: 'Swiggy', spending: R(5000), count: 3 },
      { name: 'Landlord', spending: R(12000), count: 1 },
    ],
    ...overrides,
  };
}

function bucketTotals(overrides: Partial<AutopsyBucketTotals> = {}): AutopsyBucketTotals {
  return { recurring: R(12000), exceptional: R(2000), discretionary: R(8000), essential: R(2000), ...overrides };
}

function makeInput(): AutopsyInput {
  return {
    current: {
      income: R(58000),
      incomeCount: 1,
      categories: [
        { categoryId: 'food', name: 'Food & Dining', color: '#f00', spending: R(12000), count: 8, bucket: 'discretionary' },
        { categoryId: 'rent', name: 'Rent', color: '#0f0', spending: R(12000), count: 1, bucket: 'recurring' },
        { categoryId: 'health', name: 'Health', color: '#00f', spending: R(5000), count: 1, bucket: 'exceptional' },
      ],
      merchants: [
        { name: 'Swiggy', spending: R(8000), count: 5 },
        { name: 'Landlord', spending: R(12000), count: 1 },
      ],
    },
    baselinePeriods: [
      period(),
      period({ categories: period().categories.map((c) => (c.categoryId === 'food' ? { ...c, count: 6 } : c)) }),
      period({ categories: period().categories.map((c) => (c.categoryId === 'food' ? { ...c, count: 4 } : c)) }),
    ],
    buckets: {
      current: bucketTotals({ recurring: R(12000), exceptional: R(5000), discretionary: R(8000), essential: R(4000) }),
      baselinePeriods: [
        bucketTotals({ recurring: R(12000), exceptional: R(1000), discretionary: R(7000), essential: R(4000) }),
        bucketTotals({ recurring: R(12000), exceptional: R(1000), discretionary: R(7000), essential: R(4000) }),
        bucketTotals({ recurring: R(12000), exceptional: R(1000), discretionary: R(7000), essential: R(4000) }),
      ],
    },
  };
}

describe('classifyExpenseBucket', () => {
  it('classifies recurring first regardless of amount or category', () => {
    expect(
      classifyExpenseBucket({ isRecurring: true, amount: R(20000), rootName: 'Shopping', categoryName: 'Electronics' }),
    ).toBe('recurring');
  });

  it('classifies large non-recurring one-offs as exceptional before category rules', () => {
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(5000), rootName: 'Shopping', categoryName: 'Electronics' }),
    ).toBe('exceptional');
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(4999), rootName: 'Shopping', categoryName: 'Electronics' }),
    ).toBe('discretionary');
    expect(
      classifyExpenseBucket({
        isRecurring: false,
        amount: R(6000),
        rootName: 'Health',
        categoryName: 'Medical',
        exceptionalThreshold: R(10000),
      }),
    ).toBe('essential');
  });

  it('keeps groceries essential even though their root is Food & Dining', () => {
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(800), rootName: 'Food & Dining', categoryName: 'Groceries' }),
    ).toBe('essential');
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(800), rootName: 'Food & Dining', categoryName: 'Restaurants' }),
    ).toBe('discretionary');
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(800), rootName: 'Food & Dining', categoryName: 'Food & Dining' }),
    ).toBe('discretionary');
  });

  it('classifies everyday non-recurring essentials as essential', () => {
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(600), rootName: 'Transport', categoryName: 'Taxi' }),
    ).toBe('essential');
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(600), rootName: 'Bills & Utilities', categoryName: 'Electricity' }),
    ).toBe('essential');
    expect(
      classifyExpenseBucket({ isRecurring: false, amount: R(600), rootName: 'Entertainment', categoryName: 'Movies' }),
    ).toBe('discretionary');
  });
});

describe('computeFinancialAutopsy', () => {
  it('reconciles income and category factors exactly to the savings change', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.summary).toMatchObject({
      currentIncome: R(58000),
      baselineIncome: R(60000),
      incomeChange: -R(2000),
      currentSpending: R(29000),
      baselineSpending: R(24000),
      spendingChange: R(5000),
      currentSavings: R(29000),
      baselineSavings: R(36000),
      savingsChange: -R(7000),
    });
    expect(result.reconciles).toBe(true);
    expect(result.factors.reduce((sum, factor) => sum + factor.impact, 0)).toBe(-R(7000));
    expect(result.unchanged).toBe(false);
  });

  it('ranks factors by absolute impact and keeps income and category fields correct', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.factors.map((factor) => factor.key)).toEqual(['category:health', 'category:food', 'income']);
    const health = result.factors[0]!;
    expect(health).toMatchObject({
      kind: 'category',
      label: 'Health',
      current: R(5000),
      baseline: R(2000),
      delta: R(3000),
      impact: -R(3000),
      spendingIncreased: true,
      bucket: 'exceptional',
    });
    expect(health.changePercent).toBeCloseTo(150, 5);
    const food = result.factors[1]!;
    expect(food).toMatchObject({
      currentCount: 8,
      baselineCount: 5,
      countDelta: 3,
      impact: -R(2000),
    });
    const income = result.factors[2]!;
    expect(income).toMatchObject({
      kind: 'income',
      current: R(58000),
      baseline: R(60000),
      delta: -R(2000),
      impact: -R(2000),
    });
  });

  it('ranks merchant contributions and identifies increased transaction frequency', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.merchantFactors[0]).toMatchObject({
      name: 'Swiggy',
      current: R(8000),
      baseline: R(5000),
      delta: R(3000),
      countDelta: 2,
    });
    expect(result.frequencyDrivers.map((factor) => factor.key)).toEqual(['category:food']);
    expect(result.frequencyDrivers[0]!.countDelta).toBe(3);
  });

  it('builds spending bucket breakdowns whose deltas reconcile to spendingChange', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.buckets.map((bucket) => bucket.bucket)).toEqual([...AUTOPSY_BUCKETS]);
    expect(result.buckets.map((bucket) => bucket.delta)).toEqual([0, R(4000), R(1000), 0]);
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.delta, 0)).toBe(R(5000));
    expect(result.buckets[0]).toMatchObject({ current: R(12000), baseline: R(12000) });
  });

  it('normalises rounding residuals across buckets so bucket deltas equal spending change', () => {
    const input = makeInput();
    input.current.categories = [
      { categoryId: 'a', name: 'A', color: null, spending: 1001, count: 1, bucket: 'essential' },
      { categoryId: 'b', name: 'B', color: null, spending: 1002, count: 1, bucket: 'discretionary' },
    ];
    input.baselinePeriods = [
      {
        income: 0,
        incomeCount: 0,
        categories: [
          { categoryId: 'a', name: 'A', color: null, spending: 300, count: 1, bucket: 'essential' },
          { categoryId: 'b', name: 'B', color: null, spending: 300, count: 1, bucket: 'discretionary' },
        ],
        merchants: [],
      },
      {
        income: 0,
        incomeCount: 0,
        categories: [
          { categoryId: 'a', name: 'A', color: null, spending: 300, count: 1, bucket: 'essential' },
          { categoryId: 'b', name: 'B', color: null, spending: 301, count: 1, bucket: 'discretionary' },
        ],
        merchants: [],
      },
    ];
    input.current.merchants = [];
    input.buckets = {
      current: { recurring: 0, exceptional: 0, discretionary: 1002, essential: 1001 },
      baselinePeriods: [
        { recurring: 0, exceptional: 0, discretionary: 300, essential: 300 },
        { recurring: 0, exceptional: 0, discretionary: 301, essential: 300 },
      ],
    };
    const result = computeFinancialAutopsy(input);
    expect(result.reconciles).toBe(true);
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.delta, 0)).toBe(result.summary.spendingChange);
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.baseline, 0)).toBe(result.summary.baselineSpending);
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.current, 0)).toBe(result.summary.currentSpending);
  });

  it('builds a waterfall from usual savings through factors to this cycle', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.waterfall[0]).toMatchObject({ key: 'start', kind: 'start', endValue: R(36000) });
    expect(result.waterfall[result.waterfall.length - 1]).toMatchObject({
      key: 'end',
      kind: 'end',
      endValue: R(29000),
    });
    const factorSteps = result.waterfall.filter((step) => step.kind === 'factor');
    expect(factorSteps.map((step) => step.key)).toEqual(['income', 'category:health', 'category:food']);
    expect(factorSteps.reduce((sum, step) => sum + step.impact, 0)).toBe(-R(7000));
    // Running values connect continuously.
    for (let index = 1; index < result.waterfall.length - 1; index++) {
      expect(result.waterfall[index]!.startValue).toBe(result.waterfall[index - 1]!.endValue);
    }
    expect(result.waterfall[result.waterfall.length - 1]!.impact).toBe(R(29000));
  });

  it('groups small factors into Other changes when there are more than five factors', () => {
    const categories = Array.from({ length: 7 }, (_, index) => ({
      categoryId: `c${index}`,
      name: `Category ${index}`,
      color: null,
      spending: R(2000),
      count: 1,
    }));
    const baselineCategories = categories.map((category) => ({ ...category, spending: R(1000) }));
    const result = computeFinancialAutopsy({
      current: { income: R(60000), incomeCount: 1, categories, merchants: [] },
      baselinePeriods: [{ income: R(60000), incomeCount: 1, categories: baselineCategories, merchants: [] }],
    });
    expect(result.reconciles).toBe(true);
    expect(result.factors).toHaveLength(7);
    const other = result.waterfall.find((step) => step.kind === 'other');
    expect(other).toMatchObject({ key: 'other', label: 'Other changes', impact: -R(2000) });
    const factorSteps = result.waterfall.filter((step) => step.kind === 'factor');
    expect(factorSteps).toHaveLength(5);
    expect(result.waterfall[result.waterfall.length - 1]!.endValue).toBe(result.summary.currentSavings);
  });

  it('generates calm, structured suggestions for one-off and discretionary drags', () => {
    const result = computeFinancialAutopsy(makeInput());
    expect(result.suggestions).toEqual([
      { kind: 'one_off', factorKey: 'category:health', amount: R(3000) },
      { kind: 'reduce_category', factorKey: 'category:food', amount: R(2000), countDelta: 3 },
    ]);
  });

  it('suggests reviewing recurring commitments when recurring spending rose', () => {
    const input = makeInput();
    input.current.categories = input.current.categories.map((c) => (c.categoryId === 'rent' ? { ...c, spending: R(13000) } : c));
    input.buckets!.current.recurring = R(13000);
    const result = computeFinancialAutopsy(input);
    expect(result.buckets.find((bucket) => bucket.bucket === 'recurring')!.delta).toBe(R(1000));
    expect(result.suggestions.some((suggestion) => suggestion.kind === 'review_recurring')).toBe(true);
  });

  it('suggests moving the surplus when savings improved and handles income changes', () => {
    const input: AutopsyInput = {
      current: {
        income: R(65000),
        incomeCount: 1,
        categories: [{ categoryId: 'rent', name: 'Rent', color: null, spending: R(12000), count: 1, bucket: 'recurring' }],
        merchants: [],
      },
      baselinePeriods: [
        {
          income: R(60000),
          incomeCount: 1,
          categories: [{ categoryId: 'rent', name: 'Rent', color: null, spending: R(12000), count: 1, bucket: 'recurring' }],
          merchants: [],
        },
      ],
    };
    const result = computeFinancialAutopsy(input);
    expect(result.summary.savingsChange).toBe(R(5000));
    expect(result.factors).toHaveLength(1);
    expect(result.factors[0]).toMatchObject({ kind: 'income', impact: R(5000) });
    expect(result.suggestions).toEqual([{ kind: 'save_surplus', factorKey: null, amount: R(5000) }]);

    const incomeDrop: AutopsyInput = {
      ...input,
      current: { ...input.current, income: R(55000) },
    };
    const dropResult = computeFinancialAutopsy(incomeDrop);
    expect(dropResult.suggestions[0]).toEqual({
      kind: 'income_change',
      factorKey: 'income',
      amount: R(5000),
    });
  });

  it('returns an unchanged result when nothing moved', () => {
    const result = computeFinancialAutopsy({
      current: period(),
      baselinePeriods: [period(), period(), period()],
    });
    expect(result.unchanged).toBe(true);
    expect(result.factors).toEqual([]);
    expect(result.waterfall).toEqual([]);
    expect(result.suggestions).toEqual([{ kind: 'steady', factorKey: null, amount: 0 }]);
    expect(result.reconciles).toBe(true);
    expect(result.summary.savingsChange).toBe(0);
  });

  it('averages three baseline periods and uses counts as averages', () => {
    const input = makeInput();
    input.baselinePeriods = [
      period({
        categories: period().categories.map((c) =>
          c.categoryId === 'food' ? { ...c, spending: R(8000), count: 4 } : c,
        ),
      }),
      period({
        categories: period().categories.map((c) =>
          c.categoryId === 'food' ? { ...c, spending: R(10000), count: 5 } : c,
        ),
      }),
      period({
        categories: period().categories.map((c) =>
          c.categoryId === 'food' ? { ...c, spending: R(12000), count: 6 } : c,
        ),
      }),
    ];
    const result = computeFinancialAutopsy(input);
    const food = result.factors.find((factor) => factor.key === 'category:food')!;
    expect(food.baseline).toBe(R(10000));
    expect(food.baselineCount).toBe(5);
    expect(result.reconciles).toBe(true);
  });
});
