/**
 * Financial Autopsy — pure variance decomposition.
 *
 * Explains why savings changed between a selected cycle and one or more
 * previous cycles. The decomposition always reconciles exactly:
 *
 *   savingsChange = incomeChange − spendingChange
 *                 = incomeImpact + Σ categorySavingsImpacts
 *
 * Spending baselines are rounded per category and summed so the category
 * factors sum to the total spending change (no lost paise). Factors are ranked
 * by absolute impact, and a capped waterfall series groups the tail into one
 * "Other changes" bar while preserving the exact total.
 */

export type AutopsyBaselineMode = 'previous' | 'average3';

export type AutopsyBucketKey = 'recurring' | 'exceptional' | 'discretionary' | 'essential';

export const AUTOPSY_BUCKETS: readonly AutopsyBucketKey[] = [
  'recurring',
  'exceptional',
  'discretionary',
  'essential',
];

export const EXCEPTIONAL_THRESHOLD = 5_000_00;

const DISCRETIONARY_ROOTS = new Set(['Food & Dining', 'Shopping', 'Entertainment', 'Travel']);

/**
 * Classifies an expense/refund line into one of four spending buckets:
 * recurring → exceptional (large one-off) → discretionary → essential.
 * Groceries stay essential even though their root is Food & Dining.
 */
export function classifyExpenseBucket(input: {
  isRecurring: boolean;
  amount: number;
  rootName: string | null;
  categoryName: string | null;
  exceptionalThreshold?: number;
}): AutopsyBucketKey {
  if (input.isRecurring) return 'recurring';
  const threshold = input.exceptionalThreshold ?? EXCEPTIONAL_THRESHOLD;
  if (Math.abs(input.amount) >= threshold) return 'exceptional';
  const leaf = (input.categoryName ?? '').trim();
  const root = (input.rootName ?? '').trim();
  if (leaf === 'Groceries') return 'essential';
  if (DISCRETIONARY_ROOTS.has(root)) return 'discretionary';
  return 'essential';
}

export interface AutopsyCategoryInput {
  categoryId: string | null;
  name: string;
  color: string | null;
  /** Net spending in the period (positive minor units, net of refunds). */
  spending: number;
  /** Number of expense transactions. */
  count: number;
  bucket?: AutopsyBucketKey;
}

export interface AutopsyMerchantInput {
  name: string;
  spending: number;
  count: number;
}

export interface AutopsyPeriodInput {
  income: number;
  incomeCount: number;
  categories: AutopsyCategoryInput[];
  merchants: AutopsyMerchantInput[];
}

export interface AutopsyBucketTotals {
  recurring: number;
  exceptional: number;
  discretionary: number;
  essential: number;
}

export interface AutopsyInput {
  current: AutopsyPeriodInput;
  /** Baseline periods, oldest → newest (1 = previous month, 3 = 3-month average). */
  baselinePeriods: AutopsyPeriodInput[];
  buckets?: {
    current: AutopsyBucketTotals;
    baselinePeriods: AutopsyBucketTotals[];
  };
}

export type AutopsyFactorKind = 'income' | 'category';

export interface AutopsyFactor {
  key: string;
  kind: AutopsyFactorKind;
  categoryId: string | null;
  label: string;
  color: string | null;
  bucket?: AutopsyBucketKey;
  /** Current income or category spending (net, positive). */
  current: number;
  /** Rounded baseline average. */
  baseline: number;
  /** Change in the underlying quantity (positive = more income / more spending). */
  delta: number;
  /** Impact on savings: positive helps savings, negative hurts. */
  impact: number;
  changePercent: number | null;
  currentCount: number;
  baselineCount: number;
  countDelta: number;
  /** True when category spending increased (delta > 0). */
  spendingIncreased: boolean;
}

export interface AutopsyMerchantFactor {
  name: string;
  current: number;
  baseline: number;
  delta: number;
  changePercent: number | null;
  currentCount: number;
  baselineCount: number;
  countDelta: number;
}

export interface AutopsyBucketBreakdown {
  bucket: AutopsyBucketKey;
  current: number;
  baseline: number;
  delta: number; // spending change: positive = spent more
}

export interface AutopsySummary {
  currentIncome: number;
  baselineIncome: number;
  incomeChange: number;
  currentSpending: number;
  baselineSpending: number;
  spendingChange: number;
  currentSavings: number;
  baselineSavings: number;
  savingsChange: number;
  savingsChangePercent: number | null;
  currentIncomeCount: number;
  baselineIncomeCount: number;
  currentSpendingCount: number;
  baselineSpendingCount: number;
  spendingCountChange: number;
}

export type AutopsyWaterfallKind = 'start' | 'factor' | 'other' | 'end';

export interface AutopsyWaterfallStep {
  key: string;
  label: string;
  kind: AutopsyWaterfallKind;
  /** Added impact for factors; the total value for start/end. */
  impact: number;
  startValue: number;
  endValue: number;
  direction: 'up' | 'down' | 'flat';
}

export type AutopsySuggestionKind =
  | 'reduce_category'
  | 'review_recurring'
  | 'one_off'
  | 'income_change'
  | 'save_surplus'
  | 'steady';

export interface AutopsySuggestion {
  kind: AutopsySuggestionKind;
  factorKey: string | null;
  /** Positive magnitude context in minor units. */
  amount: number;
  countDelta?: number;
}

export interface AutopsyResult {
  summary: AutopsySummary;
  /** Non-zero factors ranked by absolute impact, largest first. */
  factors: AutopsyFactor[];
  /** Merchant spending changes ranked by absolute change, largest first. */
  merchantFactors: AutopsyMerchantFactor[];
  /** Categories where transaction frequency rose meaningfully (countDelta ≥ 1). */
  frequencyDrivers: AutopsyFactor[];
  buckets: AutopsyBucketBreakdown[];
  waterfall: AutopsyWaterfallStep[];
  suggestions: AutopsySuggestion[];
  /** Exact reconciliation invariant check (always true when constructed). */
  reconciles: boolean;
  unchanged: boolean;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function categoryKey(categoryId: string | null, name: string): string {
  return `category:${categoryId ?? name}`;
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeFinancialAutopsy(input: AutopsyInput): AutopsyResult {
  const baselines = input.baselinePeriods.length > 0 ? input.baselinePeriods : [];
  const currentIncome = Math.round(input.current.income);
  const baselineIncomeRaw = average(baselines.map((period) => Math.round(period.income)));
  const baselineIncome = Math.round(baselineIncomeRaw);
  const incomeChange = currentIncome - baselineIncome;

  /* ------------------------------ Categories ------------------------------- */
  const categoryKeys = new Set<string>();
  const categoryMeta = new Map<string, AutopsyCategoryInput>();
  for (const category of input.current.categories) {
    const key = categoryKey(category.categoryId, category.name);
    categoryKeys.add(key);
    categoryMeta.set(key, category);
  }
  for (const period of baselines) {
    for (const category of period.categories) {
      const key = categoryKey(category.categoryId, category.name);
      categoryKeys.add(key);
      if (!categoryMeta.has(key)) categoryMeta.set(key, category);
    }
  }

  const allCategoryFactors: AutopsyFactor[] = [];
  let currentSpending = 0;
  let baselineSpending = 0;
  for (const key of categoryKeys) {
    const meta = categoryMeta.get(key)!;
    const currentEntry = input.current.categories.find(
      (category) => categoryKey(category.categoryId, category.name) === key,
    );
    const baseEntries = baselines.map((period) =>
      period.categories.find((category) => categoryKey(category.categoryId, category.name) === key),
    );
    const current = Math.round(currentEntry?.spending ?? 0);
    const baseline = Math.round(average(baseEntries.map((entry) => entry?.spending ?? 0)));
    const currentCount = Math.round(currentEntry?.count ?? 0);
    const baselineCountRaw = average(baseEntries.map((entry) => entry?.count ?? 0));
    const baselineCount = roundOne(baselineCountRaw);
    const delta = current - baseline;
    const impact = -delta;
    currentSpending += current;
    baselineSpending += baseline;

    const bucket =
      currentEntry?.bucket ??
      baseEntries.find((entry) => entry?.bucket)?.bucket ??
      meta.bucket;
    const factor: AutopsyFactor = {
      key,
      kind: 'category',
      categoryId: meta.categoryId,
      label: meta.name,
      color: meta.color,
      ...(bucket ? { bucket } : {}),
      current,
      baseline,
      delta,
      impact,
      changePercent: baseline > 0 ? (delta / baseline) * 100 : null,
      currentCount,
      baselineCount,
      countDelta: roundOne(currentCount - baselineCountRaw),
      spendingIncreased: delta > 0,
    };
    allCategoryFactors.push(factor);
  }

  const spendingChange = currentSpending - baselineSpending;
  const incomeFactor: AutopsyFactor = {
    key: 'income',
    kind: 'income',
    categoryId: null,
    label: 'Income',
    color: null,
    current: currentIncome,
    baseline: baselineIncome,
    delta: incomeChange,
    impact: incomeChange,
    changePercent: baselineIncome > 0 ? (incomeChange / baselineIncome) * 100 : null,
    currentCount: Math.round(input.current.incomeCount),
    baselineCount: roundOne(average(baselines.map((period) => Math.round(period.incomeCount)))),
    countDelta: roundOne(
      Math.round(input.current.incomeCount) - average(baselines.map((period) => Math.round(period.incomeCount))),
    ),
    spendingIncreased: false,
  };

  const factors: AutopsyFactor[] = [
    ...(incomeChange !== 0 ? [incomeFactor] : []),
    ...allCategoryFactors.filter((factor) => factor.impact !== 0),
  ].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact) || a.label.localeCompare(b.label));

  const frequencyDrivers = allCategoryFactors
    .filter((factor) => factor.countDelta >= 1)
    .sort((a, b) => b.countDelta - a.countDelta || Math.abs(b.impact) - Math.abs(a.impact) || a.label.localeCompare(b.label));

  /* -------------------------- Savings reconciliation ------------------------ */
  const baselineSavings = baselineIncome - baselineSpending;
  const currentSavings = currentIncome - currentSpending;
  const savingsChange = currentSavings - baselineSavings;
  const factorImpactSum = factors.reduce((sum, factor) => sum + factor.impact, 0);
  const reconciles = savingsChange === incomeChange - spendingChange && factorImpactSum === savingsChange;

  const summary: AutopsySummary = {
    currentIncome,
    baselineIncome,
    incomeChange,
    currentSpending,
    baselineSpending,
    spendingChange,
    currentSavings,
    baselineSavings,
    savingsChange,
    savingsChangePercent: baselineSavings > 0 ? (savingsChange / baselineSavings) * 100 : null,
    currentIncomeCount: Math.round(input.current.incomeCount),
    baselineIncomeCount: roundOne(average(baselines.map((period) => Math.round(period.incomeCount)))),
    currentSpendingCount: Math.round(input.current.categories.reduce((sum, category) => sum + Math.round(category.count), 0)),
    baselineSpendingCount: roundOne(
      average(
        baselines.map((period) =>
          Math.round(period.categories.reduce((sum, category) => sum + Math.round(category.count), 0)),
        ),
      ),
    ),
    spendingCountChange: 0,
  };
  summary.spendingCountChange = roundOne(summary.currentSpendingCount - summary.baselineSpendingCount);

  /* ------------------------------- Merchants ------------------------------- */
  const merchantNames = new Set<string>();
  for (const merchant of input.current.merchants) merchantNames.add(merchant.name);
  for (const period of baselines) for (const merchant of period.merchants) merchantNames.add(merchant.name);
  const merchantFactors: AutopsyMerchantFactor[] = [];
  for (const name of merchantNames) {
    const currentEntry = input.current.merchants.find((merchant) => merchant.name === name);
    const baseEntries = baselines.map((period) => period.merchants.find((merchant) => merchant.name === name));
    const current = Math.round(currentEntry?.spending ?? 0);
    const baseline = Math.round(average(baseEntries.map((entry) => entry?.spending ?? 0)));
    const delta = current - baseline;
    if (delta === 0) continue;
    const currentCount = Math.round(currentEntry?.count ?? 0);
    const baselineCountRaw = average(baseEntries.map((entry) => entry?.count ?? 0));
    merchantFactors.push({
      name,
      current,
      baseline,
      delta,
      changePercent: baseline > 0 ? (delta / baseline) * 100 : null,
      currentCount,
      baselineCount: roundOne(baselineCountRaw),
      countDelta: roundOne(currentCount - baselineCountRaw),
    });
  }
  merchantFactors.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));

  /* -------------------------------- Buckets -------------------------------- */
  const buckets: AutopsyBucketBreakdown[] = [];
  if (input.buckets && baselines.length > 0) {
    const rawCurrent = AUTOPSY_BUCKETS.map((bucket) => Math.round(input.buckets!.current[bucket]));
    const rawBaseline = AUTOPSY_BUCKETS.map((bucket) =>
      Math.round(average(input.buckets!.baselinePeriods.map((period) => period[bucket]))),
    );
    // Normalize rounding residuals onto the largest bucket so the four buckets
    // reconcile exactly with currentSpending / baselineSpending and spendingChange.
    const currentResidual = currentSpending - rawCurrent.reduce((sum, value) => sum + value, 0);
    const baselineResidual = baselineSpending - rawBaseline.reduce((sum, value) => sum + value, 0);
    const largestCurrentIndex = rawCurrent.indexOf(Math.max(...rawCurrent));
    const largestBaselineIndex = rawBaseline.indexOf(Math.max(...rawBaseline));
    if (largestCurrentIndex >= 0) rawCurrent[largestCurrentIndex] += currentResidual;
    if (largestBaselineIndex >= 0) rawBaseline[largestBaselineIndex] += baselineResidual;
    for (let index = 0; index < AUTOPSY_BUCKETS.length; index++) {
      const current = rawCurrent[index]!;
      const baseline = rawBaseline[index]!;
      buckets.push({
        bucket: AUTOPSY_BUCKETS[index]!,
        current,
        baseline,
        delta: current - baseline,
      });
    }
  }

  /* ------------------------------- Waterfall ------------------------------- */
  const waterfall: AutopsyWaterfallStep[] = [];
  if (factors.length > 0) {
    const MAX_FACTOR_BARS = 5;
    const byMagnitude = [...factors].sort(
      (a, b) => Math.abs(b.impact) - Math.abs(a.impact) || a.label.localeCompare(b.label),
    );
    const kept = byMagnitude.slice(0, MAX_FACTOR_BARS);
    const rest = byMagnitude.slice(MAX_FACTOR_BARS);
    const ordered = [
      ...kept.filter((factor) => factor.kind === 'income'),
      ...kept.filter((factor) => factor.kind === 'category').sort((a, b) => a.impact - b.impact || a.label.localeCompare(b.label)),
    ];
    let running = baselineSavings;
    waterfall.push({
      key: 'start',
      label: 'Usual savings',
      kind: 'start',
      impact: baselineSavings,
      startValue: 0,
      endValue: baselineSavings,
      direction: 'flat',
    });
    for (const factor of ordered) {
      const next = running + factor.impact;
      waterfall.push({
        key: factor.key,
        label: factor.label,
        kind: 'factor',
        impact: factor.impact,
        startValue: running,
        endValue: next,
        direction: factor.impact > 0 ? 'up' : factor.impact < 0 ? 'down' : 'flat',
      });
      running = next;
    }
    const restImpact = rest.reduce((sum, factor) => sum + factor.impact, 0);
    if (rest.length > 0 && restImpact !== 0) {
      const next = running + restImpact;
      waterfall.push({
        key: 'other',
        label: 'Other changes',
        kind: 'other',
        impact: restImpact,
        startValue: running,
        endValue: next,
        direction: restImpact > 0 ? 'up' : 'down',
      });
      running = next;
    }
    waterfall.push({
      key: 'end',
      label: 'This cycle',
      kind: 'end',
      impact: currentSavings,
      startValue: 0,
      endValue: currentSavings,
      direction: 'flat',
    });
  }

  /* ------------------------------ Suggestions ------------------------------ */
  const suggestions: AutopsySuggestion[] = [];
  if (factors.length === 0) {
    suggestions.push({ kind: 'steady', factorKey: null, amount: 0 });
  } else {
    const drags = factors.filter((factor) => factor.impact < 0).sort((a, b) => a.impact - b.impact);
    const topDrag = drags[0];
    if (topDrag) {
      if (topDrag.kind === 'income') {
        suggestions.push({
          kind: 'income_change',
          factorKey: topDrag.key,
          amount: Math.abs(topDrag.impact),
        });
      } else if (topDrag.bucket === 'recurring') {
        suggestions.push({
          kind: 'review_recurring',
          factorKey: topDrag.key,
          amount: Math.abs(topDrag.impact),
        });
      } else if (topDrag.bucket === 'exceptional') {
        suggestions.push({
          kind: 'one_off',
          factorKey: topDrag.key,
          amount: Math.abs(topDrag.impact),
        });
      } else {
        suggestions.push({
          kind: 'reduce_category',
          factorKey: topDrag.key,
          amount: Math.abs(topDrag.impact),
          ...(topDrag.countDelta > 0 ? { countDelta: topDrag.countDelta } : {}),
        });
      }
    }
    const discretionaryDrag = drags.find(
      (factor) =>
        factor.kind === 'category' &&
        factor.bucket === 'discretionary' &&
        factor.key !== topDrag?.key,
    );
    if (discretionaryDrag && suggestions.length < 3) {
      suggestions.push({
        kind: 'reduce_category',
        factorKey: discretionaryDrag.key,
        amount: Math.abs(discretionaryDrag.impact),
        ...(discretionaryDrag.countDelta > 0 ? { countDelta: discretionaryDrag.countDelta } : {}),
      });
    }
    const recurringBucket = buckets.find((bucket) => bucket.bucket === 'recurring');
    if (
      recurringBucket &&
      recurringBucket.delta > 0 &&
      suggestions.length < 3 &&
      !suggestions.some((suggestion) => suggestion.kind === 'review_recurring')
    ) {
      suggestions.push({
        kind: 'review_recurring',
        factorKey: null,
        amount: recurringBucket.delta,
      });
    }
    if (savingsChange > 0 && suggestions.length < 3) {
      suggestions.push({ kind: 'save_surplus', factorKey: null, amount: savingsChange });
    }
    if (suggestions.length === 0) {
      suggestions.push({ kind: 'steady', factorKey: null, amount: 0 });
    }
  }

  return {
    summary,
    factors,
    merchantFactors,
    frequencyDrivers,
    buckets,
    waterfall,
    suggestions,
    reconciles,
    unchanged: factors.length === 0,
  };
}
