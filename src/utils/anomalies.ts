import { addDays, differenceInCalendarDays, fromISODate, toISODate } from '@/utils/date';
import { canonicalMerchant, merchantKey } from '@/utils/merchant';

/**
 * Anomaly & paycheck detection — pure, deterministic, on-ledger.
 *
 *  • findSpendAnomalies compares a completed period's category/merchant spend
 *    against the average of the previous three periods. It requires at least
 *    two non-zero baseline periods so one-off categories do not cry wolf.
 *  • detectPaychecks finds income streams that repeat roughly monthly with a
 *    stable amount (a salary/paycheck), returning the typical amount, the last
 *    payment and the next expected date.
 */

export interface SpendAnomalyInput {
  key: string;
  name: string;
  /** Spend in the latest period (positive minor units, net of refunds). */
  current: number;
  /** Previous periods, oldest → newest (each positive minor units). */
  baseline: number[];
}

export interface SpendAnomaly {
  key: string;
  name: string;
  current: number;
  average: number;
  delta: number;
  ratio: number;
  baseline: number[];
}

export interface SpendAnomalyOptions {
  /** Minimum current / average ratio (default 1.5 = 50% above average). */
  threshold?: number;
  /** How many baseline periods must be non-zero (default 2). */
  minNonZeroMonths?: number;
  /** Minimum absolute increase in minor units (default 0). */
  minDelta?: number;
}

export function findSpendAnomalies(items: SpendAnomalyInput[], options: SpendAnomalyOptions = {}): SpendAnomaly[] {
  const threshold = options.threshold ?? 1.5;
  const minNonZeroMonths = options.minNonZeroMonths ?? 2;
  const minDelta = options.minDelta ?? 0;
  const anomalies: SpendAnomaly[] = [];

  for (const item of items) {
    const baseline = item.baseline.map((value) => Math.max(0, Math.round(value)));
    if (baseline.length === 0) continue;
    const nonZero = baseline.filter((value) => value > 0).length;
    if (nonZero < minNonZeroMonths) continue;
    const current = Math.round(item.current);
    if (current <= 0) continue;
    const averageRaw = baseline.reduce((sum, value) => sum + value, 0) / baseline.length;
    if (averageRaw <= 0) continue;
    const ratio = current / averageRaw;
    const deltaRaw = current - averageRaw;
    if (ratio < threshold || deltaRaw <= minDelta) continue;
    anomalies.push({
      key: item.key,
      name: item.name,
      current,
      average: Math.round(averageRaw),
      delta: Math.round(deltaRaw),
      ratio,
      baseline,
    });
  }

  return anomalies.sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name));
}

export interface IncomeTransactionRow {
  id: string;
  merchant: string | null;
  /** Signed minor units; income rows are positive. */
  amount: number;
  date: string;
  type: string;
}

export interface PaycheckCandidate {
  key: string;
  merchant: string;
  typicalAmount: number;
  lastAmount: number;
  lastDate: string;
  count: number;
  /** Median days between deposits. */
  medianGapDays: number;
  /** Last payment date + median gap (a projection, not a guarantee). */
  nextExpectedDate: string;
}

export interface PaycheckOptions {
  now?: Date;
  minCount?: number;
  minGapDays?: number;
  maxGapDays?: number;
  /** Allowed deviation from the median amount (default 0.2 = 20%). */
  maxAmountVariation?: number;
  /** Latest payment must be within this many days of `now` (default 45). */
  maxAgeDays?: number;
  aliases?: { pattern: string; displayName: string }[];
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

export function detectPaychecks(rows: IncomeTransactionRow[], options: PaycheckOptions = {}): PaycheckCandidate[] {
  const now = options.now ?? new Date();
  const minCount = Math.max(2, options.minCount ?? 2);
  const minGapDays = options.minGapDays ?? 24;
  const maxGapDays = options.maxGapDays ?? 38;
  const maxAmountVariation = options.maxAmountVariation ?? 0.2;
  const maxAgeDays = options.maxAgeDays ?? 45;
  const aliases = options.aliases ?? [];

  const groups = new Map<string, IncomeTransactionRow[]>();
  for (const row of rows) {
    if (row.type !== 'income') continue;
    if (!Number.isFinite(row.amount) || row.amount <= 0) continue;
    const merchant = (row.merchant ?? '').trim();
    if (!merchant) continue;
    const key = merchantKey(merchant);
    if (!key) continue;
    const bucket = groups.get(key) ?? [];
    bucket.push(row);
    groups.set(key, bucket);
  }

  const candidates: PaycheckCandidate[] = [];
  for (const [key, entries] of groups) {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    if (sorted.length < minCount) continue;

    const amounts = sorted.map((entry) => Math.round(entry.amount));
    const typicalAmount = medianNumber(amounts);
    if (typicalAmount <= 0) continue;
    if (amounts.some((amount) => Math.abs(amount - typicalAmount) / typicalAmount > maxAmountVariation)) continue;

    const dates = sorted.map((entry) => fromISODate(entry.date));
    if (dates.some((date) => date === null)) continue;
    const parsedDates = dates as Date[];

    const gaps: number[] = [];
    let consistentGaps = true;
    for (let index = 1; index < parsedDates.length; index++) {
      const gap = differenceInCalendarDays(parsedDates[index]!, parsedDates[index - 1]!);
      gaps.push(gap);
      if (gap < minGapDays || gap > maxGapDays) {
        consistentGaps = false;
        break;
      }
    }
    if (!consistentGaps) continue;

    const last = sorted[sorted.length - 1]!;
    const lastDate = parsedDates[parsedDates.length - 1]!;
    const age = differenceInCalendarDays(now, lastDate);
    if (age < 0 || age > maxAgeDays) continue;

    const medianGapDays = Math.max(1, Math.round(medianNumber(gaps)));
    const displayName = aliases.length > 0 ? canonicalMerchant(last.merchant ?? '', aliases) : (last.merchant ?? '').trim();
    candidates.push({
      key,
      merchant: displayName,
      typicalAmount,
      lastAmount: Math.round(last.amount),
      lastDate: last.date,
      count: sorted.length,
      medianGapDays,
      nextExpectedDate: toISODate(addDays(lastDate, medianGapDays)),
    });
  }

  return candidates.sort((a, b) => b.typicalAmount - a.typicalAmount || a.merchant.localeCompare(b.merchant));
}
