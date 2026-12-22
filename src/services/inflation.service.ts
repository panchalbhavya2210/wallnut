import { asc } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { priceObservations } from '@/db/schema';
import { getCategoryBreakdown } from '@/services/analytics.service';
import { listCategories, rootCategoryId } from '@/services/categories.service';
import { getSubscriptionIntelligence } from '@/services/subscriptions.service';
import { useSettingsStore } from '@/stores/settings.store';
import { monthCycleBuckets } from '@/utils/date';
import {
  buildItemBasket,
  buildSubscriptionBasketItem,
  computePersonalInflation,
  decomposeSpendingGrowth,
  type InflationBasketItem,
  type PersonalInflationResult,
  type SpendingCategoryInput,
  type SpendingGrowthResult,
} from '@/utils/inflation';

/**
 * Personal Inflation Index service.
 *
 * Reads the local price history (`price_observations`, populated from completed
 * shopping lists and seeded receipts), recurring subscription price histories
 * from subscription intelligence, and the latest completed cycle's transaction
 * totals for spending-growth decomposition / fallback. Deterministic, local.
 */

export interface PersonalInflationReport {
  inflation: PersonalInflationResult;
  spending: (SpendingGrowthResult & { periodLabel: string; baselineLabels: string[] }) | null;
  observationCount: number;
}

export async function getPersonalInflation(now = new Date()): Promise<PersonalInflationReport> {
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const db = getDb();

  const buckets = monthCycleBuckets(now, 5, monthStartDay);
  const baselineBuckets = buckets.slice(0, 3);
  const latest = buckets[3];

  const [observationRows, categories, subscriptionIntelligence, spendingBreakdowns] = await Promise.all([
    db.select().from(priceObservations).orderBy(asc(priceObservations.date), asc(priceObservations.createdAt)),
    listCategories(),
    getSubscriptionIntelligence(now),
    latest
      ? Promise.all(
          [...baselineBuckets, latest].map((bucket) =>
            getCategoryBreakdown({ range: bucket }, { kind: 'expense', grouping: 'root' }).catch(() => ({
              rows: [],
              total: 0,
            })),
          ),
        )
      : Promise.resolve([]),
  ]);

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const itemBasket: InflationBasketItem[] = buildItemBasket(
    observationRows.map((row) => ({
      id: row.id,
      itemName: row.itemName,
      unitPrice: Number(row.unitPrice),
      quantity: Number(row.quantity),
      date: row.date,
      categoryId: row.categoryId,
    })),
  );
  for (const item of itemBasket) {
    if (item.categoryId) {
      const category = categoryById.get(item.categoryId);
      if (category) {
        const rootId = rootCategoryId(category, categoryById);
        const root = categoryById.get(rootId);
        item.categoryId = rootId;
        item.categoryName = root?.name ?? category.name;
        continue;
      }
    }
    item.categoryName = 'Other';
  }

  /* -------------------- Recurring subscription price items ------------------- */
  const subscriptionItems: InflationBasketItem[] = [];
  for (const entry of subscriptionIntelligence.items) {
    if (entry.schedule.isPaused) continue;
    const category = entry.schedule.categoryId ? categoryById.get(entry.schedule.categoryId) : undefined;
    const rootId = category ? rootCategoryId(category, categoryById) : null;
    const root = rootId ? categoryById.get(rootId) : undefined;
    const built = buildSubscriptionBasketItem({
      id: entry.schedule.id,
      name: entry.schedule.merchant,
      categoryId: rootId,
      categoryName: root?.name ?? 'Subscriptions',
      frequency: entry.schedule.frequency,
      interval: entry.schedule.interval,
      priceHistory: entry.priceHistory,
      chargeCount: entry.chargeCount,
    });
    if (built) subscriptionItems.push(built);
  }

  /* ------------------------ Spending growth decomposition -------------------- */
  let spending: PersonalInflationReport['spending'] = null;
  if (latest && spendingBreakdowns.length >= 4) {
    const baselineResults = spendingBreakdowns.slice(0, 3);
    const currentResult = spendingBreakdowns[3]!;
    const keys = new Set<string>();
    const meta = new Map<string, { categoryId: string | null; name: string }>();
    const collectRows = (rows: typeof currentResult.rows) => {
      for (const row of rows) {
        const key = row.categoryId ?? `name:${row.name}`;
        keys.add(key);
        if (!meta.has(key)) meta.set(key, { categoryId: row.categoryId ?? null, name: row.name });
      }
    };
    baselineResults.forEach((result) => collectRows(result.rows));
    collectRows(currentResult.rows);

    const totalsByKey = (rows: typeof currentResult.rows) =>
      new Map(rows.map((row) => [row.categoryId ?? `name:${row.name}`, row]));
    const baselineMaps = baselineResults.map((result) => totalsByKey(result.rows));
    const currentMap = totalsByKey(currentResult.rows);

    const categoryInputs: SpendingCategoryInput[] = [];
    for (const key of keys) {
      const info = meta.get(key)!;
      const currentRow = currentMap.get(key);
      categoryInputs.push({
        categoryId: info.categoryId,
        name: info.name,
        currentTotal: currentRow?.total ?? 0,
        currentCount: currentRow?.count ?? 0,
        baselineTotals: baselineMaps.map((map) => map.get(key)?.total ?? 0),
        baselineCounts: baselineMaps.map((map) => map.get(key)?.count ?? 0),
      });
    }
    const growth = decomposeSpendingGrowth(categoryInputs);
    spending = {
      ...growth,
      periodLabel: latest.fullLabel,
      baselineLabels: baselineBuckets.map((bucket) => bucket.fullLabel),
    };
  }

  const inflation = computePersonalInflation({
    items: [...itemBasket, ...subscriptionItems],
    now,
    monthStartDay,
    months: 12,
    spendingFallback: spending
      ? {
          currentTotal: spending.currentTotal,
          baselineAverage: spending.baselineAverage,
          changePercent: spending.changePercent,
          categories: spending.categories,
          months: 4,
        }
      : undefined,
  });

  return {
    inflation,
    spending,
    observationCount: observationRows.length,
  };
}
