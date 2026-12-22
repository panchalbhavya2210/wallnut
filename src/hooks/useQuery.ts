import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { selectScopeVersion, useDbStore, type DbDomain } from '@/stores/db.store';
import { callerName, perf } from '@/utils/perf';

export interface QueryResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  refresh: () => void;
}

export interface QueryOptions {
  /**
   * Domains this query reads. When provided, the query only re-runs when one
   * of these domains (or a dependency mapped to it) is invalidated. Omit for
   * the legacy full-invalidation fallback (any write anywhere).
   */
  scopes?: DbDomain[];
  /**
   * Optional stable key for the bounded shared query cache. Identical keys
   * (same result shape + params in `deps`) share cached data and deduplicate
   * concurrent in-flight requests across components.
   */
  cacheKey?: string;
  /** When false the query does not run (e.g. deferred/offscreen work). */
  enabled?: boolean;
  /** Label used by the dev-only performance instrumentation. */
  name?: string;
}

interface CacheEntry {
  data: unknown;
  error: Error | null;
  version: number;
  lastUsed: number;
  generation: number;
}

const MAX_CACHE_ENTRIES = 120;
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<{ data: unknown; error: Error | null }>>();
let cacheGeneration = 0;

/** Clears the shared query cache and discards every in-flight result. */
export function clearQueryCache(): void {
  cache.clear();
  inflight.clear();
  cacheGeneration += 1;
}

/** Alias used after restore/wipe/replace flows. */
export function resetDatabaseCaches(): void {
  clearQueryCache();
}

export function getQueryCacheStats(): { entries: number; inflight: number; generation: number } {
  return { entries: cache.size, inflight: inflight.size, generation: cacheGeneration };
}

function serializeDeps(deps: unknown[]): string {
  try {
    return JSON.stringify(deps, (_key, value) => (value instanceof Date ? value.toISOString() : value));
  } catch {
    return String(deps.length);
  }
}

function trimCache(): void {
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

function touchCache(key: string): CacheEntry | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  entry.lastUsed = Date.now();
  return entry;
}

function storeCache(key: string, data: unknown, error: Error | null, version: number, generation: number): void {
  cache.delete(key);
  cache.set(key, { data, error, version, lastUsed: Date.now(), generation });
  trimCache();
}

/**
 * Runs an async database query and re-runs it when:
 *  - the database domain(s) it reads are invalidated (scoped via `scopes`), or
 *    any write happens for legacy callers without scopes,
 *  - its deps change, or manual `refresh()` is called,
 *  - the screen regains focus after a dirty invalidation happened while it was
 *    inactive (inactive screens do no database work).
 *
 * Stale-while-revalidate: once a query has data, a re-run never flips
 * `loading` back on. Identical concurrent shared queries (same `cacheKey` and
 * deps) are deduplicated, stale async results are discarded, and the cache is
 * bounded + cleared on restore/reset. `null` is tracked as a real resolved
 * result via the separate `resolved` flag.
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = [], options: QueryOptions = {}): QueryResult<T> {
  const scopes = options.scopes;
  const scopeVersion = useDbStore((state) => selectScopeVersion(state, scopes));
  const depsKey = serializeDeps(deps);
  const scopeKey = scopes && scopes.length > 0 ? [...scopes].sort().join(',') : '*';
  const cacheKey = options.cacheKey ? `${options.cacheKey}::${scopeKey}::${depsKey}` : null;
  const enabled = options.enabled !== false;

  const [state, setState] = useState<{ data: T | null; error: Error | null; resolved: boolean }>(() => {
    if (cacheKey) {
      const entry = cache.get(cacheKey);
      if (entry && entry.error === null && entry.version === scopeVersion && entry.generation === cacheGeneration) {
        return { data: entry.data as T, error: null, resolved: true };
      }
    }
    return { data: null, error: null, resolved: false };
  });
  const [manual, setManual] = useState(0);
  const requestRef = useRef(0);
  const lastManualRef = useRef(manual);
  const focusedRef = useRef(true);
  const focusCountRef = useRef(0);
  const [focusTick, setFocusTick] = useState(0);

  const fnRef = useRef(fn);
  const queryLabel = options.name ?? (perf.enabled ? callerName(fn.name || 'useQuery') : 'query');
  // Keep the latest callback without touching a ref during render.
  useEffect(() => {
    fnRef.current = fn;
  });

  // Track navigation focus so kept-alive (blurred) screens do not run SQL on
  // invalidation; they refresh when focused again if dirty.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      focusCountRef.current += 1;
      if (focusCountRef.current > 1) setFocusTick((value) => value + 1);
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!enabled) return;
    if (!focusedRef.current) return;
    const manualRequested = manual !== lastManualRef.current;
    lastManualRef.current = manual;

    const entry = cacheKey ? touchCache(cacheKey) : undefined;
    const cacheValid = Boolean(
      entry && entry.error === null && entry.version === scopeVersion && entry.generation === cacheGeneration,
    );
    if (cacheKey && cacheValid && entry) {
      if (!manualRequested) {
        // Cache hit: make sure this hook shows the cached value if it was on a
        // different key/version, without starting any database work.
        setState((previous) => {
          if (previous.resolved && previous.data === (entry.data as T) && previous.error === entry.error) return previous;
          return { data: entry.data as T, error: entry.error, resolved: true };
        });
        return;
      }
    }

    const request = ++requestRef.current;
    const versionAtStart = scopeVersion;
    const generationAtStart = cacheGeneration;
    const started = perf.now();

    const finish = (data: T | null, error: Error | null, updateState: boolean) => {
      if (requestRef.current !== request) return;
      if (cacheKey) {
        const currentVersion = selectScopeVersion(useDbStore.getState(), scopes);
        if (generationAtStart === cacheGeneration && currentVersion === versionAtStart) {
          if (error) cache.delete(cacheKey);
          else storeCache(cacheKey, data, null, versionAtStart, generationAtStart);
        }
      }
      if (updateState) {
        setState((previous) => ({ data: error ? previous.data : data, error, resolved: true }));
      }
    };

    if (cacheKey) {
      const flightKey = `${cacheKey}@${versionAtStart}@${generationAtStart}`;
      let flight = inflight.get(flightKey);
      if (!flight) {
        flight = fnRef
          .current()
          .then((data) => {
            perf.query(queryLabel, perf.now() - started);
            return { data, error: null as Error | null };
          })
          .catch((error: unknown) => {
            perf.query(queryLabel, perf.now() - started);
            const normalised = error instanceof Error ? error : new Error(String(error));
            console.warn('[query] failed:', normalised.message);
            return { data: null, error: normalised };
          })
          .finally(() => {
            inflight.delete(flightKey);
          });
        inflight.set(flightKey, flight);
      }
      void flight.then(({ data, error }) => {
        finish(data as T | null, error, true);
      });
      return;
    }

    // Legacy / private (uncached) query path.
    fnRef
      .current()
      .then((data) => {
        perf.query(queryLabel, perf.now() - started);
        finish(data, null, true);
      })
      .catch((error: unknown) => {
        perf.query(queryLabel, perf.now() - started);
        if (requestRef.current !== request) return;
        const normalised = error instanceof Error ? error : new Error(String(error));
        // Surfaced for debugging; the UI shows friendly messages.
        console.warn('[query] failed:', normalised.message);
        setState((previous) => ({ data: previous.data, error: normalised, resolved: true }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeVersion, manual, focusTick, depsKey, enabled, cacheKey]);

  const refresh = useCallback(() => setManual((value) => value + 1), []);
  // Loading is derived: only the first, not-yet-resolved pass shows it. A
  // re-run keeps the previous data on screen (and `null` is a real result).
  return {
    data: state.data,
    loading: !state.resolved && state.error === null,
    error: state.error,
    refresh,
  };
}

/** Debounces a rapidly-changing value (search inputs). */
export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Live clock for greeting/date headers; pauses while the app is backgrounded. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (typeof AppState !== 'undefined' && AppState.currentState && AppState.currentState !== 'active') return undefined;
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        setNow(new Date());
      } else if (next === 'background' || next === 'inactive') {
        // Avoid waking timers while the app is hidden; the foreground restore
        // refreshes the clock immediately.
        clearInterval(timer);
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [intervalMs]);
  return now;
}
