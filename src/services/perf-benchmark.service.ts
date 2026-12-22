import { getSqlite } from '@/db/client';
import { notifyDbChanged } from '@/stores/db.store';
import { perf } from '@/utils/perf';
import { getPeriodRange, toISODate } from '@/utils/date';

/**
 * Development-only synthetic benchmark harness (Perf Overhaul Phase 1).
 *
 * Creates a clearly-labelled synthetic account (`acc_bench`) with synthetic
 * transactions only when explicitly invoked from the dev harness / headless
 * benchmark script. Never touches real accounts or transactions. Loaded
 * lazily from the root layout only in development/web preview builds.
 */

export const BENCHMARK_ACCOUNT_ID = 'acc_bench_synthetic';
export const BENCHMARK_ACCOUNT_NAME = 'Benchmark (synthetic)';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MERCHANTS = [
  'SYNTH GROCERY MART',
  'SYNTH CAFE HOUSE',
  'SYNTH METRO TRANSIT',
  'SYNTH CLOUD SERVICES',
  'SYNTH BOOK STORE',
  'SYNTH UTILITY BOARD',
  'SYNTH CINEMA',
  'SYNTH PHARMACY',
  'SYNTH RIDES',
  'SYNTH RESTAURANT',
  'SYNTH ELECTRONICS',
  'SYNTH STREAMING',
];

function isoDateDaysAgo(daysAgo: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function ensureBenchmarkAccount(): Promise<void> {
  const sqlite = getSqlite();
  const now = Date.now();
  await sqlite.runAsync(
    `INSERT OR REPLACE INTO accounts (
       id, name, type, currency, initial_balance, current_balance, color, icon,
       institution, include_in_net_worth, include_in_total_balance, include_in_cash_flow,
       visible_on_dashboard, sort_order, is_archived, created_at, updated_at
     ) VALUES (?, ?, 'bank', 'INR', 0, 0, '#7C8AA5', 'flask-outline', 'Synthetic benchmark', 0, 0, 0, 0, 999, 1, ?, ?)`,
    [BENCHMARK_ACCOUNT_ID, BENCHMARK_ACCOUNT_NAME, now, now],
  );
}

export async function clearSyntheticBenchmark(): Promise<void> {
  const sqlite = getSqlite();
  await sqlite.execAsync(
    `DELETE FROM transaction_splits WHERE transaction_id IN (SELECT id FROM transactions WHERE account_id = '${BENCHMARK_ACCOUNT_ID}' OR transfer_account_id = '${BENCHMARK_ACCOUNT_ID}');`,
  );
  await sqlite.runAsync(
    `DELETE FROM transactions WHERE account_id = ? OR transfer_account_id = ?`,
    [BENCHMARK_ACCOUNT_ID, BENCHMARK_ACCOUNT_ID],
  );
  await sqlite.runAsync(`DELETE FROM accounts WHERE id = ?`, [BENCHMARK_ACCOUNT_ID]);
}

export interface SeedBenchmarkResult {
  count: number;
  inserted: number;
  durationMs: number;
}

/** Replaces the synthetic benchmark account with `count` deterministic rows. */
export async function seedSyntheticBenchmark(count: number): Promise<SeedBenchmarkResult> {
  if (!Number.isFinite(count) || count < 0 || count > 200_000) {
    throw new Error('Benchmark count must be between 0 and 200,000.');
  }
  const sqlite = getSqlite();
  const stopSeed = perf.timer(`bench.seed.${count}`, 'action');
  await clearSyntheticBenchmark();
  await ensureBenchmarkAccount();

  const categoryRows = await sqlite.getAllAsync<{ id: string; type: string }>('SELECT id, type FROM categories ORDER BY sort_order LIMIT 40');
  const expenseCategories = categoryRows.filter((row) => row.type === 'expense').map((row) => row.id);
  const incomeCategories = categoryRows.filter((row) => row.type === 'income').map((row) => row.id);
  const rnd = mulberry32(0x5eed1234 + count);
  const now = Date.now();
  const total = Math.max(0, Math.floor(count));
  const batchSize = 250;
  let inserted = 0;

  await sqlite.execAsync('BEGIN IMMEDIATE;');
  try {
    for (let start = 0; start < total; start += batchSize) {
      const end = Math.min(total, start + batchSize);
      const values: string[] = [];
      for (let index = start; index < end; index += 1) {
        const roll = rnd();
        const isIncome = roll < 0.06;
        const isRefund = roll >= 0.06 && roll < 0.08;
        const type = isIncome ? 'income' : isRefund ? 'refund' : 'expense';
        const magnitude = Math.max(100, Math.round((50 + rnd() * 49_950) / 10) * 10);
        const amount = isIncome ? magnitude : isRefund ? magnitude : -magnitude;
        const categoryPool = isIncome ? incomeCategories : expenseCategories;
        const categoryId = categoryPool.length > 0 ? categoryPool[Math.floor(rnd() * categoryPool.length)]! : null;
        const merchant = MERCHANTS[Math.floor(rnd() * MERCHANTS.length)]! + ' ' + String(index % 997).padStart(3, '0');
        const description = `Synthetic benchmark row ${index}`;
        const date = isoDateDaysAgo(Math.floor(rnd() * 730));
        const createdAt = now - (total - index);
        const reviewed = index % 17 === 0 ? 0 : 1;
        const fingerprint = `bench_fp_${index}`;
        values.push(
          `(${sqlString(`bnch_${index}`)}, ${sqlString(BENCHMARK_ACCOUNT_ID)}, ${categoryId ? sqlString(categoryId) : 'NULL'}, ${amount}, ${sqlString(type)}, ${sqlString(merchant)}, ${sqlString(description)}, ${sqlString(date)}, NULL, NULL, 0, NULL, 0, NULL, NULL, ${sqlString(fingerprint)}, ${reviewed}, 'manual', NULL, ${createdAt}, ${createdAt})`,
        );
      }
      if (values.length > 0) {
        await sqlite.runAsync(
          `INSERT INTO transactions (
             id, account_id, category_id, amount, type, merchant, description, date, notes, reference,
             is_transfer, transfer_account_id, is_recurring, recurring_id, installment_id, fingerprint,
             is_reviewed, capture_source, import_batch_id, created_at, updated_at
           ) VALUES ${values.join(',')}`,
        );
        inserted += values.length;
      }
    }
    await sqlite.execAsync('COMMIT;');
  } catch (error) {
    await sqlite.execAsync('ROLLBACK;').catch(() => undefined);
    throw error;
  }
  stopSeed();
  notifyDbChanged();
  return { count: total, inserted, durationMs: Math.round(perf.snapshot().stats.find((s) => s.name === `bench.seed.${count}`)?.lastMs ?? 0) };
}

export interface BenchmarkStat {
  name: string;
  ms: number;
  rows?: number;
}

async function timeOperation(name: string, iterations: number, fn: () => Promise<number | void>): Promise<BenchmarkStat> {
  let rows: number | undefined;
  // One warm-up pass so SQLite page cache / prepared statement shape does not
  // make the first measured pass look artificially slower.
  await fn();
  const samples: number[] = [];
  let lastRows: number | undefined;
  for (let index = 0; index < iterations; index += 1) {
    const start = perf.now();
    await fn();
    const elapsed = perf.now() - start;
    samples.push(elapsed);
    perf.query(`bench.${name}`, elapsed);
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)] ?? 0;
  rows = typeof lastRows === 'number' ? lastRows : undefined;
  return { name, ms: Math.round(median * 100) / 100, rows };
}

type PerfSnapshot = ReturnType<typeof perf.snapshot>;

export interface BenchmarkReport {
  count: number;
  iterations: number;
  generatedAt: string;
  stats: BenchmarkStat[];
  queryPlans: { name: string; detail: string }[];
  queryStats: PerfSnapshot['queries'];
  sqlStats: PerfSnapshot['sql'];
  memory: PerfSnapshot['memory'];
}

/** Measures the hot read paths against the synthetic benchmark account. */
export async function runSyntheticBenchmark(iterations = 7): Promise<BenchmarkReport> {
  perf.reset();
  const sqlite = getSqlite();
  const countRow = await sqlite.getFirstAsync<{ count: number }>(
    `SELECT count(*) AS count FROM transactions WHERE account_id = ?`,
    [BENCHMARK_ACCOUNT_ID],
  );
  const count = Number(countRow?.count ?? 0);
  const range = getPeriodRange('1y');
  const from = toISODate(range.start);
  const to = toISODate(range.end);
  const { listTransactions, listTransactionsPage, summarizeTransactions, getDailyTransactionTotals } = await import('@/services/transactions.service');
  const { getPeriodSummary, getTrend, getCategoryBreakdown, getNetWorthSummary, getTopMerchants } = await import('@/services/analytics.service');
  const { getSafeToSpend } = await import('@/services/safe-to-spend.service');
  const { getInbox, getUrgentInboxItem } = await import('@/services/inbox.service');
  const { getReviewQueue } = await import('@/services/review.service');

  const deepOffsetRow = await listTransactions({
    accountIds: [BENCHMARK_ACCOUNT_ID],
    from,
    to,
    limit: 1,
    offset: Math.min(3000, Math.floor(count * 0.2)),
    sort: 'date_desc',
    includeTransfers: true,
  });
  const deepCursor = deepOffsetRow[0] ? { date: deepOffsetRow[0].date, createdAt: deepOffsetRow[0].createdAt, id: deepOffsetRow[0].id } : null;

  const stats: BenchmarkStat[] = [];
  stats.push(
    await timeOperation('tx.firstPage', iterations, async () => {
      const rows = await listTransactions({ accountIds: [BENCHMARK_ACCOUNT_ID], from, to, limit: 60, offset: 0, sort: 'date_desc', includeTransfers: true });
      return rows.length;
    }),
  );
  stats.push(
    await timeOperation('tx.deepOffsetPage', iterations, async () => {
      const rows = await listTransactions({ accountIds: [BENCHMARK_ACCOUNT_ID], from, to, limit: 60, offset: Math.min(5000, Math.floor(count * 0.25)), sort: 'date_desc', includeTransfers: true });
      return rows.length;
    }),
  );
  stats.push(
    await timeOperation('tx.deepCursorPage', iterations, async () => {
      const page = await listTransactionsPage(
        { accountIds: [BENCHMARK_ACCOUNT_ID], from, to, sort: 'date_desc', includeTransfers: true, cursor: deepCursor },
        { limit: 60 },
      );
      return page.rows.length;
    }),
  );
  stats.push(
    await timeOperation('tx.search', iterations, async () => {
      const rows = await listTransactions({ accountIds: [BENCHMARK_ACCOUNT_ID], from, to, limit: 60, offset: 0, sort: 'date_desc', search: 'SYNTH', includeTransfers: true });
      return rows.length;
    }),
  );
  stats.push(
    await timeOperation('tx.summarize', iterations, async () => {
      const result = await summarizeTransactions({ accountIds: [BENCHMARK_ACCOUNT_ID], from, to, includeTransfers: true });
      return result.count;
    }),
  );
  stats.push(
    await timeOperation('tx.dailyTotals', iterations, async () => {
      const rows = await getDailyTransactionTotals({ accountIds: [BENCHMARK_ACCOUNT_ID], from, to, includeTransfers: true });
      return rows.length;
    }),
  );
  stats.push(
    await timeOperation('analytics.periodSummary', iterations, async () => {
      const result = await getPeriodSummary({ range, accountIds: [BENCHMARK_ACCOUNT_ID] });
      return result.totals.transactionCount;
    }),
  );
  stats.push(
    await timeOperation('analytics.trend', iterations, async () => {
      const result = await getTrend({ range, accountIds: [BENCHMARK_ACCOUNT_ID] });
      return result.points.length;
    }),
  );
  stats.push(
    await timeOperation('analytics.categoryBreakdown', iterations, async () => {
      const result = await getCategoryBreakdown({ range, accountIds: [BENCHMARK_ACCOUNT_ID] });
      return result.rows.length;
    }),
  );
  stats.push(
    await timeOperation('analytics.topMerchants', iterations, async () => {
      const rows = await getTopMerchants({ range, accountIds: [BENCHMARK_ACCOUNT_ID] }, 5);
      return rows.length;
    }),
  );
  stats.push(
    await timeOperation('analytics.netWorthSummary', iterations, async () => {
      const result = await getNetWorthSummary();
      return result.accounts.length;
    }),
  );
  stats.push(
    await timeOperation('safeToSpend', iterations, async () => {
      await getSafeToSpend(1);
      return 1;
    }),
  );
  stats.push(
    await timeOperation('inbox.full', iterations, async () => {
      const items = await getInbox();
      return items.length;
    }),
  );
  stats.push(
    await timeOperation('inbox.urgentOnly', iterations, async () => {
      const item = await getUrgentInboxItem();
      return item ? 1 : 0;
    }),
  );
  stats.push(
    await timeOperation('review.queue120', iterations, async () => {
      const rows = await getReviewQueue(120);
      return rows.length;
    }),
  );

  const planFor = async (name: string, sql: string, params: (string | number)[]) => {
    const rows = await sqlite.getAllAsync<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params);
    return { name, detail: rows.map((row) => row.detail).join(' | ') };
  };
  const queryPlans = await Promise.all([
    planFor(
      'tx.keysetPage',
      `SELECT t.id FROM transactions t INDEXED BY transactions_date_order_idx
       WHERE (t.account_id IN (?) OR t.transfer_account_id IN (?))
         AND t.date >= ? AND t.date <= ? AND t.date < ?
       ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`,
      [BENCHMARK_ACCOUNT_ID, BENCHMARK_ACCOUNT_ID, from, to, to],
    ),
    planFor(
      'analytics.categoryTotals',
      `SELECT COALESCE(p.id, c.id) AS id, sum(abs(el.amount)) AS total, count(DISTINCT el.transaction_id) AS count
       FROM effective_ledger el
       LEFT JOIN categories c ON c.id = el.category_id
       LEFT JOIN categories p ON p.id = c.parent_id
       WHERE el.date >= ? AND el.date <= ? AND el.account_id IN (?) AND el.type = ?
       GROUP BY COALESCE(p.id, c.id)`,
      [from, to, BENCHMARK_ACCOUNT_ID, 'expense'],
    ),
    planFor(
      'records.dailyTotals',
      `SELECT t.date, sum(CASE WHEN t.is_transfer = 1 AND ? = 0 THEN 0 ELSE t.amount END) AS total, count(*) AS count
       FROM transactions t
       WHERE t.date >= ? AND t.date <= ? AND (t.account_id IN (?) OR t.transfer_account_id IN (?))
       GROUP BY t.date`,
      [1, from, to, BENCHMARK_ACCOUNT_ID, BENCHMARK_ACCOUNT_ID],
    ),
    planFor(
      'review.duplicates',
      `SELECT fingerprint, id FROM transactions
       WHERE fingerprint IS NOT NULL
         AND fingerprint IN (SELECT fingerprint FROM transactions WHERE fingerprint IS NOT NULL GROUP BY fingerprint HAVING count(*) > 1)`,
      [],
    ),
  ]);

  return {
    count,
    iterations,
    generatedAt: new Date().toISOString(),
    stats,
    queryPlans,
    queryStats: perf.snapshot().queries,
    sqlStats: perf.snapshot().sql.slice(0, 12),
    memory: perf.memory(),
  };
}

/** Attaches the synthetic benchmark tools to the dev perf global. */
export function registerPerfBenchmarkTools(): void {
  if (!perf.enabled || typeof globalThis === 'undefined') return;
  const target = globalThis as unknown as {
    __WALLNUT_PERF__?: Record<string, unknown>;
  };
  target.__WALLNUT_PERF__ = {
    ...(target.__WALLNUT_PERF__ ?? {}),
    seedSynthetic: (count: number) => seedSyntheticBenchmark(count),
    clearSynthetic: () => clearSyntheticBenchmark(),
    runBenchmark: (iterations?: number) => runSyntheticBenchmark(iterations),
  };
}
