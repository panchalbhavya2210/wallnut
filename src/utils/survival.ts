import { addDays, toISODate } from '@/utils/date';

/**
 * Financial Survival Mode — pure daily runway simulation.
 *
 * Reuses the Financial Sandbox's monthly cash-flow ingredients with future
 * employment income disabled: accessible cash only, expenses classified into
 * essential / flexible / discretionary, and daily depletion at a transparent
 * 30-day month rate. Profiles reduce flexible and discretionary spending;
 * essentials-only retains essential expenses and mandatory payments.
 */

export type SurvivalBucket = 'essential' | 'flexible' | 'discretionary';

export type SurvivalProfile = 'current' | 'reduced' | 'essentials' | 'custom';

export const SURVIVAL_PROFILES: readonly SurvivalProfile[] = ['current', 'reduced', 'essentials', 'custom'];

export const SURVIVAL_PROFILE_LABELS: Record<SurvivalProfile, string> = {
  current: 'Current lifestyle',
  reduced: 'Reduced spending',
  essentials: 'Essentials only',
  custom: 'Custom',
};

export const SURVIVAL_BUCKETS: readonly SurvivalBucket[] = ['essential', 'flexible', 'discretionary'];

export const SURVIVAL_BUCKET_LABELS: Record<SurvivalBucket, string> = {
  essential: 'Essential',
  flexible: 'Flexible',
  discretionary: 'Discretionary',
};

/** Reduced spending keeps 70% of flexible and 50% of discretionary spending. */
export const REDUCED_FLEXIBLE_RETENTION = 0.7;
export const REDUCED_DISCRETIONARY_RETENTION = 0.5;

export const DEFAULT_EMERGENCY_TARGET_MONTHS = 6;
export const DAYS_PER_MONTH = 30;

export const ESSENTIAL_ROOTS = new Set(['Rent', 'Bills & Utilities', 'Health', 'Education']);
export const FLEXIBLE_ROOTS = new Set(['Transport', 'Fitness', 'Personal']);

/**
 * Default bucket for a category (leaf + root names). Insurance and groceries
 * are essential; transport, fitness and personal are flexible; dining out,
 * shopping, entertainment, travel, subscriptions and other are discretionary.
 */
export function defaultSurvivalBucket(categoryName: string | null, rootName: string | null): SurvivalBucket {
  const leaf = (categoryName ?? '').trim();
  const root = (rootName ?? '').trim();
  if (leaf.toLowerCase().includes('insurance') || root.toLowerCase().includes('insurance')) return 'essential';
  if (leaf === 'Groceries') return 'essential';
  if (ESSENTIAL_ROOTS.has(root)) return 'essential';
  if (FLEXIBLE_ROOTS.has(root)) return 'flexible';
  return 'discretionary';
}

export interface SurvivalCategoryInput {
  categoryId: string | null;
  name: string;
  color: string | null;
  icon?: string | null;
  /** Estimated baseline monthly spend for this category (minor units). */
  monthlyAmount: number;
  bucket: SurvivalBucket;
}

export interface SurvivalInput {
  startingCash: number;
  categories: SurvivalCategoryInput[];
  /** Mandatory monthly payments not attached to a category (EMIs, debts due). */
  mandatoryMonthly?: number;
  profile: SurvivalProfile;
  customFlexiblePct?: number;
  customDiscretionaryPct?: number;
  essentialMonthsTarget?: number;
  now?: Date;
  horizonDays?: number;
}

export interface SurvivalRetention {
  essential: number;
  flexible: number;
  discretionary: number;
}

export interface SurvivalProfileSummary {
  profile: SurvivalProfile;
  retention: SurvivalRetention;
  monthlyBurn: number;
  dailyBurn: number;
  daysLasted: number | null;
  depletionDate: string | null;
  indefinite: boolean;
}

export interface SurvivalBucketSummary {
  bucket: SurvivalBucket;
  monthly: number;
  retention: number;
  retainedMonthly: number;
}

export interface SurvivalSuggestion {
  kind: 'reduced_profile' | 'essentials_profile' | 'cut_category' | 'build_buffer' | 'steady';
  categoryId?: string | null;
  categoryName?: string | null;
  /** Monthly saving (profile/category) or amount needed (build_buffer), minor units. */
  amount: number;
  /** Extra days gained vs current lifestyle; null = no depletion. */
  daysGained: number | null;
}

export interface SurvivalTimelinePoint {
  day: number;
  date: string;
  balance: number;
}

export interface SurvivalResult {
  profile: SurvivalProfile;
  startingCash: number;
  monthlyByBucket: Record<SurvivalBucket, number>;
  buckets: SurvivalBucketSummary[];
  retention: SurvivalRetention;
  monthlyBurn: number;
  dailyBurn: number;
  daysLasted: number | null;
  depletionDate: string | null;
  indefinite: boolean;
  essentialMonthly: number;
  essentialMonthsCovered: number | null;
  emergencyFundTargetMonths: number;
  emergencyFundTarget: number;
  emergencyFundProgressPercent: number;
  timeline: SurvivalTimelinePoint[];
  profiles: Record<SurvivalProfile, SurvivalProfileSummary>;
  suggestions: SurvivalSuggestion[];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function survivalRetention(
  profile: SurvivalProfile,
  customFlexiblePct = 70,
  customDiscretionaryPct = 50,
): SurvivalRetention {
  switch (profile) {
    case 'reduced':
      return {
        essential: 1,
        flexible: REDUCED_FLEXIBLE_RETENTION,
        discretionary: REDUCED_DISCRETIONARY_RETENTION,
      };
    case 'essentials':
      return { essential: 1, flexible: 0, discretionary: 0 };
    case 'custom':
      return {
        essential: 1,
        flexible: clamp01(customFlexiblePct / 100),
        discretionary: clamp01(customDiscretionaryPct / 100),
      };
    case 'current':
    default:
      return { essential: 1, flexible: 1, discretionary: 1 };
  }
}

function profileSummary(
  profile: SurvivalProfile,
  monthlyByBucket: Record<SurvivalBucket, number>,
  startingCash: number,
  retention: SurvivalRetention,
  now: Date,
): SurvivalProfileSummary {
  const monthlyBurn = Math.round(
    monthlyByBucket.essential * retention.essential +
      monthlyByBucket.flexible * retention.flexible +
      monthlyByBucket.discretionary * retention.discretionary,
  );
  const dailyBurn = monthlyBurn / DAYS_PER_MONTH;
  if (startingCash <= 0) {
    return {
      profile,
      retention,
      monthlyBurn,
      dailyBurn,
      daysLasted: 0,
      depletionDate: toISODate(now),
      indefinite: false,
    };
  }
  if (dailyBurn <= 0) {
    return {
      profile,
      retention,
      monthlyBurn,
      dailyBurn,
      daysLasted: null,
      depletionDate: null,
      indefinite: true,
    };
  }
  const days = Math.max(0, Math.floor(startingCash / dailyBurn));
  return {
    profile,
    retention,
    monthlyBurn,
    dailyBurn,
    daysLasted: days,
    depletionDate: toISODate(addDays(now, days)),
    indefinite: false,
  };
}

function buildTimeline(
  startingCash: number,
  dailyBurn: number,
  now: Date,
  horizonDays: number,
): SurvivalTimelinePoint[] {
  const points: SurvivalTimelinePoint[] = [];
  if (startingCash <= 0) {
    return [{ day: 0, date: toISODate(now), balance: 0 }];
  }
  if (dailyBurn <= 0) {
    const maxDay = Math.min(Math.max(horizonDays, 1), 90);
    for (let day = 0; day <= maxDay; day++) {
      points.push({ day, date: toISODate(addDays(now, day)), balance: Math.round(startingCash) });
    }
    return points;
  }
  const maxDay = Math.max(1, Math.floor(horizonDays));
  let day = 0;
  while (day <= maxDay) {
    const raw = startingCash - dailyBurn * day;
    const balance = Math.max(0, Math.round(raw));
    points.push({ day, date: toISODate(addDays(now, day)), balance });
    if (balance <= 0) break;
    day += 1;
  }
  return points;
}

function extraDays(candidate: number | null, baseline: number | null): number | null {
  if (baseline === null) return 0; // already indefinite
  if (candidate === null) return null; // becomes indefinite
  return Math.max(0, candidate - baseline);
}

export function computeSurvivalPlan(input: SurvivalInput): SurvivalResult {
  const now = input.now ?? new Date();
  const startingCash = Math.max(0, Math.round(input.startingCash));
  const mandatoryMonthly = Math.max(0, Math.round(input.mandatoryMonthly ?? 0));
  const customFlexiblePct = input.customFlexiblePct ?? 70;
  const customDiscretionaryPct = input.customDiscretionaryPct ?? 50;
  const targetMonths = Math.max(1, Math.round(input.essentialMonthsTarget ?? DEFAULT_EMERGENCY_TARGET_MONTHS));
  const horizonDays = Math.max(7, Math.round(input.horizonDays ?? 365));

  const monthlyByBucket: Record<SurvivalBucket, number> = {
    essential: mandatoryMonthly,
    flexible: 0,
    discretionary: 0,
  };
  for (const category of input.categories) {
    const amount = Math.max(0, Math.round(category.monthlyAmount));
    monthlyByBucket[category.bucket] += amount;
  }

  const profileRetentions: Record<SurvivalProfile, SurvivalRetention> = {
    current: survivalRetention('current'),
    reduced: survivalRetention('reduced'),
    essentials: survivalRetention('essentials'),
    custom: survivalRetention('custom', customFlexiblePct, customDiscretionaryPct),
  };
  const profiles = {
    current: profileSummary('current', monthlyByBucket, startingCash, profileRetentions.current, now),
    reduced: profileSummary('reduced', monthlyByBucket, startingCash, profileRetentions.reduced, now),
    essentials: profileSummary('essentials', monthlyByBucket, startingCash, profileRetentions.essentials, now),
    custom: profileSummary('custom', monthlyByBucket, startingCash, profileRetentions.custom, now),
  } satisfies Record<SurvivalProfile, SurvivalProfileSummary>;

  const selected = profiles[input.profile] ?? profiles.current;
  const retention = selected.retention;

  const buckets: SurvivalBucketSummary[] = SURVIVAL_BUCKETS.map((bucket) => ({
    bucket,
    monthly: monthlyByBucket[bucket],
    retention: retention[bucket],
    retainedMonthly: Math.round(monthlyByBucket[bucket] * retention[bucket]),
  }));

  const essentialMonthly = monthlyByBucket.essential;
  const emergencyFundTarget = essentialMonthly * targetMonths;
  const emergencyFundProgressPercent =
    emergencyFundTarget > 0 ? (startingCash / emergencyFundTarget) * 100 : 0;
  const essentialMonthsCovered = essentialMonthly > 0 ? startingCash / essentialMonthly : null;

  const timeline = buildTimeline(startingCash, selected.dailyBurn, now, horizonDays);

  /* ------------------------------ Suggestions ------------------------------ */
  const suggestions: SurvivalSuggestion[] = [];
  const current = profiles.current;
  const reducedSaving = current.monthlyBurn - profiles.reduced.monthlyBurn;
  if (reducedSaving > 0) {
    suggestions.push({
      kind: 'reduced_profile',
      amount: reducedSaving,
      daysGained: extraDays(profiles.reduced.daysLasted, current.daysLasted),
    });
  }
  const essentialSaving = current.monthlyBurn - profiles.essentials.monthlyBurn;
  if (essentialSaving > 0 && essentialSaving !== reducedSaving) {
    suggestions.push({
      kind: 'essentials_profile',
      amount: essentialSaving,
      daysGained: extraDays(profiles.essentials.daysLasted, current.daysLasted),
    });
  }

  const cutCandidates = input.categories
    .filter(
      (category) =>
        category.bucket !== 'essential' &&
        category.monthlyAmount > 0,
    )
    .sort((a, b) => b.monthlyAmount - a.monthlyAmount || a.name.localeCompare(b.name))
    .slice(0, 2);
  for (const category of cutCandidates) {
    const monthlySaving = Math.round(category.monthlyAmount * current.retention[category.bucket]);
    if (monthlySaving <= 0) continue;
    const newBurn = current.monthlyBurn - monthlySaving;
    const newDaily = newBurn / DAYS_PER_MONTH;
    const newDays =
      startingCash <= 0
        ? 0
        : newDaily <= 0
          ? null
          : Math.max(0, Math.floor(startingCash / newDaily));
    const daysGained = extraDays(newDays, current.daysLasted);
    if (daysGained === 0) continue;
    suggestions.push({
      kind: 'cut_category',
      categoryId: category.categoryId,
      categoryName: category.name,
      amount: monthlySaving,
      daysGained,
    });
  }

  if (emergencyFundTarget > 0 && startingCash < emergencyFundTarget) {
    const needed = Math.round(emergencyFundTarget - startingCash);
    const daysGained = current.dailyBurn > 0 ? Math.floor(needed / current.dailyBurn) : null;
    suggestions.push({
      kind: 'build_buffer',
      amount: needed,
      daysGained,
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({ kind: 'steady', amount: 0, daysGained: 0 });
  }

  return {
    profile: input.profile,
    startingCash,
    monthlyByBucket,
    buckets,
    retention,
    monthlyBurn: selected.monthlyBurn,
    dailyBurn: selected.dailyBurn,
    daysLasted: selected.daysLasted,
    depletionDate: selected.depletionDate,
    indefinite: selected.indefinite,
    essentialMonthly,
    essentialMonthsCovered,
    emergencyFundTargetMonths: targetMonths,
    emergencyFundTarget,
    emergencyFundProgressPercent,
    timeline,
    profiles,
    suggestions: suggestions.slice(0, 5),
  };
}
