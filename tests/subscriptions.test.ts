import { describe, expect, it } from 'vitest';

import {
  computeSubscriptionIntelligence,
  lapsedThresholdDays,
  type SubscriptionCharge,
  type SubscriptionSchedule,
} from '@/utils/subscriptions';

const R = (rupees: number) => rupees * 100;

const ALIASES = [
  { pattern: 'netflix', displayName: 'Netflix' },
  { pattern: 'spotify', displayName: 'Spotify' },
  { pattern: 'cult.fit', displayName: 'cult.fit' },
  { pattern: 'cultfit', displayName: 'cult.fit' },
];

function schedule(overrides: Partial<SubscriptionSchedule> = {}): SubscriptionSchedule {
  return {
    id: 'rec_netflix',
    merchant: 'Netflix',
    amount: R(649),
    frequency: 'monthly',
    interval: 1,
    isPaused: false,
    nextDate: '2027-01-10',
    ...overrides,
  };
}

function charge(overrides: Partial<SubscriptionCharge> & { amount: number; date: string }): SubscriptionCharge {
  return {
    id: `txn_${overrides.date}_${overrides.amount}`,
    merchant: 'Netflix',
    recurringId: null,
    ...overrides,
  };
}

const NOW = new Date(2026, 11, 20); // 20 Dec 2026

describe('computeSubscriptionIntelligence', () => {
  it('returns an empty summary when there are no subscriptions', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [],
      charges: [charge({ amount: -R(649), date: '2026-12-10' })],
      aliases: ALIASES,
      now: NOW,
    });
    expect(result.items).toEqual([]);
    expect(result.summary).toEqual({
      monthlyTotal: 0,
      annualTotal: 0,
      activeCount: 0,
      increasedCount: 0,
      annualIncrease: 0,
      needsReviewCount: 0,
    });
  });

  it('matches charges by canonical merchant name and detects an unacknowledged price rise', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ amount: R(649) })],
      charges: [
        charge({ amount: -R(649), date: '2026-10-10', merchant: 'NETFLIX.COM' }),
        charge({ amount: -R(649), date: '2026-11-10', merchant: 'Netflix' }),
        charge({ amount: -R(799), date: '2026-12-10', merchant: 'Netflix' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });

    const item = result.items[0]!;
    expect(item.chargeCount).toBe(3);
    expect(item.lastChargeDate).toBe('2026-12-10');
    expect(item.lastChargeAmount).toBe(R(799));
    expect(item.daysSinceLastCharge).toBe(10);
    expect(item.currentAmount).toBe(R(799));
    expect(item.previousAmount).toBe(R(649));
    expect(item.priceChange).toMatchObject({
      date: '2026-12-10',
      from: R(649),
      to: R(799),
      delta: R(150),
    });
    expect(item.priceChange?.percent).toBeCloseTo((150 / 649) * 100, 5);
    expect(item.annualImpact).toBe(R(150) * 12);
    expect(item.monthlyAmount).toBe(R(799));
    expect(item.annualAmount).toBe(R(799) * 12);
    expect(item.needsAmountUpdate).toBe(true);
    expect(item.priceIncreasePending).toBe(true);
    expect(item.flags).toEqual(['price_increase', 'outdated_amount']);
    expect(item.needsReview).toBe(true);
    expect(result.summary).toMatchObject({
      monthlyTotal: R(799),
      annualTotal: R(799) * 12,
      activeCount: 1,
      increasedCount: 1,
      annualIncrease: R(150) * 12,
      needsReviewCount: 1,
    });
  });

  it('clears the increase once the schedule amount matches the latest charge', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ amount: R(799) })],
      charges: [
        charge({ amount: -R(649), date: '2026-11-10' }),
        charge({ amount: -R(799), date: '2026-12-10' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.priceChange?.delta).toBe(R(150));
    expect(item.needsAmountUpdate).toBe(false);
    expect(item.priceIncreasePending).toBe(false);
    expect(item.needsReview).toBe(false);
    expect(item.flags).toEqual(['price_increase']);
    expect(result.summary.increasedCount).toBe(0);
    expect(result.summary.annualIncrease).toBe(0);
  });

  it('prefers the recurring link over merchant matching and ignores rows linked to another schedule', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'rec_sub', merchant: 'Netflix', amount: R(649) })],
      charges: [
        // Linked to this schedule even though the bank string differs.
        charge({ amount: -R(649), date: '2026-11-10', merchant: 'NFLX DIGITAL', recurringId: 'rec_sub' }),
        charge({ amount: -R(799), date: '2026-12-10', merchant: 'NFLX DIGITAL', recurringId: 'rec_sub' }),
        // Linked to another schedule (e.g. a bill) — must not be claimed by merchant fallback.
        charge({ amount: -R(9999), date: '2026-12-11', merchant: 'Netflix', recurringId: 'rec_other' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.chargeCount).toBe(2);
    expect(item.currentAmount).toBe(R(799));
    expect(item.priceChange?.from).toBe(R(649));
  });

  it('keeps only distinct price change points in history', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ amount: R(849) })],
      charges: [
        charge({ amount: -R(649), date: '2026-09-10' }),
        charge({ amount: -R(649), date: '2026-10-10' }),
        charge({ amount: -R(799), date: '2026-11-10' }),
        charge({ amount: -R(799), date: '2026-11-28' }),
        charge({ amount: -R(849), date: '2026-12-10' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.priceHistory).toEqual([
      { date: '2026-09-10', amount: R(649) },
      { date: '2026-11-10', amount: R(799) },
      { date: '2026-12-10', amount: R(849) },
    ]);
    expect(item.priceChange).toMatchObject({ from: R(799), to: R(849), delta: R(50) });
    expect(item.chargeCount).toBe(5);
  });

  it('flags a price drop as outdated but not as a pending increase', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ amount: R(649) })],
      charges: [
        charge({ amount: -R(649), date: '2026-11-10' }),
        charge({ amount: -R(549), date: '2026-12-10' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.priceChange?.delta).toBe(-R(100));
    expect(item.annualImpact).toBe(-R(100) * 12);
    expect(item.priceIncreasePending).toBe(false);
    expect(item.needsAmountUpdate).toBe(true);
    expect(item.needsReview).toBe(true);
    expect(item.flags).toEqual(['price_drop', 'outdated_amount']);
    expect(result.summary.increasedCount).toBe(0);
    expect(result.summary.annualIncrease).toBe(0);
  });

  it('converts the annual impact with the schedule cadence', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'rec_weekly', merchant: 'Weekly', amount: R(100), frequency: 'weekly' })],
      charges: [
        charge({ amount: -R(100), date: '2026-12-06', merchant: 'Weekly' }),
        charge({ amount: -R(110), date: '2026-12-13', merchant: 'Weekly' }),
      ],
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.annualImpact).toBe(R(10) * 52);
  });

  it('flags duplicate active schedules sharing a normalised merchant, excluding paused ones', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [
        schedule({ id: 'a', merchant: 'Netflix', amount: R(649) }),
        schedule({ id: 'b', merchant: '  netflix ', amount: R(649) }),
        schedule({ id: 'c', merchant: 'Spotify', amount: R(119) }),
        schedule({ id: 'd', merchant: 'Spotify', amount: R(119), isPaused: true }),
      ],
      charges: [],
      aliases: ALIASES,
      now: NOW,
    });
    const byId = Object.fromEntries(result.items.map((item) => [item.schedule.id, item]));
    expect(byId.a!.duplicateIds).toEqual(['b']);
    expect(byId.b!.duplicateIds).toEqual(['a']);
    expect(byId.a!.flags).toContain('duplicate');
    expect(byId.c!.duplicateIds).toEqual([]);
    expect(byId.d!.duplicateIds).toEqual([]);
    expect(byId.d!.needsReview).toBe(false);
    expect(result.summary.needsReviewCount).toBe(2);
  });

  it('flags a lapsed schedule after the grace threshold, but not without charge history', () => {
    const stale = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'stale', merchant: 'Netflix', amount: R(649) })],
      charges: [charge({ amount: -R(649), date: '2026-10-01' })], // 80 days ago
      aliases: ALIASES,
      now: NOW,
    });
    expect(stale.items[0]!.daysSinceLastCharge).toBe(80);
    expect(stale.items[0]!.isLapsed).toBe(true);
    expect(stale.items[0]!.flags).toContain('lapsed');
    expect(stale.items[0]!.needsReview).toBe(true);

    const recent = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'recent', merchant: 'Netflix', amount: R(649) })],
      charges: [charge({ amount: -R(649), date: '2026-11-10' })], // 40 days ago
      aliases: ALIASES,
      now: NOW,
    });
    expect(recent.items[0]!.isLapsed).toBe(false);

    const brandNew = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'new', merchant: 'Netflix', amount: R(649) })],
      charges: [],
      aliases: ALIASES,
      now: NOW,
    });
    expect(brandNew.items[0]!.lastChargeDate).toBeNull();
    expect(brandNew.items[0]!.currentAmount).toBe(R(649));
    expect(brandNew.items[0]!.isLapsed).toBe(false);
    expect(brandNew.items[0]!.needsReview).toBe(false);
    expect(brandNew.items[0]!.monthlyAmount).toBe(R(649));

    const paused = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'paused', merchant: 'Netflix', amount: R(649), isPaused: true })],
      charges: [charge({ amount: -R(649), date: '2026-09-01' })],
      aliases: ALIASES,
      now: NOW,
    });
    expect(paused.items[0]!.isLapsed).toBe(false);
    expect(paused.items[0]!.needsReview).toBe(false);
    expect(paused.summary.activeCount).toBe(0);
    expect(paused.summary.monthlyTotal).toBe(0);
  });

  it('uses a cadence-aware lapsed threshold of at least 45 days', () => {
    expect(lapsedThresholdDays({ frequency: 'monthly', interval: 1 })).toBe(45);
    expect(lapsedThresholdDays({ frequency: 'weekly', interval: 1 })).toBe(45);
    expect(lapsedThresholdDays({ frequency: 'daily', interval: 1 })).toBe(45);
    expect(lapsedThresholdDays({ frequency: 'yearly', interval: 1 })).toBe(548);
    expect(lapsedThresholdDays({ frequency: 'custom', interval: 90 })).toBe(135);
  });

  it('ignores refunds, income-like positive rows and unrelated merchants', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ amount: R(649) })],
      charges: [
        charge({ amount: -R(649), date: '2026-11-10' }),
        charge({ amount: R(649), date: '2026-11-12' }), // refund
        charge({ amount: -R(18000), date: '2026-12-01', merchant: 'Zomato' }),
        charge({ amount: 0, date: '2026-12-02' }),
        charge({ amount: -R(649), date: '2026-12-10', merchant: null }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    const item = result.items[0]!;
    expect(item.chargeCount).toBe(1);
    expect(item.lastChargeDate).toBe('2026-11-10');
    expect(item.priceChange).toBeNull();
    expect(item.needsAmountUpdate).toBe(false);
  });

  it('summarises active costs only and counts pending increases', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [
        schedule({ id: 'netflix', merchant: 'Netflix', amount: R(649) }),
        schedule({ id: 'spotify', merchant: 'Spotify', amount: R(119) }),
        schedule({ id: 'paused', merchant: 'Audible', amount: R(199), isPaused: true }),
      ],
      charges: [
        charge({ merchant: 'Netflix', amount: -R(649), date: '2026-11-10' }),
        charge({ merchant: 'Netflix', amount: -R(799), date: '2026-12-10' }),
        charge({ merchant: 'Spotify', amount: -R(119), date: '2026-12-15' }),
        charge({ merchant: 'Audible', amount: -R(199), date: '2026-12-05' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    expect(result.items.map((item) => item.schedule.id)).toEqual(['netflix', 'spotify', 'paused']);
    expect(result.summary).toEqual({
      monthlyTotal: R(799) + R(119),
      annualTotal: (R(799) + R(119)) * 12,
      activeCount: 2,
      increasedCount: 1,
      annualIncrease: R(150) * 12,
      needsReviewCount: 1,
    });
  });

  it('matches aliased bank strings such as CULTFIT and handles punctuation', () => {
    const result = computeSubscriptionIntelligence({
      schedules: [schedule({ id: 'cult', merchant: 'cult.fit', amount: R(1299) })],
      charges: [
        charge({ merchant: 'CULTFIT BANGALORE', amount: -R(1299), date: '2026-11-05' }),
        charge({ merchant: 'cult.fit', amount: -R(1299), date: '2026-12-05' }),
      ],
      aliases: ALIASES,
      now: NOW,
    });
    expect(result.items[0]!.chargeCount).toBe(2);
    expect(result.items[0]!.priceChange).toBeNull();
    expect(result.items[0]!.needsReview).toBe(false);
  });
});
