/**
 * Pure keyset-pagination helpers (Perf Overhaul Phase 2).
 *
 * Records pages use a deterministic `(date, created_at, id)` ordering. These
 * helpers mirror the SQL predicate (`buildWhere` in transactions.service) and
 * the incremental merge rules so the edge cases can be unit-tested without a
 * native SQLite runtime: duplicate timestamps, same-tick inserts, boundary
 * deletes and duplicate rows across pages.
 */

export interface PageKey {
  date: string;
  createdAt: number;
  id: string;
}

export type PageSort = 'date_desc' | 'date_asc';

function compareKeys(a: PageKey, b: PageKey): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** True when `row` sorts before `cursor` (the next page predicate). */
export function isBeforeCursor(row: PageKey, cursor: PageKey, sort: PageSort = 'date_desc'): boolean {
  const cmp = compareKeys(row, cursor);
  return sort === 'date_desc' ? cmp < 0 : cmp > 0;
}

/** Orders rows deterministically with the same comparison as SQL. */
export function sortByPageKey<T extends PageKey>(rows: T[], sort: PageSort = 'date_desc'): T[] {
  const sorted = [...rows].sort(compareKeys);
  return sort === 'date_desc' ? sorted.reverse() : sorted;
}

/** Returns the next page from a sorted list, matching `listTransactionsPage`. */
export function nextPage<T extends PageKey>(
  sortedRows: T[],
  cursor: PageKey | null,
  limit: number,
  sort: PageSort = 'date_desc',
): { rows: T[]; nextCursor: PageKey | null; hasMore: boolean } {
  const pageSize = Math.max(1, Math.floor(limit));
  const start = cursor ? sortedRows.findIndex((row) => isBeforeCursor(row, cursor, sort)) : 0;
  const slice = start < 0 ? [] : sortedRows.slice(start, start + pageSize + 1);
  const hasMore = slice.length > pageSize;
  const rows = hasMore ? slice.slice(0, pageSize) : slice;
  const last = rows[rows.length - 1];
  return {
    rows,
    nextCursor: hasMore && last ? { date: last.date, createdAt: last.createdAt, id: last.id } : null,
    hasMore,
  };
}

/** Appends a newly loaded page, preserving order and skipping duplicate ids. */
export function mergeUniquePage<T extends { id: string }>(existing: T[], page: T[]): { rows: T[]; appended: number } {
  if (page.length === 0) return { rows: existing, appended: 0 };
  const seen = new Set(existing.map((row) => row.id));
  const fresh = page.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  if (fresh.length === 0) return { rows: existing, appended: 0 };
  return { rows: existing.concat(fresh), appended: fresh.length };
}
