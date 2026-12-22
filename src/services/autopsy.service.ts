import { getSqlite } from '@/db/client';
import { listCategories, rootCategoryId } from '@/services/categories.service';
import { listMerchantAliases } from '@/services/merchant.service';
import { listRecurring } from '@/services/recurring.service';
import { useSettingsStore } from '@/stores/settings.store';
import {
  computeFinancialAutopsy,
  classifyExpenseBucket,
  EXCEPTIONAL_THRESHOLD,
  type AutopsyBaselineMode,
  type AutopsyBucketKey,
  type AutopsyBucketTotals,
  type AutopsyFactor,
  type AutopsyMerchantFactor,
  type AutopsyMerchantInput,
  type AutopsyPeriodInput,
  type AutopsySuggestion,
  type AutopsySummary,
  type AutopsyWaterfallStep,
} from '@/utils/autopsy';
import { monthCycleBuckets, toISODate } from '@/utils/date';
import { canonicalMerchant, merchantKey } from '@/utils/merchant';

/**
 * Financial Autopsy service — loads the selected cycle and previous baseline
 * cycles from the effective ledger, derives category/merchant/bucket variance
 * inputs and hands them to the pure decomposition engine. All accounts are
 * included (the screen states "All accounts").
 */

export interface AutopsyTransactionItem {
  id: string;
  date: string;
  merchant: string;
  /** Signed ledger amount: expenses negative, refunds/income positive. */
  amount: number;
  type: string;
}

export interface FinancialAutopsyReport {
  selected: { key: string; label: string; fullLabel: string; start: string; end: string };
  baseline: { mode: AutopsyBaselineMode; periodCount: number; labels: string[] };
  summary: AutopsySummary;
  factors: AutopsyFactor[];
  merchantFactors: AutopsyMerchantFactor[];
  frequencyDrivers: AutopsyFactor[];
  buckets: ReturnType<typeof computeFinancialAutopsy>['buckets'];
  waterfall: AutopsyWaterfallStep[];
  suggestions: AutopsySuggestion[];
  transactionsByFactor: Record<string, AutopsyTransactionItem[]>;
  exceptionalThreshold: number;
  reconciles: boolean;
  unchanged: boolean;
}

export interface AutopsyOptions {
  /** 0 = current cycle, 1 = previous completed cycle (default), … up to 24. */
  offset?: number;
  baselineMode?: AutopsyBaselineMode;
}

interface CategoryAgg {
  categoryId: string | null;
  name: string;
  color: string | null;
  spending: number;
  count: number;
  bucketSpending: Record<AutopsyBucketKey, number>;
}

interface MerchantAgg {
  name: string;
  spending: number;
  count: number;
}

interface PeriodAccumulator {
  income: number;
  incomeCount: number;
  categories: Map<string, CategoryAgg>;
  merchants: Map<string, MerchantAgg>;
  buckets: AutopsyBucketTotals;
  transactionsByCategory: Map<string, Map<string, AutopsyTransactionItem>>;
  incomeTransactions: Map<string, AutopsyTransactionItem>;
}

function emptyBuckets(): AutopsyBucketTotals {
  return { recurring: 0, exceptional: 0, discretionary: 0, essential: 0 };
}

function createAccumulator(): PeriodAccumulator {
  return {
    income: 0,
    incomeCount: 0,
    categories: new Map(),
    merchants: new Map(),
    buckets: emptyBuckets(),
    transactionsByCategory: new Map(),
    incomeTransactions: new Map(),
  };
}

function dominantBucket(bucketSpending: Record<AutopsyBucketKey, number>): AutopsyBucketKey {
  const order: AutopsyBucketKey[] = ['recurring', 'exceptional', 'discretionary', 'essential'];
  let best: AutopsyBucketKey = 'essential';
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const bucket of order) {
    if (bucketSpending[bucket] > bestValue) {
      best = bucket;
      bestValue = bucketSpending[bucket];
    }
  }
  return best;
}

function toPeriodInput(accumulator: PeriodAccumulator): AutopsyPeriodInput {
  const categories = Array.from(accumulator.categories.values()).map((category) => ({
    categoryId: category.categoryId,
    name: category.name,
    color: category.color,
    spending: Math.round(category.spending),
    count: category.count,
    bucket: dominantBucket(category.bucketSpending),
  }));
  const merchants: AutopsyMerchantInput[] = Array.from(accumulator.merchants.values()).map((merchant) => ({
    name: merchant.name,
    spending: Math.round(merchant.spending),
    count: merchant.count,
  }));
  return {
    income: Math.round(accumulator.income),
    incomeCount: accumulator.incomeCount,
    categories,
    merchants,
  };
}

function topTransactions(map: Map<string, AutopsyTransactionItem> | undefined): AutopsyTransactionItem[] {
  if (!map) return [];
  return Array.from(map.values())
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || b.date.localeCompare(a.date))
    .slice(0, 5);
}

export async function getFinancialAutopsy(options: AutopsyOptions = {}): Promise<FinancialAutopsyReport> {
  const now = new Date();
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const offset = Math.max(0, Math.min(24, Math.round(options.offset ?? 1)));
  const baselineMode: AutopsyBaselineMode = options.baselineMode ?? 'average3';

  // monthCycleBuckets ends at the current cycle: with offset+4 buckets, index 3
  // is the selected cycle and 0..2 are the three cycles before it.
  const allBuckets = monthCycleBuckets(now, offset + 4, monthStartDay);
  const baselineBuckets = allBuckets.slice(0, 3);
  const selectedBucket = allBuckets[3];
  if (!selectedBucket) throw new Error('No cycle data available.');

  const fromISO = toISODate(baselineBuckets[0]!.start);
  const toISO = toISODate(selectedBucket.end);

  const [rows, categories, aliases, recurring] = await Promise.all([
    (async () => {
      const sqlite = getSqlite();
      return sqlite.getAllAsync<{
        transaction_id: string;
        date: string;
        type: string;
        category_id: string | null;
        amount: number;
        merchant: string | null;
        is_recurring: number | boolean | null;
        recurring_id: string | null;
        installment_id: string | null;
      }>(
        `SELECT el.transaction_id AS transaction_id, el.date AS date, el.type AS type,
                el.category_id AS category_id, el.amount AS amount, t.merchant AS merchant,
                t.is_recurring AS is_recurring, t.recurring_id AS recurring_id,
                t.installment_id AS installment_id
         FROM effective_ledger el
         JOIN transactions t ON t.id = el.transaction_id
         WHERE el.type IN ('expense', 'refund', 'income') AND el.date >= ? AND el.date <= ?
         ORDER BY el.date ASC, t.created_at ASC`,
        [fromISO, toISO],
      );
    })(),
    listCategories(),
    listMerchantAliases(),
    listRecurring(false),
  ]);

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const aliasList = aliases.map((alias) => ({ pattern: alias.pattern, displayName: alias.displayName }));
  const recurringMerchantKeys = new Set<string>();
  for (const item of recurring) {
    if (item.isPaused || item.type !== 'expense') continue;
    const key = merchantKey(canonicalMerchant(item.merchant, aliasList));
    if (key) recurringMerchantKeys.add(key);
  }

  const periods: PeriodAccumulator[] = [createAccumulator(), createAccumulator(), createAccumulator(), createAccumulator()];
  const bucketIsos = [...baselineBuckets, selectedBucket].map((bucket) => ({
    start: toISODate(bucket.start),
    end: toISODate(bucket.end),
  }));

  for (const row of rows) {
    const date = row.date;
    const periodIndex = bucketIsos.findIndex((range) => date >= range.start && date <= range.end);
    if (periodIndex < 0) continue;
    const accumulator = periods[periodIndex]!;
    const rawMerchant = (row.merchant ?? '').trim();
    const merchant = rawMerchant ? canonicalMerchant(rawMerchant, aliasList) : 'No merchant';
    const type = row.type;
    const amount = Number(row.amount) || 0;

    if (type === 'income') {
      accumulator.income += Math.abs(amount);
      accumulator.incomeCount += 1;
      accumulator.incomeTransactions.set(row.transaction_id, {
        id: row.transaction_id,
        date,
        merchant,
        amount: Math.abs(amount),
        type,
      });
      continue;
    }

    const leaf = row.category_id ? categoryById.get(row.category_id) : undefined;
    const root = leaf ? categoryById.get(rootCategoryId(leaf, categoryById)) ?? leaf : undefined;
    const categoryKey = root ? `category:${root.id}` : 'category:Uncategorised';
    const categoryId = root?.id ?? null;
    const categoryName = root?.name ?? 'Uncategorised';
    const categoryColor = root?.color ?? null;
    const rootName = root?.name ?? '';
    const leafName = leaf?.name ?? '';
    const merchantKeyValue = rawMerchant ? merchantKey(merchant) : '';
    const isRecurring =
      Boolean(row.is_recurring) ||
      Boolean(row.recurring_id) ||
      Boolean(row.installment_id) ||
      (merchantKeyValue !== '' && recurringMerchantKeys.has(merchantKeyValue)) ||
      rootName === 'Rent' ||
      rootName === 'Subscriptions';
    const bucket = classifyExpenseBucket({
      isRecurring,
      amount,
      rootName: rootName || null,
      categoryName: leafName || null,
      exceptionalThreshold: EXCEPTIONAL_THRESHOLD,
    });
    const isExpense = type === 'expense';
    const sign = isExpense ? 1 : -1;
    const magnitude = Math.abs(amount);

    let categoryAgg = accumulator.categories.get(categoryKey);
    if (!categoryAgg) {
      categoryAgg = {
        categoryId,
        name: categoryName,
        color: categoryColor,
        spending: 0,
        count: 0,
        bucketSpending: emptyBuckets(),
      };
      accumulator.categories.set(categoryKey, categoryAgg);
    }
    categoryAgg.spending += sign * magnitude;
    if (isExpense) categoryAgg.count += 1;
    categoryAgg.bucketSpending[bucket] += sign * magnitude;
    accumulator.buckets[bucket] += sign * magnitude;

    let merchantAgg = accumulator.merchants.get(merchant);
    if (!merchantAgg) {
      merchantAgg = { name: merchant, spending: 0, count: 0 };
      accumulator.merchants.set(merchant, merchantAgg);
    }
    merchantAgg.spending += sign * magnitude;
    if (isExpense) merchantAgg.count += 1;
    if (!isExpense) merchantAgg.count += 0;

    let transactionMap = accumulator.transactionsByCategory.get(categoryKey);
    if (!transactionMap) {
      transactionMap = new Map();
      accumulator.transactionsByCategory.set(categoryKey, transactionMap);
    }
    const existing = transactionMap.get(row.transaction_id);
    const signed = isExpense ? -magnitude : magnitude;
    if (existing) {
      existing.amount += signed;
    } else {
      transactionMap.set(row.transaction_id, {
        id: row.transaction_id,
        date,
        merchant,
        amount: signed,
        type,
      });
    }
  }

  const selectedAcc = periods[3]!;
  const allBaselineAccs = periods.slice(0, 3);
  const usedCount = baselineMode === 'previous' ? 1 : 3;
  const usedBaselineAccs = allBaselineAccs.slice(3 - usedCount);
  const usedBaselineBuckets = baselineBuckets.slice(3 - usedCount);

  const result = computeFinancialAutopsy({
    current: toPeriodInput(selectedAcc),
    baselinePeriods: usedBaselineAccs.map(toPeriodInput),
    buckets: {
      current: selectedAcc.buckets,
      baselinePeriods: usedBaselineAccs.map((accumulator) => accumulator.buckets),
    },
  });

  const transactionsByFactor: Record<string, AutopsyTransactionItem[]> = {};
  for (const factor of result.factors) {
    if (factor.kind === 'income') {
      transactionsByFactor[factor.key] = topTransactions(selectedAcc.incomeTransactions);
    } else {
      transactionsByFactor[factor.key] = topTransactions(selectedAcc.transactionsByCategory.get(factor.key));
    }
  }

  return {
    selected: {
      key: selectedBucket.key,
      label: selectedBucket.label,
      fullLabel: selectedBucket.fullLabel,
      start: toISODate(selectedBucket.start),
      end: toISODate(selectedBucket.end),
    },
    baseline: {
      mode: baselineMode,
      periodCount: usedCount,
      labels: usedBaselineBuckets.map((bucket) => bucket.fullLabel),
    },
    ...result,
    transactionsByFactor,
    exceptionalThreshold: EXCEPTIONAL_THRESHOLD,
  };
}
