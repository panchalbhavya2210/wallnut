import { describe, expect, it } from 'vitest';

import {
  computeSurvivalPlan,
  defaultSurvivalBucket,
  SURVIVAL_PROFILE_LABELS,
  survivalRetention,
  type SurvivalCategoryInput,
  type SurvivalInput,
} from '@/utils/survival';

const R = (rupees: number) => rupees * 100;
const NOW = new Date(2026, 11, 22); // 22 Dec 2026

function category(
  name: string,
  monthlyRupees: number,
  bucket: SurvivalCategoryInput['bucket'],
  categoryId = `cat_${name.toLowerCase()}`,
): SurvivalCategoryInput {
  return { categoryId, name, color: null, monthlyAmount: R(monthlyRupees), bucket };
}

function baseCategories(): SurvivalCategoryInput[] {
  return [
    category('Rent', 10000, 'essential'),
    category('Groceries', 5000, 'essential'),
    category('Transport', 4000, 'flexible'),
    category('Shopping', 3000, 'discretionary'),
  ];
}

function input(overrides: Partial<SurvivalInput> = {}): SurvivalInput {
  return {
    startingCash: R(100000),
    categories: baseCategories(),
    mandatoryMonthly: R(3000),
    profile: 'current',
    customFlexiblePct: 70,
    customDiscretionaryPct: 50,
    now: NOW,
    ...overrides,
  };
}

describe('defaultSurvivalBucket', () => {
  it('classifies essential categories and mandatory roots', () => {
    expect(defaultSurvivalBucket('Rent', 'Rent')).toBe('essential');
    expect(defaultSurvivalBucket('Electricity', 'Bills & Utilities')).toBe('essential');
    expect(defaultSurvivalBucket('Groceries', 'Food & Dining')).toBe('essential');
    expect(defaultSurvivalBucket('Medical', 'Health')).toBe('essential');
    expect(defaultSurvivalBucket('School', 'Education')).toBe('essential');
    expect(defaultSurvivalBucket('Insurance', 'Insurance')).toBe('essential');
    expect(defaultSurvivalBucket('Life Insurance', 'Other')).toBe('essential');
  });

  it('classifies flexible and discretionary categories', () => {
    expect(defaultSurvivalBucket('Taxi', 'Transport')).toBe('flexible');
    expect(defaultSurvivalBucket('Gym', 'Fitness')).toBe('flexible');
    expect(defaultSurvivalBucket('Family', 'Personal')).toBe('flexible');
    expect(defaultSurvivalBucket('Restaurants', 'Food & Dining')).toBe('discretionary');
    expect(defaultSurvivalBucket('Shopping', 'Shopping')).toBe('discretionary');
    expect(defaultSurvivalBucket('Movies', 'Entertainment')).toBe('discretionary');
    expect(defaultSurvivalBucket('Flights', 'Travel')).toBe('discretionary');
    expect(defaultSurvivalBucket('Subscriptions', 'Subscriptions')).toBe('discretionary');
    expect(defaultSurvivalBucket(null, null)).toBe('discretionary');
  });
});

describe('survivalRetention', () => {
  it('returns transparent retention rules per profile', () => {
    expect(survivalRetention('current')).toEqual({ essential: 1, flexible: 1, discretionary: 1 });
    expect(survivalRetention('reduced')).toEqual({ essential: 1, flexible: 0.7, discretionary: 0.5 });
    expect(survivalRetention('essentials')).toEqual({ essential: 1, flexible: 0, discretionary: 0 });
    expect(survivalRetention('custom', 30, 80)).toEqual({ essential: 1, flexible: 0.3, discretionary: 0.8 });
    expect(survivalRetention('custom', -10, 200)).toEqual({ essential: 1, flexible: 0, discretionary: 1 });
    expect(SURVIVAL_PROFILE_LABELS.current).toBe('Current lifestyle');
  });
});

describe('computeSurvivalPlan', () => {
  it('simulates current lifestyle days until cash runs out', () => {
    // essential 10,000 + 5,000 + 3,000 mandatory = 18,000; flexible 4,000; discretionary 3,000 → 25,000/mo
    const plan = computeSurvivalPlan(input());
    expect(plan.monthlyByBucket).toEqual({
      essential: R(18000),
      flexible: R(4000),
      discretionary: R(3000),
    });
    expect(plan.monthlyBurn).toBe(R(25000));
    expect(plan.dailyBurn).toBeCloseTo(R(25000) / 30, 6);
    // 100,000 / (25,000/30) = 120 days exactly
    expect(plan.daysLasted).toBe(120);
    expect(plan.depletionDate).toBe('2027-04-21'); // 22 Dec 2026 + 120 days
    expect(plan.indefinite).toBe(false);
    expect(plan.buckets.map((bucket) => bucket.bucket)).toEqual(['essential', 'flexible', 'discretionary']);
    expect(plan.buckets[0]).toMatchObject({ monthly: R(18000), retention: 1, retainedMonthly: R(18000) });
  });

  it('reduces flexible and discretionary spending under the reduced profile', () => {
    const plan = computeSurvivalPlan(input({ profile: 'reduced' }));
    // 18,000 + 4,000×0.7 (2,800) + 3,000×0.5 (1,500) = 22,300/mo
    expect(plan.monthlyBurn).toBe(R(22300));
    expect(plan.daysLasted).toBe(Math.floor(R(100000) / (R(22300) / 30)));
    expect(plan.daysLasted).toBe(134);
    expect(plan.daysLasted).toBeGreaterThan(plan.profiles.current.daysLasted!);
    expect(plan.buckets.find((bucket) => bucket.bucket === 'flexible')).toMatchObject({
      retention: 0.7,
      retainedMonthly: R(2800),
    });
  });

  it('retains only essential expenses and mandatory payments in essentials-only', () => {
    const plan = computeSurvivalPlan(input({ profile: 'essentials' }));
    expect(plan.monthlyBurn).toBe(R(18000));
    expect(plan.daysLasted).toBe(Math.floor(R(100000) / (R(18000) / 30)));
    expect(plan.daysLasted).toBe(166);
    expect(plan.profiles.reduced.daysLasted).toBe(134);
    expect(plan.profiles.essentials.daysLasted).toBe(166);
  });

  it('honours custom retention percentages', () => {
    const plan = computeSurvivalPlan(
      input({ profile: 'custom', customFlexiblePct: 0, customDiscretionaryPct: 100 }),
    );
    // 18,000 + 0 + 3,000 = 21,000/mo
    expect(plan.monthlyBurn).toBe(R(21000));
    expect(plan.daysLasted).toBe(Math.floor(R(100000) / (R(21000) / 30)));
    expect(plan.daysLasted).toBe(142);
    expect(plan.profiles.custom.retention).toEqual({ essential: 1, flexible: 0, discretionary: 1 });
  });

  it('reports all profiles together for comparison', () => {
    const plan = computeSurvivalPlan(input());
    expect(Object.keys(plan.profiles)).toEqual(['current', 'reduced', 'essentials', 'custom']);
    expect(plan.profiles.current.daysLasted).toBe(120);
    expect(plan.profiles.reduced.daysLasted).toBe(134);
    expect(plan.profiles.essentials.daysLasted).toBe(166);
    expect(plan.profiles.custom.daysLasted).toBe(134); // 70/50 default = reduced
  });

  it('handles zero accessible cash and immediate depletion', () => {
    const plan = computeSurvivalPlan(input({ startingCash: 0 }));
    expect(plan.daysLasted).toBe(0);
    expect(plan.depletionDate).toBe('2026-12-22');
    expect(plan.timeline).toEqual([{ day: 0, date: '2026-12-22', balance: 0 }]);
  });

  it('is indefinite when monthly burn is zero', () => {
    const plan = computeSurvivalPlan({ startingCash: R(50000), categories: [], profile: 'current', now: NOW });
    expect(plan.indefinite).toBe(true);
    expect(plan.daysLasted).toBeNull();
    expect(plan.depletionDate).toBeNull();
    expect(plan.monthlyBurn).toBe(0);
    expect(plan.timeline.length).toBeGreaterThan(1);
    expect(plan.timeline.every((point) => point.balance === R(50000))).toBe(true);
  });

  it('simulates daily depletion points down to zero without negative balances', () => {
    const plan = computeSurvivalPlan(input({ horizonDays: 365 }));
    expect(plan.timeline[0]).toMatchObject({ day: 0, date: '2026-12-22', balance: R(100000) });
    const last = plan.timeline[plan.timeline.length - 1]!;
    expect(last.balance).toBe(0);
    expect(last.day).toBe(120); // day 120 is when the balance reaches zero
    expect(plan.timeline.every((point, index) => point.day === index)).toBe(true);
    expect(plan.timeline.every((point) => point.balance >= 0)).toBe(true);
    expect(plan.timeline[1]!.date).toBe('2026-12-23');
  });

  it('caps the timeline at the requested horizon', () => {
    const plan = computeSurvivalPlan(input({ startingCash: R(10_00_000), horizonDays: 30 }));
    expect(plan.timeline).toHaveLength(31);
    expect(plan.timeline[30]!.day).toBe(30);
    expect(plan.timeline[30]!.balance).toBeGreaterThan(0);
  });

  it('calculates emergency fund target and progress from essential spending', () => {
    const plan = computeSurvivalPlan(input());
    expect(plan.essentialMonthly).toBe(R(18000));
    expect(plan.emergencyFundTargetMonths).toBe(6);
    expect(plan.emergencyFundTarget).toBe(R(108000));
    expect(plan.emergencyFundProgressPercent).toBeCloseTo((R(100000) / R(108000)) * 100, 6);
    expect(plan.essentialMonthsCovered).toBeCloseTo(100000 / 18000, 6);

    const funded = computeSurvivalPlan(input({ startingCash: R(200000) }));
    expect(funded.emergencyFundProgressPercent).toBeGreaterThan(100);
    const noEssentials = computeSurvivalPlan({ startingCash: R(50000), categories: [], profile: 'current', now: NOW });
    expect(noEssentials.essentialMonthsCovered).toBeNull();
    expect(noEssentials.emergencyFundTarget).toBe(0);
  });

  it('suggests profile switches and cutting top non-essential categories', () => {
    const plan = computeSurvivalPlan(input());
    const reduced = plan.suggestions.find((suggestion) => suggestion.kind === 'reduced_profile');
    expect(reduced).toMatchObject({ amount: R(2700), daysGained: 14 });
    const essentials = plan.suggestions.find((suggestion) => suggestion.kind === 'essentials_profile');
    expect(essentials).toMatchObject({ amount: R(7000), daysGained: 46 });
    const cuts = plan.suggestions.filter((suggestion) => suggestion.kind === 'cut_category');
    expect(cuts.map((cut) => cut.categoryName)).toEqual(['Transport', 'Shopping']);
    expect(cuts[0]).toMatchObject({ amount: R(4000), daysGained: expect.any(Number) });
    expect(cuts[0]!.daysGained!).toBeGreaterThan(0);
  });

  it('suggests building the buffer toward six months of essentials', () => {
    const plan = computeSurvivalPlan(input({ startingCash: R(50000) }));
    const buffer = plan.suggestions.find((suggestion) => suggestion.kind === 'build_buffer');
    expect(buffer).toMatchObject({ amount: R(108000) - R(50000) });
    expect(buffer!.daysGained).toBe(Math.floor((R(108000) - R(50000)) / (R(25000) / 30)));
  });

  it('stays steady when there is nothing to trim and no target gap', () => {
    const plan = computeSurvivalPlan({
      startingCash: R(100000),
      categories: [category('Rent', 10000, 'essential')],
      profile: 'essentials',
      now: NOW,
      essentialMonthsTarget: 1,
    });
    expect(plan.suggestions).toEqual([{ kind: 'steady', amount: 0, daysGained: 0 }]);
  });

  it('handles categories that become indefinite under essentials-only', () => {
    const plan = computeSurvivalPlan({
      startingCash: R(50000),
      categories: [category('Shopping', 5000, 'discretionary')],
      profile: 'essentials',
      now: NOW,
    });
    expect(plan.indefinite).toBe(true);
    expect(plan.daysLasted).toBeNull();
    const reduced = plan.profiles.reduced;
    expect(reduced.indefinite).toBe(false);
    const cut = plan.suggestions.find((suggestion) => suggestion.kind === 'cut_category');
    expect(cut).toMatchObject({ categoryName: 'Shopping', daysGained: null });
  });
});
