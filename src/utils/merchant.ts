import type { MerchantAlias } from '@/db/schema';

/**
 * Pure merchant normalisation. Raw bank strings ("AMZN Mktp IN", "AMAZON.IN")
 * map to canonical names ("Amazon") through the alias list. Kept free of the
 * database so the import pipeline and tests can use it directly.
 */

/** Longest matching pattern wins (e.g. "apollo pharmacy" beats "apollo"). */
export function canonicalMerchant(raw: string, aliases: Pick<MerchantAlias, 'pattern' | 'displayName'>[]): string {
  const lower = raw.toLowerCase();
  let best: Pick<MerchantAlias, 'pattern' | 'displayName'> | null = null;
  for (const alias of aliases) {
    if (lower.includes(alias.pattern) && (!best || alias.pattern.length > best.pattern.length)) {
      best = alias;
    }
  }
  return best?.displayName ?? raw;
}

/** Normalized key used to group raw merchant strings. */
export function merchantKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 ].*$/, '')
    .trim();
}

export interface RawMerchantAggregateRow {
  raw: string;
  total: number;
  count: number;
  largest: number;
  lastUsed: string;
}

export interface MerchantAggregate {
  total: number;
  count: number;
  largest: number;
  lastUsed: string;
}

/**
 * Pure equivalent of the SQL `MERCHANT_EXPR ... GROUP BY name` aggregation:
 * groups raw-merchant aggregates under their canonical alias name. Longest
 * pattern wins, case-insensitive substring match (same rule as
 * `canonicalMerchant`). Raw groups are disjoint by transaction because a
 * transaction has a single merchant string, so summing counts is exact.
 */
export function mergeMerchantAggregates(
  rows: RawMerchantAggregateRow[],
  aliases: { pattern: string; displayName: string }[],
): Map<string, MerchantAggregate> {
  const ordered = [...aliases].sort((a, b) => b.pattern.length - a.pattern.length);
  const canonical = (raw: string): string => {
    const lower = raw.toLowerCase();
    for (const alias of ordered) {
      if (alias.pattern && lower.includes(alias.pattern)) return alias.displayName;
    }
    return raw;
  };
  const result = new Map<string, MerchantAggregate>();
  for (const row of rows) {
    const name = canonical(row.raw);
    const total = Number(row.total);
    const count = Number(row.count);
    const largest = Number(row.largest ?? 0);
    const lastUsed = row.lastUsed;
    const existing = result.get(name);
    if (!existing) {
      result.set(name, { total, count, largest, lastUsed });
    } else {
      existing.total += total;
      existing.count += count;
      existing.largest = Math.max(existing.largest, largest);
      if (lastUsed > existing.lastUsed) existing.lastUsed = lastUsed;
    }
  }
  return result;
}
