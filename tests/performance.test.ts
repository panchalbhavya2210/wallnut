import { beforeEach, describe, expect, it } from 'vitest';
import migrationBundle from '@/db/migrations-bundle';

import {
  DB_DOMAINS,
  DB_DEPENDENCY_MAP,
  expandDbDomains,
  flushDbInvalidationQueueForTests,
  notifyDbChanged,
  resetDbInvalidationQueueForTests,
  selectScopeVersion,
  useDbStore,
  type DbDomain,
} from '@/stores/db.store';
import {
  isBeforeCursor,
  mergeUniquePage,
  nextPage,
  sortByPageKey,
  type PageKey,
} from '@/utils/pagination';
import { flattenRecordGroups, groupRecords } from '@/utils/records';
import { mergeMerchantAggregates } from '@/utils/merchant';

function resetDbStore(): void {
  const domainVersions = Object.fromEntries(DB_DOMAINS.map((domain) => [domain, 0])) as Record<DbDomain, number>;
  useDbStore.setState({ revision: 0, domainVersions });
  resetDbInvalidationQueueForTests();
}

describe('scoped database invalidation (Phase 4)', () => {
  beforeEach(() => resetDbStore());

  it('coalesces writes in one tick and only bumps affected domains + mapped dependents', async () => {
    notifyDbChanged(['transactions']);
    notifyDbChanged(['transactions', 'accounts']);
    await flushDbInvalidationQueueForTests();
    const state = useDbStore.getState();
    expect(state.revision).toBe(1);
    for (const domain of ['transactions', 'accounts', 'budgets', 'goals', 'shared', 'dashboard', 'widgets', 'notifications'] as DbDomain[]) {
      expect(state.domainVersions[domain], domain).toBe(1);
    }
    for (const untouched of ['categories', 'tags', 'settings', 'rules', 'templates', 'merchants', 'investments', 'recurring'] as DbDomain[]) {
      expect(state.domainVersions[untouched], untouched).toBe(0);
    }
    // Derived scope selectors read only their own domains.
    expect(selectScopeVersion(state, ['transactions', 'accounts'])).toBe(2);
    expect(selectScopeVersion(state, ['tags', 'rules'])).toBe(0);
  });

  it('keeps a tag write narrow (no budgets/dashboard cascade)', async () => {
    notifyDbChanged(['tags']);
    await flushDbInvalidationQueueForTests();
    const state = useDbStore.getState();
    expect(state.domainVersions.tags).toBe(1);
    expect(state.domainVersions.transactions).toBe(1);
    expect(state.domainVersions.budgets).toBe(0);
    expect(state.domainVersions.dashboard).toBe(0);
    expect(state.domainVersions.widgets).toBe(0);
  });

  it('keeps the full invalidation fallback for legacy callers', async () => {
    notifyDbChanged();
    await flushDbInvalidationQueueForTests();
    const state = useDbStore.getState();
    expect(state.revision).toBe(1);
    for (const domain of DB_DOMAINS) expect(state.domainVersions[domain], domain).toBe(1);
    expect(selectScopeVersion(state, ['any-missing' as DbDomain])).toBe(0);
    expect(selectScopeVersion(state, undefined)).toBe(1);
  });

  it('a full invalidation dominates coalesced domain writes in the same tick', async () => {
    notifyDbChanged(['tags']);
    notifyDbChanged();
    notifyDbChanged(['categories']);
    await flushDbInvalidationQueueForTests();
    const state = useDbStore.getState();
    expect(state.revision).toBe(1);
    for (const domain of DB_DOMAINS) expect(state.domainVersions[domain], domain).toBe(1);
  });

  it('publishes separate ticks as separate revisions and expands dependencies one level', async () => {
    notifyDbChanged(['rules']);
    await flushDbInvalidationQueueForTests();
    notifyDbChanged(['rules']);
    await flushDbInvalidationQueueForTests();
    const state = useDbStore.getState();
    expect(state.revision).toBe(2);
    expect(state.domainVersions.rules).toBe(2);
    expect(state.domainVersions.notifications).toBe(2);
    expect(state.domainVersions.transactions).toBe(0);
    expect(expandDbDomains(['tags'])).toEqual(expect.arrayContaining(['tags', 'transactions']));
    expect(DB_DEPENDENCY_MAP.transactions).toContain('accounts');
    expect(DB_DEPENDENCY_MAP.transactions).not.toContain('categories');
  });
});

describe('deterministic keyset pagination (Phase 2)', () => {
  const rows: (PageKey & { label: string })[] = [
    { id: 'txn_c', date: '2026-12-22', createdAt: 100, label: 'c' },
    { id: 'txn_b', date: '2026-12-22', createdAt: 100, label: 'b' },
    { id: 'txn_a', date: '2026-12-22', createdAt: 100, label: 'a' },
    { id: 'txn_d', date: '2026-12-21', createdAt: 200, label: 'd' },
    { id: 'txn_e', date: '2026-12-21', createdAt: 100, label: 'e' },
    { id: 'txn_f', date: '2026-12-20', createdAt: 300, label: 'f' },
    { id: 'txn_g', date: '2026-12-19', createdAt: 50, label: 'g' },
  ];

  it('orders by date, created_at and unique id with no duplicates or gaps across pages', () => {
    const sorted = sortByPageKey(rows, 'date_desc');
    expect(sorted.map((row) => row.id)).toEqual([
      'txn_c',
      'txn_b',
      'txn_a',
      'txn_d',
      'txn_e',
      'txn_f',
      'txn_g',
    ]);
    let cursor: PageKey | null = null;
    const collected: string[] = [];
    for (let guard = 0; guard < 10; guard += 1) {
      const page: ReturnType<typeof nextPage<(typeof rows)[number]>> = nextPage(sorted, cursor, 2, 'date_desc');
      collected.push(...page.rows.map((row: (typeof rows)[number]) => row.id));
      if (!page.hasMore) {
        expect(page.nextCursor).toBeNull();
        break;
      }
      expect(page.nextCursor).not.toBeNull();
      cursor = page.nextCursor;
    }
    expect(collected).toEqual(sorted.map((row) => row.id));
    expect(new Set(collected).size).toBe(rows.length);
  });

  it('handles same-tick inserts and boundary deletes without duplicating or skipping rows', () => {
    const sorted = sortByPageKey(rows, 'date_desc');
    const first = nextPage(sorted, null, 2, 'date_desc');
    expect(first.rows.map((row) => row.id)).toEqual(['txn_c', 'txn_b']);
    const cursor = first.nextCursor!;
    // Simulate mutations between page loads: delete a row already shown and an
    // older row, and insert a brand-new row newer than the cursor.
    const mutated = sorted.filter((row) => row.id !== 'txn_b' && row.id !== 'txn_g');
    const updated = sortByPageKey(
      [...mutated, { id: 'txn_new', date: '2026-12-23', createdAt: 1, label: 'new' }],
      'date_desc',
    );
    expect(isBeforeCursor(updated[0]!, cursor, 'date_desc')).toBe(false);
    const second = nextPage(updated, cursor, 2, 'date_desc');
    expect(second.rows.map((row) => row.id)).toEqual(['txn_a', 'txn_d']);
    const merged = mergeUniquePage(first.rows, [...first.rows, ...second.rows]);
    expect(merged.appended).toBe(2);
    expect(merged.rows.map((row) => row.id)).toEqual(['txn_c', 'txn_b', 'txn_a', 'txn_d']);
    // A duplicate boundary row is ignored defensively.
    const dup = mergeUniquePage(merged.rows, [second.rows[1]!, sorted[5]!]);
    expect(dup.appended).toBe(1);
    expect(dup.rows.at(-1)?.id).toBe('txn_f');
  });

  it('supports ascending keysets with the same deterministic ordering', () => {
    const sorted = sortByPageKey(rows, 'date_asc');
    const page = nextPage(sorted, null, 3, 'date_asc');
    const second = nextPage(sorted, page.nextCursor, 3, 'date_asc');
    expect([...page.rows, ...second.rows].map((row) => row.id)).toEqual(sorted.slice(0, 6).map((row) => row.id));
  });
});

describe('virtualized records flattening (Phase 3)', () => {
  it('produces stable header and row keys with groupEnd and preserves totals', () => {
    const rows = [
      { id: 't1', date: '2026-12-22', amount: -1000, isTransfer: false },
      { id: 't2', date: '2026-12-22', amount: -500, isTransfer: false },
      { id: 't3', date: '2026-12-21', amount: 2000, isTransfer: false },
      { id: 't4', date: '2026-12-21', amount: -700, isTransfer: true },
    ];
    const groups = groupRecords(rows, 'day', { now: new Date(2026, 11, 22) });
    expect(groups).toHaveLength(2);
    expect(groups[0]!.total).toBe(-1500);
    expect(groups[1]!.total).toBe(2000);
    const flat = flattenRecordGroups(groups, { grouping: 'day', includeHeaders: true });
    expect(flat.map((item) => item.key)).toEqual([
      `h:${groups[0]!.key}`,
      't1',
      't2',
      `h:${groups[1]!.key}`,
      't3',
      't4',
    ]);
    const rowItems = flat.filter((item) => item.kind === 'row');
    expect(rowItems.filter((item) => item.groupEnd).map((item) => item.key)).toEqual(['t2', 't4']);
    expect(rowItems.every((item) => item.showDate === false)).toBe(true);
    const header = flat[0]!;
    expect(header.kind).toBe('header');
    if (header.kind === 'header') expect(header.showTotal).toBe(false);
    const ungrouped = flattenRecordGroups(groups, { grouping: 'week', includeHeaders: false });
    expect(ungrouped.every((item) => item.kind === 'row')).toBe(true);
    expect(ungrouped.every((item) => item.kind === 'row' && item.showDate)).toBe(true);
  });
});

describe('financial correctness helpers (Phase 7)', () => {
  it('merchant aggregation merging matches alias rules and preserves totals', () => {
    const aliases = [
      { pattern: 'amazon', displayName: 'Amazon' },
      { pattern: 'amzn', displayName: 'Amazon' },
      { pattern: 'amazon pay', displayName: 'Amazon Pay' },
      { pattern: 'swiggy', displayName: 'Swiggy' },
    ];
    const raw = [
      { raw: 'AMZN Mktp IN', total: -149900, count: 2, largest: 99900, lastUsed: '2026-12-20' },
      { raw: 'AMAZON.IN', total: -50000, count: 1, largest: 50000, lastUsed: '2026-12-21' },
      { raw: 'Amazon Pay', total: -2500, count: 1, largest: 2500, lastUsed: '2026-12-10' },
      { raw: 'SWIGGY BANDRA', total: -124900, count: 1, largest: 124900, lastUsed: '2026-12-19' },
      { raw: 'Local Tea Stall', total: -3000, count: 3, largest: 1500, lastUsed: '2026-12-18' },
    ];
    const merged = mergeMerchantAggregates(raw, aliases);
    expect(merged.get('Amazon')).toEqual({
      total: -199900,
      count: 3,
      largest: 99900,
      lastUsed: '2026-12-21',
    });
    expect(merged.get('Amazon Pay')).toMatchObject({ total: -2500, count: 1 });
    expect(merged.get('Swiggy')).toMatchObject({ total: -124900, count: 1 });
    expect(merged.get('Local Tea Stall')).toMatchObject({ total: -3000, count: 3 });
    const total = Array.from(merged.values()).reduce((sum, entry) => sum + entry.total, 0);
    const rawTotal = raw.reduce((sum, entry) => sum + entry.total, 0);
    expect(total).toBe(rawTotal);
    const count = Array.from(merged.values()).reduce((sum, entry) => sum + entry.count, 0);
    expect(count).toBe(raw.reduce((sum, entry) => sum + entry.count, 0));
  });
});

describe('database migrations (Phase 6)', () => {
  it('adds composite performance indexes via a non-destructive index-only migration', () => {
    const bundle = migrationBundle as unknown as {
      journal: { entries: { idx: number; tag: string }[] };
      migrations: Record<string, string>;
    };
    for (const entry of bundle.journal.entries) {
      const key = `m${String(entry.idx).padStart(4, '0')}`;
      expect(bundle.migrations[key], `migration ${entry.tag}`).toBeTruthy();
    }
    const indexMigration = bundle.journal.entries.find((entry) => entry.idx === 13);
    expect(indexMigration, 'index migration 0013 exists').toBeTruthy();
    const sql = bundle.migrations.m0013!;
    const statements = sql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean);
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) {
      expect(statement).toMatch(/^CREATE INDEX /);
      expect(statement).not.toMatch(/\b(DROP|DELETE|UPDATE|ALTER|INSERT)\b/i);
    }
    for (const indexName of ['transactions_date_order_idx', 'transactions_reviewed_date_idx']) {
      expect(sql).toContain(indexName);
    }
  });
});
