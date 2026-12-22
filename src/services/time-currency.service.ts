import { getSqlite } from '@/db/client';
import { getPaychecks } from '@/services/anomalies.service';
import { getCategoryBreakdown } from '@/services/analytics.service';
import { listCategories } from '@/services/categories.service';
import { useSettingsStore } from '@/stores/settings.store';
import { formatDayMonth, getPeriodRange, monthCycleBuckets, toISODate } from '@/utils/date';
import { formatWorkDuration, resolveTimeCurrency, workTimeForAmount, workingMinutesForAmount, type ResolvedTimeCurrency } from '@/utils/time-currency';

/**
 * Time-based currency service.
 * Resolves the effective hourly rate (income from detected salary, recent
 * income history, or the manual setting) and builds the monthly "hours of work
 * per category" report plus biggest purchases in work time. Read-only.
 */

export interface TimeCurrencyCategoryItem {
  categoryId: string | null;
  name: string;
  color: string;
  spending: number;
  workMinutes: number;
  compact: string;
  long: string;
  sharePercent: number;
}

export interface TimeCurrencyPurchaseItem {
  id: string;
  title: string;
  merchant: string | null;
  categoryName: string | null;
  date: string;
  amount: number;
  workMinutes: number;
  compact: string;
  long: string;
}

export interface TimeCurrencyReport {
  config: ResolvedTimeCurrency;
  range: { start: string; end: string; label: string };
  totalSpending: number;
  totalWorkMinutes: number;
  totalWorkCompact: string;
  totalWorkLong: string;
  categories: TimeCurrencyCategoryItem[];
  topPurchases: TimeCurrencyPurchaseItem[];
}

/** Resolves income + work settings into an effective hourly rate. */
export async function resolveTimeCurrencyConfig(now = new Date()): Promise<ResolvedTimeCurrency> {
  const settings = useSettingsStore.getState().timeCurrency;
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;

  let resolvedIncome = Math.max(0, Math.round(settings.monthlyIncome || 0));
  let source: ResolvedTimeCurrency['incomeSource'] = resolvedIncome > 0 ? 'manual' : 'none';

  if (settings.autoIncome) {
    const paychecks = await getPaychecks(now).catch(() => []);
    if (paychecks.length > 0) {
      resolvedIncome = paychecks[0]!.typicalAmount;
      source = 'salary';
    } else {
      // Fall back to the average income over the last three completed cycles.
      const buckets = monthCycleBuckets(now, 4, monthStartDay);
      const from = buckets[0]!.start;
      const to = buckets[2]!.end;
      const sqlite = getSqlite();
      const row = await sqlite.getFirstAsync<{ total: number }>(
        `SELECT coalesce(sum(amount), 0) AS total
         FROM effective_ledger
         WHERE type = 'income' AND date >= ? AND date <= ?`,
        [toISODate(from), toISODate(to)],
      );
      const average = Math.max(0, Math.round(Number(row?.total ?? 0) / 3));
      if (average > 0) {
        resolvedIncome = average;
        source = 'history';
      } else if (resolvedIncome > 0) {
        source = 'manual';
      }
    }
  }

  return resolveTimeCurrency(settings, resolvedIncome, source);
}

function workTimeFields(amount: number, rate: number): { workMinutes: number; compact: string; long: string } {
  const minutes = workingMinutesForAmount(amount, rate);
  if (minutes === null) return { workMinutes: 0, compact: '0m', long: '0 minutes' };
  const duration = Math.round(minutes);
  const work = workTimeForAmount(amount, rate);
  return {
    workMinutes: duration,
    compact: work?.compact ?? formatWorkDuration(duration, 'compact'),
    long: work?.long ?? formatWorkDuration(duration, 'long'),
  };
}

export async function getTimeCurrencyReport(now = new Date()): Promise<TimeCurrencyReport> {
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const range = getPeriodRange('thisMonth', { monthStartDay, anchor: now });
  const [config, breakdown, categories] = await Promise.all([
    resolveTimeCurrencyConfig(now),
    getCategoryBreakdown({ range }, { kind: 'expense', grouping: 'root' }),
    listCategories(),
  ]);

  const rate = config.effectiveHourlyRate;
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const totalSpending = breakdown.total > 0 ? breakdown.total : breakdown.rows.reduce((sum, row) => sum + row.total, 0);

  const categoryItems: TimeCurrencyCategoryItem[] = breakdown.rows
    .filter((row) => row.total > 0)
    .map((row) => {
      const work = workTimeFields(row.total, rate);
      return {
        categoryId: row.categoryId,
        name: row.name,
        color: row.color,
        spending: Math.round(row.total),
        ...work,
        sharePercent: totalSpending > 0 ? (row.total / totalSpending) * 100 : 0,
      };
    });

  const sqlite = getSqlite();
  const purchaseRows = await sqlite.getAllAsync<{
    id: string;
    merchant: string | null;
    description: string | null;
    amount: number;
    date: string;
    category_id: string | null;
  }>(
    `SELECT id, merchant, description, amount, date, category_id
     FROM transactions
     WHERE type = 'expense' AND is_transfer = 0 AND date >= ? AND date <= ? AND amount < 0
     ORDER BY abs(amount) DESC, date DESC
     LIMIT 5`,
    [toISODate(range.start), toISODate(range.end)],
  );
  const topPurchases: TimeCurrencyPurchaseItem[] = purchaseRows.map((row) => {
    const amount = Math.abs(Number(row.amount));
    const work = workTimeFields(amount, rate);
    const category = row.category_id ? categoryById.get(row.category_id) : undefined;
    return {
      id: row.id,
      title: row.merchant || row.description || category?.name || 'Purchase',
      merchant: row.merchant,
      categoryName: category?.name ?? null,
      date: row.date,
      amount,
      ...work,
    };
  });

  const totalWorkMinutes = rate > 0 ? Math.round(workingMinutesForAmount(totalSpending, rate) ?? 0) : 0;

  return {
    config,
    range: {
      start: toISODate(range.start),
      end: toISODate(range.end),
      label: `${formatDayMonth(range.start)} – ${formatDayMonth(range.end)}`,
    },
    totalSpending,
    totalWorkMinutes,
    totalWorkCompact: formatWorkDuration(totalWorkMinutes, 'compact'),
    totalWorkLong: formatWorkDuration(totalWorkMinutes, 'long'),
    categories: categoryItems,
    topPurchases,
  };
}
