/**
 * Development-only performance instrumentation (Perf Overhaul Phase 1).
 *
 * Off in production builds (`__DEV__ === false` and no explicit global opt-in).
 * Records bounded in-memory stats for startup stages, SQLite calls, service
 * queries, React renders, writes, navigation and drawer interactions, plus
 * helpers for memory and frame sampling. Access from the console / headless
 * browser via `globalThis.__WALLNUT_PERF__.snapshot()`.
 *
 * Nothing here touches financial data, sends telemetry or persists anything.
 */

type PerfKind = 'query' | 'write' | 'compute' | 'navigation' | 'drawer' | 'startup' | 'action';

export interface PerfStat {
  name: string;
  count: number;
  totalMs: number;
  maxMs: number;
  lastMs: number;
  avgMs: number;
}

export interface PerfMark {
  name: string;
  atMs: number;
  detail?: string;
}

const hasProcess = typeof process !== 'undefined' && Boolean(process);
const devFlag =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production' && hasProcess);
const explicitFlag =
  Boolean((globalThis as { __WALLNUT_PERF_ENABLED__?: boolean } | undefined)?.__WALLNUT_PERF_ENABLED__) ||
  (typeof window !== 'undefined' &&
    (() => {
      try {
        const search = window.location?.search ?? '';
        if (/[?&]perf=1(?:&|$)/.test(search)) return true;
        return window.localStorage?.getItem('wallnut-perf') === '1';
      } catch {
        return false;
      }
    })());

const MAX_MARKS = 400;
const MAX_STAT_KEYS = 250;
const MAX_RENDER_KEYS = 200;

function clock(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

const startedAt = clock();

class PerfRegistry {
  readonly enabled = devFlag || explicitFlag;
  private marks: PerfMark[] = [];
  private stats = new Map<string, PerfStat>();
  private queryStats = new Map<string, PerfStat>();
  private sqlStats = new Map<string, PerfStat>();
  private renders = new Map<string, number>();
  private startupRecorded = false;
  private bootStage = 'import';

  now(): number {
    return clock();
  }

  sinceStart(): number {
    return clock() - startedAt;
  }

  private bump(map: Map<string, PerfStat>, name: string, ms: number): void {
    const existing = map.get(name);
    if (!existing) {
      if (map.size >= MAX_STAT_KEYS) return;
      map.set(name, { name, count: 1, totalMs: ms, maxMs: ms, lastMs: ms, avgMs: ms });
      return;
    }
    existing.count += 1;
    existing.totalMs += ms;
    existing.lastMs = ms;
    existing.maxMs = Math.max(existing.maxMs, ms);
    existing.avgMs = existing.totalMs / existing.count;
  }

  mark(name: string, detail?: string): void {
    if (!this.enabled) return;
    if (this.marks.length >= MAX_MARKS) this.marks.splice(0, this.marks.length - MAX_MARKS + 1);
    this.marks.push({ name, atMs: Math.round(this.sinceStart() * 10) / 10, detail });
    if (name.startsWith('boot:')) this.bootStage = name.slice(5);
  }

  record(name: string, ms: number, kind: PerfKind = 'action', detail?: string): void {
    if (!this.enabled) return;
    if (!Number.isFinite(ms) || ms < 0) return;
    const rounded = Math.round(ms * 100) / 100;
    if (kind === 'startup') {
      this.mark(name, detail);
      return;
    }
    if (kind === 'query') {
      this.bump(this.queryStats, name, rounded);
      return;
    }
    this.bump(this.stats, name, rounded);
  }

  /** Wraps a sync or async service operation and records its duration. */
  async measure<T>(name: string, fn: () => Promise<T> | T, kind: PerfKind = 'query'): Promise<T> {
    if (!this.enabled) return fn();
    const start = clock();
    try {
      return await fn();
    } finally {
      this.record(name, clock() - start, kind);
    }
  }

  /** Returns a stop function for manual timing. */
  timer(name: string, kind: PerfKind = 'action'): () => void {
    const start = clock();
    return () => this.record(name, clock() - start, kind);
  }

  render(name: string): void {
    if (!this.enabled) return;
    if (!this.renders.has(name) && this.renders.size >= MAX_RENDER_KEYS) return;
    this.renders.set(name, (this.renders.get(name) ?? 0) + 1);
  }

  sql(statement: string, ms: number): void {
    if (!this.enabled || !statement) return;
    const normalized = statement.replace(/\s+/g, ' ').trim().slice(0, 180);
    this.bump(this.sqlStats, normalized, Math.round(ms * 100) / 100);
  }

  query(name: string, ms: number): void {
    if (!this.enabled) return;
    this.bump(this.queryStats, name, Math.round(ms * 100) / 100);
  }

  memory(): { usedJSHeapSizeMb: number; totalJSHeapSizeMb: number; jsHeapSizeLimitMb: number } | null {
    const perf = typeof performance !== 'undefined' ? (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }) : null;
    if (!perf?.memory) return null;
    const mb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;
    return {
      usedJSHeapSizeMb: mb(perf.memory.usedJSHeapSize),
      totalJSHeapSizeMb: mb(perf.memory.totalJSHeapSize),
      jsHeapSizeLimitMb: mb(perf.memory.jsHeapSizeLimit),
    };
  }

  /** Samples requestAnimationFrame pacing for `durationMs` (dev profiling only). */
  sampleFrames(durationMs = 1500): Promise<{ frames: number; durationMs: number; fps: number; maxFrameMs: number; framesOver32ms: number } | null> {
    if (!this.enabled || typeof requestAnimationFrame !== 'function') return Promise.resolve(null);
    return new Promise((resolve) => {
      const start = clock();
      let last = start;
      let frames = 0;
      let maxFrameMs = 0;
      let framesOver32ms = 0;
      const tick = () => {
        const now = clock();
        const delta = now - last;
        last = now;
        frames += 1;
        maxFrameMs = Math.max(maxFrameMs, delta);
        if (delta > 32) framesOver32ms += 1;
        if (now - start >= durationMs) {
          const elapsed = now - start;
          const result = {
            frames,
            durationMs: Math.round(elapsed),
            fps: Math.round((frames / elapsed) * 1000 * 10) / 10,
            maxFrameMs: Math.round(maxFrameMs * 10) / 10,
            framesOver32ms,
          };
          this.record('frames.sample', elapsed, 'compute', JSON.stringify(result));
          resolve(result);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  snapshot(): {
    enabled: boolean;
    startedAtMs: number;
    uptimeMs: number;
    bootStage: string;
    startup: PerfMark[];
    stats: PerfStat[];
    queries: PerfStat[];
    sql: PerfStat[];
    renders: Record<string, number>;
    memory: ReturnType<PerfRegistry['memory']>;
    navigationTiming: { domContentLoadedMs: number | null; loadEventMs: number | null } | null;
  } {
    const sortStats = (map: Map<string, PerfStat>) =>
      Array.from(map.values())
        .map((stat) => ({ ...stat, totalMs: Math.round(stat.totalMs * 10) / 10, maxMs: Math.round(stat.maxMs * 10) / 10, lastMs: Math.round(stat.lastMs * 10) / 10, avgMs: Math.round(stat.avgMs * 100) / 100 }))
        .sort((a, b) => b.totalMs - a.totalMs);
    let navigationTiming: { domContentLoadedMs: number | null; loadEventMs: number | null } | null = null;
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      const entry = entries[0];
      if (entry) {
        navigationTiming = {
          domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd),
          loadEventMs: Math.round(entry.loadEventEnd),
        };
      }
    }
    return {
      enabled: this.enabled,
      startedAtMs: startedAt,
      uptimeMs: Math.round(this.sinceStart()),
      bootStage: this.bootStage,
      startup: [...this.marks],
      stats: sortStats(this.stats),
      queries: sortStats(this.queryStats),
      sql: sortStats(this.sqlStats),
      renders: Object.fromEntries(this.renders.entries()),
      memory: this.memory(),
      navigationTiming,
    };
  }

  reset(): void {
    this.marks = [];
    this.stats.clear();
    this.queryStats.clear();
    this.sqlStats.clear();
    this.renders.clear();
    this.startupRecorded = false;
  }

  consumeStartupRecorded(): boolean {
    if (this.startupRecorded) return true;
    this.startupRecorded = true;
    return false;
  }
}

export const perf = new PerfRegistry();

/** Runs a callback once on initial module load to mark cold-start timing. */
export function markModuleStart(): void {
  if (!perf.enabled) return;
  if (perf.consumeStartupRecorded()) return;
  perf.mark('boot:start');
}

/** Creates a Proxy around a SQLite handle that times every statement (dev only). */
export function measuredSqlite<T extends object>(handle: T): T {
  if (!perf.enabled) return handle;
  return new Proxy(handle, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function' || prop === 'constructor') return value;
      return (...args: unknown[]) => {
        const sql = typeof args[0] === 'string' ? args[0] : '';
        const start = clock();
        let result: unknown;
        try {
          result = (value as (...a: unknown[]) => unknown).apply(target, args);
        } catch (error) {
          perf.sql(sql, clock() - start);
          throw error;
        }
        if (result && typeof (result as Promise<unknown>).then === 'function') {
          return (result as Promise<unknown>).finally(() => perf.sql(sql, clock() - start));
        }
        perf.sql(sql, clock() - start);
        return result;
      };
    },
  });
}

/** Reads the name of the service function that called into a query hook (dev). */
export function callerName(fallback = 'query'): string {
  if (!perf.enabled) return fallback;
  const stack = new Error().stack;
  if (!stack) return fallback;
  const lines = stack.split('\n').slice(2);
  for (const line of lines) {
    if (/useQuery|perf|react-dom|react-native/.test(line)) continue;
    const match = /at\s+(?:async\s+)?(?:new\s+)?([A-Za-z0-9_$.<>]+)/.exec(line);
    if (match?.[1] && !/^(Object|Array|Promise|anonymous)/.test(match[1])) return match[1].split('.').slice(-2).join('.');
  }
  return fallback;
}

export function installPerfGlobal(): void {
  if (!perf.enabled || typeof globalThis === 'undefined') return;
  const target = globalThis as unknown as {
    __WALLNUT_PERF__?: {
      snapshot: () => ReturnType<PerfRegistry['snapshot']>;
      reset: () => void;
      mark: (name: string, detail?: string) => void;
      memory: () => ReturnType<PerfRegistry['memory']>;
      frames: (ms?: number) => ReturnType<PerfRegistry['sampleFrames']>;
      measure: <T>(name: string, fn: () => Promise<T> | T, kind?: PerfKind) => Promise<T>;
    };
  };
  target.__WALLNUT_PERF__ = {
    snapshot: () => perf.snapshot(),
    reset: () => perf.reset(),
    mark: (name, detail) => perf.mark(name, detail),
    memory: () => perf.memory(),
    frames: (ms) => perf.sampleFrames(ms),
    measure: (name, fn, kind) => perf.measure(name, fn, kind),
  };
}

markModuleStart();
installPerfGlobal();
