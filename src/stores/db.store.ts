import { create } from 'zustand';

/**
 * Domain-scoped invalidation bus (Perf Overhaul Phase 4).
 *
 * `revision` still increments on every write so legacy, unscoped `useQuery`
 * callers keep their "any write anywhere re-runs" contract (full invalidation
 * fallback). New or hot callers pass `scopes: DbDomain[]` to `useQuery` and
 * subscribe only to those domain versions, so e.g. saving a tag never
 * re-queries the dashboard or analytics.
 *
 * `notifyDbChanged(domains?)` coalesces everything written within one tick
 * into a single multi-domain invalidation. Services call it after successful
 * commits. With no argument it broadcasts a full invalidation.
 */
export type DbDomain =
  | 'transactions'
  | 'accounts'
  | 'categories'
  | 'tags'
  | 'budgets'
  | 'debts'
  | 'recurring'
  | 'investments'
  | 'dashboard'
  | 'settings'
  | 'notifications'
  | 'goals'
  | 'shared'
  | 'rules'
  | 'templates'
  | 'imports'
  | 'widgets'
  | 'merchants'
  | 'sandbox'
  | 'prices';

export const DB_DOMAINS: DbDomain[] = [
  'transactions',
  'accounts',
  'categories',
  'tags',
  'budgets',
  'debts',
  'recurring',
  'investments',
  'dashboard',
  'settings',
  'notifications',
  'goals',
  'shared',
  'rules',
  'templates',
  'imports',
  'widgets',
  'merchants',
  'sandbox',
  'prices',
];

/**
 * Derived-data dependency map. Invalidation of a source domain also bumps the
 * listed derived domains so scoped queries stay correct without falling back
 * to global invalidation. Kept intentionally narrow — e.g. a settings change
 * never touches transactions.
 */
export const DB_DEPENDENCY_MAP: Record<DbDomain, DbDomain[]> = {
  transactions: ['accounts', 'budgets', 'goals', 'shared', 'dashboard', 'widgets', 'notifications'],
  accounts: ['transactions', 'dashboard', 'widgets', 'notifications'],
  categories: ['transactions', 'budgets', 'dashboard', 'widgets', 'notifications'],
  tags: ['transactions'],
  budgets: ['dashboard', 'widgets', 'notifications'],
  debts: ['dashboard', 'widgets', 'notifications', 'shared'],
  recurring: ['dashboard', 'widgets', 'notifications'],
  investments: ['dashboard', 'widgets'],
  dashboard: ['widgets'],
  settings: ['widgets'],
  notifications: [],
  goals: ['dashboard', 'widgets', 'notifications'],
  shared: ['debts', 'dashboard', 'widgets', 'notifications'],
  rules: ['notifications'],
  templates: [],
  imports: ['notifications'],
  widgets: [],
  merchants: ['dashboard', 'widgets'],
  sandbox: [],
  prices: [],
};

/**
 * Expands a set of changed domains through `DB_DEPENDENCY_MAP` (one level —
 * derived domains are not cascaded again, so e.g. a tag rename invalidates
 * transaction rows without also bumping budgets/dashboard via transactions).
 */
export function expandDbDomains(domains: DbDomain[]): DbDomain[] {
  const result = new Set<DbDomain>();
  for (const domain of domains) {
    if (!DB_DOMAINS.includes(domain)) continue;
    result.add(domain);
    for (const dependent of DB_DEPENDENCY_MAP[domain] ?? []) result.add(dependent);
  }
  return Array.from(result);
}

function initialVersions(): Record<DbDomain, number> {
  const versions = {} as Record<DbDomain, number>;
  for (const domain of DB_DOMAINS) versions[domain] = 0;
  return versions;
}

interface DbState {
  /** Global revision: bumped on every invalidation for unscoped callers. */
  revision: number;
  /** Per-domain versions for `useQuery(..., { scopes })` selectors. */
  domainVersions: Record<DbDomain, number>;
  bump: (domains?: DbDomain[]) => void;
}

export const useDbStore = create<DbState>((set) => ({
  revision: 0,
  domainVersions: initialVersions(),
  bump: (domains) =>
    set((state) => {
      if (!domains) {
        const next = { ...state.domainVersions };
        for (const domain of DB_DOMAINS) next[domain] = (next[domain] ?? 0) + 1;
        return { revision: state.revision + 1, domainVersions: next };
      }
      const expanded = expandDbDomains(domains);
      if (expanded.length === 0) return { revision: state.revision + 1 };
      const next = { ...state.domainVersions };
      for (const domain of expanded) next[domain] = (next[domain] ?? 0) + 1;
      return { revision: state.revision + 1, domainVersions: next };
    }),
}));

/** Sum of the current versions for a scope list (stable primitive selector). */
export function selectScopeVersion(state: DbState, scopes?: DbDomain[]): number {
  if (!scopes || scopes.length === 0) return state.revision;
  let total = 0;
  for (const domain of scopes) total += state.domainVersions[domain] ?? 0;
  return total;
}

let bumpScheduled = false;
/** Pending domain set; `null` means a full invalidation dominates this tick. */
let pendingDomains: Set<DbDomain> | null = new Set();
let pendingAny = false;

/**
 * Coalesces write notifications within one tick. A single user action (save a
 * transaction, settle a debt, import a batch) can fan out into several service
 * writes; without coalescing every subscriber would re-run its query once per
 * write. Pass `domains` to publish a scoped invalidation; pass nothing for the
 * full invalidation fallback (existing callers keep working unchanged).
 */
export function notifyDbChanged(domains?: DbDomain | DbDomain[]): void {
  const list = domains === undefined ? null : Array.isArray(domains) ? domains : [domains];
  if (!pendingAny) {
    pendingAny = true;
    pendingDomains = list ? new Set(list) : null;
  } else if (list === null) {
    pendingDomains = null;
  } else if (pendingDomains !== null) {
    for (const domain of list) pendingDomains.add(domain);
  }
  if (bumpScheduled) return;
  bumpScheduled = true;
  // `queueMicrotask` is not guaranteed on the oldest Hermes builds; a resolved
  // promise has the same "end of current tick" semantics everywhere.
  void Promise.resolve().then(() => {
    bumpScheduled = false;
    const collected = pendingDomains;
    pendingAny = false;
    pendingDomains = new Set();
    useDbStore.getState().bump(collected === null ? undefined : Array.from(collected));
  });
}

/** Test/reset helper: clears coalescing state (does not reset store versions). */
export function resetDbInvalidationQueueForTests(): void {
  bumpScheduled = false;
  pendingDomains = new Set();
  pendingAny = false;
}

/** Flush helper for tests that need deterministic microtask draining. */
export function flushDbInvalidationQueueForTests(): Promise<void> {
  return Promise.resolve().then(() => undefined);
}
