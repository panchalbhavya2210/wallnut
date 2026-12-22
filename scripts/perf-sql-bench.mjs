// Deterministic in-process SQLite query benchmark (Perf Overhaul Phase 2/6/7).
//
//   node scripts/perf-sql-bench.mjs [rows=50000] [iterations=15]
//
// Uses Node's built-in SQLite (experimental) with synthetic rows in memory so
// query-plan / keyset-pagination / analytics rewrites can be compared without
// web-preview or shared-machine contention noise. Prints median milliseconds.
import { DatabaseSync } from 'node:sqlite';

const rowsCount = Number(process.argv[2] ?? 50000);
const iterations = Number(process.argv[3] ?? 15);

const LEGACY_INDEXES = [
  'CREATE INDEX transactions_date_idx ON transactions(date)',
  'CREATE INDEX transactions_account_idx ON transactions(account_id)',
  'CREATE INDEX transactions_category_idx ON transactions(category_id)',
  'CREATE INDEX transactions_type_idx ON transactions(type)',
  'CREATE INDEX transactions_merchant_idx ON transactions(merchant)',
  'CREATE INDEX transactions_fingerprint_idx ON transactions(fingerprint)',
  'CREATE INDEX transactions_transfer_account_idx ON transactions(transfer_account_id)',
  'CREATE INDEX transactions_import_batch_idx ON transactions(import_batch_id)',
];

const OPTIMIZED_INDEXES = [
  'CREATE INDEX transactions_date_idx ON transactions(date)',
  'CREATE INDEX transactions_account_idx ON transactions(account_id)',
  'CREATE INDEX transactions_category_idx ON transactions(category_id)',
  'CREATE INDEX transactions_type_idx ON transactions(type)',
  'CREATE INDEX transactions_merchant_idx ON transactions(merchant)',
  'CREATE INDEX transactions_fingerprint_idx ON transactions(fingerprint)',
  'CREATE INDEX transactions_transfer_account_idx ON transactions(transfer_account_id)',
  'CREATE INDEX transactions_import_batch_idx ON transactions(import_batch_id)',
  'CREATE INDEX transactions_date_order_idx ON transactions(date, created_at, id)',
  'CREATE INDEX transactions_reviewed_date_idx ON transactions(is_reviewed, date)',
];

function buildDb(indexes) {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA journal_mode = MEMORY;
    CREATE TABLE transactions (
      id TEXT PRIMARY KEY, account_id TEXT NOT NULL, category_id TEXT, amount INTEGER NOT NULL,
      type TEXT NOT NULL, merchant TEXT, description TEXT, date TEXT NOT NULL, notes TEXT, reference TEXT,
      is_transfer INTEGER DEFAULT 0, transfer_account_id TEXT, is_recurring INTEGER DEFAULT 0,
      recurring_id TEXT, installment_id TEXT, fingerprint TEXT, is_reviewed INTEGER DEFAULT 1,
      capture_source TEXT DEFAULT 'manual', import_batch_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE transaction_splits (id TEXT PRIMARY KEY, transaction_id TEXT, category_id TEXT, amount INTEGER, note TEXT);
    CREATE TABLE transaction_splits_lookup (id TEXT PRIMARY KEY, transaction_id TEXT, category_id TEXT, amount INTEGER, note TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, icon TEXT, color TEXT, type TEXT);
    CREATE TABLE merchant_aliases (id TEXT PRIMARY KEY, pattern TEXT, display_name TEXT, created_at INTEGER);
  `);
  for (const sql of indexes) db.exec(sql);
  const insertCategory = db.prepare('INSERT INTO categories (id, name, parent_id, type) VALUES (?, ?, NULL, ?)');
  for (const [id, name] of [['c1', 'Food'], ['c2', 'Travel'], ['c3', 'Shopping']]) insertCategory.run(id, name, 'expense');
  const aliases = [
    ['amzn', 'Amazon'], ['amazon', 'Amazon'], ['amazon pay', 'Amazon Pay'], ['swiggy', 'Swiggy'],
    ['zomato', 'Zomato'], ['flipkart', 'Flipkart'], ['myntra', 'Myntra'], ['uber', 'Uber'],
    ['ola', 'Ola'], ['netflix', 'Netflix'], ['spotify', 'Spotify'], ['blinkit', 'Blinkit'],
  ];
  const insertAlias = db.prepare('INSERT INTO merchant_aliases (id, pattern, display_name, created_at) VALUES (?, ?, ?, ?)');
  for (const [pattern, display] of aliases) insertAlias.run('a_' + pattern, pattern, display, 1);

  const insertTx = db.prepare(`INSERT INTO transactions
    (id, account_id, category_id, amount, type, merchant, description, date, is_transfer, fingerprint, is_reviewed, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`);
  const merchants = ['AMZN Mktp IN', 'AMAZON.IN', 'Amazon Pay', 'SWIGGY BANDRA', 'ZOMATO ORDER', 'FLIPKART', 'MYNTRA', 'UBER INDIA', 'OLA CABS', 'NETFLIX', 'SPOTIFY', 'BLINKIT', 'LOCAL TEA STALL'];
  db.exec('BEGIN');
  const now = Date.now();
  const base = new Date(2026, 11, 22);
  for (let i = 0; i < rowsCount; i += 1) {
    const account = i % 2 === 0 ? 'acc_a' : 'acc_b';
    const category = ['c1', 'c2', 'c3'][i % 3];
    const type = i % 25 === 0 ? 'income' : 'expense';
    const amount = type === 'income' ? 4500000 : -(1000 + ((i * 397) % 5000) * 100);
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((i * 37) % 365));
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const merchant = merchants[i % merchants.length];
    const createdAt = now - (rowsCount - i);
    insertTx.run(`txn_${i}`, account, category, amount, type, merchant, 'synthetic', date, `fp_${i}`, i % 17 === 0 ? 0 : 1, createdAt, createdAt);
  }
  db.exec('COMMIT');
  return db;
}

const db = buildDb(OPTIMIZED_INDEXES);
// Legacy index set on a second in-memory database for fair A/B.
const legacyDb = buildDb(LEGACY_INDEXES);
const includeView = (target) =>
  target.exec(`
    CREATE VIEW effective_ledger AS
      SELECT t.id AS transaction_id, t.date AS date, t.account_id AS account_id, t.type AS type, s.category_id AS category_id, s.amount AS amount
      FROM transactions t JOIN transaction_splits s ON s.transaction_id = t.id
      UNION ALL
      SELECT t.id, t.date, t.account_id, t.type, t.category_id, t.amount FROM transactions t
      WHERE NOT EXISTS (SELECT 1 FROM transaction_splits s WHERE s.transaction_id = t.id);
  `);
includeView(db);
includeView(legacyDb);

function median(target, sql, params = []) {
  const stmt = target.prepare(sql);
  stmt.all(...params);
  const samples = [];
  for (let i = 0; i < iterations; i += 1) {
    const start = performance.now();
    stmt.all(...params);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return Math.round(samples[Math.floor(samples.length / 2)] * 100) / 100;
}

function plan(target, sql, params = []) {
  return target
    .prepare('EXPLAIN QUERY PLAN ' + sql)
    .all(...params)
    .map((row) => row.detail)
    .join(' | ');
}

const from = '2025-12-22';
const to = '2026-12-22';
const legacyPageNoAccount = `SELECT t.id FROM transactions t WHERE t.date >= '${from}' AND t.date <= '${to}' ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`;
const optimizedPageNoAccount = `SELECT t.id FROM transactions t INDEXED BY transactions_date_order_idx WHERE t.date >= '${from}' AND t.date <= '${to}' ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`;
const legacyPageAccount = `SELECT t.id FROM transactions t WHERE (t.account_id IN ('acc_a') OR t.transfer_account_id IN ('acc_a')) AND t.date >= '${from}' AND t.date <= '${to}' ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`;
const optimizedPageAccount = `SELECT t.id FROM transactions t INDEXED BY transactions_date_order_idx WHERE (t.account_id IN ('acc_a') OR t.transfer_account_id IN ('acc_a')) AND t.date >= '${from}' AND t.date <= '${to}' ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`;
const legacyDeepOffset = `SELECT t.id FROM transactions t WHERE (t.account_id IN ('acc_a') OR t.transfer_account_id IN ('acc_a')) AND t.date >= '${from}' AND t.date <= '${to}' ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 60 OFFSET 3000`;
const anchorRow = legacyDb
  .prepare(`SELECT date, created_at AS createdAt, id FROM transactions WHERE account_id = 'acc_a' AND date >= '${from}' AND date <= '${to}' ORDER BY date DESC, created_at DESC, id DESC LIMIT 1 OFFSET 3000`)
  .get();
const optimizedCursor = anchorRow
  ? `SELECT t.id FROM transactions t INDEXED BY transactions_date_order_idx WHERE (t.account_id IN ('acc_a') OR t.transfer_account_id IN ('acc_a')) AND t.date >= '${from}' AND t.date <= '${to}' AND (t.date < '${anchorRow.date}' OR (t.date = '${anchorRow.date}' AND (t.created_at < ${anchorRow.createdAt} OR (t.created_at = ${anchorRow.createdAt} AND t.id < '${anchorRow.id}')))) ORDER BY t.date DESC, t.created_at DESC, t.id DESC LIMIT 61`
  : legacyDeepOffset;

const legacyCategoryTotals = `SELECT el.category_id, sum(abs(el.amount)) AS total, count(DISTINCT el.transaction_id) AS count FROM effective_ledger el WHERE el.date >= '${from}' AND el.date <= '${to}' AND el.account_id IN ('acc_a') AND el.type = 'expense' GROUP BY el.category_id`;
const optimizedCategoryTotals = legacyCategoryTotals;

const MERCHANT_EXPR = `COALESCE((SELECT ma.display_name FROM merchant_aliases ma WHERE instr(lower(t.merchant), ma.pattern) > 0 ORDER BY length(ma.pattern) DESC LIMIT 1), t.merchant)`;
const legacyMerchants = `SELECT ${MERCHANT_EXPR} AS name, sum(CASE WHEN el.type = 'expense' THEN abs(el.amount) ELSE -abs(el.amount) END) AS total, count(DISTINCT CASE WHEN el.type = 'expense' THEN el.transaction_id END) AS count, max(CASE WHEN el.type = 'expense' THEN abs(el.amount) END) AS largest, max(el.date) AS lastUsed FROM effective_ledger el JOIN transactions t ON t.id = el.transaction_id WHERE el.date >= '${from}' AND el.date <= '${to}' AND el.account_id IN ('acc_a') AND el.type IN ('expense','refund') AND t.merchant IS NOT NULL AND trim(t.merchant) <> '' GROUP BY name`;
const optimizedMerchants = `SELECT t.merchant AS raw, sum(CASE WHEN el.type = 'expense' THEN abs(el.amount) ELSE -abs(el.amount) END) AS total, count(DISTINCT CASE WHEN el.type = 'expense' THEN el.transaction_id END) AS count, max(CASE WHEN el.type = 'expense' THEN abs(el.amount) END) AS largest, max(el.date) AS lastUsed FROM effective_ledger el JOIN transactions t ON t.id = el.transaction_id WHERE el.date >= '${from}' AND el.date <= '${to}' AND el.account_id IN ('acc_a') AND el.type IN ('expense','refund') AND t.merchant IS NOT NULL AND trim(t.merchant) <> '' GROUP BY t.merchant`;

const legacyMerchantResult = legacyDb.prepare(legacyMerchants).all();
const optimizedMerchantResult = db.prepare(optimizedMerchants).all();
const aliasRows = db.prepare('SELECT pattern, display_name AS displayName FROM merchant_aliases ORDER BY length(pattern) DESC').all();
const mergeMerchants = (rows) => {
  const map = new Map();
  for (const row of rows) {
    const lower = row.raw.toLowerCase();
    const match = aliasRows.find((alias) => lower.includes(alias.pattern));
    const name = match ? match.displayName : row.raw;
    const existing = map.get(name) ?? { total: 0, count: 0, largest: 0, lastUsed: '' };
    existing.total += Number(row.total);
    existing.count += Number(row.count);
    existing.largest = Math.max(existing.largest, Number(row.largest ?? 0));
    if (row.lastUsed > existing.lastUsed) existing.lastUsed = row.lastUsed;
    map.set(name, existing);
  }
  return map;
};
const mergeTime = () => {
  const start = performance.now();
  const merged = mergeMerchants(optimizedMerchantResult);
  return { ms: performance.now() - start, merged };
};
const mergedCheck = mergeTime();
const legacySorted = legacyMerchantResult.map((r) => [r.name, Number(r.total), Number(r.count)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
const newSorted = Array.from(mergedCheck.merged.entries()).map(([name, v]) => [name, v.total, v.count]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
console.log(`rows=${rowsCount} iterations=${iterations}`);
console.log(`merchant parity: ${JSON.stringify(legacySorted) === JSON.stringify(newSorted) ? 'MATCH' : 'MISMATCH'}`);

const results = [
  ['records.firstPageAllAccounts', legacyDb, legacyPageNoAccount, [legacyDb, legacyPageNoAccount], [db, optimizedPageNoAccount]],
  ['records.firstPageAccountFilter', legacyDb, legacyPageAccount, [legacyDb, legacyPageAccount], [db, optimizedPageAccount]],
  ['records.deepPageOffset3000', legacyDb, legacyDeepOffset, [legacyDb, legacyDeepOffset], [db, optimizedCursor]],
  ['analytics.categoryTotals', legacyDb, legacyCategoryTotals, [legacyDb, legacyCategoryTotals], [db, optimizedCategoryTotals]],
  ['analytics.merchantAggregatesSQL', legacyDb, legacyMerchants, [legacyDb, legacyMerchants], [db, optimizedMerchants]],
];
const rows = [];
for (const [name, legacyTarget, legacySql, legacyPair, optimizedPair] of results) {
  const before = median(legacyPair[0], legacyPair[1]);
  const after = median(optimizedPair[0], optimizedPair[1]);
  rows.push({ name, before, after, speedup: before > 0 ? Math.round((before / Math.max(after, 0.01)) * 10) / 10 : null });
  console.log(`${name.padEnd(34)} before=${String(before).padStart(8)}ms after=${String(after).padStart(8)}ms`);
  console.log(`  legacy plan: ${plan(legacyTarget, legacySql).slice(0, 170)}`);
  console.log(`  new plan:    ${plan(optimizedPair[0], optimizedPair[1]).slice(0, 170)}`);
}
console.log(`analytics.merchantAggregatesJS   ~${Math.round(mergedCheck.ms * 1000) / 1000}ms for ${optimizedMerchantResult.length} raw groups`);

// Alias-merge correctness check.
console.log('sqlite version', db.prepare('select sqlite_version() as v').get().v);
