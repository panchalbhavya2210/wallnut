import { differenceInCalendarDays, fromISODate } from '@/utils/date';
import { monthlyEquivalent, type RecurrenceFrequency } from '@/utils/ledger';
import { canonicalMerchant, merchantKey } from '@/utils/merchant';

/**
 * Subscription intelligence — pure, on-ledger analysis.
 *
 * No network calls, no catalog lookups: a subscription's real price is the
 * amount that actually hit the ledger. The engine matches each tracked
 * subscription schedule to its charges (linked by `recurringId` first, then by
 * canonical merchant name), derives the price history and flags what deserves
 * a look:
 *   • price_increase / price_drop — the latest distinct charge differs from the
 *     previous one;
 *   • outdated_amount — the schedule still expects a different amount than the
 *     latest charge (an unacknowledged price change, in either direction);
 *   • duplicate — two active schedules share the same normalised merchant;
 *   • lapsed — an active schedule has gone much longer than its cadence without
 *     a matching charge (it may have been cancelled or moved to another card).
 *
 * Everything here is deterministic and unit-tested; services only load rows and
 * perform writes through the existing recurring service.
 */

export interface SubscriptionMerchantAlias {
  pattern: string;
  displayName: string;
}

export interface SubscriptionSchedule {
  id: string;
  merchant: string;
  /** Expected amount per occurrence (minor units, magnitude). */
  amount: number;
  frequency: RecurrenceFrequency;
  interval: number;
  isPaused: boolean;
  nextDate: string;
  accountId?: string | null;
  categoryId?: string | null;
}

export interface SubscriptionCharge {
  id: string;
  merchant: string | null;
  /** Signed minor units as stored — expense rows are negative. */
  amount: number;
  date: string;
  recurringId: string | null;
}

export interface SubscriptionPriceChange {
  /** Date of the first charge at the new amount. */
  date: string;
  from: number;
  to: number;
  delta: number;
  percent: number;
}

export interface SubscriptionPricePoint {
  date: string;
  amount: number;
}

export type SubscriptionFlag =
  | 'price_increase'
  | 'price_drop'
  | 'outdated_amount'
  | 'duplicate'
  | 'lapsed';

export interface SubscriptionInsight {
  schedule: SubscriptionSchedule;
  chargeCount: number;
  lastChargeDate: string | null;
  lastChargeAmount: number | null;
  daysSinceLastCharge: number | null;
  /** Latest distinct amount charged, or the schedule amount when no charges matched. */
  currentAmount: number;
  previousAmount: number | null;
  priceChange: SubscriptionPriceChange | null;
  /** Distinct-amount change points, oldest first. */
  priceHistory: SubscriptionPricePoint[];
  /** Monthly equivalent of `currentAmount` at the schedule's cadence. */
  monthlyAmount: number;
  annualAmount: number;
  /** Yearly impact of the latest price change (positive = costs more). */
  annualImpact: number;
  needsAmountUpdate: boolean;
  /** The price went up and the schedule still expects the old (lower) amount. */
  priceIncreasePending: boolean;
  /** Ids of other active schedules sharing this normalised merchant. */
  duplicateIds: string[];
  isLapsed: boolean;
  flags: SubscriptionFlag[];
  needsReview: boolean;
}

export interface SubscriptionSummary {
  /** Monthly equivalent of what is actually charged (active, non-paused). */
  monthlyTotal: number;
  annualTotal: number;
  activeCount: number;
  /** Active subscriptions with an unacknowledged price increase. */
  increasedCount: number;
  /** Extra cost per year from those pending increases. */
  annualIncrease: number;
  needsReviewCount: number;
}

export interface SubscriptionIntelligence {
  items: SubscriptionInsight[];
  summary: SubscriptionSummary;
}

export interface SubscriptionIntelligenceInput {
  schedules: SubscriptionSchedule[];
  charges: SubscriptionCharge[];
  aliases?: SubscriptionMerchantAlias[];
  now?: Date;
}

function expectedDaysFor(schedule: Pick<SubscriptionSchedule, 'frequency' | 'interval'>): number {
  const step = Math.max(1, Math.round(schedule.interval));
  switch (schedule.frequency) {
    case 'daily':
      return step;
    case 'weekly':
      return 7 * step;
    case 'yearly':
      return 365 * step;
    case 'custom':
      return step;
    case 'monthly':
    default:
      return 30 * step;
  }
}

/** Grace window before an active schedule counts as lapsed (never under 45 days). */
export function lapsedThresholdDays(schedule: Pick<SubscriptionSchedule, 'frequency' | 'interval'>): number {
  return Math.max(45, Math.round(expectedDaysFor(schedule) * 1.5));
}

/** Monthly equivalent of an amount charged at a schedule's cadence. */
export function subscriptionMonthlyAmount(
  amount: number,
  frequency: RecurrenceFrequency,
  interval = 1,
): number {
  return Math.round(monthlyEquivalent(amount, frequency, interval));
}

/** Yearly equivalent of an amount charged at a schedule's cadence. */
export function subscriptionAnnualAmount(
  amount: number,
  frequency: RecurrenceFrequency,
  interval = 1,
): number {
  return Math.round(monthlyEquivalent(amount, frequency, interval) * 12);
}

export function computeSubscriptionIntelligence(input: SubscriptionIntelligenceInput): SubscriptionIntelligence {
  const { schedules, charges } = input;
  const now = input.now ?? new Date();
  const aliases = input.aliases ?? [];

  const merchantLookup = (raw: string | null | undefined): string => {
    const value = (raw ?? '').trim();
    if (!value) return '';
    return merchantKey(canonicalMerchant(value, aliases));
  };

  if (schedules.length === 0) {
    return {
      items: [],
      summary: {
        monthlyTotal: 0,
        annualTotal: 0,
        activeCount: 0,
        increasedCount: 0,
        annualIncrease: 0,
        needsReviewCount: 0,
      },
    };
  }

  const scheduleById = new Map<string, SubscriptionSchedule>();
  const keyByScheduleId = new Map<string, string>();
  const schedulesByKey = new Map<string, SubscriptionSchedule[]>();
  for (const schedule of schedules) {
    scheduleById.set(schedule.id, schedule);
    const key = merchantLookup(schedule.merchant);
    keyByScheduleId.set(schedule.id, key);
    if (!key) continue;
    const bucket = schedulesByKey.get(key) ?? [];
    bucket.push(schedule);
    schedulesByKey.set(key, bucket);
  }

  // Duplicate groups only count schedules that are actually live (not paused).
  const liveIdsByKey = new Map<string, string[]>();
  for (const [key, bucket] of schedulesByKey) {
    const live = bucket.filter((schedule) => !schedule.isPaused);
    if (live.length > 1) liveIdsByKey.set(key, live.map((schedule) => schedule.id));
  }

  const chargesBySchedule = new Map<string, SubscriptionCharge[]>();
  for (const schedule of schedules) chargesBySchedule.set(schedule.id, []);

  for (const charge of charges) {
    if (!Number.isFinite(charge.amount) || charge.amount >= 0) continue; // expenses only; refunds/income ignored
    if (charge.recurringId) {
      // Explicitly linked to a schedule: only that schedule may claim it.
      const target = chargesBySchedule.get(charge.recurringId);
      if (target) target.push(charge);
      continue;
    }
    const key = merchantLookup(charge.merchant);
    if (!key) continue;
    const matches = schedulesByKey.get(key);
    if (!matches) continue;
    for (const match of matches) {
      chargesBySchedule.get(match.id)?.push(charge);
    }
  }

  const items: SubscriptionInsight[] = schedules.map((schedule) => {
    const matched = [...(chargesBySchedule.get(schedule.id) ?? [])].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );

    const priceHistory: SubscriptionPricePoint[] = [];
    for (const charge of matched) {
      const amount = Math.abs(Math.round(charge.amount));
      if (amount <= 0) continue;
      const last = priceHistory[priceHistory.length - 1];
      if (!last || last.amount !== amount) priceHistory.push({ date: charge.date, amount });
    }

    const latestCharge = matched.length > 0 ? matched[matched.length - 1]! : null;
    const lastChargeAmount = latestCharge ? Math.abs(Math.round(latestCharge.amount)) : null;
    const lastChargeDate = latestCharge?.date ?? null;
    const lastDate = fromISODate(lastChargeDate);
    const daysSinceLastCharge =
      lastDate === null ? null : Math.max(0, differenceInCalendarDays(now, lastDate));

    const scheduledAmount = Math.abs(Math.round(schedule.amount));
    const lastPoint = priceHistory[priceHistory.length - 1];
    const previousPoint = priceHistory.length >= 2 ? priceHistory[priceHistory.length - 2] : null;
    const currentAmount = lastPoint?.amount ?? scheduledAmount;

    const priceChange: SubscriptionPriceChange | null =
      lastPoint && previousPoint
        ? {
            date: lastPoint.date,
            from: previousPoint.amount,
            to: lastPoint.amount,
            delta: lastPoint.amount - previousPoint.amount,
            percent: previousPoint.amount > 0 ? ((lastPoint.amount - previousPoint.amount) / previousPoint.amount) * 100 : 0,
          }
        : null;

    const annualImpact = priceChange
      ? Math.round(monthlyEquivalent(priceChange.delta, schedule.frequency, schedule.interval) * 12)
      : 0;

    const needsAmountUpdate = lastPoint !== undefined && currentAmount !== scheduledAmount;
    const priceIncreasePending = Boolean(
      priceChange &&
        priceChange.delta > 0 &&
        needsAmountUpdate &&
        currentAmount > scheduledAmount &&
        !schedule.isPaused,
    );

    const key = keyByScheduleId.get(schedule.id) ?? '';
    const duplicateIds = schedule.isPaused ? [] : (liveIdsByKey.get(key) ?? []).filter((id) => id !== schedule.id);

    const threshold = lapsedThresholdDays(schedule);
    const isLapsed = Boolean(
      !schedule.isPaused &&
        lastChargeDate !== null &&
        daysSinceLastCharge !== null &&
        daysSinceLastCharge > threshold,
    );

    const flags: SubscriptionFlag[] = [];
    if (priceChange && priceChange.delta > 0) flags.push('price_increase');
    if (priceChange && priceChange.delta < 0) flags.push('price_drop');
    if (needsAmountUpdate) flags.push('outdated_amount');
    if (duplicateIds.length > 0) flags.push('duplicate');
    if (isLapsed) flags.push('lapsed');

    const needsReview = !schedule.isPaused && (needsAmountUpdate || duplicateIds.length > 0 || isLapsed);

    return {
      schedule,
      chargeCount: matched.length,
      lastChargeDate,
      lastChargeAmount,
      daysSinceLastCharge,
      currentAmount,
      previousAmount: previousPoint?.amount ?? null,
      priceChange,
      priceHistory,
      monthlyAmount: subscriptionMonthlyAmount(currentAmount, schedule.frequency, schedule.interval),
      annualAmount: subscriptionAnnualAmount(currentAmount, schedule.frequency, schedule.interval),
      annualImpact,
      needsAmountUpdate,
      priceIncreasePending,
      duplicateIds,
      isLapsed,
      flags,
      needsReview,
    };
  });

  items.sort((a, b) => {
    if (a.schedule.isPaused !== b.schedule.isPaused) return a.schedule.isPaused ? 1 : -1;
    if (b.monthlyAmount !== a.monthlyAmount) return b.monthlyAmount - a.monthlyAmount;
    return a.schedule.merchant.localeCompare(b.schedule.merchant);
  });

  const live = items.filter((item) => !item.schedule.isPaused);
  const monthlyTotal = live.reduce((sum, item) => sum + item.monthlyAmount, 0);
  const annualTotal = live.reduce((sum, item) => sum + item.annualAmount, 0);
  const increased = live.filter((item) => item.priceIncreasePending);

  return {
    items,
    summary: {
      monthlyTotal,
      annualTotal,
      activeCount: live.length,
      increasedCount: increased.length,
      annualIncrease: increased.reduce((sum, item) => sum + Math.max(0, item.annualImpact), 0),
      needsReviewCount: live.filter((item) => item.needsReview).length,
    },
  };
}
