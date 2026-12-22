import { describe, expect, it } from 'vitest';

import {
  buildItemBasket,
  buildSubscriptionBasketItem,
  computePersonalInflation,
  decomposeSpendingGrowth,
  inflationConfidenceLabel,
  normalizeItemKey,
  type InflationBasketItem,
  type PriceObservationInput,
} from '@/utils/inflation';

const R = (rupees: number) => rupees * 100;

const NOW = new Date(2026, 11, 20); // 20 Dec 2026

function observation(overrides: Partial<PriceObservationInput> & { itemName: string; unitPrice: number; date: string }): PriceObservationInput {
  return {
    quantity: 1,
    categoryId: 'cat_groceries',
    ...overrides,
  };
}

describe('normalizeItemKey', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normalizeItemKey('  Brown   Bread ')).toBe('brown bread');
    expect(normalizeItemKey('MILK')).toBe('milk');
  });
});

describe('buildItemBasket', () => {
  it('groups comparable observations, keeps price change points and averages monthly quantity', () => {
    const items = buildItemBasket([
      observation({ id: '1', itemName: 'Milk', unitPrice: R(60), quantity: 2, date: '2026-09-05' }),
      observation({ id: '2', itemName: 'milk', unitPrice: R(60), quantity: 2, date: '2026-10-05' }),
      observation({ id: '3', itemName: ' Milk ', unitPrice: R(66), quantity: 4, date: '2026-11-05' }),
      observation({ id: '4', itemName: 'Single Visit', unitPrice: R(100), date: '2026-10-01' }),
      observation({ id: '5', itemName: 'Free Sample', unitPrice: 0, date: '2026-10-01' }),
    ]);
    expect(items).toHaveLength(1);
    const milk = items[0]!;
    expect(milk.name).toBe('Milk');
    expect(milk.kind).toBe('item');
    expect(milk.baselinePrice).toBe(R(60));
    expect(milk.currentPrice).toBe(R(66));
    // 8 units across 3 observed months → 2.667 per month
    expect(milk.monthlyQuantity).toBeCloseTo(8 / 3, 5);
    expect(milk.points).toEqual([
      { date: '2026-09-05', price: R(60) },
      { date: '2026-11-05', price: R(66) },
    ]);
    expect(milk.observations).toBe(3);
    expect(milk.categoryId).toBe('cat_groceries');
  });

  it('skips observations on the same date and keeps unchanged prices as one point', () => {
    const items = buildItemBasket([
      observation({ id: '1', itemName: 'Same Day', unitPrice: R(10), date: '2026-10-01' }),
      observation({ id: '2', itemName: 'Same Day', unitPrice: R(12), date: '2026-10-01' }),
      observation({ id: '3', itemName: 'Flat Price', unitPrice: R(50), date: '2026-09-01' }),
      observation({ id: '4', itemName: 'Flat Price', unitPrice: R(50), date: '2026-11-01' }),
    ]);
    expect(items.map((item) => item.name)).toEqual(['Flat Price']);
    expect(items[0]!.points).toHaveLength(1);
    expect(items[0]!.baselinePrice).toBe(R(50));
    expect(items[0]!.currentPrice).toBe(R(50));
  });
});

describe('buildSubscriptionBasketItem', () => {
  it('converts monthly price history into a subscription basket entry', () => {
    const item = buildSubscriptionBasketItem({
      id: 'rec_netflix',
      name: 'Netflix',
      categoryId: 'cat_subs',
      categoryName: 'Subscriptions',
      frequency: 'monthly',
      interval: 1,
      priceHistory: [
        { date: '2026-07-10', amount: R(649) },
        { date: '2026-12-10', amount: R(799) },
      ],
      chargeCount: 6,
    });
    expect(item).not.toBeNull();
    expect(item).toMatchObject({
      key: 'subscription:rec_netflix',
      name: 'Netflix',
      kind: 'subscription',
      categoryName: 'Subscriptions',
      baselinePrice: R(649),
      currentPrice: R(799),
      monthlyQuantity: 1,
      observations: 6,
    });
  });

  it('normalises yearly prices to a monthly equivalent and skips too little history', () => {
    const yearly = buildSubscriptionBasketItem({
      id: 'rec_yearly',
      name: 'Cloud Storage',
      categoryId: null,
      frequency: 'yearly',
      interval: 1,
      priceHistory: [{ date: '2026-01-01', amount: R(12000) }],
      chargeCount: 2,
    });
    expect(yearly?.baselinePrice).toBe(R(1000));
    expect(yearly?.currentPrice).toBe(R(1000));

    expect(
      buildSubscriptionBasketItem({
        id: 'rec_new',
        name: 'New',
        categoryId: null,
        frequency: 'monthly',
        interval: 1,
        priceHistory: [{ date: '2026-12-01', amount: R(100) }],
        chargeCount: 1,
      }),
    ).toBeNull();
    expect(
      buildSubscriptionBasketItem({
        id: 'rec_empty',
        name: 'Empty',
        categoryId: null,
        frequency: 'monthly',
        interval: 1,
        priceHistory: [],
        chargeCount: 5,
      }),
    ).toBeNull();
  });
});

describe('decomposeSpendingGrowth', () => {
  it('splits the change exactly into frequency and average-ticket effects', () => {
    const result = decomposeSpendingGrowth([
      {
        categoryId: 'food',
        name: 'Food',
        currentTotal: R(2400),
        currentCount: 20,
        baselineTotals: [R(1000), R(1000), R(1000)],
        baselineCounts: [10, 10, 10],
      },
      {
        categoryId: 'bills',
        name: 'Bills',
        currentTotal: R(1000),
        currentCount: 5,
        baselineTotals: [R(1000), R(1000), R(1000)],
        baselineCounts: [5, 5, 5],
      },
    ]);
    expect(result.currentTotal).toBe(R(3400));
    expect(result.baselineAverage).toBe(R(2000));
    expect(result.changeAmount).toBe(R(1400));
    expect(result.changePercent).toBeCloseTo(70, 5);
    const food = result.categories.find((category) => category.categoryId === 'food')!;
    expect(food.frequencyEffect).toBe(R(1000)); // 10 extra purchases × ₹100 baseline ticket
    expect(food.ticketEffect).toBe(R(400)); // ₹120 current ticket vs ₹100 × 20
    expect(food.frequencyEffect + food.ticketEffect).toBe(food.changeAmount);
    expect(result.frequencyEffect).toBe(R(1000));
    expect(result.ticketEffect).toBe(R(400));
    expect(result.frequencyEffect + result.ticketEffect).toBe(result.changeAmount);
  });

  it('handles zero baseline and orders categories by absolute change', () => {
    const result = decomposeSpendingGrowth([
      { categoryId: 'a', name: 'A', currentTotal: R(500), currentCount: 2, baselineTotals: [0, 0, 0], baselineCounts: [0, 0, 0] },
      { categoryId: 'b', name: 'B', currentTotal: R(100), currentCount: 1, baselineTotals: [R(100), R(100), R(100)], baselineCounts: [1, 1, 1] },
    ]);
    expect(result.categories[0]!.categoryId).toBe('a');
    expect(result.categories[0]!.changePercent).toBeNull();
    expect(result.categories[0]!.frequencyEffect + result.categories[0]!.ticketEffect).toBe(R(500));
  });
});

function basketItem(overrides: Partial<InflationBasketItem> & { key: string; name: string }): InflationBasketItem {
  return {
    kind: 'item',
    categoryId: 'cat_food',
    categoryName: 'Groceries',
    baselinePrice: R(100),
    currentPrice: R(100),
    monthlyQuantity: 1,
    points: [{ date: '2026-10-10', price: R(100) }],
    observations: 2,
    ...overrides,
  };
}

describe('computePersonalInflation', () => {
  const items: InflationBasketItem[] = [
    basketItem({
      key: 'milk',
      name: 'Milk',
      baselinePrice: R(60),
      currentPrice: R(66),
      monthlyQuantity: 2,
      points: [
        { date: '2026-10-10', price: R(60) },
        { date: '2026-12-10', price: R(66) },
      ],
    }),
    basketItem({
      key: 'bread',
      name: 'Bread',
      baselinePrice: R(50),
      currentPrice: R(50),
      monthlyQuantity: 2,
      points: [{ date: '2026-11-10', price: R(50) }],
    }),
    {
      key: 'subscription:internet',
      name: 'Internet',
      kind: 'subscription',
      categoryId: 'cat_bills',
      categoryName: 'Bills & Utilities',
      baselinePrice: R(200),
      currentPrice: R(250),
      monthlyQuantity: 1,
      points: [
        { date: '2026-09-01', price: R(200) },
        { date: '2026-12-01', price: R(250) },
      ],
      observations: 6,
    },
  ];

  it('weights the basket by baseline quantities and reports inflation and monthly impact', () => {
    // baseline: 60*2 + 50*2 + 200 = 420; current: 66*2 + 50*2 + 250 = 482; impact 62
    const result = computePersonalInflation({ items, now: NOW, monthStartDay: 1 });
    expect(result.basis).toBe('prices');
    expect(result.baselineMonthlyCost).toBe(R(420));
    expect(result.currentMonthlyCost).toBe(R(482));
    expect(result.monthlyImpact).toBe(R(62));
    expect(result.inflationPercent).toBeCloseTo((62 / 420) * 100, 5);
    expect(result.itemCount).toBe(3);
    expect(result.comparableItemCount).toBe(2);
    expect(result.subscriptionCount).toBe(1);
    expect(result.confidence).toBe('medium');
    expect(result.items.map((item) => item.key)).toEqual(['subscription:internet', 'milk', 'bread']);
    expect(result.items[0]).toMatchObject({ changePercent: 25, monthlyImpact: R(50) });
    expect(result.items[1]).toMatchObject({ changePercent: 10, monthlyImpact: R(12) });
  });

  it('builds a monthly trend carrying forward the latest known price and starting at the first observation month', () => {
    const result = computePersonalInflation({ items, now: NOW, monthStartDay: 1, months: 12 });
    expect(result.trend.map((point) => point.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(result.monthsTracked).toBe(4);
    expect(result.trend[0]).toMatchObject({ monthlyCost: R(420), inflationPercent: 0 });
    expect(result.trend[1]).toMatchObject({ monthlyCost: R(420), inflationPercent: 0 });
    expect(result.trend[2]).toMatchObject({ monthlyCost: R(420), inflationPercent: 0 });
    expect(result.trend[3]!.monthlyCost).toBe(R(482));
    expect(result.trend[3]!.inflationPercent).toBeCloseTo((62 / 420) * 100, 5);
  });

  it('groups the category breakdown and sorts by monthly impact', () => {
    const result = computePersonalInflation({ items, now: NOW, monthStartDay: 1 });
    expect(result.categories.map((category) => category.name)).toEqual(['Bills & Utilities', 'Groceries']);
    expect(result.categories[0]).toMatchObject({
      baselineMonthlyCost: R(200),
      currentMonthlyCost: R(250),
      monthlyImpact: R(50),
      changePercent: 25,
      itemCount: 1,
    });
    expect(result.categories[1]).toMatchObject({
      baselineMonthlyCost: R(220),
      currentMonthlyCost: R(232),
      monthlyImpact: R(12),
      itemCount: 2,
    });
    expect(result.categories[1]!.changePercent).toBeCloseTo((12 / 220) * 100, 5);
  });

  it('raises confidence to high with three or more item prices and medium with subscriptions only', () => {
    const high = computePersonalInflation({
      items: [
        basketItem({ key: 'a', name: 'A' }),
        basketItem({ key: 'b', name: 'B' }),
        basketItem({ key: 'c', name: 'C' }),
      ],
      now: NOW,
    });
    expect(high.confidence).toBe('high');
    const subsOnly = computePersonalInflation({
      items: [
        {
          key: 'subscription:a',
          name: 'A',
          kind: 'subscription',
          categoryId: null,
          categoryName: null,
          baselinePrice: R(100),
          currentPrice: R(110),
          monthlyQuantity: 1,
          points: [{ date: '2026-11-01', price: R(100) }],
          observations: 2,
        },
      ],
      now: NOW,
    });
    expect(subsOnly.confidence).toBe('medium');
    expect(inflationConfidenceLabel('high')).toBe('High confidence');
    expect(inflationConfidenceLabel('medium')).toBe('Medium confidence');
    expect(inflationConfidenceLabel('low')).toBe('Low confidence');
  });

  it('falls back to labelled spending growth when there are no comparable prices', () => {
    const result = computePersonalInflation({
      items: [],
      now: NOW,
      spendingFallback: {
        currentTotal: R(1200),
        baselineAverage: R(1000),
        changePercent: 20,
        months: 4,
        categories: [
          {
            categoryId: 'food',
            name: 'Food',
            currentTotal: R(1200),
            baselineAverage: R(1000),
            changeAmount: R(200),
            changePercent: 20,
            currentCount: 10,
            baselineCount: 8,
            frequencyEffect: R(100),
            ticketEffect: R(100),
          },
        ],
      },
    });
    expect(result.basis).toBe('spending');
    expect(result.confidence).toBe('low');
    expect(result.inflationPercent).toBe(20);
    expect(result.monthlyImpact).toBe(R(200));
    expect(result.baselineMonthlyCost).toBe(R(1000));
    expect(result.currentMonthlyCost).toBe(R(1200));
    expect(result.items).toEqual([]);
    expect(result.trend).toEqual([]);
    expect(result.monthsTracked).toBe(4);
    expect(result.categories).toHaveLength(1);
    expect(result.categories[0]).toMatchObject({ name: 'Food', monthlyImpact: R(200) });
  });

  it('returns basis none when neither prices nor spending totals exist', () => {
    const result = computePersonalInflation({ items: [], now: NOW });
    expect(result).toMatchObject({
      basis: 'none',
      confidence: 'low',
      inflationPercent: null,
      monthlyImpact: 0,
      items: [],
      categories: [],
      trend: [],
    });
  });

  it('handles decreasing basket costs with negative impact', () => {
    const cheaper = basketItem({
      key: 'sale',
      name: 'Sale Item',
      baselinePrice: R(200),
      currentPrice: R(150),
      monthlyQuantity: 1,
      points: [
        { date: '2026-10-01', price: R(200) },
        { date: '2026-12-01', price: R(150) },
      ],
    });
    const result = computePersonalInflation({ items: [cheaper], now: NOW });
    expect(result.monthlyImpact).toBe(-R(50));
    expect(result.inflationPercent).toBe(-25);
    expect(result.items[0]!.changePercent).toBe(-25);
  });
});
