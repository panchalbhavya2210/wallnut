import { getSqlite } from '@/db/client';
import { getCategoryMonthlyTrends, getTopMerchants } from '@/services/analytics.service';
import { listMerchantAliases } from '@/services/merchant.service';
import { useSettingsStore } from '@/stores/settings.store';
import {
  detectPaychecks,
  findSpendAnomalies,
  type PaycheckCandidate,
  type SpendAnomaly,
} from '@/utils/anomalies';
import { monthCycleBuckets, toISODate } from '@/utils/date';

/**
 * Anomaly & paycheck service.
 *
 * Compares the latest COMPLETED cycle (the previous cycle) against the average
 * of the three completed cycles before it — never the in-progress cycle, whose
 * partial totals would falsely look small. Paychecks are detected from income
 * history (roughly monthly gaps + stable amounts). Everything is deterministic
 * and runs on-device.
 */

/** Ignore tiny movements so the Inbox stays signal, not noise. */
const MIN_ANOMALY_DELTA = 500_00;
const ANOMALY_THRESHOLD = 1.5;

export interface SpendAnomalyFinding extends SpendAnomaly {
  kind: 'category' | 'merchant';
  icon: string | null;
  color: string | null;
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  href: string | null;
}

export interface SpendAnomalyReport {
  period: { key: string; label: string; start: string; end: string } | null;
  baselineLabels: string[];
  findings: SpendAnomalyFinding[];
}

export async function getSpendAnomalies(now = new Date()): Promise<SpendAnomalyReport> {
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const buckets = monthCycleBuckets(now, 5, monthStartDay);
  // [0,1,2] = three completed baseline cycles, [3] = latest completed cycle, [4] = current partial.
  const baseline = buckets.slice(0, 3);
  const latest = buckets[3];
  if (!latest) return { period: null, baselineLabels: [], findings: [] };

  const period = {
    key: latest.key,
    label: latest.fullLabel,
    start: toISODate(latest.start),
    end: toISODate(latest.end),
  };
  const baselineLabels = baseline.map((bucket) => bucket.fullLabel);
  const findings: SpendAnomalyFinding[] = [];

  const [trends, baselineMerchants, currentMerchants] = await Promise.all([
    getCategoryMonthlyTrends({ months: 5, monthStartDay, anchor: now, grouping: 'root' }),
    Promise.all(baseline.map((bucket) => getTopMerchants({ range: bucket }, 100).catch(() => []))),
    getTopMerchants({ range: latest }, 100).catch(() => []),
  ]);

  /* -------------------------------- Categories ------------------------------- */
  const categoryInputs = trends.rows.map((row) => ({
    key: row.categoryId ?? row.name,
    name: row.name,
    current: row.totals[3] ?? 0,
    baseline: [row.totals[0] ?? 0, row.totals[1] ?? 0, row.totals[2] ?? 0],
  }));
  const categoryFindings = findSpendAnomalies(categoryInputs, {
    threshold: ANOMALY_THRESHOLD,
    minDelta: MIN_ANOMALY_DELTA,
  });
  const categoryMeta = new Map(trends.rows.map((row) => [row.categoryId ?? row.name, row]));
  for (const finding of categoryFindings) {
    const meta = categoryMeta.get(finding.key);
    findings.push({
      ...finding,
      kind: 'category',
      icon: meta?.icon ?? null,
      color: meta?.color ?? null,
      periodKey: period.key,
      periodLabel: period.label,
      periodStart: period.start,
      periodEnd: period.end,
      href: meta?.categoryId ? `/category/${meta.categoryId}` : null,
    });
  }

  /* -------------------------------- Merchants -------------------------------- */
  const merchantNames = new Set<string>();
  for (const rows of baselineMerchants) for (const row of rows) merchantNames.add(row.name);
  for (const row of currentMerchants) merchantNames.add(row.name);

  const merchantTotalsByBucket = baselineMerchants.map((rows) => new Map(rows.map((row) => [row.name, row.total])));
  const currentMerchantTotals = new Map(currentMerchants.map((row) => [row.name, row.total]));

  const merchantInputs = Array.from(merchantNames).map((name) => ({
    key: name,
    name,
    current: currentMerchantTotals.get(name) ?? 0,
    baseline: merchantTotalsByBucket.map((map) => map.get(name) ?? 0),
  }));
  const merchantFindings = findSpendAnomalies(merchantInputs, {
    threshold: ANOMALY_THRESHOLD,
    minDelta: MIN_ANOMALY_DELTA,
  });
  for (const finding of merchantFindings) {
    findings.push({
      ...finding,
      kind: 'merchant',
      icon: 'storefront-outline',
      color: null,
      periodKey: period.key,
      periodLabel: period.label,
      periodStart: period.start,
      periodEnd: period.end,
      href: `/merchant/${encodeURIComponent(finding.name)}`,
    });
  }

  findings.sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name));
  return { period, baselineLabels, findings };
}

export async function getPaychecks(now = new Date()): Promise<PaycheckCandidate[]> {
  const sqlite = getSqlite();
  const rows = await sqlite.getAllAsync<{
    id: string;
    merchant: string | null;
    amount: number;
    date: string;
    type: string;
  }>(
    `SELECT id, merchant, amount, date, type
     FROM transactions
     WHERE type = 'income' AND amount > 0
     ORDER BY date DESC, created_at DESC
     LIMIT 500`,
  );
  const aliases = await listMerchantAliases();
  return detectPaychecks(
    rows.map((row) => ({
      id: row.id,
      merchant: row.merchant,
      amount: Number(row.amount),
      date: row.date,
      type: row.type,
    })),
    {
      now,
      aliases: aliases.map((alias) => ({ pattern: alias.pattern, displayName: alias.displayName })),
    },
  );
}
