import { monthCycleBuckets } from '@/utils/date';
import { monthlyEquivalent, type RecurrenceFrequency } from '@/utils/ledger';

/**
 * Personal Inflation Index — pure, deterministic, on-ledger.
 *
 * Two layers, clearly separated:
 *   • A price basket built from comparable unit prices (shopping-list items /
 *     receipts) and recurring subscription price histories. The basket is
 *     weighted by baseline monthly quantities, so a higher index means keeping
 *     the same lifestyle costs more — not that you bought more.
 *   • Spending growth from transaction totals (latest completed cycle vs the
 *     three-cycle average), decomposed into frequency (more/fewer purchases)
 *     and average ticket (more/less per purchase). When no item prices exist
 *     the result is explicitly labelled as spending growth, not inflation.
 */

export function normalizeItemKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export interface PriceObservationInput {
  id?: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
  date: string;
  categoryId?: string | null;
  source?: string;
}

export interface BasketPricePoint {
  date: string;
  price: number;
}

export interface InflationBasketItem {
  key: string;
  name: string;
  kind: 'item' | 'subscription';
  categoryId: string | null;
  categoryName: string | null;
  /** Earliest observed price (unit price for items, monthly equivalent for subscriptions). */
  baselinePrice: number;
  /** Latest observed price. */
  currentPrice: number;
  /** Baseline monthly quantity (average quantity per observed month; 1 for subscriptions). */
  monthlyQuantity: number;
  /** Distinct price change points, oldest → newest. */
  points: BasketPricePoint[];
  observations: number;
}

/**
 * Builds comparable item basket entries from raw price observations. Names are
 * matched by normalised key; items with fewer than two observations or no
 * positive price are skipped because a single observation cannot show change.
 */
export function buildItemBasket(observations: PriceObservationInput[]): InflationBasketItem[] {
  const groups = new Map<string, PriceObservationInput[]>();
  for (const observation of observations) {
    if (!Number.isFinite(observation.unitPrice) || observation.unitPrice <= 0) continue;
    const key = normalizeItemKey(observation.itemName ?? '');
    if (!key || !observation.date) continue;
    const bucket = groups.get(key) ?? [];
    bucket.push(observation);
    groups.set(key, bucket);
  }

  const items: InflationBasketItem[] = [];
  for (const [key, entries] of groups) {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? '').localeCompare(b.id ?? ''));
    if (sorted.length < 2) continue;
    if (sorted[0]!.date === sorted[sorted.length - 1]!.date) continue;

    const points: BasketPricePoint[] = [];
    let totalQuantity = 0;
    const months = new Set<string>();
    let latestName = sorted[sorted.length - 1]!.itemName.trim();
    let categoryId: string | null = null;
    for (const entry of sorted) {
      const price = Math.round(entry.unitPrice);
      if (price <= 0) continue;
      const last = points[points.length - 1];
      if (!last || last.price !== price) points.push({ date: entry.date, price });
      totalQuantity += Math.max(1, Math.round(entry.quantity || 1));
      months.add(entry.date.slice(0, 7));
      if (entry.categoryId) categoryId = entry.categoryId;
      latestName = entry.itemName.trim() || latestName;
    }
    if (points.length === 0) continue;
    const monthlyQuantity = totalQuantity / Math.max(1, months.size);
    items.push({
      key,
      name: latestName,
      kind: 'item',
      categoryId,
      categoryName: null,
      baselinePrice: points[0]!.price,
      currentPrice: points[points.length - 1]!.price,
      monthlyQuantity,
      points,
      observations: sorted.length,
    });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

/** Turns a subscription's detected price history into a basket entry (monthly equivalent). */
export function buildSubscriptionBasketItem(input: {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName?: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  priceHistory: { date: string; amount: number }[];
  chargeCount: number;
}): InflationBasketItem | null {
  if (input.chargeCount < 2 || input.priceHistory.length === 0) return null;
  const points: BasketPricePoint[] = [];
  for (const point of [...input.priceHistory].sort((a, b) => a.date.localeCompare(b.date))) {
    const price = Math.round(monthlyEquivalent(point.amount, input.frequency, input.interval));
    if (price <= 0) continue;
    const last = points[points.length - 1];
    if (!last || last.price !== price) points.push({ date: point.date, price });
  }
  if (points.length === 0) return null;
  return {
    key: `subscription:${input.id}`,
    name: input.name,
    kind: 'subscription',
    categoryId: input.categoryId,
    categoryName: input.categoryName ?? null,
    baselinePrice: points[0]!.price,
    currentPrice: points[points.length - 1]!.price,
    monthlyQuantity: 1,
    points,
    observations: input.chargeCount,
  };
}

export interface SpendingCategoryInput {
  categoryId: string | null;
  name: string;
  currentTotal: number;
  currentCount: number;
  baselineTotals: number[];
  baselineCounts: number[];
}

export interface SpendingCategoryGrowth {
  categoryId: string | null;
  name: string;
  currentTotal: number;
  baselineAverage: number;
  changeAmount: number;
  changePercent: number | null;
  currentCount: number;
  baselineCount: number;
  /** Change due to buying more/fewer times. */
  frequencyEffect: number;
  /** Change due to higher/lower average cost per purchase. */
  ticketEffect: number;
}

export interface SpendingGrowthResult {
  currentTotal: number;
  baselineAverage: number;
  changeAmount: number;
  changePercent: number | null;
  frequencyEffect: number;
  ticketEffect: number;
  categories: SpendingCategoryGrowth[];
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Decomposes spending growth into frequency and average-ticket effects:
 *   ΔSpend = (countNow − countBase) × avgTicketBase + (avgTicketNow − avgTicketBase) × countNow
 * The two effects always sum to the exact rounded change amount.
 */
export function decomposeSpendingGrowth(categories: SpendingCategoryInput[]): SpendingGrowthResult {
  const rows: SpendingCategoryGrowth[] = categories.map((category) => {
    const baselineAverageRaw = average(category.baselineTotals);
    const baselineAverage = Math.round(baselineAverageRaw);
    const baselineCount = average(category.baselineCounts);
    const currentTotal = Math.round(category.currentTotal);
    const currentCount = Math.max(0, Math.round(category.currentCount));
    const changeAmount = currentTotal - baselineAverage;
    const baseTicket = baselineCount > 0 ? baselineAverageRaw / baselineCount : 0;
    const frequencyEffect = Math.round((currentCount - baselineCount) * baseTicket);
    const ticketEffect = changeAmount - frequencyEffect;
    return {
      categoryId: category.categoryId,
      name: category.name,
      currentTotal,
      baselineAverage,
      changeAmount,
      changePercent: baselineAverageRaw > 0 ? (changeAmount / baselineAverageRaw) * 100 : null,
      currentCount,
      baselineCount,
      frequencyEffect,
      ticketEffect,
    };
  });

  const currentTotal = rows.reduce((sum, row) => sum + row.currentTotal, 0);
  const baselineAverage = rows.reduce((sum, row) => sum + row.baselineAverage, 0);
  const changeAmount = currentTotal - baselineAverage;
  const frequencyEffect = rows.reduce((sum, row) => sum + row.frequencyEffect, 0);
  const ticketEffect = changeAmount - frequencyEffect;
  return {
    currentTotal,
    baselineAverage,
    changeAmount,
    changePercent: baselineAverage > 0 ? (changeAmount / baselineAverage) * 100 : null,
    frequencyEffect,
    ticketEffect,
    categories: rows.sort(
      (a, b) => Math.abs(b.changeAmount) - Math.abs(a.changeAmount) || a.name.localeCompare(b.name),
    ),
  };
}

export type InflationConfidence = 'high' | 'medium' | 'low';
export type InflationBasis = 'prices' | 'spending' | 'none';

export interface InflationItemResult extends InflationBasketItem {
  changePercent: number;
  monthlyImpact: number;
  baselineMonthlyCost: number;
  currentMonthlyCost: number;
}

export interface InflationCategoryResult {
  categoryId: string | null;
  name: string;
  baselineMonthlyCost: number;
  currentMonthlyCost: number;
  monthlyImpact: number;
  changePercent: number;
  itemCount: number;
}

export interface InflationTrendPoint {
  key: string;
  label: string;
  fullLabel: string;
  /** Cost of the baseline basket at that month's known prices. */
  monthlyCost: number;
  /** 100 = baseline basket cost. */
  index: number;
  inflationPercent: number;
}

export interface PersonalInflationResult {
  basis: InflationBasis;
  confidence: InflationConfidence;
  inflationPercent: number | null;
  monthlyImpact: number;
  baselineMonthlyCost: number;
  currentMonthlyCost: number;
  itemCount: number;
  comparableItemCount: number;
  subscriptionCount: number;
  monthsTracked: number;
  items: InflationItemResult[];
  categories: InflationCategoryResult[];
  trend: InflationTrendPoint[];
}

export interface SpendingFallback {
  currentTotal: number;
  baselineAverage: number;
  changePercent: number | null;
  categories: SpendingCategoryGrowth[];
  months?: number;
}

export interface PersonalInflationInput {
  items: InflationBasketItem[];
  now?: Date;
  monthStartDay?: number;
  months?: number;
  spendingFallback?: SpendingFallback;
}

export function computePersonalInflation(input: PersonalInflationInput): PersonalInflationResult {
  const now = input.now ?? new Date();
  const monthStartDay = input.monthStartDay ?? 1;
  const months = Math.min(Math.max(input.months ?? 12, 2), 24);

  const usable = input.items.filter(
    (item) =>
      item.baselinePrice > 0 &&
      item.currentPrice > 0 &&
      item.monthlyQuantity > 0 &&
      item.points.length > 0,
  );

  if (usable.length === 0) {
    const fallback = input.spendingFallback;
    if (fallback && fallback.baselineAverage > 0) {
      const monthlyImpact = Math.round(fallback.currentTotal - fallback.baselineAverage);
      return {
        basis: 'spending',
        confidence: 'low',
        inflationPercent:
          fallback.changePercent ?? (monthlyImpact / fallback.baselineAverage) * 100,
        monthlyImpact,
        baselineMonthlyCost: Math.round(fallback.baselineAverage),
        currentMonthlyCost: Math.round(fallback.currentTotal),
        itemCount: 0,
        comparableItemCount: 0,
        subscriptionCount: 0,
        monthsTracked: fallback.months ?? 4,
        items: [],
        categories: fallback.categories.map((category) => ({
          categoryId: category.categoryId,
          name: category.name,
          baselineMonthlyCost: category.baselineAverage,
          currentMonthlyCost: category.currentTotal,
          monthlyImpact: category.changeAmount,
          changePercent: category.changePercent ?? 0,
          itemCount: category.currentCount,
        })),
        trend: [],
      };
    }
    return {
      basis: 'none',
      confidence: 'low',
      inflationPercent: null,
      monthlyImpact: 0,
      baselineMonthlyCost: 0,
      currentMonthlyCost: 0,
      itemCount: 0,
      comparableItemCount: 0,
      subscriptionCount: 0,
      monthsTracked: 0,
      items: [],
      categories: [],
      trend: [],
    };
  }

  const items: InflationItemResult[] = usable.map((item) => {
    const changeAmount = item.currentPrice - item.baselinePrice;
    const baselineMonthlyCost = item.baselinePrice * item.monthlyQuantity;
    const currentMonthlyCost = item.currentPrice * item.monthlyQuantity;
    return {
      ...item,
      changePercent: item.baselinePrice > 0 ? (changeAmount / item.baselinePrice) * 100 : 0,
      monthlyImpact: Math.round(currentMonthlyCost - baselineMonthlyCost),
      baselineMonthlyCost: Math.round(baselineMonthlyCost),
      currentMonthlyCost: Math.round(currentMonthlyCost),
    };
  });
  items.sort((a, b) => b.monthlyImpact - a.monthlyImpact || a.name.localeCompare(b.name));

  const baselineTotal = items.reduce((sum, item) => sum + item.baselineMonthlyCost, 0);
  const currentTotal = items.reduce((sum, item) => sum + item.currentMonthlyCost, 0);
  const monthlyImpact = currentTotal - baselineTotal;
  const inflationPercent = baselineTotal > 0 ? (monthlyImpact / baselineTotal) * 100 : null;

  /* --------------------------- Category breakdown --------------------------- */
  const categoryMap = new Map<string, InflationCategoryResult>();
  for (const item of items) {
    const categoryKey = item.categoryId ?? '__uncategorized';
    const existing = categoryMap.get(categoryKey) ?? {
      categoryId: item.categoryId,
      name: item.categoryName ?? 'Other',
      baselineMonthlyCost: 0,
      currentMonthlyCost: 0,
      monthlyImpact: 0,
      changePercent: 0,
      itemCount: 0,
    };
    existing.baselineMonthlyCost += item.baselineMonthlyCost;
    existing.currentMonthlyCost += item.currentMonthlyCost;
    existing.monthlyImpact += item.monthlyImpact;
    existing.itemCount += 1;
    categoryMap.set(categoryKey, existing);
  }
  const categories = Array.from(categoryMap.values()).map((category) => ({
    ...category,
    monthlyImpact: category.currentMonthlyCost - category.baselineMonthlyCost,
    changePercent:
      category.baselineMonthlyCost > 0
        ? ((category.currentMonthlyCost - category.baselineMonthlyCost) / category.baselineMonthlyCost) * 100
        : 0,
  }));
  categories.sort((a, b) => b.monthlyImpact - a.monthlyImpact || a.name.localeCompare(b.name));

  /* ------------------------------ Trend series ------------------------------ */
  const earliestDate = items
    .map((item) => item.points[0]!.date)
    .sort((a, b) => a.localeCompare(b))[0]!;
  const buckets = monthCycleBuckets(now, months, monthStartDay);
  const trend: InflationTrendPoint[] = [];
  for (const bucket of buckets) {
    const endISO = toISODateSafe(bucket.end);
    if (endISO < earliestDate) continue;
    let cost = 0;
    for (const item of items) {
      let price = item.baselinePrice;
      for (const point of item.points) {
        if (point.date <= endISO) price = point.price;
        else break;
      }
      cost += price * item.monthlyQuantity;
    }
    const index = baselineTotal > 0 ? (cost / baselineTotal) * 100 : 100;
    trend.push({
      key: bucket.key,
      label: bucket.label,
      fullLabel: bucket.fullLabel,
      monthlyCost: Math.round(cost),
      index,
      inflationPercent: index - 100,
    });
  }

  const comparableItemCount = items.filter((item) => item.kind === 'item').length;
  const subscriptionCount = items.filter((item) => item.kind === 'subscription').length;
  const confidence: InflationConfidence =
    comparableItemCount >= 3 ? 'high' : comparableItemCount >= 1 || subscriptionCount >= 1 ? 'medium' : 'low';

  return {
    basis: 'prices',
    confidence,
    inflationPercent,
    monthlyImpact,
    baselineMonthlyCost: baselineTotal,
    currentMonthlyCost: currentTotal,
    itemCount: items.length,
    comparableItemCount,
    subscriptionCount,
    monthsTracked: trend.length,
    items,
    categories,
    trend,
  };
}

function toISODateSafe(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function inflationConfidenceLabel(confidence: InflationConfidence): string {
  switch (confidence) {
    case 'high':
      return 'High confidence';
    case 'medium':
      return 'Medium confidence';
    default:
      return 'Low confidence';
  }
}
