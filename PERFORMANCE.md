# Wallnut — Performance Engineering Report

**Date:** 2026-12-22
**Branch:** `development` (uncommitted working tree at time of writing; base commit `1a53119`)
**Scope:** performance engineering overhaul in verifiable phases — instrumentation/baselines, Records cursor pagination + virtualization, domain-scoped invalidation + query cache, dashboard/SQLite/analytics/startup/drawer/memory optimisations, regression tests, and this report.

> **Constraints preserved:** no redesign or feature removal, no changes to financial maths, offline-first/privacy/lock behaviour intact, widgets preserved, no new npm dependencies, no destructive migrations, and no local APK/prebuild/Gradle builds (standing user rule). All measurements used synthetic data only; no real statement data was opened or copied.

---

## 1. Executive summary

| Area | What landed | Observed result |
| --- | --- | --- |
| Instrumentation | Dev-only perf registry (`__WALLNUT_PERF__`), SQLite timing proxy, startup marks, query/render/write timings, memory + frame helpers, route tracker; synthetic hidden benchmark account + headless driver | Baseline and after JSON captured; query plans captured; zero telemetry / zero network calls |
| Records pagination | Keyset pagination on deterministic `(date, created_at, id)` ordering, page append/dedupe, load-more guard, focus/dirty refresh | Web preview same-run at 100k rows: deep cursor page **7.19 ms** vs legacy offset page **468.78 ms** (~65×); deterministic SQLite 100k A/B: account-filtered page **26.57 → 0.08 ms**, deep offset→keyset **41.48 → 0.13 ms** |
| Records rendering | Flattened section headers + rows in one `FlatList`; memoised rows/headers; stable callbacks; loading footer | Removes `ScrollView` + nested per-group mapped lists; only visible rows render |
| Invalidation + cache | 14 domain versions, one-level dependency map, per-tick coalescing, full-invalidation fallback; `useQuery` scopes, 120-entry LRU cache, in-flight dedupe, stale discard, focus gating, reset on restore/wipe/sample | 93 service `notifyDbChanged` calls annotated; unrelated writes no longer re-run scoped queries; unit-tested coalescing/expansion/fallback |
| Home / widgets | Urgent-only inbox lookup; scoped/cached Home shell; 250 ms focus timer removed (day-rollover only); below-fold widgets deferred via `InteractionManager`; hidden widgets skipped; scoped/cached widget queries; one shared midnight timer; background-paused clock; widget auto-refresh ignores unrelated domains | Web preview same-run at 100k: urgent-only **96.56 ms** vs full inbox **578.60 ms** (~6×); Home urgent path is 2 queries instead of the full 8-branch inbox fan-out |
| SQLite / analytics | Index-only migration `0013` adds `transactions_date_order_idx(date, created_at, id)` and `transactions_reviewed_date_idx(is_reviewed, date)` (deliberately minimal); batched duplicate-twin lookup; raw merchant SQL group + pure JS alias merge; parallel category base aggregates and budget progress | Deterministic SQLite 50k: merchant aggregation SQL **357.59 → 284.92 ms** (JS merge ~0.45 ms); web preview `topMerchants` improved at every size (100k **2900 → 1830 ms**, 50k **1782 → 992 ms**, 10k **495 → 239 ms**). Review queue duplicate N+1 (up to one SELECT per duplicate row) collapsed to one batch query |
| Startup | Critical path split from deferred maintenance (notification sync, dashboard layout tidy-ups, widget placement); lock gating applied before first ready render; lazy-loaded perf tools, AI composer modules and backup/export module | Warm web-preview second launch: ready at **698 ms**, deferred maintenance **172 ms** now runs after the first ready frame (previously blocked ready). First demo-data launch ready at **6142 ms**, deferred **227 ms** |
| Drawer / memory | Revision + scope-aware drawer summary cache (stale refresh waits past slide, closed prefetch kept); bounded cache cleared on destructive data flows; background timers paused; notification sync in-flight dedupe | Warm boot V8 JS heap **24.1 MB** used / **29.9 MB** total; no persistent cache growth; cache capped at 120 entries |

**Honesty note on web timings:** the final web-preview benchmark ran on a shared Windows machine with several unrelated Node dev processes active. Unchanged queries were 1.5–2.4× slower in the after run, and the 50k/100k seed step was several times slower than baseline, so cross-run web numbers are **not** a clean A/B. Same-run comparisons (cursor vs offset, urgent-only vs full inbox) and the deterministic in-process SQLite A/B script are the reliable timing evidence. Cross-run web numbers are reported below with that caveat. **All Android device targets remain Unverified.**

---

## 2. Environment and methodology

- **Platform:** Windows, Node 24.x (built-in `node:sqlite` reports SQLite 3.51.2 for the deterministic bench), `yarn 1.22.22`, repo uses `package-lock.json` (npm). No dependencies added.
- **Web preview:** `npx expo export --platform web` → `node scripts/serve-web.mjs 8081` (COOP/COEP headers) → headless Chrome via `puppeteer-core`. Web preview is a proxy, not a device measurement.
- **Synthetic data boundary:** `scripts/perf-bench.mjs` launches a fresh Chrome profile, loads `/settings/about?perf=1`, and seeds/clears only the hidden account `acc_bench_synthetic` (`Benchmark (synthetic)`). Real accounts/statements are never read or modified; the script clears the synthetic account at the end.
- **Web benchmark driver:** `node scripts/perf-bench.mjs http://localhost:8081 1000,10000,50000,100000 --iterations=5 --out=.expo/perf-after3.json`. Reports are medians of 5 iterations after seeding, using dev instrumentation. Baseline is `.expo/perf-baseline.json` (iterations = 7); final after is `.expo/perf-after3.json` (iterations = 5). `.expo/` is local/untracked.
- **Deterministic SQLite A/B:** `node scripts/perf-sql-bench.mjs <rows> <iterations>` builds legacy and optimized in-memory databases with identical synthetic rows and compares median SQL timings and `EXPLAIN QUERY PLAN` in one process. This isolates schema/query changes from web-preview/CPU contention noise.
- **Machine load caveat:** the final after benchmark's seed times rose from 11.7 s to 49.0 s at 100k rows, while unchanged SQLite timings also rose broadly, indicating CPU contention from other local Node processes plus the new index-maintenance cost on bulk insert. Deterministic insert benchmarking (below) separates the index cost from contention.
- **Instrumentation gating:** `src/utils/perf.ts` is dev-only in production (`__DEV__` or explicit `?perf=1` / `localStorage['wallnut-perf']='1'`); the SQLite proxy returns the raw handle when disabled; the route tracker is only rendered when `perf.enabled`. No telemetry, persistence or network calls.

---

## 3. Confirmed bottlenecks and changes

### Phase 1 — Baselines and instrumentation
- Added `src/utils/perf.ts`: bounded mark/stat maps (`MAX_MARKS = 400`, `MAX_STAT_KEYS = 250`, `MAX_RENDER_KEYS = 200`), `perf.measure`, `perf.timer`, `perf.sql`, `perf.memory()`, `perf.sampleFrames()`, `measuredSqlite` proxy, `installPerfGlobal()` exposing `globalThis.__WALLNUT_PERF__`.
- Wired timings into `src/db/client.ts`, `src/db/client.web.ts`, bootstrap stages, transaction create/update/delete, drawer open/close/prefetch/summary load, SQLite queries, route changes (`PerfRouteTracker`), screen/component render counts (`usePerfRender`), and analytics/service calls.
- Added `src/services/perf-benchmark.service.ts` and `scripts/perf-bench.mjs` to seed synthetic rows and measure hot paths and `EXPLAIN QUERY PLAN` output safely.
- **Confirmed baseline issues:** offset pagination deep scans; Records rendering every row inside nested mapped views; global DB revision re-running every mounted query; Home building the full inbox for a single urgent notice; per-widget midnight timers; startup awaiting notification rescheduling and dashboard migrations; review queue duplicate N+1; per-row correlated merchant-alias SQL; redundant full-list queries on focus; unbatched analytics base queries.

### Phase 2 — Cursor pagination for Records
- `src/services/transactions.service.ts`: added `TransactionCursor`, `TransactionPage`, `listTransactionsPage(filters, { limit })`; deterministic ordering `(date DESC, created_at DESC, id DESC)` (and ascending equivalent); keyset predicate `(date < ? OR (date = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`; existing `listTransactions` contract preserved with deterministic tie-breakers. Internal `preferDateOrderIndex` hint lets Records pages walk `transactions_date_order_idx` and stop after filling the page instead of materialising/sorting all matching rows with `MULTI-INDEX OR`.
- `src/app/(app)/transactions.tsx`: initial page + `onEndReached` incremental pages, `mergeUniquePage` dedupe, generation guard for stale responses, load-more lock, filter reset, dirty/focus refresh without SQL while blurred.
- `src/utils/pagination.ts`: pure keyset compare/sort/page/merge helpers with edge-case tests for duplicate timestamps, same-tick inserts, boundary deletes, ascending order.

### Phase 3 — FlatList virtualization of Records
- `src/utils/records.ts`: `flattenRecordGroups` produces one stable flat item per header and per row (`h:<bucket>`, row id), carrying `showDate` and `groupEnd`.
- `src/app/(app)/transactions.tsx`: replaced `ScrollView` + nested per-group mapped rows with one `FlatList` of heterogeneous items; memoised `TransactionRow` and `RecordsGroupHeader`; stable callbacks (`onPress`, `onDelete`, `onToggleSelect`) taking the row; footer while loading more; bottom clearance/statement grouping/UI behaviour preserved.

### Phase 4 — Domain-scoped invalidation and bounded query cache
- `src/stores/db.store.ts`: `DbDomain` union, `DB_DOMAINS`, `DB_DEPENDENCY_MAP` (one-level expansion: e.g. transactions → accounts, budgets, goals, shared, dashboard, widgets, notifications), `expandDbDomains`, `selectScopeVersion`, per-tick coalesced `notifyDbChanged(domains?)`. Legacy unscoped calls still bump `revision` for every domain (full invalidation fallback); restore/wipe/seed flows keep full invalidation.
- Annotated 93 service `notifyDbChanged` calls across ~19 service files with the affected domains (accounts, analytics consumers, budgets, debts, goals, imports, installment/recurring/shopping/shared/tags/etc.); seed/dashboard layout writes now emit `['dashboard']`.
- `src/hooks/useQuery.ts`: optional third argument `{ scopes, cacheKey, enabled, name }` while keeping the legacy signature. Shared cache capped at 120 entries (`MAX_CACHE_ENTRIES`), in-flight promise dedupe, focus gating via `useFocusEffect` (dirty refresh on refocus), stale response discard using scope version + cache generation, bounded cache cleared by `clearQueryCache()` / `resetDatabaseCaches()`. `DataScreen` clears caches after restore/wipe/load-sample. Legacy callers without options retain any-write invalidation via `revision`.

### Phase 5 — Home / dashboard
- `src/services/inbox.service.ts` + `src/services/review.service.ts`: new `getUrgentInboxItem()` (`getUrgentReviewItems` + `listInboxDismissals`, 2 queries) replaces `getInbox()` on Home for the urgent notice; only duplicate pairs and incomplete transfers can be urgent; no recurring detection, upcoming/goals/shared/import scans or non-urgent rows.
- `src/app/(app)/index.tsx`: Home shell query scoped to dashboard-related domains and cached under `home.shell`; removed the 250 ms post-focus refresh timer (focus refresh now only when the calendar day rolls over); first two widget rows render immediately, rows ≥ 3 mount after `InteractionManager.runAfterInteractions`; hidden widgets never render; widget edits use scoped `notifyDbChanged(['dashboard'])`.
- `src/components/widgets.tsx` + `src/hooks/useToday.ts`: widget queries scoped to financial domains (not settings/rules/tags); shared cache keys for net worth, safe-to-spend, period summary, spending pace/trend, category breakdown, account balances; one module-level midnight timer via `useTodayKey()` instead of one per widget; `useNow` pauses its timer while the app is backgrounded. `src/widgets/useWidgetAutoRefresh.ts` ignores domains that cannot change the Android widget snapshot (tags/rules/templates/import staging etc.).
- `src/app/settings/dashboard.tsx`: layout/visibility writes notify only the dashboard domain.

### Phase 6 — SQLite indexes, query rewrites and analytics
- `src/db/schema.ts` + migration `src/db/migrations/0013_serious_umar.sql` (index-only, non-destructive) adds:
  - `transactions_date_order_idx (date, created_at, id)` — deterministic keyset ordering and date-sorted pagination
  - `transactions_reviewed_date_idx (is_reviewed, date)` — review-queue unreviewed branch
  - Wider composite/covering indexes (account/date, transfer/date, analytics covering, splits category) were prototyped and measured, then deliberately **not** kept: they increased write amplification and were not selected by the planner for the effective-ledger analytics view. The migration is index-only and passes the migration regression test.
- `src/services/review.service.ts`: batched duplicate fingerprint + id fetch; duplicate twin lookup resolved in memory instead of one `SELECT` per duplicate row (N+1 removal); `getUrgentReviewItems` restricted query for Home; existing `getReviewQueue` ordering/reasons preserved.
- `src/services/analytics.service.ts` + `src/utils/merchant.ts`: `merchantAggregates` now groups by raw `t.merchant` in SQL (parallel with alias fetch) and merges aliases in JS via pure `mergeMerchantAggregates` with identical longest-pattern alias semantics and identical `total`/`count`/`largest`/`lastUsed`; `getCategoryBreakdown` runs its independent base aggregates (`current`, `currentRefunds`, `previous`, `previousRefunds`) in parallel; `getBudgetProgressList` parallelised independent queries. Financial aggregation parity is unit-tested.
- `src/services/budgets.service.ts`: parallel independent reads (no maths change).
- Query-plan observations (captured in `.expo/perf-after3.json`):
  - `tx.keysetPage`: `SEARCH t USING INDEX transactions_date_order_idx (date>? AND date<?)` (no ORDER BY temp B-tree).
  - `analytics.categoryTotals`: `SEARCH t USING INDEX transactions_type_idx`, `transaction_splits_transaction_idx`, `SCAN el`, `USE TEMP B-TREE FOR GROUP BY`, `USE TEMP B-TREE FOR count(DISTINCT)` — still view/aggregate-bound; parallelisation reduces wall time only when independent queries can overlap.
  - `records.dailyTotals`: still `MULTI-INDEX OR` + `USE TEMP B-TREE FOR GROUP BY` for account/transfer OR predicates.
  - `review.duplicates`: uses `transactions_fingerprint_idx` and a list subquery/bloom filter.

### Phase 7 — Financial correctness
- No change to money maths, accounting signs, transfer netting, budgets, safe-to-spend, net worth or statement reconciliation.
- Merchant alias aggregation rewrite verified by `tests/performance.test.ts` to preserve totals, counts, largest amount and last-used date across overlapping aliases and unmatched merchants; `scripts/perf-sql-bench.mjs` also checks legacy SQL vs new SQL+JS parity (`merchant parity: MATCH`).
- Added migration regression test asserting migration 0013 exists in the bundled journal and every statement is `CREATE INDEX` (no DROP/DELETE/UPDATE/ALTER/INSERT).

### Phase 8 — Startup
- `src/db/bootstrap.ts`: critical path now DB init/migrations → settings hydration → system seeds/demo seed → due recurring/installment posting → bootstrap result. Moved notification rescheduling, dashboard layout tidy-up and widget ensure migrations into `scheduleDeferredMaintenance()` running after the first ready frame. Added `perf.mark` / startup stage timings and `boot:ui-ready` / `boot:deferred-complete` marks.
- `src/app/_layout.tsx`: applies app-lock gating **before** `setReady(true)` so no private screen paints under the lock; loads benchmark tools via dynamic import only when perf is enabled; mounts `PerfRouteTracker` only when perf is enabled.
- `src/app/transaction/new.tsx`: AI modules dynamically imported on demand (composer bundle work deferred until AI action). `src/screens/DataScreen.tsx`: backup/export module dynamically imported when export/restore is requested.
- `src/services/notifications.service.ts`: concurrent `syncReminderNotifications` calls share one in-flight promise.

### Phase 9 — Drawer
- `src/components/DrawerContent.tsx`: summary cache is validated against DB revision **and** scope version (`accounts`, `transactions`, `debts`, `shared`); stale cache never starts SQL during the drawer slide (waits past 300 ms); closed prefetch preserved; opening the drawer with a fresh cache serves memory immediately; invalidation on unrelated domains does not force refresh. `GlobalDrawer`/`ui.store` open/close timing hooks added.

### Phase 10 — Memory and cleanup
- Bounded query cache (120 entries) + generation-based clear on restore/wipe/sample; stale in-flight results cannot repopulate cache after reset.
- `useNow` pauses its timer while backgrounded; widgets share one midnight timer via `useTodayKey` instead of per-widget timers; `usePerfRender` and perf registry maps are bounded; notification sync deduped; widget auto-refresh ignores irrelevant domains.
- Lazy imports for composer AI modules and DataScreen backup/export module; dev benchmark tools lazy registered.

---

## 4. Measurements

### 4.1 Deterministic in-process SQLite A/B

Command: `node scripts/perf-sql-bench.mjs 50000 21` (latest recorded run; Node built-in SQLite 3.51.2, synthetic rows, medians). 100k values from `node scripts/perf-sql-bench.mjs 100000 11`.

| Query (50,000 rows) | Legacy (ms) | New (ms) | Notes |
| --- | ---: | ---: | --- |
| Records first page, all accounts | 0.25 | 0.06 | covering `transactions_date_order_idx` removes ORDER BY temp B-tree |
| Records first page, account filter | 30.68 | 0.12 | legacy `MULTI-INDEX OR` + full sort → date-ordered index walk stops at page limit |
| Deep page (legacy OFFSET 3000 vs keyset cursor) | 51.55 | 0.19 | keyset predicate + date-order index |
| Merchant aggregates SQL (raw group vs correlated alias subquery) | 357.59 | 284.92 | ~20% faster SQL; plus JS alias merge ~0.45 ms for 13 raw groups |
| Category totals (unchanged SQL sanity check) | 74.88 | 113.99 | identical plans/SQL in both DBs; spread is run-to-run noise, no speedup claimed |

| Query (100,000 rows) | Legacy (ms) | New (ms) | Notes |
| --- | ---: | ---: | --- |
| Records first page, all accounts | 0.20 | 0.05 | covering date-order index |
| Records first page, account filter | 26.57 | 0.08 | ~330× |
| Deep page (OFFSET 3000 vs keyset) | 41.48 | 0.13 | ~320× |
| Merchant aggregates SQL | 377.94 | 376.42 | essentially flat with only 13 distinct raw strings; JS merge 0.185 ms; larger win with many raw variants (`AMZN Mktp IN`, `AMAZON.IN`, …) |
| Category totals | 104.59 | 106.44 | identical SQL/plan; flat |

Other observed deterministic runs of the 50k merchant SQL comparison ranged roughly 233–442 ms legacy vs 157–336 ms new under different machine load (same parity check `MATCH`). Because of that variance, only the directionally consistent records/keyset results and merchant improvement should be treated as signal; category totals is a no-op check.

**Bulk-insert index trade-off** (in-memory Node SQLite, median of 3 runs):

| Rows inserted in one transaction | Legacy indexes | + new indexes 0013 | Change |
| ---: | ---: | ---: | ---: |
| 10,000 | 157 ms | 203 ms | +29% |
| 50,000 | 854 ms | 1415 ms | +66% |
| 100,000 | 2494 ms | 4601 ms | +84% |

The two new indexes cost noticeable write throughput on bulk seeding/import. The wider prototype indexes were dropped for this reason. Import/seed write cost should be re-measured on device; the UI seed path inserts only demo-sized rows, while large statement imports may feel this overhead.

### 4.2 Web-preview synthetic benchmark (`.expo/perf-after3.json` vs `.expo/perf-baseline.json`)

Median of 5 iterations (after) / 7 (baseline) in headless Chrome against the web build. **Caveat:** shared-machine contention (see §2); broad unchanged-query slowdown in the after run means cross-run before/after ratios are not clean. Same-run values are shown in the next table.

| Metric (ms) | 10k before | 10k after | 50k before | 50k after | 100k before | 100k after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `tx.firstPage` | 25.14 | 33.43 | 96.17 | 133.97 | 151.74 | 276.57 |
| `tx.deepOffsetPage` | 45.37 | 62.88 | 143.51 | 290.63 | 226.88 | 468.78 |
| `tx.deepCursorPage` | — | **3.54** | — | **8.98** | — | **7.19** |
| `tx.search` | 23.35 | 22.47 | 84.06 | 165.23 | 161.97 | 295.50 |
| `tx.summarize` | 15.90 | 19.72 | 58.46 | 119.30 | 125.20 | 251.25 |
| `tx.dailyTotals` | 20.12 | 26.97 | 166.16 | 168.74 | 158.43 | 327.46 |
| `analytics.periodSummary` | 57.62 | 74.62 | 586.46 | 638.81 | 400.21 | 945.31 |
| `analytics.trend` | 35.36 | 76.55 | 334.89 | 327.23 | 255.18 | 602.66 |
| `analytics.categoryBreakdown` | 120.97 | 187.25 | 934.04 | 1326.43 | 1033.69 | 2295.43 |
| `analytics.topMerchants` | 495.08 | **238.57** | 1781.85 | **991.74** | 2900.43 | **1830.01** |
| `analytics.netWorthSummary` | 2.90 | 3.40 | 2.38 | 7.29 | 4.23 | 4.80 |
| `safeToSpend` | 23.79 | 26.45 | 294.89 | 484.57 | 1195.11 | **784.16** |
| `inbox.urgentOnly` | — | **16.98** | — | **68.46** | — | **96.56** |
| `review.queue120` | 16.91 | 55.98 | 90.84 | 359.23 | 250.53 | 522.89 |

- `inbox.full` was added to the benchmark after the baseline capture; final after values were **80.89 ms** (10k), **487.69 ms** (50k), **578.60 ms** (100k) and **31.86 ms** (1k).
- **Same-run algorithmic comparisons (valid despite machine load):**
  - 100k: `tx.deepOffsetPage` 468.78 ms vs `tx.deepCursorPage` 7.19 ms → **65× faster** with keyset pagination.
  - 100k: `inbox.urgentOnly` 96.56 ms vs `inbox.full` 578.60 ms → **6.0× faster**; 10k 16.98 vs 80.89 ms → **4.8×**; 50k 68.46 vs 487.69 ms → **7.1×**; 1k 2.92 vs 31.86 ms → **10.9×**.
  - `analytics.topMerchants` improved at every size even in the slower after environment (−52% at 10k, −44% at 50k, −37% at 100k), matching the deterministic SQL finding.
- **Cross-run regressions/noise:** most unchanged or lightly changed queries were slower in the after run (broad ~1.5–2.4× slowdown; e.g. `tx.firstPage`, `analytics.categoryBreakdown`, `review.queue120`). An earlier after run (`.expo/perf-after2.json`) showed large gains on 10k (`topMerchants` 495→136 ms, `categoryBreakdown` 121→88 ms, `safeToSpend` 24→6 ms), while the final run showed `categoryBreakdown` slower — direct evidence of environment noise. Do not cite the cross-run medians as proven speedups except where corroborated by deterministic SQL A/B or same-run comparisons. `review.queue120` synthetic data has unique fingerprints, so it does not exercise the duplicate N+1 fix; its timing is not evidence either way.
- Seed times (synthetic account): before → after: 1k 79→252 ms, 10k 806→817 ms, 50k 2676→12209 ms, 100k 11669→48955 ms. The 50k/100k inflation combines the measured index write overhead with CPU contention; re-measure on device.

### 4.3 Query-count reductions

| Path | Before | After |
| --- | --- | --- |
| Home urgent notice | `getInbox()` fanned out to **8 service branches** (review queue 120, recurring candidate detection, upcoming schedules, goals progress, shared balances, shared expenses, dismissals, staged imports) plus per-duplicate twin lookups | `getUrgentInboxItem()` runs **2 targeted SQL queries** (`getUrgentReviewItems` + `listInboxDismissals`); no recurring/goals/shared/upcoming/import scans |
| Review queue duplicate twins | 1 fingerprint-group query + **1 twin SELECT per duplicate row** in the returned page (up to `limit`: 100 on Review, 120 from Inbox) | 1 batched `fingerprint, id` query + in-memory map lookup; 0 per-row twin queries |
| Scoped query invalidation | Every `notifyDbChanged` bumped global revision; every mounted `useQuery` re-ran (except focus-gated/legacy effects) | Per-domain versions + one-level dependency expansion + per-tick coalescing; unrelated scoped queries stay cached. Tests assert tag writes bump tags+transactions but not budgets/dashboard/widgets; transactions writes bump transactions+accounts+budgets/goals/shared/dashboard/widgets/notifications once per tick |
| Shared widget queries / dedupe | Duplicate widgets each ran their own query on every revision | Shared `cacheKey` + in-flight promise dedupe for identical query keys; scoped financial domains only |
| Notification sync | Concurrent calls could each cancel/reschedule OS notifications | Concurrent callers share one in-flight `syncReminderNotifications` run |
| Drawer summary | Cache ignored scope/version correctness beyond a coarse check; stale cache handled ad hoc | Fresh revision+scope cache serves 0-query open; stale cache waits past the slide then loads once; unrelated domain writes do not invalidate |
| Database restore/wipe/sample | Shared caches could retain stale data across dataset replacement | `resetDatabaseCaches()` clears entries/in-flight/generation after destructive data flows |

### 4.4 Startup measurements (web preview, current build)

Captured via `globalThis.__WALLNUT_PERF__.snapshot().startup` in a fresh headless Chrome profile (`?perf=1`) and a warmed second launch sharing the same browser profile:

| Mark | Warm second launch | First launch (fresh profile, demo seed) |
| --- | ---: | ---: |
| `boot:start` | 0.1 ms | 0.1 ms |
| `boot:database-ready` | 627.9 ms | 4089.9 ms |
| `startup.settings_hydrated` | 651.1 ms | 4097.1 ms |
| `startup.system_data_ensured` | 667.7 ms | 5000.9 ms |
| `startup.demo_data_seeded` | — (existing DB) | 6119.5 ms |
| `boot:schedules-posted` | 696.4 ms | 6141.8 ms |
| `boot:complete` / `startup.total` | 697.4 ms | 6142.1 ms |
| `boot:ui-ready` | **698.0 ms** | **6142.2 ms** |
| `boot:deferred-complete` | 870.5 ms | 6369.6 ms |
| `startup.deferredMaintenance` duration | 171.7 ms | 227.0 ms |

On the warm web-preview launch, the critical path is ready at ~698 ms; the 172 ms deferred stage (notification sync + dashboard layout/widget maintenance) previously ran before ready and now completes after the first ready frame. That is a measured ~20% reduction of that pre-ready critical work on this run; a true pre-change cold-start capture was not recorded in the same format, and Android startup remains **Unverified**. First launch is dominated by expo-sqlite WASM initialisation + demo seeding (~6.1 s), not the deferred maintenance. Lock gating now executes before `setReady(true)` (verified by `verify-lock.mjs`).

### 4.5 Memory

| Capture | Used JS heap | Total JS heap |
| --- | ---: | ---: |
| Baseline benchmark JSON end-of-run (old build, different run) | 23.0 MB | 28.6 MB |
| Final benchmark JSON end-of-run | 26.5 MB | 67.4 MB |
| Warm second launch after boot + deferred maintenance | 24.1 MB | 29.9 MB |
| First launch fresh profile | 27.8 MB | 38.2 MB |

These are single V8 snapshots at different lifecycle points/browser runs, not a controlled leak test; they do not prove a memory improvement or regression. What is verifiable: query cache is bounded to 120 entries, cache generations discard stale in-flight results, timers are cleared/paused when backgrounded or unmounted, widget midnight work is shared, and module-level dev perf maps are bounded. Native Android RSS/heap profiling remains **Unverified**.

### 4.6 Frame pacing, navigation and drawer tools

- `__WALLNUT_PERF__.frames(ms)` samples requestAnimationFrame pacing (fps, max frame, frames >32 ms), `memory()` reports V8 heap, and `PerfRouteTracker` records `navigation.routeChange`; drawer open/close/prefetch and summary query timers are recorded (`drawer.open`, `drawer.close`, `drawer.summaryLoad`). No physical-device frame-pacing capture was performed; instrumentation is ready for a profiling build. Android visibility/frame targets are **Unverified**.

---

## 5. Files changed

### New files
- `src/utils/perf.ts` — dev-only perf registry, SQLite timing proxy, memory/frame helpers.
- `src/hooks/usePerf.ts` — `usePerfRender` render counter.
- `src/components/PerfRouteTracker.tsx` — navigation timing marks (rendered only when perf enabled).
- `src/services/perf-benchmark.service.ts` — synthetic benchmark seeder/runner + query-plan capture.
- `src/utils/pagination.ts` — pure keyset pagination helpers.
- `src/hooks/useToday.ts` — shared midnight-rollover clock (`useTodayKey`).
- `src/db/migrations/0013_serious_umar.sql` + `src/db/migrations/meta/0013_snapshot.json` — index-only migration and snapshot.
- `scripts/perf-bench.mjs` — headless web-preview synthetic benchmark driver.
- `scripts/perf-sql-bench.mjs` — deterministic in-process SQLite A/B benchmark + query-plan diff.
- `tests/performance.test.ts` — 11 regression tests (scoped invalidation/coalescing/fallback, keyset pagination edge cases, virtualized flattening, merchant aggregation financial parity, migration safety).

### Modified files
- **App shell / startup:** `src/app/_layout.tsx`, `src/db/bootstrap.ts`, `src/db/client.ts`, `src/db/client.web.ts`, `src/widgets/useWidgetAutoRefresh.ts`.
- **Screens:** `src/app/(app)/index.tsx`, `src/app/(app)/transactions.tsx`, `src/app/settings/dashboard.tsx`, `src/app/transaction/new.tsx`, `src/screens/DataScreen.tsx`.
- **Components:** `src/components/widgets.tsx`, `src/components/DrawerContent.tsx`, `src/components/GlobalDrawer.tsx`.
- **Data layer:** `src/db/schema.ts`, `src/db/migrations-bundle.ts`, `src/db/migrations/migrations.js`, `src/db/migrations/meta/_journal.json`, `src/stores/db.store.ts`, `src/stores/ui.store.ts`, `src/hooks/useQuery.ts`.
- **Services:** `src/services/transactions.service.ts`, `analytics.service.ts`, `review.service.ts`, `inbox.service.ts`, `notifications.service.ts`, `budgets.service.ts`, `seed.service.ts`, plus scoped invalidation annotations in `accounts.service.ts`, `attachments.service.ts`, `categories.service.ts`, `debts.service.ts`, `dismissals.service.ts`, `goals.service.ts`, `import/index.ts`, `import/staging.service.ts`, `installments.service.ts`, `merchant.service.ts`, `recurring.service.ts`, `rules.service.ts`, `shared.service.ts`, `shopping.service.ts`, `tags.service.ts`, `templates.service.ts`.
- **Utilities:** `src/utils/merchant.ts`, `src/utils/records.ts`.
- **Verification script:** `scripts/verify-inbox.mjs` — updated three stale pre-redesign text markers so the inbox flow can still be verified against the current UI; flow logic/checks unchanged.
- **Performance pass did not modify financial maths, DESIGN.md visual tokens, or routes.** No new npm dependencies; `package-lock.json` unchanged.

---

## 6. Verification and tests

### Automated tests and typecheck (actual commands/outcomes)
- `npm run typecheck` — clean.
- `yarn typecheck` (`tsc --noEmit`, yarn 1.22.22) — clean.
- `npm test` — **241/241 passed**, 16 files.
- `yarn test` — **241/241 passed**, 16 files.
- New tests in `tests/performance.test.ts`: 11 passed (scoped invalidation coalescing/dependency expansion/legacy fallback; deterministic keyset pagination ordering/pages/same-tick/boundary deletes/ascending; flattened virtualized records keys/groupEnd/totals; merchant aggregate alias merge totals/count/largest/lastUsed parity; index-only migration 0013 journal/bundle safety).

### Lint (actual command/outcome)
- `yarn lint` — repo-wide **87 problems (33 errors, 54 warnings)**, all pre-existing patterns under the React Hooks v6 rules / Reanimated ref assignment / unused imports / import order; CI in `TASKS.md` intentionally gates typecheck + unit tests, not lint.
- Targeted `npx eslint` on all 52 perf-touched TS/TSX/MJS files: **51 problems (12 errors, 39 warnings)**. All 12 errors are on pre-existing lines (e.g. `Gesture.Pan` shared-value mutation in `index.tsx`/`settings/dashboard.tsx`, existing setState-in-effect blocks in `transaction/new.tsx` and `FilterSheet`, existing unescaped apostrophe in `DataScreen.tsx`). Warnings are mostly pre-existing unused imports/import order; the new files add only non-blocking warnings (e.g. `perf-bench.mjs` default import style, intentional `todayKey` deps to refresh widget ranges at midnight). No new lint errors were introduced by the performance changes.

### Web regressions (rebuilt with `npx expo export --platform web`, served on `http://localhost:8081`)
| Script | Outcome |
| --- | --- |
| `verify-m3.mjs` | 14/14 checks passed |
| `verify-modals.mjs` | 33/33 checks passed |
| `verify-notifications.mjs` | 10/10 checks passed |
| `verify-lock.mjs` | App-lock flow verified |
| `verify-phase9.mjs` | 21/21 checks passed, console errors: none |
| `verify-statement.mjs` | ALL CHECKS PASSED |
| `verify-ofx.mjs` | 32/32 checks passed, console errors: none |
| `verify-pdf.mjs` | 81/81 checks passed, console errors: none |
| `verify-inbox.mjs` | 10/10 checks passed (stale pre-redesign title/priority markers updated to current `Net worth` / `items need attention` / title-case priority labels; flow green incl. snooze/restore/approve) |

Screenshots written by verify scripts are test artifacts and were reverted before commit; no visual redesign was part of this pass.

### Benchmark commands actually run
- `node scripts/perf-bench.mjs http://localhost:8081 1000,10000,50000,100000 --iterations=5 --out=.expo/perf-after3.json`
- `node scripts/perf-sql-bench.mjs 50000 21`
- `node scripts/perf-sql-bench.mjs 100000 11`
- Bulk-insert index overhead: in-memory Node SQLite synthetic insert script (median of 3 runs; results in §4.1).
- Boot marks: headless Chrome with fresh/warmed profile loading `/settings/about?perf=1`, reading `__WALLNUT_PERF__.snapshot().startup` (results in §4.4).

---

## 7. Remaining bottlenecks and trade-offs

1. **Analytics still aggregate from `effective_ledger` on every query.** `categoryTotals`/`merchantAggregates` scale with ledger size and use temporary B-trees for GROUP BY / `count(DISTINCT)`. There is no persistent incremental summary table; adding one would be a larger accounting-consistency project and was out of scope.
2. **`records.dailyTotals` account/transfer OR query** still produces `MULTI-INDEX OR` + temp B-tree for GROUP BY; no new composite index was selected for it. Pagination itself is now fast, but the daily totals/summary queries remain O(matching rows).
3. **Search remains `LIKE '%term%'` over merchant/description/notes** with no FTS index; large searches still scan. FTS5 would require schema/import/backfill work and was not added.
4. **Index write cost:** migration 0013 improves read/pagination plans but adds ~29–84% bulk-insert time in the in-memory benchmark (100k rows 2.5 s → 4.6 s). Wider indexes were removed after measuring; import performance on a real device still needs verification.
5. **Web preview numbers are noisy and proxy-only.** Shared-machine contention made the final after run ~1.5–2.4× slower on unchanged queries; use the deterministic SQLite A/B for query-level claims and re-run web benchmarks on a quiet machine for cross-run comparisons.
6. **Android home-screen widgets** are gated by domain filtering in JS, but RemoteViews rebuild timing and launcher update cost were not measured on device.
7. **Legacy unscoped `useQuery` callers** still re-run on every global revision (for correctness). Converting more screens to scoped queries requires auditing every query's read set; done for Home, Records, widgets, and service-level invalidation annotations, not every consumer.
8. **Merchant alias merge in JS** loads raw merchant groups + aliases into memory; bound is effectively merchant cardinality (usually small), but extreme data sets could make the mapping step matter. `mergeMerchantAggregates` is pure/unit-tested.
9. **Pre-existing lint debt** (React Hooks v6 rules) remains untouched outside performance work; CI does not gate lint.

---

## 8. Unverified targets

| Target | Status | Why / what is needed |
| --- | --- | --- |
| Android cold-start time, time-to-interactive, first-frame | **Unverified** | Web preview boot marks captured only; no physical device profiling build; user builds APK elsewhere (no local prebuild/Gradle allowed) |
| Android scroll FPS / frame pacing on Records (large data sets) | **Unverified** | FlatList virtualization implemented and web regressions pass; frame sampler exists (`__WALLNUT_PERF__.frames`) but needs device profiling build |
| Android memory (RSS/native heap) and long-session leak test | **Unverified** | Only V8 JS heap snapshots from web preview available |
| Android widget refresh/update latency | **Unverified** | Native widgets cannot run in web preview; domain filtering implemented in `useWidgetAutoRefresh` |
| Android statement import/seed throughput with new indexes | **Unverified** | Deterministic insert overhead measured in Node; real device import timing not measured |
| TalkBack / accessibility performance and gestures | **Unverified** | No device/accessibility run in this pass; prior DESIGN.md Phase 9 items remain as recorded in `DESIGN_CHECKLIST.md` |
| iOS performance | **Unverified** | Android is primary target; no iOS build/profiling here |
| 100k-row cross-run web comparison | **Noisy / not definitive** | Final run affected by shared-machine CPU contention; deterministic SQLite A/B is the clean comparison |

---

## 9. Reproduction commands

```bash
# Typecheck and tests (repo uses npm lockfile; yarn also verified)
npm run typecheck
yarn typecheck
npm test
yarn test
npm run lint          # known pre-existing react-hooks v6 errors; see §6

# Rebuild web preview (required after source edits)
npx expo export --platform web
node scripts/serve-web.mjs 8081

# Deterministic query-plan / SQL A/B (Node built-in SQLite; synthetic in-memory rows)
node scripts/perf-sql-bench.mjs 50000 21
node scripts/perf-sql-bench.mjs 100000 11

# Synthetic web-preview benchmark (fresh headless Chrome profile; hidden account only)
node scripts/perf-bench.mjs http://localhost:8081 1000,10000,50000,100000 --iterations=5 --out=.expo/perf-after.json

# Web regression suite (server must be running on 8081)
node scripts/verify-m3.mjs http://localhost:8081
node scripts/verify-modals.mjs http://localhost:8081
node scripts/verify-notifications.mjs http://localhost:8081
node scripts/verify-lock.mjs http://localhost:8081
node scripts/verify-phase9.mjs http://localhost:8081
node scripts/verify-statement.mjs http://localhost:8081
node scripts/verify-ofx.mjs http://localhost:8081
node scripts/verify-pdf.mjs http://localhost:8081
node scripts/verify-inbox.mjs http://localhost:8081

# Optional dev profiling in the browser console (load with ?perf=1)
# globalThis.__WALLNUT_PERF__.snapshot()
# globalThis.__WALLNUT_PERF__.frames(1500)
# globalThis.__WALLNUT_PERF__.memory()
```

> Do **not** run `npx expo prebuild`, Gradle or `scripts/build-apk.ps1` on this machine for this task (standing user rule). Device builds/profiling happen elsewhere. Never run the synthetic benchmark against a browser profile containing real statement data; always use the fresh profile created by `scripts/perf-bench.mjs`.
