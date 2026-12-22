# Wallnut — project status & living task list

> **Read this first.** This file is the handoff document for any new session
> (human or agent). Keep it updated as work lands. Last updated: 2026-12-22 (Pass 42: Jira Phase 1 #5 — Financial Survival Mode (WALLN-16): pure deterministic daily-runway engine `utils/survival.ts` (17 tests: essential/flexible/discretionary buckets with deterministic defaults + user overrides, accessible-cash-only starting balance with no future income, mandatory EMIs/rent/insurance/debts, reduced profile 70% flexible / 50% discretionary, essentials-only, custom retention clamping, daily depletion timeline clamped at zero, emergency fund target/progress vs 6 months of essentials, profile comparison + ranked suggestions incl. cut categories and buffer gap), `survival` settings group (profile, customFlexiblePct, customDiscretionaryPct, categoryBuckets overrides), `survival.service.ts` sharing `isAccessibleCashAccount` with Financial Sandbox (spendable included balances only; investments/liabilities/credit excluded), category estimates from the 3 completed-cycle average with recurring bills/installments counted once, open borrowed debts due within 30 days incl. overdue kept as mandatory; `/survival` Analysis screen with profile chips, focal remaining days + depletion date, emergency fund progress, profile comparison, balance depletion chart, ways to stretch suggestions, essential/flexible/discretionary classification editor, assumptions banner and full Privacy Mode masking; drawer entry `shield-outline`; optional `survival_mode` dashboard widget; `verify-survival.mjs` 65/65; Pass 41: Jira Phase 1 #4 — Time-Based Currency (WALLN-15): pure `utils/time-currency.ts` (10 tests: effective hourly rate = (income − work expenses) ÷ (days × (hours + commute)), working minutes/duration formatting incl. Jira example ₹3,999 at ₹28,000/176h = 25h 8m), `timeCurrency` settings group (enabled default true, auto salary income via paycheck detection + 3-cycle income average fallback, manual income, days/hours/commute/work expenses), `time-currency.service.ts` + `useTimeCurrency` shared hook, Settings → Time-based currency page with live preview and TrackSliders, `/time` Time & money Analysis screen with focal working time, Money/Working-time toggle, category working time list with share bars, biggest purchases, formula section, drawer entry `time-outline`; working time below Records row amounts + transaction detail; affordability resolver includes working-time fact/data; optional `time_currency` dashboard widget; full Privacy Mode masking; `verify-time-currency.mjs` 63/63; Pass 40: Jira Phase 1 #3 — Financial Autopsy (WALLN-14): pure variance decomposition `utils/autopsy.ts` (16 tests) reconciling income + category impacts exactly to savings change, spent bucket classifier (recurring/exceptional/discretionary/essential), merchant/frequency drivers, waterfall series with capped factors; service `services/autopsy.service.ts` (effective ledger reads, month offset + previous/3-month-average baseline, transaction drill-down, no writes); `/autopsy` Analysis screen with MonthCyclePicker, baseline SegmentedControl, focal savings change, monthly summary, structured suggestions, new shared `WaterfallChart`, bucket rows, frequency drivers, expandable factor cards with transaction drill-down, top merchants and privacy masking; drawer entry; `verify-autopsy.mjs` 43/43; Pass 39: Jira Phase 1 #2 — Personal Inflation Index (WALLN-13): new `price_observations` table (migration 0015, backup table, `prices` domain) with seeded receipt history + automatic capture when a shopping list converts; pure `utils/inflation.ts` (14 tests) builds a baseline-quantity price basket from item receipts + recurring subscription price histories, computes weighted personal inflation %, monthly cost impact, monthly basket-cost trend, category breakdown and confidence; spending-growth fallback + frequency-vs-average-ticket decomposition from latest completed cycle vs 3-month average; `/inflation` Analysis screen with chart, categories, biggest increases, item price history sheet, spending decomposition and full privacy masking; drawer entry; `verify-inflation.mjs` 40/40; Pass 38: Jira Phase 1 #1 — Financial Sandbox (WALLN-12): pure deterministic simulation engine `utils/sandbox.ts` (20 tests), baseline builder + scenario CRUD in `financial-simulation.service.ts`, migration 0014 `sandbox_scenarios` (in backup tables, new `sandbox` invalidation domain), `/sandbox` list + side-by-side compare, `/sandbox/new` 2-step wizard with shared `TrackSlider` event editor, `/sandbox/[id]` detail with horizon chips, comparison rows, baseline-vs-scenario chart, risk warnings, edit/delete; Drawer entry; `verify-sandbox.mjs` 86/86; Pass 37: Financial health score — transparent deterministic weighted score from five visible components (savings 25, reserve 20, budgets 15, debt 20, commitments 20) via pure `utils/health-score.ts` (11 tests), integrated into `getFinancialHealth`, `/reports/health` rebuilt around the score + component rows/rules/weights + privacy masking, reports hub subtitle shows score and respects privacy, `verify-health-score.mjs` 26/26; Pass 36: Recurring editor fields — Notes, optional End date with picker/remove + validation, Reminder offset chips (on the day / 1 / 3 / 7 days), note + non-default reminder + end-date flags on schedule rows, `verify-recurring-editor.mjs` 27/27; Pass 35: Anomaly + paycheck detection — pure `utils/anomalies.ts` (`findSpendAnomalies`, `detectPaychecks`, 10 tests), `services/anomalies.service.ts` (latest completed cycle vs 3-cycle average for categories & merchants, monthly stable-income paycheck detection), Inbox `spend_anomaly` (top 3) + `paycheck_detected` suggestions, `verify-anomalies.mjs` 14/14; Pass 34: Safe-to-Spend v2 + forecast warnings — pure `utils/safe-to-spend.ts` + `utils/forecast.ts` (25 tests), Settings → Finance emergency reserve, confirmed expected income + credit-card dues in the breakdown, day-by-day forecast timeline with calm shortfall/reserve warnings in `ForecastCard` (Outlook + Cash flow), `verify-safe-to-spend.mjs` 42/42; Pass 33: Subscription intelligence — pure on-ledger engine (`utils/subscriptions.ts`, 13 tests), `services/subscriptions.service.ts`, dedicated `/subscriptions` review screen, price-rise/duplicate/lapsed Inbox suggestions, seed Netflix price rise, `verify-subscriptions.mjs` 49/49; Pass 31: Transaction Inbox P2 — on-device PDF statement import (`pdfjs-dist` legacy build on web with the worker run on the main thread; `expo-pdf-text-extract` PDFBox/PDFKit on Android/iOS) with a confirm-columns step, live row preview and saved per-bank layouts; review-sheet split + mark-as-transfer with directional transfer accounting; per-rule Apply silently / Suggest only wording; Settings → Privacy statement retention controls (originals never kept, staged data / saved layouts / import history deletion, account numbers scrubbed from committed metadata); parser hardened for different banks (serial-number columns, month-name/US/ISO/compact dates with auto date-order detection, wrapped multi-line amount blocks, stable month-independent signatures); verified 230 tests, verify-pdf 81/81 and all web regressions; Pass 29: DESIGN.md v1.0 redesign Phases 1–9 complete on web preview — contract tokens across every route, shared primitives, Home/Transactions/Composer/Calendar, Accounts/Budgets/Goals/Debts/Shared/Recurring/Installments/Investments/Shopping, Insights/Categories/Merchants/Reports/Charts, Inbox/Review/Import/Data/Merchants/Categories/Rules/Templates/Tags/AI/Quick entry/Onboarding/Settings, widgets + lock surfaces, verification scripts; Pass 28: UI consistency + latest Material library + chart settings — React Native Paper 5.15.4, `Settings → Charts`, one drawer, primary-only bottom nav, Insights swipe/range persistence, notification panel, AI composer fill, widget M3 palette; Pass 27: Material 3 Expressive overhaul — M3 token system, compact M3 type scale, tonal palette default, phone-width web preview, always-visible bottom navigation, M3 components + calendar/ledger cells, Android back-stack policy and double-back-to-exit; Pass 26: Android sheet/modal reliability — every native `Modal` sheet replaced by one portal-based `@gorhom/bottom-sheet` engine, nested filter → picker → date stacks, back button + keyboard handling, global drawer overlay; Pass 25: Wallnut 2.0 overhaul — black/indigo design system, five-tab navigation + floating add, drawer query prefetch, Insights Overview/Categories/Trends/Merchants, correct merchant net spend + drill-down, category delete history safety, export CSV/JSON repair, amount calculator, daily notification check-in; Pass 24: global drawer access on pushed screens, boxy/round shape setting, settings cleanup, seamless gradients; Pass 23: drawer/navigation fix; Pass 22: Home polish; Pass 21: statement import P1 + Quick Actions + performance).
>
> **DESIGN CONTRACT OVERRIDE (mandatory):** The current visual design documented below is **not** the target and no longer an acceptable baseline. **`DESIGN.md` at the repository root is the mandatory design contract for every visible surface and every UI/UX change — read it completely before touching any UI and follow §01–§13 without exception.** Where this file or existing code conflicts with `DESIGN.md`, `DESIGN.md` wins. Preserve all routes, features, business logic, data, preferences and financial calculations while redesigning. Redesign is tracked in Jira as epic WALLN-36, phases WALLN-37..WALLN-45.
>
> **Redesign progress:** **Phases 1–9 complete** (WALLN-37…WALLN-45) on the web preview. Phase 1 (tokens + shared primitives), Phase 2 (shell/navigation), Phase 3 (Home dashboard), Phase 4 (Transactions, composer, calendar agenda, filter match preview), Phase 5 (accounts, budgets, goals, debts, shared, recurring, installments, investments, shopping), Phase 6 (Insights four-tab Analysis rewrite, category/merchant details, nine Reports, charts contract tokens), Phase 7 (inbox, review, import review, transaction detail, data wizard, merchants/categories/rules/templates/tags, AI assistant, quick entry, onboarding, 10 settings pages, widgets scrub), Phase 8 (contract Field/PickerSheet/DatePickerSheet/FormSheet/AmountCalculator/SettleSheet/confirm/LockScreen/PinPad, settings Preference pass), Phase 9 (web preview + headless verification). Details, verification records and **Unverified** items (Android hardware, TalkBack, 10k-row perf, landscape keyboard) live in `DESIGN_CHECKLIST.md`.

---

## 1. What this is

**Wallnut** — a premium, local-first personal finance app (React Native + Expo
SDK 57, expo-router, SQLite via expo-sqlite + Drizzle ORM). Android is the
primary target; the web build is the development/preview environment. No
backend, no accounts, no network calls, no analytics.

Positioning: “a private, local-first personal finance command centre that turns
raw transactions into financial intelligence.”

---

## 2. How to run, verify and screenshot

```bash
npm run typecheck        # tsc --noEmit (must stay clean)
npm test                 # vitest unit tests (money/analytics/accounting/quick-entry)
npm run db:generate      # drizzle-kit generate + inline migrations bundle

npx expo export --platform web   # build the browser bundle into dist/
node scripts/serve-web.mjs 8081  # serve dist/ with COOP/COEP (required!)
node scripts/verify-web.mjs http://localhost:8081 home 390 844 "NET WORTH"

npx expo prebuild --platform android        # apply app.json plugins (widgets/fonts) — back up the keystore first
powershell -ExecutionPolicy Bypass -File scripts/build-apk.ps1   # widgets need a native build, never Expo Go
```

* The app entry point is the repo-root `index.ts` (custom entry): it registers the
  Android widget task handler and then imports `expo-router/entry` **last**. Keep
  that order; Expo Router must remain the root component.
* `scripts/serve-web.mjs` serves `dist/` — after source changes run
  `npx expo export --platform web` again or the browser keeps the old bundle.

* `scripts/serve-web.mjs` — static server. **Isolation headers are mandatory**:
  expo-sqlite's web build needs SharedArrayBuffer for Drizzle's queries. Pass
  `--memory` only for a non-functional smoke test.
* `scripts/verify-web.mjs` — headless Chrome (puppeteer-core) that waits for real
  content, writes `screenshots/<name>.png`, dumps the DOM to `.expo/verify/…`,
  prints console errors and the app's own `[boot]` timing logs.
* `scripts/verify-modals.mjs` — headless regression pass for the sheet engine:
  plus button → quick-add, composer, global drawer, filter → nested picker →
  date picker → apply, and view-options → filter in one tick (33 checks). Run it
  after any change to `src/components/ui/sheets.tsx` or the root providers.
* `scripts/verify-m3.mjs` — Material 3 regression pass: 392dp web phone frame,
  drawer Settings push/back, global bottom nav hidden on pushed screens,
  segmented-control geometry, date-picker + ledger calendar, compact type
  (14 checks). Run it after touching M3 tokens, the segmented control, the
  calendar or navigation.
* `scripts/verify-notifications.mjs` — bell → notification panel → close →
  reopen (10 checks). Run after touching `NotificationPanel`, `HeaderBell` or
  the inbox service.
* `scripts/verify-pdf.mjs` — headless PDF statement regression: generates
  synthetic Flate-compressed bank/card statement PDFs, imports one through the
  confirm-columns step (live preview, saved layout), edits the staged rows
  (split across categories, mark as transfer + pick another account), checks
  reconciliation, confirms, verifies the ledger detail (splits + transfer), then
  reuses the saved layout, deletes staged data / layouts / history from
  Settings → Security & privacy and checks the signed-amount layout (75 checks).
  Run after touching PDF import, the review edit sheet or statement privacy controls.
* **Performance pass report:** [`PERFORMANCE.md`](./PERFORMANCE.md) - baselines, deterministic SQLite A/B, web-preview synthetic benchmark, startup/memory measurements, remaining bottlenecks and Unverified Android targets.
* Screenshots for the user live in `screenshots/`.
* **Never re-introduce `metro.config.js` beyond `config.resolver.assetExts.push('wasm')`**:
  overriding the middleware or Babel transformer breaks Metro's worker chunking
  ("Worker chunk not found"). The `.sql` migrations are inlined by
  `scripts/build-migrations.mjs` instead of a custom transformer.

---

## 3. Architecture map

```
src/
  app/                     expo-router routes
    _layout.tsx            providers, bootstrap gate, Stack, toast/confirm hosts, widget auto-refresh
    quick-entry.tsx        AI quick entry (natural language → strict command → confirm → services)
    home.tsx               deep-link redirect (wallnut://home)
    (app)/                 drawer shell: Home, Transactions, Analytics + searchable drawer + floating add
    ai.tsx                 Financial Intelligence assistant (deterministic answers + DeepSeek explanations)
    onboarding.tsx         first-run wizard (currency → name → first account)
    transaction/new.tsx    quick-add composer (keypad, pickers, splits, tags, receipts, AI category suggest)
    transaction/[id].tsx   detail: splits, tags, attachments, review state
    import/[batchId].tsx   statement review: staged drafts → confirm/skip/edit/merchant memory → ledger
    accounts/, account/[id], account-groups, adjust
    budgets/, budget/[id], goals/, goal/[id], debts/, debt/new, person/[id]
    shared/ (index, group/[id], expense/new, expense/[id]) — Splitwise-style shared expenses
    recurring/, installments, investments, calendar, review, rules, templates, tags
    merchants, reports/{index,cashflow,monthly,health}, data, settings/* (incl. settings/ai, settings/widgets)
    +not-found.tsx         friendly 404 (never a dev error page)
  ai/                      AI MVP (DeepSeek only)
    types.ts               provider interface, errors, friendly messages
    deepseek.ts            chat-completions provider (JSON mode, timeouts, typed errors)
    client.ts              orchestrator: settings → cache → provider → validated result + usage metering
    privacy.ts             privacy filter (mode, identifier stripping, merchant masking)
    context.ts             compact engine-built context (no raw tables)
    resolve.ts             intent → financial-engine query → deterministic fact
    intents.ts             pure question → intent detection
    affordability.ts       pure "can I afford this" maths
    features.ts            categorization · insights · assistant · affordability · monthly review
    cache.ts / hash.ts     SQLite ai_cache + deterministic request hashing
    resolve.ts, intents.ts, affordability.ts are pure where possible and unit-tested
    commands/              AI Quick Entry (financial command interface)
      schema.ts            strict AiFinancialCommand parser/validator + missing-field + confirmation policy (pure)
      context.ts           local data + names-only prompt context (no balances, no ids)
      provider.ts          FinancialCommandParser abstraction (DeepSeek via runAiFeature)
      resolve.ts           name→row resolution, questions, answers, confirmation rows (pure)
      execute.ts           executes ONLY through existing services (transactions/debts/shared/goals/recurring)
      index.ts             orchestrator: analyze → ask → confirm → execute (single UI API)
  widgets/                 Android home-screen widgets (react-native-android-widget)
    snapshot.ts            WidgetDataService: ledger → serialized snapshot → widget_snapshots table
    components.tsx         Snapshot/Balance/QuickAdd/Upcoming renderers ('use no memo', primitives only)
    widget-task-handler.tsx  headless task: added/update/resized → snapshot → renderWidget
    register.ts/.android.ts  platform-split task-handler registration (no-op off Android)
    publish.ts/.android.ts   requestWidgetUpdate push after ledger/settings changes
    pin.ts/.android.ts       launcher "add to home screen" prompt
    useWidgetAutoRefresh.ts  debounced db-revision + settings subscription
    defs.ts                widget provider names/labels (must match app.json)
  db/
    schema.ts              34 tables + relations (money = integer minor units); ai_cache; widget_snapshots;
                           import_batches/import_drafts (statement staging); transactions.capture_source
    client.ts              NATIVE driver: expo-sqlite sync + drizzle/expo-sqlite + migrator
    client.web.ts          WEB driver: expo-sqlite ASYNC + drizzle/sqlite-proxy
                           (see §5 — the sync bridge truncates results in browsers)
    migrations-bundle.ts   generated: SQL inlined as strings (npm run db:generate)
    bootstrap.ts           open DB → hydrate settings → system rows → seed → post schedules
  services/                all business logic; SQL aggregation lives here
    net-worth.service.ts   canonical net worth: accounts (+flags) + receivables − payables, incl. history
    safe-to-spend.service.ts  flagship safe-to-spend + available + per-day
    shopping.service.ts    shopping lists → one itemised expense (splits per item)
    shared.service.ts      shared expenses: groups, dynamic line items, multi-payer bills;
                           balances are computed (Σ paid − Σ share + settlements), the user's
                           own cash is an `expense` + `lending` mirror, settlements are
                           `debt_payment` — never income/expense
  utils/split.ts           pure split maths (equal/exact/%/shares, paise-safe), proportional
                           user↔person attribution, exact member balances, settlement
                           suggestions, item totals and the ledger plan
  services/import/         statement import pipeline: sources → normalize → validate → local rules → dedupe → preview → commit
                           (`pipeline.ts` is pure and unit-tested; `staging.service.ts` persists previews as
                           `import_batches` + `import_drafts` — a file never writes to the ledger directly;
                           CSV, OFX/QFX and PDF stage today — §7 “Transaction Inbox”)
  services/import/pdfText.ts / pdfText.web.ts / pdfText.native.ts
                           PDF text-extraction bridge (platform split): `pdfText.web.ts` loads `pdfjs-dist`
                           legacy as lazy chunks and exposes the worker module on `globalThis.pdfjsWorker`
                           (fake worker on the main thread — no worker URL/CDN/network); `pdfText.native.ts`
                           uses `expo-pdf-text-extract` (PDFBox on Android, PDFKit on iOS; password-protected
                           reads supported). Returns plain lines; originals and passwords are never stored/logged.
  utils/pdf-statement.ts   pure PDF statement line parser: header/keyword column detection, date-order &
                           debit/credit/balance options, running-balance direction inference, wrapped-narration
                           merging, opening/closing + period facts, per-bank template signatures/upsert (unit-tested);
  services/inbox.service.ts Financial Inbox: ONE attention queue derived from review + recurring + upcoming + goals + shared (dismissals only)
  services/review.service.ts review queue (uncategorised / unreviewed / duplicate / large / broken transfer) + duplicate groups
  services/rules.service.ts  rules engine CRUD; reachability matching is pure in utils/rules.ts
  services/merchant.service.ts merchant stats + aliases; canonicalisation is pure in utils/merchant.ts
  screens/DataScreen.tsx   Import & export wizard (map → preview → dedupe → review → commit), backup/restore
  security/                app lock (pin.ts hashing, PinPad, LockScreen), enforced by app/_layout
  theme/fonts.ts           font registry (Inter, Poppins, Manrope, DM Sans, Sora, Outfit, Space Grotesk, Lora)
  theme/colors.ts          19 accents (incl. red + neon set) with dark/light tokens
  components/              ui kit, charts (react-native-svg), widgets, editors, DrawerContent, BottomNav, ForecastCard,
                           PhonePreviewFrame (392dp web frame), AndroidBackTrap (back policy)
  theme/                   colors (dark/light + 19 accents), m3 (Material 3 Expressive tokens: color roles, type,
                           shape, spacing, sizes, springs), typography, spacing, radius, shadows, material
  stores/                  zustand: settings, db revision, ui (toasts/selection/account scope/chart lock)
  hooks/                   useQuery (re-runs on db revision), useMoney, useNow, useKeyboardHeight
scripts/                   build-migrations, serve-web, verify-web
tests/                     vitest — accounting rules, money maths, AI privacy/hash/intents/affordability/quick-entry
index.ts                   custom entry: registers widget task handler, then expo-router/entry (must stay last)
```

### Accounting model (the part that must never regress)
* Amounts are **signed integer minor units** (paise). `transactions.amount` is signed
  from the perspective of `account_id`; expenses negative, income positive,
  refunds positive (they net against expenses), adjustments excluded from
  income/expense, `lending`/`borrowing`/`debt_payment` for money owed,
  `transfer` negative with `transfer_account_id` holding the mirror leg.
* Transfers are **never** expenses and **never** change net worth.
* A single transfer row stores only the source leg; balances for the destination
  account are derived from `transfer_account_id`.
* Splits live in `transaction_splits` and are expanded for analytics by the
  `effective_ledger` view.
* **Shared expenses never inflate personal spending** (`services/shared.service.ts`,
  `utils/split.ts`): a bill can have dynamic line items (train + hotel +…) and one
  or more payers. You pay ₹20,000 of a ₹30,000 villa with a ₹7,500 share → an
  `expense` of ₹7,500 plus a `lending` row of ₹12,500 (cash out, receivable).
  Someone else pays your share → no cash row at all, only a payable. Settlements
  are `debt_payment` rows when the user's cash moves (any two members can settle).
  Balances are **computed** — `member balance = Σ paid − Σ share (+/− settlements)`
  — and shared expenses deliberately write no `debts` rows, so net worth + Money
  Owed merge them exactly once. Group screens show full member balances and the
  fewest-transfers settlement list.
* Account balances are maintained in the same SQL transaction as the row write,
  and can be recomputed (`recalculateAllBalances`) after imports/restores.
* **Net worth is canonical** (`services/net-worth.service.ts`): accounts that
  pass `include_in_net_worth` **plus receivables minus payables** from the debt
  tables. Home, drawer, Accounts, Analytics, Health and AI all read it, so a
  loan converts cash into a receivable instead of looking like a loss.
  History integrates account movements *and* debt creation/payments per day.
* Rules/merchant matching are **pure** (`utils/rules.ts`, `utils/merchant.ts`)
  so the import pipeline and vitest run without the database; services re-export.

---

## 4. Status

### Working (verified in the browser at 390×844)
* Boot: DB opens in ~1.4 s on web, demo seed in ~1.4 s, dashboard renders with real data.
* Navigation: bottom nav (Home · Transactions · + — create · Budgets · Insights) with the create action in the thumb zone; the destination drawer opens from the **menu button pinned top-right** (searchable destination index, net-worth summary, BETA badge); detail screens keep a back chevron. Long-press the menu button toggles privacy.
* Home dashboard: account scope selector (All accounts / one account — every balance + analytic follows the selection), 26 widgets (net worth with count-up, cash flow, spending, pace, savings-rate gauge, trends, categories, budgets, goals, debts, subscriptions, instalments, reminders, insights, money flow, recent, accounts…), drag-to-reorder editor, presets, per-widget period/size configuration.
* Charts: scrub gestures that don't scroll the page (scroll lock + activation/failure offsets, web `touchAction`), persistent tooltips, auto-baseline for balance/net-worth charts, smoother areas and end-point markers.
* AI MVP (DeepSeek, BYO key in Settings → AI & Intelligence): transaction categorization with accept/dismiss, Home AI insight card, Financial Intelligence assistant (deterministic engine answer first, AI explanation second), "Can I afford this?" maths + explanation, monthly-review summary, SQLite response cache with TTLs, privacy filter (none/anonymized/detailed), usage + estimated cost metering, graceful offline/disabled handling.
* Recurring: monthly schedules anchored to their day (the 31st skips February instead of drifting), manual schedules keep overdue occurrences visible ("due now"), custom cadence monthly-equivalent fixed, `anchor_day` migration backfills existing rows.
* Accounts: filled net-worth hero (assets/liabilities/spendable), grouped account cards with institution/type, card utilisation bars; **Accounts page and charts both rebuilt after user review**.
* Keyboard-safe sheets: bottom sheets lift with the soft keyboard (there was no keyboard handling before — popups with inputs were covered by the keyboard on Android).
* Material: `@expo/ui` Material You wallpaper palette on Android 12+ (no third-party module), stronger tonal filled surfaces, filled net-worth hero, material palette visibly restyles cards/inputs.
* Transactions: Records-style statement (period presets, week groups with subtotals, Σ strip, review badges, relative dates), search, tabs, advanced filters, swipe actions, multi-select bulk edit.
* Composer: keypad-first, type switch, pickers, splits with balance validation, tags, receipts, "needs review" toggle, edit mode.
* Transaction detail: splits, tags, attachments, duplicate/delete/review.
* Accounts: groups, visibility flags, credit-card panel, investment valuation, reconcile + adjustment, archive.
* Budgets (rollover, safe-to-spend, projection, pace marker), goals (+ contributions), money owed, recurring & subscriptions (annualised, upcoming, post/skip), instalments, calendar, review queue, rules engine + editor, templates, tags, merchants/aliases, categories, analytics, reports, import wizard, CSV/JSON export, backup/restore.
* Settings: appearance (theme/light+dark, 6 accents, font scale, reduce motion), dashboard, finance, transactions, notifications, security, AI & Intelligence, about.
* **Pass 13 (ledger correctness & security)**: canonical net worth with money owed everywhere; forecast now includes pace-based expected spending; imports run merchant aliases + the rules engine and respect the auto-review setting; backup covers all 23 tables with a table-by-table restore confirmation and rollback-safe replace; account delete/merge no longer corrupt transfer legs; app lock is **real** (PIN setup + biometrics + auto-lock timeout + Lock now — verified end-to-end in the browser with `scripts/verify-lock.mjs`).
* **Pass 14 (accounts, navigation, fonts, reports, shopping lists)**:
  - **Accounts**: colour + icon pickers in the editor; new account types **wallet, mortgage, insurance** (mortgage is a liability in net worth, insurance is non-spendable); default colour/icon per type; account colours now flow into lists/charts.
  - **Analytics "Accounts" section**: spending per account, every account in its own colour (donut + list + balances), transfers excluded by construction.
  - **One-handed navigation**: bottom nav (Home · Activity · centre create · Analytics · More) with the create action in the thumb zone; the drawer remains behind More and the header menu.
  - **Fonts**: Appearance → Typeface with 8 families (Inter, Poppins, Manrope, DM Sans, Sora, Outfit, Space Grotesk, Lora), each loaded on demand; picker previews each name in its own face.
  - **Detailed reports**: Balance, Outlook (safe-to-spend + forecast + upcoming), Spending, Credit (cards/loans/mortgages, utilisation, cycles, pay shortcuts), Assets (composition, investments, receivables) — all in Reports.
  - **Shopping lists**: new tables + screen; items with name/price/qty, tick-off, and a **Create transaction** button at the top that writes ONE expense whose splits itemise the purchase (grouping without double counting). Verified end-to-end with `scripts/verify-shopping.mjs`.
  - Backup/restore and wipe now share one table list (`db/tables.ts`) so they can never drift again.
  - New reports/routes/screens included in backup and in the drawer index.
* **Pass 15 (shared expenses)**: `/shared` overview, group screen (expenses/balances/members/settled) with full member balances and fewest-transfer settlement suggestions, shared composer with dynamic line items (train + hotel in one batch), equal/exact/%/shares splits, multi-payer split payments, person-list pickers (not chips), payer selection, computed balances merged into Money Owed + net worth, partial settlements with undo, settlements between any two members, person-screen shared activity, composer "Shared" mode, QuickAdd shortcut, drawer entry, quiet opt-in reminders. Verified end-to-end with `scripts/verify-shared.mjs` (42 checks) and `scripts/verify-trip.mjs` (43 checks, multi-payer trip).
* **Pass 16 (AI quick entry + Android widgets)**:
  - **AI Quick Entry** (`src/ai/commands/`): natural language → DeepSeek JSON → **strict `AiFinancialCommand` schema** → local name resolution → clarification questions → confirmation per setting → **existing services only**. The model never writes to the DB and never invents account/category/goal/person names; unknown names become questions (two accounts both called “Kotak Bank” → “Which account is ‘Kotak Bank’?” with balances as chips). Intents: CREATE_TRANSACTION / INCOME / TRANSFER / SHARED_EXPENSE / LOAN / LENDING / SETTLEMENT / RECURRING / GOAL_CONTRIBUTION / UNKNOWN. Confirmation modes: ALWAYS (full card) / SMART (one-tap card for simple, full for high-risk) / AUTO (trusted quick save with undo; transfers/debts/splits/large always confirm). Local answers never re-call the model; duplicate signature guard; privacy filter applies to context while the typed sentence is passed verbatim so large amounts survive sanitization. Entry points: FAB/bottom-nav “Ask Wallnut”, Financial Intelligence, widget Quick Add, `wallnut://quick-entry`. **Pass 20 adds bulk entry** — several movements in one message → one verification row each (see the Pass 20 bullet below). 29 unit tests in `tests/quick-entry.test.ts`.
  - **Android home-screen widgets** (`react-native-android-widget` 0.22.1): four providers — Snapshot (2×2 safe-to-spend + today), Balance (4×2 net worth/available/safe), QuickAdd (4×2 expense/income/transfer + Ask Wallnut), Upcoming (4×2 next recurring bills). Config plugin in `app.json`; custom entry `index.ts` registers the task handler then imports `expo-router/entry`; headless task handler; `WidgetDataService` (`widget_snapshots` table, migration 0009) built from the canonical services; debounced refresh on every db-revision/settings change + on app start + Android’s 30-minute `updatePeriodMillis`; deep links (`wallnut://home|quick-entry|calendar|settings/widgets`) via native `OPEN_URI`; light/dark variants following the active accent; Inter bundled for widgets; Settings → Widgets (enabled, show amounts, default widget, launcher pin prompt). Widgets are `home_screen` only — amounts never on the lock screen (enforced at build time, stated honestly in settings).
  - **19 accents** in Appearance (added red, neon pink/purple/green/cyan/orange, lime, teal, sky, gold, orange, coral) and **calmer button feedback** (shallower press, no release overshoot).

* **Pass 17 (Wallet-style Records + per-category month-on-month)**:
  - **Transactions rebuilt as a Records statement**: header search + overflow menu, period sheet (7D/30D/12W/6M/1Y — the filter sheet still provides custom range), a Σ total strip, statement groups (day/week/month, auto-resolved from the period) with week subtotals, circular category icons with a reviewed badge, name › account › italic note rows with relative dates (Today/Yesterday) and red/green signed amounts. Statement Σ and group subtotals come from SQL (`summarizeTransactions`, `getDailyTransactionTotals`) with the same filters as the list, so paging can never distort them; transfers are excluded from totals unless the Transfers tab is active.
  - **Per-category month-on-month**: new `/category-trends` page (6M/1Y, this cycle vs previous, grouped bars, per-category sparkline rows, change pills, top movers) with a **month dropdown** — the cycle label is tappable and lists the current cycle plus the 24 before it (a "This cycle" chip resets) so any past month can be compared against the one before it; a MONTH ON MONTH card on category detail, and a **Category Trends dashboard widget** (registry + Spending preset + `DEFAULT_WIDGETS`; auto-placed once after the donut via `dashboard.categoryTrendsPlaced`, mirroring the safe-to-spend pattern). Buckets respect the `monthStartDay` cycle (SQL dates shift back `monthStartDay − 1` days) and refunds net into the month they landed in.
  - **Demo data fixed** (`seed.service.ts`): randomized amounts were authored in rupees but written into paise fields (100× too small — "Rapido −₹1.50"); all corrected to rupee scale, the current month clamps to today so the ledger has **no future-dated rows**, and the demo economy was rebalanced for the corrected scale (₹60k salary, one monthly ATM withdrawal, card payment tracking actual card charges) so no account drifts absurdly negative.
  - **Tests**: 159 green (14 new `tests/records.test.ts` cases for grouping/subtotals/month-cycle buckets); `tsc --noEmit` clean.

* **Pass 18 (category detail custom range + MoM month dropdown)**:
  - **Custom period on category detail**: the period strip gains a **Custom** chip — a From/To `CustomRangeSheet` (quick chips: last 7/30/90 days, this year; defaults to the last 30 days) that overrides the preset until another chip is picked. Every section on the page (spend stats, pace, subcategory split, merchants, trend, transactions) follows the range; the MONTH ON MONTH card keeps its own cycle picker. Same contract as Analytics.
  - **Month dropdown on the MONTH ON MONTH card**: the cycle caption is now a tappable pill (shared `MonthCyclePicker` — extracted from `/category-trends`, which was refactored to use it) listing the current cycle + the 24 before it in a `PickerSheet`; picking a past cycle re-anchors the card via `getCategoryMonthlyTrends({ anchor })` — number, change ("vs May"), bars and the "Previous · May 2026" row all retarget — with a "This cycle" chip to reset.
  - **Analytics bug fix**: applying a custom range left `period` untouched, so the range memo kept ignoring `customRange` (header stayed on the preset, nothing changed). `onApply` now sets both.

* **Pass 19 (UI revamp — botanical light theme + Home/Transactions/Insights)**:
  - **Theme**: default is now **light + `botanical` accent** (deep green #245C3E family) with a gray-green canvas (#F5F7F5), white cards, charcoal text (#18231D) and muted gray (#68736C); `themeVersion: 3` in `settings.service.ts` migrates the old magenta/dark defaults once and never touches an explicit user choice. The dark palette was retinted to match (green-tinted neutrals). New `heroGradient` token (`theme/palette.ts`) drives the dark-tonal green hero card.
  - **Chrome**: shared `AppHeader` (brand or title + subtitle, search, filter, review bell, account avatar → drawer) and `TopTabs` (sentence-case primary tabs with an accent underline); `BottomNav` is Home · Transactions · + · Budgets · Insights; controls went pill-shaped (`Chip` filled-accent when selected, `Button` pill, circular list icon tiles 36 px); `SectionHeader` is sentence case.
  - **Home** (`(app)/index.tsx`): brand header → TopTabs (Overview/Accounts/Insights) → greeting line → compact account-scope chips → widgets, reordered as status → spending → activity. `NetWorthWidget` is now the hero (dark green gradient card, white type, privacy eye, `PeriodPill`, change pill, `onDark` chart, assets/liabilities footer); new **`quick_actions` widget** (Add expense / Add income / Transfer / Budgets with labels); `IncomeExpenseWidget` (two `FlowTile`s + mini bars), `CategoryBreakdownWidget` (top-3 + Others progress rows), `RecentTransactionsWidget` (circular icons, dividers, chevrons). New `DEFAULT_WIDGETS` order — `net_worth, quick_actions, income_expense, category_breakdown, recent_transactions` — with `migrateDashboardLayout` matching the legacy v1/v2 default layouts so existing dashboards upgrade once.
  - **Transactions**: pill period control (`PeriodPill` + total on the right, `CompactPeriodSheet` still owns the presets + grouping), pill tabs (All/Expenses/Income/Transfers, horizontally scrollable), scrollable white statement cards with hairline dividers, circular category icons, amount + time/date + chevron on the right, and group headers as "Today"/"Yesterday"/"Wed, 14 Oct"/"Week 42"/"October 2026" (day groups drop the Σ subtotal). `rowTimeLabel` added to `utils/records.ts`.
  - **Insights** (`(app)/analytics.tsx` rebuilt): four `TopTabs` — Spending · Income · Net worth · Trends — over a period row of `PeriodPill` (incl. custom range) + a 7D/1M/3M/1Y `SegmentedControl` (now supports `value={null}` so non-segment presets don't fake a selection). Spending = total-spending hero (big number, change pill with arrow, daily bar chart) + one-line insight banner ("You spent X% more… mainly due to higher …") + category card with an **Amount / %** toggle, share bars and an "Others" row + top merchants. Income = income hero + income-source breakdown (same toggle) + income-vs-expenses grouped bars + subscriptions. Net worth = net-worth hero with the 1-year trend + health gauges + accounts donut/list. Trends = what changed, cash flow, pace & daily, money flow, merchants, budgets.
  - **Budgets** header switched to `AppHeader` (accent "+" action round button) with the hint below; icon tiles circular; "THIS PERIOD" → "This period".
  - **Verification**: `tsc --noEmit` clean, 159 tests green, web export rebuilt; screenshots `home.png`, `transactions.png`, `insights.png` plus tab/scroll passes (`.expo/screenshots/`, throwaway scripts) and a full dark-mode pass — light `390×844` and dark both verified. Rebuild: **`npx expo export --platform web`** then reload; the export bakes the theme defaults, so an old bundle will still show the magenta/dark theme.

* **Pass 20 (bulk quick entry, drawer performance, calendar library, toast redesign)**:
  - **Bulk AI quick entry**: a message with several movements (`,` / `;` / newline) goes through the **list** prompt (`analyzeQuickEntryBatch`) and lands on a per-row verification screen; every row edits name/amount/category/date/account locally, `Save all` writes them through the existing services in order (`executeQuickEntryBatch`) with a single undo, and fragments the model excludes (loans, splits, subscriptions) can be pushed into the single-entry flow with "Enter separately". One movement collapses into the classic flow; a failed list parse falls back to the single parser.
  - **Drawer**: opens without re-querying the ledger or re-rendering the destination list (`useDrawerStatus`-gated net-worth query + memoized rows/options + `freezeOnBlur`).
  - **Calendars**: every date picker and the ledger calendar are `react-native-calendars` through `src/components/ui/calendar.tsx`.
  - **Toasts**: save feedback is a card with a tone icon, heading + summary, Undo pill and a countdown hairline; action toasts auto-dismiss too.
  - **Verification**: 165 tests green, `tsc` clean, lint clean on all touched files, web export rebuilt; screenshots `home-batch.png`, `budgets-pass20.png`, `drawer-open.png`, `toast-save.png`, `quick-entry-pass20.png`.

* **Pass 21 (statement import P1 + dashboard quick actions + performance)**:
  - **Statement import is now staged, not written** (`services/import/staging.service.ts`, migrations 0010): a CSV
    preview becomes an `import_batches` row plus `import_drafts` rows; **nothing reaches `transactions` from a
    file**. The wizard's primary action is now **Review N transactions** (stage → `/import/[batchId]`), with
    “Import without review” kept as the fast path. Invalid rows are counted but never staged; possible
    duplicates stay staged but are unchecked by default (“fingerprint matched date + amount + merchant”).
    The Data screen lists any pending review (“Statement review waiting”), and the Financial Inbox carries it
    as one Action-required item.
  - **Review screen** (`src/app/import/[batchId].tsx`): one card per draft (checkbox, merchant, raw statement
    text, date, category, amount), per-row edit sheet (merchant, type, date, category, note), skip, bulk
    “Add N transactions”, “Clear them” for duplicates, “Later” survives navigation/restarts, “Abandon import”
    deletes the staged rows. Confirming writes through the existing transaction service (balances included,
    rows land as reviewed) and **deletes the staged statement data** once every row is resolved — retention
    default, no opt-in needed. A batch fully resolved marks itself committed; a deep link falls back to the
    dashboard when there is no history to pop.
  - **Merchant memory** (`rememberMerchantForCategory`): a category correction can save “Always suggest this
    category” → a **suggest-mode rule** (`rules.mode`) + merchant alias. Suggest rules never apply on manual
    entry or imports — they preselect on the next import and say where the suggestion came from (“From
    ‘Remember Amazon’”). Apply-mode rules behave exactly as before; the rule engine gained
    `partitionRulesByMode` (pure, unit-tested).
  - **Capture source**: `transactions.capture_source` (`manual | csv | json | ofx | pdf | sms | notification |
    widget | ai`, backfilled `manual`) + `import_batch_id`. Records rows show an “Imported / From SMS / …”
    badge, and the filter sheet has a **Source** block (Imported / Manual entry / Needs review).
  - **Backup/privacy**: `import_batches`/`import_drafts` are wiped on restore but **excluded from backup
    files** (`VOLATILE_TABLES`) — raw statement text never travels in a backup.
  - **Dashboard quick actions** (`quick_actions` widget): Add expense · Add income · Transfer · **Import**
    (→ `/data`), exactly the reference layout. `ensureQuickActionsWidget()` places it immediately under the
    net-worth hero for dashboards that lack it (and moves it above Safe-to-spend when that card was
    auto-placed between them — the old Pass 11 order), once, without touching a deliberately rearranged
    dashboard. `ensureSafeToSpendWidget` now anchors after the quick actions when they exist.
  - **Performance pass** (the lag complaint): `useQuery` is **stale-while-revalidate** — a re-run (any write,
    any focus refresh) no longer flips `loading` back on, so cards never flash a spinner/layout jump for data
    that is already on screen; `notifyDbChanged` **coalesces writes within a tick** (a multi-write save used to
    re-run every subscriber once per write); the Home screen's widget tree is memoized against the widget rows
    + account scope and the minute clock moved into a `GreetingLine` child (it used to re-render every widget
    every minute); `LineChart`/`BarChart`/`DonutChart`/`Sparkline`/`FlowBars` are `React.memo`ized.
  - **Verification**: `tsc --noEmit` clean, **173 tests** green (8 new: rule partitioning, suggest-never-applies,
    suggestions never written silently, capture-source mapping, staged category precedence), lint clean on all
    touched files, web export rebuilt. `scripts/verify-statement.mjs` (19 checks) drives the whole flow in
    headless Chrome — fixture CSV → map → preview → stage → edit sheet + merchant memory → inbox item →
    commit → ledger badge → saved rule — and screenshots `home-pass21.png` (quick actions under the hero),
    `statement-review.png`, `statement-edit.png`, `inbox-statement.png`, `transactions-imported.png`,
    `rules-merchant-memory.png`.

* **Pass 22 (Home polish — scope bar, blobs, charts, long-press fixes)**:
  - **Top tabs removed from Home** (Overview / Accounts / Insights). The bottom nav + the drawer remain
    the navigation; the dashboard is a single scroll again.
  - **Account scope bar rebuilt** (`components/AccountScope.tsx`): one tinted pill per account showing its
    **live balance** (account colour as the dot/border, liabilities in red), an **All accounts** pill with the
    combined balance, and a dashed **Add account** pill that opens `AccountEditor` in place — add an account
    without leaving the dashboard. **Long-press any pill** for quick actions (Open account / Adjust balance /
    Edit account / Scope dashboard here) with haptic feedback; the sheet is also where "Scope dashboard here"
    lives, so the pills stay single-tap for scoping.
  - **Long-press was genuinely buggy on Records**: rows were wired to **two** long-press systems
    (`SwipeableRow`'s gesture-handler recognizer *and* the row's own `Pressable`), which double-fires or
    swallows the gesture on Android. The duplicate path is gone — the row's Pressable owns long-press
    (multi-select), the pan gesture only swipes. Bonus: the per-row Pan recognizer is now memoized, so a
    500-row list stops rebuilding one gesture object per row per render. The header menu's long-press
    privacy toggle now confirms with a toast ("Amounts hidden — long-press again to show").
  - **Glass/gradient theming** (`components/ui/backdrop.tsx`): soft radial **colour blobs** (accent /
    positive / tertiary) behind the top of Home — dark-mode aware, pointer-events off, one small SVG.
  - **Charts**: donut slices get **round caps + gaps** (reads as separate petals, tiny slices stay visible as
    dots); bars get **vertical gradient fills** (primary + secondary). LineChart already had the gradient area.
  - **Performance**: `renderWidget` caches each widget's parsed config per row (WeakMap) so the dashboard hot
    path stops re-parsing JSON; the Records `FlatList` is tuned (initial 8 / batch 8 / window 9, clipped
    subviews on Android) on top of Pass 21's stale-while-revalidate + coalesced bumps.
  - **Verification**: `tsc` clean, 173 tests green, web export rebuilt; screenshots `home-pass22.png`
    (tabs gone, balance pills, add-account), `scope-actions.png` (long-press sheet), `scope-add-account.png`
    (editor from Home), `analytics-via-nav.png` (gradient bars), `records-longpress.png` (multi-select via
    long-press). APK rebuilt: `wallnut-2026-10-16.apk`.

* **Pass 23 (drawer/navigation fix)**:
  - **Budgets moved into the drawer shell** (`src/app/budgets/index.tsx` → `src/app/(app)/budgets.tsx`). It was a
    root-stack screen pushed above the drawer, so the header menu button did nothing there and the bottom nav
    disappeared. It is now a registered drawer screen: menu opens in place, bottom nav stays visible, and the
    drawer highlights it.
  - **Menu works from pushed screens**: `components/drawer-bridge.ts` registers the drawer navigator from
    `DrawerContent`. When `HeaderMenuButton` has no `openDrawer` (any root-stack screen), it requests a deferred
    open and `router.dismissAll()` returns to the drawer shell, which opens the drawer when it regains focus.
  - **Verification**: `tsc` clean, 173 tests green, ESLint clean on touched files. Web export not rebuilt on this
    device (no Chrome / limited RAM) — visually verify with `npx expo export --platform web` + `verify-web.mjs`.

* **Pass 24 (UX pass — drawer everywhere, shape, settings, gradients)** — landed:
  - **Drawer everywhere**: `DrawerContent.tsx` now exports a reusable `DrawerMenu` (used by both the native drawer
    and the new root-level `GlobalDrawer` modal). `HeaderMenuButton` opens the native drawer in the `(app)` shell
    and the overlay everywhere else, so settings/detail screens keep their place in the stack. Menu buttons were
    added to `ScreenHeader` and the custom settings/transaction/import headers; the `drawer-bridge` deferred
    `dismissAll()` hack was deleted. Active rows now follow `usePathname()`.
  - **Shape setting**: `appearance.cornerStyle: 'round' | 'boxy'` (default `round`, migration to `themeVersion 4`).
    `theme.radius` is built with `radiusFor(cornerStyle)`; boxy collapses card/input corners while `radius.full`
    stays circular. FAB/QuickAdd/onboarding hard-coded radii moved onto tokens.
  - **Settings simplification**: the Settings hub dropped the duplicate Manage group and uses `ScreenHeader`;
    Appearance is now Preview → Theme → Accent → Shape → Text & motion → Advanced (Presets removed, accents are a
    compact swatch grid, one live preview).
  - **Seamless gradients**: the third blob no longer clips at the backdrop's bottom edge; the backdrop now also
    appears on Records, Insights and Budgets; brand/hero gradients gained a middle stop.
  - **Verification**: `npm run typecheck` clean; 173 tests green. ESLint reports no new errors on the new/changed
    core files (only pre-existing react-hooks v6 findings elsewhere). No web/device visual pass on this machine
    (no Chrome, low RAM) — check the next CI APK on-device.

* **Pass 25 (Wallnut 2.0 overhaul — 2026-11-02)**:
  - **Design system**: default theme is now the reference's near-black canvas (`#090B0F`) with the indigo primary (`#8B8CFF`) and fixed semantic tokens — success `#22C55E`, danger `#EF4444`, warning `#F59E0B`. Appearance now exposes “Primary colour” swatches and a “Semantic colours” preview. Existing light/botanical defaults migrate once; explicit dark/light/accent choices are preserved. Drawer BETA badge removed; version reads v1.0.
  - **Navigation**: bottom nav is Home · Transactions · Budgets · Insights · More, driven by the actual drawer routes; the create action is a raised floating button above the nav. Removed the artificial 60–160 ms navigation delays. Drawer destinations regrouped (Overview/Money/Understand/Tools/App) and relabelled “Insights”.
  - **Drawer performance**: the net-worth snapshot is prefetched while idle and cached; opening the drawer never starts a SQLite query during the slide animation. Home's review badge now uses `reviewQueueCount()` (one aggregate) instead of `getReviewQueue(50)` (which ran a duplicate lookup per row on every DB revision).
  - **Insights rebuilt** (`(app)/analytics.tsx`): Overview / Categories / Trends / Merchants, one selected date range, explicit “both dates included” caption, per-tab empty states. Overview has income, spending, net cash flow, trend, one deterministic observation, net worth for the selected range and budget focus. Categories has Spending/Income toggle, donut + ranked bars, share, previous-period change and budget progress; every category drills into detail/ledger. Trends compares current vs previous period, “what changed”, pace/daily stats, weekday, accounts. Merchants ranks by net merchant spend, search, count/average/share and drill-down.
  - **Category correctness**: child detail now aggregates the child only (`grouping: 'exact'`) instead of showing the parent rollup; `getCategoryStats` nets refunds and compares the previous period; child breakdown rows now carry previous totals/changes; deletion reassigns transactions, split allocations and budgets before archiving, and refuses to delete when there is no safe fallback (no silent history loss). Duplicate names are case-insensitive; category moves cannot create cycles/cross-type parents.
  - **Merchant correctness**: merchant totals are net of refunds; `getMerchantOverview` uses ALL period spending as the share denominator (so shares reconcile even with merchantless rows); merchant detail has category mix, net/refund summary, share, month trend, refund-aware transactions and a ledger filter. “Merchants” now explains merchant vs category vs account and separates name cleanup from analytics.
  - **Export repaired**: CSV has a UTF-8 BOM, stable documented columns, currency-correct signed decimals and spreadsheet-formula escaping; JSON is a versioned report with splits/tags and integer minor units. Export screen has CSV/JSON choice, All/This month/Last month/30 days/Custom range, a live record count, progress and honest failure/empty/unsupported-share states. `saveAndShareFile` verifies the file exists with bytes before reporting success. Unit tests cover serialisation, formula escaping and a 1,500-row export; browser test downloads and parses both formats.
  - **Amount calculator**: pure tokenizer/shunting-yard evaluator (`utils/calculator.ts`, no `eval`) with operator precedence, brackets and unary minus; a calculator sheet in the expense/income composer applies the result to the amount field only. Tests cover precedence, unary, rounding, divide-by-zero and invalid input.
  - **Transaction safety**: the composer has a ref guard against same-tick duplicate saves; attachment/settings failures after the ledger write no longer surface as “save failed” (which invited duplicate retries). Verified in headless Chrome: double-click save created one row and it persisted across reload.
  - **Daily notification**: Settings → Notifications now has a daily check-in (default on at 21:00, five preset times) scheduled with a repeating `DAILY` local trigger. The Android channel is created **before** requesting permission (the Android 13 prompt requires a channel), and daily scheduling is independent of the reminder engine. `SCHEDULE_EXACT_ALARM` added to `app.json`. Device delivery still needs an Android rebuild + permission check.
  - **Verification**: `tsc --noEmit` clean, 180 unit tests green (7 new), web export built. A browser pass covered home → bottom nav → Insights Categories/Merchants → merchant detail → native drawer → GlobalDrawer search → calculator → real CSV/JSON downloads (files parsed) with zero production console errors. The final dashboard-only polish (Money owed/Subscriptions compact cards, chart transform warning, BETA removal, duplicate Drawer.Screen removal) was checked with `tsc` and a dev-server boot; no production rebuild was run afterwards because the user asked CI/GitHub to own builds. Full lint still has the pre-existing ~56 errors (`react-hooks/set-state-in-effect`, mostly older screens); touched files add none.

* **Pass 26 (Android sheet/modal reliability — 2026-11-07)**:
  - **Root cause**: every dialog in the app was React Native's native `Modal` with Reanimated styles inside it. On Android + the new architecture this is a known broken combination (`react-native-reanimated#6659`): the Modal window can get a corrupted height, so sheets open squashed, invisible or not at all — web was unaffected, which is why it only reproduced on the phone. Stacking two native `Modal`s (filter → account picker → date picker, or an editor → delete confirmation) was a second source of failures because Android only reliably hosts one dialog window at a time.
  - **One sheet engine**: `src/components/ui/sheets.tsx` `BottomSheet` now wraps `@gorhom/bottom-sheet` 5.2.14 (`BottomSheetModal` + `@gorhom/portal`), mounted once through `BottomSheetModalProvider` in the root layout. There is **no native `Modal` window** anymore: sheets are ordinary portal views inside the app root, so they cannot be corrupted by window sizing and any number can stack. The public API (`visible`, `onClose`, `title`, `footer`, `maxHeightRatio`, `bare`) is unchanged, so all ~127 call sites moved without edits.
  - **Nested sheets**: `stackBehavior="push"` keeps the parent filter sheet open underneath an account/category/tag picker or date picker — closing the child returns to the parent without a minimize/restore animation race (the `switch` behavior was flaky on the web check as well). The filter's multi-select pickers now have a **Done** footer so it is obvious how to return with several accounts/categories/tags selected.
  - **Android back + keyboard**: the portal is not a native window, so `BottomSheet` registers `BackHandler` while open (top-most sheet first) and uses the library's `interactive` keyboard behavior with `android_keyboardInputMode="adjustResize"`. Dynamic sizing caps at the previous `maxHeightRatio` and the pinned footer stays visible. `GlobalDrawer` also dropped its native `Modal` for a plain root overlay (with back-button handling), leaving the app with **zero** RN `Modal` windows.
  - **Verification**: `scripts/verify-modals.mjs` (33 checks) drives plus button → quick-add sheet → close, quick-add → expense composer, global drawer over a pushed Settings screen, filter sheet → nested account picker → nested date picker → apply, and view-options → filter in one tick. Two consecutive full runs pass. `tsc --noEmit` clean, 180 unit tests green, web export rebuilt; screenshots `modal-quick-add.png`, `modal-filter.png`, `modal-filter-picker.png`, `modal-filter-date.png`, `modal-global-drawer.png`. A device APK rebuild is still required to confirm on Android hardware (no emulator on this machine), but the failing component (native `Modal`) is no longer in the code path.

* **Pass 27 (Material 3 Expressive overhaul — 2026-11-07)**:
  - **Research (official sources)**: M3 Expressive is an evolution of M3, not “M4” — 14 expressive components, spring-based motion physics (spatial + effects springs, fast/default/slow), emphasized typography, a 35-shape library with morph, and richer color. I/O 2026 adds the expressive layout system, an 8dp spacing system, expressive lists/menus/search, and Compose-first Android. Material Web exists but this app is React Native + react-native-web, so Wallnut implements the **system tokens** natively rather than importing `@material/web` components. Sources: `m3.material.io/blog/building-with-m3-expressive`, `m3.material.io/blog/whats-new-at-io26`, `m3.material.io/foundations/design-tokens`, `m3.material.io/styles/color/roles`, `m3.material.io/styles/motion/overview`, `m3.material.io/components/*`, `m3.material.io/develop/web`.
  - **Tokens**: new `src/theme/m3.ts` is the single source of truth — full M3 color-role type, shape scale (4/8/12/16/28/32/48/full), 8dp spacing scale, component sizes (48 touch target, 64 app bar/nav bar, 56 search bar, 32 chip), the M3 type scale and expressive/standard spring schemes. `theme.m3` exposes `color`, `shape`, `spacing`, `size`, `type`, `motion`; `theme.colors` remains a mapped compatibility layer so old screens keep working.
  - **Color**: `src/theme/material.ts` now generates the missing roles (`surfaceVariant`, `surfaceDim`, `surfaceBright`, `inversePrimary`, `scrim`, `shadow`); `src/theme/palette.ts` maps every legacy token onto M3 roles. Material 3 tonal is the **default** palette (`themeVersion 6` migrates existing installs once; explicit choices after that are preserved). Semantic money colours (positive/negative/warning) are identical in every palette and are unit-tested.
  - **Type**: `buildM3Typography` implements the official scale; Wallnut runs it at **92% density** (`theme.tsx`) because the finance UI is data-dense — this fixed the “everything is too large” feedback. The old variant names (`title`, `body`, `bodySmall`, `caption`, `label`…) now resolve to M3 roles, so every screen shrank without edits; new code should use `theme.m3.type` or the M3 role names directly.
  - **Shape/spacing**: `radius.ts` and `spacing.ts` now follow the M3 scale. Cards/lists/buttons/chips/sheets/inputs/FAB/nav use `theme.m3.shape`; hard-coded radii were removed from the touched components.
  - **Components**: `controls.tsx` — M3 filled/tonal/text/error buttons, filter chips, connected-button-group segmented control (fixed indicator **overflow**: the indicator now measures the inner track and is clipped), linear progress, and a custom **M3 switch** (React Native's `Switch` fell back to browser teal/pink on web). `layout.tsx` — M3 filled/elevated/outlined cards, navigation-drawer-style list groups, 56/64dp rows, M3 section headers, 64dp top app bar with 48dp actions. `AppHeader`, `HeaderMenuButton`, `BottomNav` (flexible floating nav with secondary-container active indicator), `QuickAddFab` (primary-container FAB), `ui/sheets.tsx` (28dp top radius, surfaceContainerLow, M3 search field, filled text fields), `feedback.tsx` (inverse-surface snackbar with countdown), `Calendar` (`PickerDayCell` + redesigned `LedgerDayCell`), `PeriodPicker`, `AccountScope`, `AmountKeypad`, `AmountCalculator`, `DrawerContent`, `ScreenHint`, `AiInsightCard`, Home quick-action/flow tiles, transactions filter/bulk bars.
  - **Web phone frame**: `src/components/PhonePreviewFrame.tsx` centers the web build in a **392dp** phone frame (testID `phone-preview-frame`); native is untouched. All screenshots are now at realistic phone width with dark mat gutters.
  - **Navigation**: the bottom navigation is rendered **once at the root** (`RootBottomNav`), so it stays visible on pushed screens (Settings, detail, composer). Shell tabs use `router.navigate`; tabs from a pushed screen use `router.dismissTo`. Screen bottom padding/fixed bars were lifted by 72dp (composer, quick entry, shared expense, AI input) so the nav never covers controls.
  - **Back policy**: `AndroidBackTrap` — Home: first back shows “Press back again to exit”, second within 2s exits; every other route: navigator pops, and if there is no history (deep link / replaced route) it goes Home instead of closing the app. The native drawer mirrors its open state into `ui.store.nativeDrawerOpen` so the trap defers to the drawer. `WallnutDrawerContent`/`GlobalDrawer` now use `router.navigate` (push) for Settings and other pages — `dismissTo` was **replacing** Home, so Android back had nothing to pop.
  - **Verification**: `scripts/verify-m3.mjs` (14 checks: phone frame, drawer Settings push + back, bottom nav on pushed screens, segmented-control geometry, date-picker calendar, ledger calendar, compact type) and `scripts/verify-modals.mjs` (33 checks) — both pass 14/14 and 33/33. `tsc --noEmit` clean, 185 unit tests green (5 new M3 token tests), web export rebuilt. Screenshots: `m3-phone-frame.png`, `m3-segmented.png`, `m3-calendar.png`, `m3-ledger-calendar.png`, `appearance-m3.png`, `accounts-m3.png`, `home-m3.png`, `transactions-m3.png`, `insights-m3.png`, `budgets-m3.png`, `settings-m3.png`, `composer-m3.png`.
  - **Remaining**: see §11 for the component/screen status board and the exact next steps. The biggest remaining items are the rest of the custom inner cards (analytics metric tiles, AI monthly review, forecast, settle sheet, account editor), the composer's custom header, reports/detail headers, onboarding/lock screen, tablet navigation rail, and a device APK pass for the back policy, switches and keyboard.

* **Pass 28 (UI consistency, Material library, chart settings — 2026-11-16)**:
  - **Latest Material library**: `react-native-paper` 5.15.4 (latest stable, published 2026-11-02) installed through `npx expo install`. New `src/components/ui/paper.tsx` maps the app's M3 roles into Paper's MD3 theme (color roles, elevation levels, shape roundness, Expo vector icons). `Button` and `M3Switch` now use Paper internals; the wrapper API and geometry stayed the same. The 6.0.0-alpha line is deliberately not shipped.
  - **Chart settings**: new `charts` settings group and `Settings → Charts` page (`src/app/settings/charts.tsx`) with a live preview. Options: trend style (line/area/bars), colour source (theme/category), grid, average line, markers, tooltips, animation, donut/pie, centre total, point budget (60/120/240), reset. Legacy `appearance.chartColors: 'category'` migrates once.
  - **Charts honour settings**: `useChartSettings` feeds `LineChart`/`BarChart` (grid/average/markers/tooltips/animation + even downsampling with first/last preserved and tap index mapping) and `DonutChart` (pie/donut, centre total). New `MiniLineChart`, `MiniBars`, `BarList`, `ChartLegend`; Insights weekday bars use the shared primitive. Per-widget configure sheet exposes Global/Line/Area/Bars + average + grid for `spending_trend` and `net_worth_trend`.
  - **Navigation consistency**: one drawer implementation (root `GlobalDrawer`) for every screen; native drawer edge-swipe disabled; explicit X + backdrop/back close; drawer state resets on route change. `RootBottomNav` renders only on `/`, `/transactions`, `/budgets`, `/analytics` via `utils/routes.ts`; FAB follows. New `SwipePager` on Insights tabs (parent ±32 px, charts keep ±8 px scrub priority).
  - **Original complaints fixed in the same pass**: Home hero trend restored (`MiniLineChart`); toasts no longer stack/spring-jump (single snackbar, fade); Insights range persists into category/merchant/ledger detail (`from`/`to` params, merchant gained a custom range); header bell opens a real notification panel (inbox-derived, daily check-in, top items, inbox/settings actions); composer gained a natural-language "Describe it" fill and the AI suggestion privacy gate was fixed; Android widgets derive their palette from the same M3 tonal generator.
  - **Verification**: `tsc --noEmit` clean, 185 tests green, web export rebuilt. `verify-m3` updated to the new contract (bottom nav hidden on pushed screens) and passes 14/14; `verify-modals` passes 33/33; screenshots `home-current.png`, `charts-settings.png`, `composer-paper.png`. Device APK pass still required for Paper controls, widgets, back and keyboard.

* **Pass 29 (DESIGN.md v1.0 redesign Phases 1–9 — 2026-12-21)**:
  - **Design system**: `src/theme/design.ts` is the single token source (contract palette light/dark + AMOLED overrides, accent/wallpaper mapping with contrast fallback, spacing, shape round/boxy, type roles, component sizes, motion timings, responsive layouts). `theme.design` exposes it to every screen; all legacy `theme.colors/spacing/radius/m3`, `GradientBlobs` and raw hex styling were removed from `src/` (decorative `ui/backdrop.tsx` deleted).
  - **Shared primitives**: `AppBar`, `Section`, `MetricPanel`, `StatusLabel`, `Field`, `LedgerRow` (40 icon, 12 gaps, 96 dp auto-stack, 56/68/compact 60), `PrivacyBoundary`, `SkeletonBlock`; `ChartFrame`/`ChartLegendRow`; `ScreenHint`; `ScreenHeader`; contract `Field`/`AmountField`/`FormSheet`/`PickerSheet`/`DatePickerSheet` on the portal `BottomSheet`; `Gauge` (single focused gauge, timing not spring) and `AnimatedMoney` (no count-up); `charts.tsx` (line 2.5 stroke + zero reference when crossing zero, token tooltip, 8 dp BarList/FlowBars tracks, contract tokens everywhere); `AmountKeypad` 3-col/8-gap/52 dp labeled delete + `AmountDisplay`; `AmountCalculator` tokenised; `SettleSheet`, `confirm`, `NotificationPanel`, `AiInsightCard`, `AiMonthlyReview`, `QuickEntryBatchRow`, `ScreenHint` tokenised.
  - **Layout width bug fixed**: `useDesignLayout` now reads the measured app viewport (`DesignWidthProvider` from `PhonePreviewFrame`) so the 392 dp web phone frame gets its 16 dp gutter and real pair/agenda decisions instead of the desktop window width.
  - **Phase 4** (WALLN-40): Transactions contract rebuild + FilterSheet live match preview (`Show N transactions` via `countTransactions`) and tokenised view options/bulk bar; composer contract pass (type-first, calculator, single numeric surface collapsing while typing, More details, populated optional fields revealed on edit, transfer validation, ref-guarded save, failure keeps draft + inline Retry, SplitSheet with shared `AmountField` and remainder beside heading); Calendar §08 rewrite (single month row + month picker, 7-column dot grid with labeled Income/Spending/Scheduled legend, no amounts in cells, date-grouped agenda fallback below 336 dp usable width, selected-day ledger below, today outline).
  - **Phase 5** (WALLN-41): all 20 screens migrated — Accounts (focal net worth + plain breakdown; 8 dp utilisation tracks), Account detail (focal balance/outstanding; card/investment panels; ChartFrame history), Account groups, Reconcile (draft-keeping commit), Budgets (focal left-this-period, rows with capped 8 dp track + labeled pace + exact overage), Budget detail (focal overage with labeled pace marker), Goals (linear tracks, no ring stacks), Goal detail, Money owed, New debt (inline retry), Person, Shared overview/group/expense detail/composer (plain sections, 48 dp select rows, anchored commit footer, inline failure Retry), Recurring (Overdue/Due soon/Later + always-visible Post/Skip with date context + annualised estimate), Installments (grouped rows, paid track, details sheet), Investments (manual-valuation qualifier + dated valuations), Shopping (single itemised expense preview before convert).
  - **Phase 6** (WALLN-42): Insights four-tab Analysis rewrite (plain-language focal comparison, signed metric panels, ChartFrame charts with privacy masks, ranked plain rows, all queries/drill-downs intact), Category detail (focal summary, budget pace card, MoM card with `MonthCyclePicker`, ranked subcategories/merchants, LedgerRow transactions), Category trends, Merchant detail, Reports hub grouped by question + all eight reports (Outlook focal safe-to-spend + linear share track replacing Gauge, ForecastCard, balance/credit/assets composition, monthly review with `AiMonthlyReview`, spending trend/pace/merchants).
  - **Phase 7** (WALLN-43): Transaction detail, Import review (progress, "No records saved yet", duplicates/invalid labels, edit sheet, Add/Clear/Abandon), Inbox (title shortened to "Inbox", urgency groups, priority words, next actions), Review (reason groups, duplicate pairs, visible controls), DataScreen wizard (step labels, mapping/preview, export format/range/scope + privacy notice, restore preview sheet + confirm, separated danger zone), Merchants, Categories, Rules (apply/suggest mode + priority), Templates, Tags, AI assistant (facts first, sharing-level note, disabled banner, no repeated key prompts, manual retry only), Quick entry (batch rows via existing `BatchRow`, anchored footer lifting for keyboard, failed rows retry only unsaved), Onboarding (3-step wizard with step words/progress bar, 560 dp column, persistent footer action), 10 settings pages (Preferences template, live chart preview, all store updates preserved), Android widget brand header sentence case (no letter-spacing).
  - **Phase 8** (WALLN-44): lock surfaces (opaque canvas `LockScreen`, token PIN dots/keys 3-col/8-gap/52 dp/labeled delete, biometrics 48 dp), contract `PinPad` reused by security PIN sheet, `FormSheet` footer/fields, `PickerSheet` tokens + `hexToRgba`, confirm sheet tokens, overflow/sheets call sites audited.
  - **Verification**: `npm run typecheck` clean; `npm test` 198/198; web export rebuilt and served on :8081; `verify-m3` 14/14; `verify-modals` 33/33 (apply step now clicks `Show …`); `verify-notifications` 10/10; `verify-lock` 8/8 (updated switch lookup to `role="switch"`); new `scripts/verify-phase9.mjs` 21/21 (privacy Home/Insights, dark + AMOLED true black, 320 dp + agenda calendar + Extra-large text, 600/840 panes, `₹1,23,45,678.99` + long merchant composer, no console errors); `scripts/capture-screens.mjs` 50/50 static routes with markers captured to `screenshots/01-home.png … 50-onboarding.png`; detail drill-down smoke 11/11 (`phase9-*-detail.png`). Full record + **Unverified** items (Android hardware/widgets/keyboard/back/TalkBack, 10k-row perf trace, landscape keyboard, 412×915) in `DESIGN_CHECKLIST.md`.

* **Pass 31 (Transaction Inbox P2 — PDF statement import, review split/transfer, privacy controls — 2026-12-22)**:
  - **PDF statement import (P2)**: new `Import PDF statement` row (and PDF files dropped into the CSV/OFX picker are detected by name/MIME). Text is extracted on-device through the platform bridge `services/import/pdfText` — `pdfText.web.ts` dynamically loads `pdfjs-dist@6.5.438` legacy build + worker module as on-demand web chunks (worker runs on the main thread via `globalThis.pdfjsWorker`; no CDN, no separate worker URL, nothing fetched from the network) and reconstructs text lines by y/x coordinates; `pdfText.native.ts` uses `expo-pdf-text-extract@1.1.0` (Apache PDFBox on Android, PDFKit on iOS). Password-protected PDFs raise a dedicated password sheet (`PdfPasswordSheet`) whose value lives only in local component state for that read — never persisted, logged or sent anywhere; incorrect passwords stay in the sheet with an inline error. Scanned/no-text PDFs and damaged files fail with honest messages; the original file is never copied into Wallnut. Web export adds lazy `pdf/*.js` + `worker-*.js` chunks to the web build only; Android export resolves the native bridge (`9.2 MB` hbc) and `expo-pdf-text-extract` autolinks and compiles against SDK 57 (`:expo-pdf-text-extract:compileDebugKotlin` BUILD SUCCESSFUL).
  - **Confirm columns + saved per-bank layouts (parser hardened for different banks)**: `utils/pdf-statement.ts` is a pure, 17-test parser over extracted lines. It detects the table header keywords (Date, Description/Narration/Payee, Reference, Withdrawal/Debit, Deposit/Credit, Amount, Balance), suggests the layout name from the statement header, and auto-detects date order (unambiguous dates like `12/25/2026` pick Month/Day; ISO picks Year/Month/Day; otherwise Day/Month), amount columns (separate debit & credit vs one signed amount) and a running-balance column, inferring the row shape when no header is recognised. It handles a leading serial-number column before the date (`1  01 Dec 2026 …` or `#` headers), day-first/month-first/ISO/named-month (`01 Dec 2026`, `01/DEC/2026`, `Dec. 01, 2026`) and compact (`01Dec2026`) dates, currency prefixes, parentheses, trailing minus, Dr/Cr/DB markers with or without dots, and transaction blocks split across multiple text lines (wrapped description/reference OR amount/balance lines are reassembled before parsing). Dated opening/closing balance rows are skipped as summary rows; wrapped narration lines are folded in; opening/closing balances and statement period feed reconciliation (honest `Can't reconcile` otherwise). Direction is resolved from explicit sign/parenthesis/Dr-Cr first, then the running-balance delta (with a mismatch warning), else a conservative expense fallback that is called out in warnings. Confirming with Preview import upserts a `PdfStatementTemplate` into the new `statements` settings group keyed by a stable header signature (brand/title text with dates/periods/account/customer/address lines stripped + table column shape, so month-to-month files from one bank match and another bank starts fresh automatically; cap 20); the next statement from that bank opens with “Saved layout applied — <name>” and the confirmed options prefilled. Privacy: no PDF original is ever stored; only staged drafts exist until review and they are deleted on resolution/abandon.
  - **Import review sheet: split & mark as transfer**: migration `0012` adds `import_drafts.transfer_account_id` + `import_drafts.splits` (JSON). The review edit sheet now owns its nested pickers and adds a **Transfer** row type with an “Other account” picker (direction-aware: a debit moves money from the draft account to the picked account; a credit moves it from the picked account into the draft one) and a **Split across categories** flow reusing the shared `SplitSheet` (extracted from the composer into `components/SplitSheet.tsx`). Splits must sum to the row amount before saving and are written as `transaction_splits` rows in the same SQL transaction as the confirmed transaction (`insertImportedTransactions`); transfers persist as real transfer rows (isTransfer + destination, category cleared, balances updated for both accounts, never counted as spending). `draftSignedAmount` projects transfer drafts by their original sign so reconciliation stays exact after edits; the review row shows “Transfer with <account>” / “N splits”; confirming validates transfer destination (different account) and split totals. Reconciliation projection still counts every checked staged row.
  - **Privacy & retention controls**: `Settings → Security & privacy` gains a Statement imports group — “Originals are never kept” (files read on device and discarded, passwords never stored/logged, no upload), staged statement data list with per-import “Delete” (delete everything from that import) + “Delete all staged data”, saved PDF layouts list + delete, and import history count + delete (removes completed `import_batches` metadata and clears `transactions.import_batch_id`, keeping the ledger rows and their imported label). Committed import metadata is scrubbed of account number/bank ID when a batch resolves (`refreshBatch`), and staging tables remain excluded from backups/cleared on restore. The review screen's Abandon import remains the per-import destructive action; `getStatementDataSummary`, `deleteAllStagedImportData`, `purgeImportHistory` back the controls.
  - **Rules wording**: the per-rule mode switch now reads **Suggest only / Apply silently** in the editor and list labels (“Applies silently” / “Suggests only”), making the explicit opt-in to silent application clear.
  - **Verification**: `npm run typecheck` clean; `npm test` **230/230** (15 files; `tests/pdf-statement.test.ts` 17 tests incl. serial-number + month-name layout, US month-first auto-detection, wrapped amount blocks, dated opening/closing rows, stable signatures and date/money token variants + transfer row test in `tests/statement-import.test.ts`); web export rebuilt; new `scripts/verify-pdf.mjs` **81/81** with zero console errors (screenshots `phase9-pdf-columns`, `phase9-pdf-preview`, `phase9-pdf-review-matched`, `phase9-pdf-edit-sheet`, `phase9-pdf-split`, `phase9-pdf-review-split`, `phase9-pdf-review-transfer`, `phase9-pdf-imported`, `phase9-pdf-detail-splits`, `phase9-pdf-detail-transfer`, `phase9-pdf-layout-reused`, `phase9-pdf-signed-layout`, `phase9-pdf-serial-layout`, `phase9-privacy-statements`). Existing regressions re-run: `verify-m3` 14/14, `verify-modals` 33/33, `verify-notifications` 10/10, `verify-lock` 8/8, `verify-phase9` 21/21, `verify-ofx` 32/32, `verify-statement` updated (dynamic recent dates, current review copy, aria-label edit opener) and passing. `verify-statement.mjs` had been stale since the redesign (old review copy + old edit label + fixed October dates).
  - **Follow-up (2026-12-22, user real-statement report)**: the Confirm PDF columns screen showed 0 rows for a statement whose table has a leading `#` row-number column + `01 Dec 2026` month-name dates. Fixed by optional serial-column skipping before the date, month-name/compact/named dates, and block assembly (wrapped description/reference/amount continuation lines). Also hardened for other banks: auto date-order inference, broader header/date/money token variants, dated opening/closing row skipping, header-less shape inference, and month/address-independent saved-layout signatures. Synthetic-fixture tests added; user's actual statement was never requested, copied or committed — statements stay on-device (per `AGENTS.md` rule: no local APK/prebuild/Gradle builds, verify via unit tests + web preview only).
  - **Honest gaps / Unverified**: no encrypted PDF fixture exists in the repo, so the password prompt's success path was not browser-verified end-to-end (wrong/no-password error mapping and the sheet UI are covered by code + typecheck; PDFBox/pdf.js password APIs are used as documented); Android/iOS native extraction on real hardware (PDFBox/PDFKit output spacing vs pdfjs line reconstruction) is **Unverified** until the next device APK; a bank PDF with unusual encoding/columns may need the date-order/amount/balance options or manual review edits. Added `expo-pdf-text-extract` (native) and `pdfjs-dist` (web) dependencies — the next APK build needs `npx expo prebuild` (CI does this automatically; native module compiled locally against SDK 57 but no full APK was built in this pass). No changes to financial math beyond transfer/split writes through existing services; imports still never touch the ledger before confirmation.

* **Pass 33 (Subscription intelligence — on-ledger engine, review screen, Inbox — 2026-12-22)**:
  - **Decision (user):** prices are analysed **on-ledger only** — no external/free pricing API. Research found no reliable free official pricing API; catalog list prices differ from what the user actually pays (plan/tier/tax/region) and sending subscription names off-device breaks the local-first promise.
  - **Pure engine** (`src/utils/subscriptions.ts`, `tests/subscriptions.test.ts` 13 tests): matches each expense subscription schedule to its ledger charges (linked `recurring_id` first, then canonical merchant/alias name, ignoring rows linked to other schedules and refunds/positive rows), builds distinct-amount price history, derives the latest price change (from → to, delta, %), cadence-aware monthly/annual amounts and yearly impact (via `monthlyEquivalent`), flags `price_increase` / `price_drop` / `outdated_amount` / `duplicate` (active non-paused schedules sharing a normalised merchant) / `lapsed` (no matching charge beyond `max(45, 1.5 × expected days)`, never for paused or charge-less schedules), and summarises active costs using the **actual latest charged amount** (`monthlyTotal`, `annualTotal`, `activeCount`, `increasedCount`, `annualIncrease`, `needsReviewCount`). Paused schedules stay visible but out of totals/review.
  - **Service** (`src/services/subscriptions.service.ts`): `getSubscriptionIntelligence(now?)` loads `listRecurring(true)` + merchant aliases + 24 months of expense charges (plus any charge explicitly linked to a subscription schedule) and hands them to the pure engine; actions reuse `updateRecurring` — `updateSubscriptionAmount`, `setSubscriptionPaused`, `untrackSubscription` (scoped `transactions`/`recurring` invalidation).
  - **`/subscriptions` screen** (`src/app/subscriptions.tsx`, DESIGN.md Ledger template): focal `MetricPanel` (monthly total from actual charges, `N active · ≈ ₹X a year estimated`, price-increase yearly impact or "No price increases waiting"); **Needs review** rows (price rise `Charged ₹799 (was ₹649) — that adds ₹1,800 a year` with `Update to ₹799` + `Details`, amount mismatch, duplicate, lapsed); **All subscriptions** `LedgerRow` list sorted by cost with cadence/next charge and one `StatusLabel` badge (`Price up`, `Check amount`, `Duplicate`, `No charges`, `Paused`, `Price down`); row action `BottomSheet` (latest charge + date + count, schedule expectation, latest price change, next charge, Update expected amount, Pause/Resume, Edit schedule deep-link `/recurring?edit=<id>`, Not a subscription with named destructive confirmation); empty state → Recurring; privacy-safe copy (all money via `money.format`/`MoneyText`, Inbox detail strings contain no figures). Entry points: Recurring → Subscriptions card `Review` link + tappable rows, Drawer → Money → Subscriptions (`card-outline`), Inbox items. `/recurring` now opens the editor from `?edit=<id>` once and still works unchanged otherwise.
  - **Financial Inbox**: new dismissible suggestion kinds `subscription_price_increase` (refKey `${id}:${currentAmount}` so a further change re-surfaces), `subscription_duplicate` (deduped per group), `subscription_lapsed` (refKey includes last charge date); `InboxKinds` extended and `Review` action label for `subscription_*`.
  - **Seed**: Netflix + Spotify schedules marked `isSubscription: true`; Netflix's current-month charge is ₹799 vs ₹649 previously while the schedule still expects ₹649 → real unacknowledged price rise on the demo ledger (all other seed data unchanged in effect).
  - **Verification**: `npm run typecheck` clean; `npm test` **254/254** (17 files, 13 new subscription tests); web export rebuilt; new `scripts/verify-subscriptions.mjs` **49/49** with zero console/page errors (inbox item → `/subscriptions` focal/finding/list → sheet → update amount clears finding + inbox item → pause/resume totals → edit deep link → untrack confirm cancel) and screenshots `subscriptions-overview.png`, `subscriptions-sheet.png`, `subscriptions-updated.png`, `subscriptions-paused.png`, `subscriptions-edit-schedule.png`, `subscriptions-untrack-confirm.png`, `inbox-subscription.png`; regressions re-run green: `verify-inbox` (8→7→8 dynamic counts), `verify-m3` 14/14, `verify-modals` 33/33, `verify-notifications` 10/10, `verify-phase9` 21/21.
  - **Honest gaps / Unverified**: no device APK run in this pass (web preview + unit tests only); `/subscriptions` was captured at the 392 dp web preview in light mode only — dark/AMOLED, 320 dp large-text and TalkBack traversal of the new route are not separately captured (it uses only existing contract primitives); one-off larger charges are treated as a potential price rise until updated/dismissed (on-ledger amounts cannot distinguish a fee from a new price); XLSX import/gaps from Pass 31 unchanged.

* **Pass 34 (Safe-to-Spend v2 + forecast warnings — 2026-12-22)**:
  - **Decision (user, 2026-12-22):** subscription intelligence first (Pass 33); Safe-to-Spend v2 + forecast warnings chosen as the next phase instead of budget cycles. All on-device, deterministic maths; AI still never computes values.
  - **Safe-to-Spend v2** (`src/utils/safe-to-spend.ts` + rewritten `services/safe-to-spend.service.ts`): breakdown is now **available cash + confirmed expected income before payday − emergency reserve − upcoming bills until payday − credit-card payments due in that window − planned goal savings − budget commitments**, divided by days left. `pickPrimaryIncomeSchedule` chooses the future active income schedule with the largest monthly equivalent (tie → earliest date, then id; paused/inactive/overdue ignored) as the payday boundary; `confirmedIncomeBeforeHorizon` counts only **auto-post** income schedules (not manual-confirm) landing from today up to but not including the horizon date (excludes the payday schedule itself and payday-day income); `nextPaymentDueDate` rolls a passed due day to next month and clamps to month end (Feb 28/29, 30-day months); `creditCardObligationsDue` sums full outstanding `credit_card` balances with a known `paymentDueDay` on/before the horizon (loans/mortgages, cards with no due day, settled cards excluded). `safe` stays clamped at ≥0 and `perDay` is integer minor units as before.
  - **Emergency reserve**: new persisted `finance.emergencyReserve` setting (default `0`, merged automatically for existing installs) with a Settings → Finance → Safe to spend `AmountField` and helper text; `getSafeToSpend(monthStartDay, emergencyReserve?)` / `getForecast(monthStartDay, emergencyReserve?)` accept it (fall back to the settings store when omitted so perf-benchmark callers stay valid). Widgets/Outlook/Cash flow read the store selector and include it in query deps so changes re-run immediately.
  - **Visible breakdown updated**: Home Safe-to-spend focal + calculation sheet gain Confirmed expected income (only when >0), Emergency reserve, Credit-card payments due rows; shortfall copy mentions the reserve; Outlook "How it adds up" shows the full v2 rows and updated focal/info copy. Privacy-safe via `MoneyText`/`money.format` (privacy regression still green).
  - **Forecast v2 + warnings** (`src/utils/forecast.ts`, `getForecast` in `services/reports.service.ts`, `ForecastCard`): `ForecastLine.kind` (`scheduled | estimated`), `timeline` day-by-day from today to cycle end (`scheduled` net event per day with overdue events clamped to today, `estimated` variable spending spread evenly over days after today with the rounding remainder on the last day, running `balance`; final point equals the line-sum `projectedEndBalance`), `lowestPoint` and structured `warnings` (`shortfall` when the projected balance goes below 0 — `date` first day below zero, `lowestDate`, positive `amount` gap at the lowest point; `below_reserve` when it stays ≥0 but dips below the reserve — first date below reserve, lowest, gap, reserve; shortfall wins over reserve). `ForecastCard` renders warnings above its Card as `InfoBanner tone="warning"` (never "run out"; calm dated copy "Projected balance falls below zero around … — about ₹X short by month end if the current pace holds", or "falls below your ₹Y emergency reserve around …"), a **Balance outlook** key-point list (today, scheduled-event days, month end · estimate / scheduled + estimate) and keeps the existing lines/basis/projected figure. Both Outlook and Cash flow share it.
  - **Tests**: `tests/safe-to-spend.test.ts` 14 tests + `tests/forecast.test.ts` 11 tests (math clamp/rounding, payday selection, confirmed income exclusions, due-date rollover + month-end clamp, card exclusions, timeline events/overdue clamp/estimate spread/remainder/final-balance invariant/shortfall first+lowest day/reserve dip/single-day/empty). Total **279/279** in 19 files.
  - **Verification**: `npm run typecheck` clean; `npm test` 279/279; web export rebuilt; new `scripts/verify-safe-to-spend.mjs` **42/42** zero console errors (Home focal + calculation sheet → Settings → Finance reserve ₹5,00,000 persists across reload → Home zero + reserve row + shortfall copy → Outlook full breakdown + reserve-dip warning + Balance outlook + estimate copy → Cash flow shared warning → reset reserve clears warning). Regressions re-run green: `verify-phase9` 21/21, `verify-m3` 14/14, `verify-subscriptions` 49/49. Screenshots `safe-to-spend-sheet.png`, `safe-to-spend-home-reserve.png`, `safe-to-spend-outlook-warning.png`, `safe-to-spend-cashflow-warning.png`.
  - **Honest gaps / Unverified**: Android hardware/keyboard/TalkBack **Unverified** (web preview only, no local APK per `AGENTS.md`); demo seed's ICICI card has no `paymentDueDay`, so the card-obligation row is ₹0 in the browser run (logic covered by unit tests); the shortfall warning path is unit-tested and the reserve-dip warning path is browser-verified; `ForecastCard` is a key-point list, not a line chart (a full 30-day projected-balance chart remains a future enhancement).

* **Pass 35 (Anomaly + paycheck detection — 2026-12-22)**:
  - **Pure engine** (`src/utils/anomalies.ts`, `tests/anomalies.test.ts` 10 tests): `findSpendAnomalies` compares a period's category/merchant spend with the average of the previous three periods — flags ratio ≥ threshold (default 1.5×) and positive delta, requires at least two non-zero baseline periods, ignores zero/negative/empty baselines, supports custom `threshold` / `minNonZeroMonths` / `minDelta`, sorts by absolute delta. `detectPaychecks` groups positive income rows by normalised merchant, requires ≥2 payments, consistent monthly gaps (24–38 days default), amounts within ±20% of the median, latest payment within 45 days, optional alias canonicalisation; returns typical amount, last amount/date, count, median gap and projected next expected date.
  - **Service** (`src/services/anomalies.service.ts`): `getSpendAnomalies` compares the **latest completed cycle** (never the partial current cycle) against the average of the three completed cycles before it using `getCategoryMonthlyTrends({ months: 5 })` for categories and four `getTopMerchants` range queries for merchants; threshold 1.5×, minimum delta ₹500 so tiny moves don't spam; returns kind/icon/color/period/href (`/category/<id>` or `/merchant/<name>`). `getPaychecks` reads recent income rows + merchant aliases and calls the pure detector.
  - **Financial Inbox**: new kinds `spend_anomaly` (top 3 findings by delta; title `<name> spending is up`, detail `Well above the 3-month average in <month>`, href to category/merchant detail, dismissible per period+kind+key) and `paycheck_detected` (largest candidate only; priority `info`, title `<merchant> looks like your paycheck`, detail `Monthly income detected · next expected around <date>`, positive typical amount, dismissible; actions `dismiss`). Detail strings contain no money figures or amount-derived percentages so Privacy Mode only masks the structured amount field.
  - **Verification**: `npm run typecheck` clean; `npm test` **289/289** (20 files); new `scripts/verify-anomalies.mjs` **14/14** zero console errors (seed inbox shows paycheck item, 1–3 anomaly suggestions, privacy-safe detail text, top anomaly View opens `/merchant/Amazon` detail); regressions re-run green `verify-inbox` (dynamic 12→11→12), `verify-subscriptions` 49/49, `verify-notifications` 10/10; screenshot `inbox-anomalies-paycheck.png`.
  - **Honest gaps / Unverified**: findings surface only in the Financial Inbox (no dedicated anomaly/paycheck screen yet); detected paychecks are informational and are not yet wired into the payday-boundary logic (Safe to Spend uses recurring income schedules); only the top 3 anomalies are shown to keep the Inbox signal-heavy; Android hardware/TalkBack remain **Unverified** (web preview only).

* **Pass 36 (Recurring editor fields — 2026-12-22)**:
  - The Recurring create/edit `FormSheet` now exposes the fields the service already supported: **Notes** (`description`), **End date** (shared `DatePickerSheet`, shows `No end date` when unset, `Remove end date` action, inline validation `End date must be on or after the next occurrence.`), and **Reminder** chips (`On the day` / `1 day before` / `3 days before` / `7 days before`). Save payload passes `description`, `endDate` (ISO or null) and `reminderDaysBefore`.
  - Schedule rows show the saved note under the cadence line and add end-date (`ends 5 Jan`) / non-default reminder (`remind 7 days before` / `remind on the day`) flags; fixed next-date parsing in `openEditor` to use `fromISODate` (no timezone drift). The `/recurring?edit=<id>` deep link opens the editor from a timer callback so the touched file stays lint-clean.
  - **Verification**: `npm run typecheck` clean; `npx eslint src/app/recurring/index.tsx` clean; web export rebuilt; new `scripts/verify-recurring-editor.mjs` **27/27** zero console errors (fields render → yesterday end date blocked inline → remove end date → note + 7-day reminder chip → save → row shows note/reminder → reopen confirms persistence from SQLite); screenshots `recurring-editor-fields.png`, `recurring-editor-error.png`. Follow-up `verify-subscriptions` 49/49 still green after the deep-link timer change.
  - **Honest gaps / Unverified**: multi-day monthly schedules (e.g. “1st and 28th”) are still not modelled; new fields were browser-verified at 392 dp light only (dark/320 dp and device keyboard/back **Unverified**); reminder scheduling itself uses the existing deterministic reminder engine.

* **Pass 37 (Financial health score — phase F, 2026-12-22)**:
  - **Pure rubric** (`src/utils/health-score.ts`, `tests/health-score.test.ts` 11 tests): five 0–100 components with explicit rules — **Savings** (weight 25; 0% kept = 0, 20%+ = 100), **Emergency reserve** (20; 0 months = 0, 6+ months = 100), **Budget adherence** (15; within limit = 100, each percent over costs one point, empty = no data), **Debt load** (20; 0 owed = 100, debt ≥ half a year's income = 0, no income history with debt = no data), **Recurring commitments** (20; 0 bills = 100, bills ≥ half monthly income = 0, no income history with bills = no data). Overall = weighted average of scored components (missing ones skipped, weight renormalised), rounded/clamped 0–100; component status thresholds (`strong` ≥80, `steady` ≥50, else `needs_attention`, `no_data`) and bands (`strong` ≥80, `steady` ≥60, `mixed` ≥40, else `needs_attention`).
  - **Service** (`reports.service.ts` `getFinancialHealth`): extends `FinancialHealth` with `score`, `scoreBand`, `scoreComponents`, `monthlyIncome` (six-month average), `budgetsWithinCount`, `budgetsTotalCount`; feeds the pure rubric from six-month summary, budgets, debt overview and recurring schedules. Existing descriptive metrics unchanged (budget adherence average relabelled "Average budget used" in UI for clarity).
  - **Screen** (`src/app/reports/health.tsx`, DESIGN.md Analysis template): focal `MetricPanel` shows score `/ 100`, band words and a linear share track; **Score components** lists all five components with score/100, status word (`StatusLabel`), weight, 8 dp progress track and the plain-language rule behind each score; weights note; existing Reserves/Debt/Wealth/Budgets sections stay below; InfoBanner explains the weighted average and "not advice". Privacy Mode masks the focal score/band/track, every component score/status/bar and reserve months (`••••` / "Hidden while privacy mode is on."), while count-only details remain. Reports hub subtitle now includes the score and is privacy-masked instead of leaking reserve months.
  - **Verification**: `npm run typecheck` clean; `npm test` **300/300** (21 files); `npx eslint` clean on changed health files (pre-existing unused warnings in reports.service unchanged); web export rebuilt; new `scripts/verify-health-score.mjs` **26/26** zero console errors (focal score/band → all five components + weights/rules/details → descriptive sections + caveat → privacy mode masks score, bands, `/100` values, statuses and months); screenshots `health-score.png`, `health-score-privacy.png`.
  - **Honest gaps / Unverified**: rubric thresholds are a product choice, shown transparently on the screen (not financial advice); Android hardware/TalkBack and dark/320 dp captures of the updated report **Unverified** (web preview only); scores are not surfaced on Home yet; the older `budgetAdherencePercent`/`budgetsOverCount` descriptive fields remain alongside the new component for backwards compatibility.

* **Pass 38 (Jira Phase 1 #1 — Financial Sandbox, WALLN-12 — 2026-12-22)**:
  - **User asked to start Jira Phase 1 one by one** (WALLN-12…16); this pass implements **WALLN-12 · Financial Sandbox** (shared simulation engine ready for WALLN-16 Survival Mode). Jira itself was only read, not updated.
  - **Pure engine** (`src/utils/sandbox.ts`, `tests/sandbox.test.ts` 20 tests): deterministic monthly simulation from a baseline — `income − fixed expenses − budget spending = monthly savings`; `cash flow = savings − planned goal savings − investment contributions` (transfers are cash out, net worth neutral). Nine hypothetical event types — `salary_change` (signed), `job_loss` (removes baseline income or override for a duration), `additional_income`, `new_loan` (monthly EMI), `major_purchase` (one-time), `move_city` (signed monthly cost + optional one-time moving cost), `living_expense_change` (signed), `subscription_cancel`, `investment_contribution` — each with `startMonth` offset and optional `durationMonths` (null = ongoing). Produces points 0..N for horizons 3/6/12/24/60 months (`cash`, `netWorth`, `cashFlow`, `savings`, `activeEmi`), `monthlySavings`, `cumulativeSavings`, ending balances, `lowestCash`, `peakMonthlyEmi`, structured warnings (`cash_negative`, `below_reserve`, `negative_savings`), `compareSandbox` baseline vs simulated + deltas, `budgetMonthlyEquivalent` and `SANDBOX_EVENT_INFO`.
  - **Baseline + persistence** (`src/services/financial-simulation.service.ts`): baseline from real data — spendable starting cash, canonical net worth, active recurring income (falls back to six-month average income when no income schedule), recurring expenses + installment EMIs (subscriptions tracked as labelled subset, never double-counted), budgets normalised monthly with categories already covered by a recurring expense root skipped, required monthly goal savings, recurring transfers into investment accounts, emergency reserve setting. Scenario CRUD in new `sandbox_scenarios` table (JSON events only; migration `0014_talented_inertia.sql`, added to `USER_DATA_TABLES` for backup/restore, new `sandbox` domain in the invalidation bus). Service never writes to the ledger.
  - **UI** (DESIGN.md contract tokens/shared primitives):
    - `src/app/sandbox/index.tsx` — **Sandbox** list: focal baseline monthly savings + cash surplus, Starting position rows with double-count note, Saved scenarios rows (12-month savings + delta), side-by-side **Compare scenarios (12 months)** (pick A/B via `PickerSheet`; primary A vs secondary B), empty state, drawer entry under Money (`flask-outline`, `/sandbox`).
    - `src/app/sandbox/new.tsx` — 2-step wizard (Events → Preview): name field, event list with edit/remove, shared `SandboxEventEditor` `FormSheet` (9 type chips, direction segmented control for signed events, `AmountField`s, one-time moving cost, `TrackSlider` start month, Ongoing/Fixed period duration slider), preview focal + warnings + 12-month comparison + event summary; edit mode via `/sandbox/new?id=<id>`; create/update persists and routes to detail.
    - `src/app/sandbox/[id].tsx` — scenario detail: horizon chips (3/6/12/24/60 months), focal monthly savings vs current path, warning `InfoBanner`s, comparison rows (monthly savings, savings after N months, projected cash, net worth, monthly EMI), `ChartFrame` + `LineChart` projected net worth with baseline comparison series & legend, event timeline, Edit (header + bottom) and Delete with named confirmation.
    - `src/components/ui/track-slider.tsx` — new shared tokenised slider (minus/plus `IconButton`s, pressable track, `accessibilityRole="adjustable"` with increment/decrement actions) used for start/duration fields.
    - Privacy Mode masks every amount, chart (`ChartFrame` fallback) and event summary via `money.format`/`MoneyText`.
  - **Verification**: `npm run typecheck` clean; `npm test` **320/320** (22 files; 20 new sandbox tests); web export rebuilt; new `scripts/verify-sandbox.mjs` **86/86** zero console errors (baseline → 2-step wizard with ₹5,000 EMI event → preview → save → detail/chart → 24-month shortfall warning → second scenario → side-by-side compare → edit/rename persists → confirm delete → privacy masks amounts & chart); regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33; screenshots `sandbox-home-empty.png`, `sandbox-wizard-build.png`, `sandbox-wizard-preview.png`, `sandbox-detail-12.png`, `sandbox-detail-24.png`, `sandbox-home-compare.png`, `sandbox-detail-privacy.png`.
  - **Honest gaps / Unverified**: Android hardware/keyboard/back/TalkBack and dark/320 dp captures of the new screens **Unverified** (web preview 392 dp light only, no local APK per `AGENTS.md`); amount is entered with the shared `AmountField` rather than a slider (start/duration use `TrackSlider`); chart is the shared `LineChart` with scrub tooltips, not draggable scenario handles; baseline budgets are caps so the seed's large budget total makes baseline monthly savings small/negative; no Sandbox widget/Inbox surfacing yet; no scenario duplication/clone action; Jira status not updated.

* **Pass 39 (Jira Phase 1 #2 — Personal Inflation Index, WALLN-13 — 2026-12-22)**:
  - **Data** — new `price_observations` table (migration `0015_nebulous_glorian.sql`, added to `USER_DATA_TABLES` for backup/restore, new `prices` invalidation domain): one row per observed unit price (normalised `item_key`, display name, unit price, quantity, optional category, ISO date, source). Seed adds 6 months of receipt prices for 6 comparable items (Milk ₹60→₹66, Brown Bread ₹45→₹50, Eggs ₹80→₹90, Haircut ₹150→₹200, Coffee Beans ₹250→₹280, Dish Soap unchanged ₹120) with baseline quantities. Completing a shopping list via `convertShoppingListToTransaction` now snapshots every priced item into `price_observations` (source `shopping_list`) and notifies `['transactions','prices']`.
  - **Pure engine** (`src/utils/inflation.ts`, `tests/inflation.test.ts` 14 tests): `normalizeItemKey`, `buildItemBasket` (groups comparable observations by normalised name, requires ≥2 observations on different dates, keeps distinct change points, monthly quantity = total qty ÷ observed months), `buildSubscriptionBasketItem` (monthly-equivalent points from detected subscription price history, requires ≥2 charges), `decomposeSpendingGrowth` (frequency effect + average-ticket effect that always sum to the rounded spending change), `computePersonalInflation` (baseline-quantity weighted basket: baseline/current monthly cost, personal inflation %, monthly impact, item results sorted by impact, category breakdown, carry-forward monthly trend from first observation month, confidence high with ≥3 item prices / medium with any price history / low fallback, basis `prices | spending | none`; explicitly labelled spending-growth fallback when no item prices exist) and `inflationConfidenceLabel`.
  - **Service** (`src/services/inflation.service.ts`): reads price observations, categories (maps item categories to root category names), subscription intelligence (adds Netflix/Spotify price histories as monthly basket items, skips paused/no-charge ones), and the latest completed cycle vs the 3 prior cycles via `getCategoryBreakdown` for spending frequency/ticket decomposition and fallback; returns `{ inflation, spending: { periodLabel, baselineLabels, ... }, observationCount }`.
  - **Screen** (`src/app/inflation.tsx`, DESIGN.md Analysis template; drawer entry under Understand `pulse-outline`): focal Personal inflation % (16% on seed) with baseline basket cost (`₹1,778 → ₹2,062 a month`) and monthly impact (`about ₹284 more a month`), confidence `StatusLabel` + explanation of basket composition and price-vs-quantity separation; `ChartFrame` + `LineChart` monthly cost of the baseline basket; By category rows; Biggest price increases (top 3); full Item price history rows with tap-to-open `BottomSheet` price history (current/earlier price, change, monthly quantity or subscription monthly impact, dated points with change deltas, source note); spending frequency-vs-average-cost section (Spending change vs 3-month average, From buying more/less often, From higher/lower average cost, baseline months); label switches to **Spending growth** and opens shopping-list hint when basis is `spending`; empty state → Shopping lists. Privacy Mode masks focal percent/amounts, list/sheet money and percentages, and charts (`ChartFrame` fallback), while confidence counts stay visible.
  - **Verification**: `npm run typecheck` clean; `npm test` **334/334** (23 files; 14 new inflation tests); web export rebuilt; new `scripts/verify-inflation.mjs` **40/40** zero console/page errors (overview/focal/confidence → chart → categories → biggest increases → item + subscription price history sheets → frequency decomposition → privacy masks amounts/chart); regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14; stale `verify-shopping.mjs` labels modernised (`One expense, itemised` / `Create expense`) and passing 11/11; screenshots `inflation-overview.png`, `inflation-item-sheet.png`, `inflation-privacy.png`.
  - **Honest gaps / Unverified**: seeded item history is demo data; real item-level history only appears after a shopping list with prices is converted twice across different dates (single observations are excluded because no change can be measured); no manual price-entry UI or receipt OCR; category breakdown uses root categories; brand-new items or changed pack sizes/units are treated as the same item by name; subscription inclusion relies on `isSubscription` schedules; Android hardware/TalkBack and dark/320 dp captures of `/inflation` **Unverified** (web preview 392 dp light only); Jira status not updated.

* **Pass 40 (Jira Phase 1 #3 — Financial Autopsy, WALLN-14 — 2026-12-22)**:
  - **Pure engine** (`src/utils/autopsy.ts`, `tests/autopsy.test.ts` 16 tests):
    - `classifyExpenseBucket` (recurring → exceptional ≥ ₹5,000 non-recurring → discretionary roots/leaves → essential, with Groceries staying essential under Food & Dining).
    - `computeFinancialAutopsy`: baseline averages (1 or 3 periods) per category/income with rounded baselines that **reconcile exactly** (`savingsChange = incomeChange − spendingChange = Σ factor impacts`), ranked factors by |impact|, merchant factors with counts, frequency drivers (countDelta ≥ 1), bucket breakdowns with rounding residuals normalised onto the largest bucket so deltas sum to spendingChange, capped waterfall series (start → income → categories → optional Other → end) preserving exact totals, structured suggestions (`reduce_category`, `review_recurring`, `one_off`, `income_change`, `save_surplus`, `steady`), `unchanged`, `reconciles` flag.
  - **Service** (`src/services/autopsy.service.ts`): loads selected cycle + 3 prior cycles via `monthCycleBuckets` (offset 0–24, default previous completed cycle; baseline `previous` or `average3`), reads `effective_ledger` joined with transactions (expense/refund/income, split-aware), canonical merchant aliases, root category names/colors, recurring merchant keys + isRecurring/recurring_id/installment_id flags; builds category/merchant/bucket aggregates, top 5 transactions per factor for drill-down, returns `selected`/`baseline` metadata. Read-only, all accounts.
  - **Chart** (`src/components/WaterfallChart.tsx`): shared/feature waterfall built from measured tokenised Views (no SVG): totals bars, income/category impact bars, connectors, zero line, selected highlight, spoken bar labels; sits in `ChartFrame` for privacy fallback + legend + data list.
  - **Screen** (`src/app/autopsy.tsx`, DESIGN.md Analysis template; Drawer → Understand → Financial autopsy `compass-outline`): `MonthCyclePicker` + Previous month / 3-month average `SegmentedControl` + comparison caption; focal signed savings change with direction and exact-reconciliation note; Monthly summary (Income/Spending/Savings with usual, delta, purchase/deposit counts); Suggested next steps cards; Savings waterfall with readout/legend/data list; Where spending changed (Recurring bills & EMIs, Large one-offs, Discretionary spending, Everyday essentials + threshold explanation); More purchases than usual; Contributing factors expandable cards (explanation, percentages, count changes, limited to bucket, top transactions → `/transaction/<id>`); Top merchant changes → `/merchant/<name>`; deterministic caveat banner. Privacy Mode masks amounts, percentages, wording via `money.format`, and the waterfall chart (`Amounts hidden`).
  - **Verification**: `npm run typecheck` clean; `npm test` **350/350** (24 files; 16 new autopsy tests); web export rebuilt; new `scripts/verify-autopsy.mjs` **43/43** zero console/page errors (default 3-month view, waterfall aria labels/data list, buckets, frequency, factor expansion + transaction drill-down, previous-month toggle, month picker → October 2026, merchant link, privacy masking); regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14; screenshots `autopsy-overview.png`, `autopsy-factor-expanded.png`, `autopsy-month-picker.png`, `autopsy-privacy.png`.
  - **Honest gaps / Unverified**: all accounts only (no Home account scope integration); suggestions are deterministic structured prompts, not financial advice and not AI-personalised; categorization of transactions into recurring/exceptional/discretionary/essential is a transparent rule (`isRecurring` flags / recurring merchant match / ≥ ₹5,000 one-off / category root rules), so unusual cases can land in a neighbouring bucket; baseline averaging can show fractional usual counts/amounts; waterfall caps factors at 5 + Other; Android hardware/TalkBack and dark/320 dp captures of `/autopsy` **Unverified** (web preview 392 dp light only); Jira status not updated.

* **Pass 41 (Jira Phase 1 #4 — Time-Based Currency, WALLN-15 — 2026-12-22)**:
  - **Pure maths** (`src/utils/time-currency.ts`, `tests/time-currency.test.ts` 10 tests): `monthlyWorkHoursFor`, `effectiveHourlyRate(settings, income)` = (income − work-related expenses) ÷ (working days × (daily hours + commuting hours)), `workingMinutesForAmount`, `splitWorkDuration`, `formatWorkDuration` (compact `25h 8m` / long `25 hours 8 minutes`, singular/plural), `workTimeForAmount`, `resolveTimeCurrency` (carries resolved income, source `salary | history | manual | none`, monthly hours, effective rate, `canCalculate = enabled && rate > 0`). Reproduces the Jira example exactly: ₹28,000 at 176 h → ₹159.09/h → ₹3,999 = 25h 8m.
  - **Settings** (`settings.service.ts` new `timeCurrency` group, merged automatically for existing installs): `enabled` (default true), `autoIncome` (default true), `monthlyIncome` (manual fallback, default 0), `workingDaysPerMonth` 22, `workingHoursPerDay` 8, `commutingHoursPerDay` 0, `workRelatedExpenses` 0.
  - **Resolution + reporting** (`src/services/time-currency.service.ts`, `src/hooks/useTimeCurrency.ts`): `resolveTimeCurrencyConfig` uses detected monthly salary via `getPaychecks()` (fallback: average income over the last three completed cycles; then manual value); `useTimeCurrency` shares one cached query (`timeCurrency.config`, scopes transactions/settings) across Records, detail, widgets and settings preview. `getTimeCurrencyReport` returns current-cycle total spending, total working time, category work-time items sorted by spending (share %, minutes), and top 5 purchases with working time.
  - **Settings UI** (`src/app/settings/time.tsx`, hub row "Time-based currency" On/Off): master "Show working time" switch (complete disable), "Calculate from salary transactions" switch + manual `AmountField` when off, Income used row with source label, `TrackSlider`s for working days (5–31), hours/day (1–16), commuting hours (0–5), `AmountField` for work-related expenses, live effective-hourly-rate `MetricPanel` with formula and example purchase ("₹1,000 equals about 2 hours 56 minutes of work" at seed rate), status copy, link to Time & money.
  - **Time & money screen** (`src/app/time.tsx`, Analysis template; Drawer → Understand → `Time & money` `time-outline`; header Edit action): focal "Working time this cycle" (166h 18m on seed) with rate and hours/month + spending range/long duration; "Show category values as" Working time / Money `SegmentedControl`; Working time by category rows (category swatch, compact hours or money, share ProgressBar, % of cycle spending); Biggest purchases in work time (top 5 → transaction detail); How this is calculated rows (income used + source, monthly work hours, effective hourly rate, work-related expenses) + formula + edit settings button; disabled/no-income empty states; privacy masks hours, amounts, percentages and hides bars.
  - **Integrations**: Records `TransactionRow` shows `≈ Xh Ym work` beneath expense amounts (hidden for transfers, refunds/income, disabled state and Privacy Mode; included in spoken label); transaction detail focal panel adds `≈ X hours Y minutes of work at your effective hourly rate` for visible expenses; `resolveAffordability` (AI assistant's affordability answer) appends the working-time sentence and returns structured `workingTime` in data when enabled; new optional `time_currency` dashboard widget ("Working Time" in the widget library; shows cycle working time + hourly rate, links to `/time` or settings).
  - **Verification**: `npm run typecheck` clean; `npm test` **360/360** (25 files; 10 new time-currency tests); web export rebuilt; new `scripts/verify-time-currency.mjs` **63/63** zero console/page errors (settings fields/preview/live sliders/persistence across reload/manual income/work expenses → `/time` focal/categories/toggle/biggest purchase → transaction detail → Records row work time → disable hides everywhere → re-enable → widget library → Privacy Mode masks rows, `/time` and settings preview); regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33; screenshots `time-settings.png`, `time-overview.png`, `time-category-money.png`, `time-records.png`, `time-privacy.png`.
  - **Honest gaps / Unverified**: working time is derived from money so it is masked/removed in Privacy Mode (not shown as a masked duration row in Records); auto income uses detected paycheck median or 3-cycle average (salary detection can pick an unusual income stream if multiple); affordability integration is code/typechecked + pure math tested but not browser-verified end-to-end without an AI key; optional widget is library-only (not in default dashboards); Android hardware/TalkBack and dark/320 dp captures of new screens **Unverified** (web preview 392 dp light only); Jira status not updated.

* **Pass 42 (Jira Phase 1 #5 — Financial Survival Mode, WALLN-16 — 2026-12-22)**:
  - **Pure engine** (`src/utils/survival.ts`, `tests/survival.test.ts` 17 tests):
    - `defaultSurvivalBucket` — essential (`Rent`, `Bills & Utilities`, `Health`, `Education`, Insurance (leaf/root), `Groceries`), flexible (`Transport`, `Fitness`, `Personal`), discretionary (everything else incl. dining out, shopping, entertainment, travel, subscriptions).
    - `survivalRetention` — Current lifestyle keeps 100%; Reduced spending keeps essential 100%, flexible 70%, discretionary 50%; Essentials only keeps essential 100% and mandatory payments only; Custom clamps user flexible/discretionary retention percentages to 0–100%.
    - `computeSurvivalPlan` — buckets category estimates + mandatory monthly payments, daily burn at a transparent 30-day month with **no future income**, `daysLasted = floor(startingCash / dailyBurn)`, depletion date, indefinite when burn is 0, daily balance timeline clamped at ≥ 0, emergency target = essential monthly × target months (default 6) with progress %, per-profile summaries, ranked suggestions (`reduced_profile`, `essentials_profile`, top 2 non-essential `cut_category`, `build_buffer`, fallback `steady`) with monthly savings and extra days gained. Pure unit tests reproduce the Jira example shape (profile extension days), accessible-cash edge cases, zero-burn indefinite, timeline horizon capping, custom retention, emergency target and suggestions.
  - **Settings** (`settings.service.ts` new `survival` group, merged automatically for existing installs): `profile` (default `current`), `customFlexiblePct` 70, `customDiscretionaryPct` 50, `categoryBuckets` per-category overrides keyed by category id or `__uncategorised__` (persisted in the existing settings table, already included in backups/restores/export).
  - **Service** (`src/services/survival.service.ts`): shares `isAccessibleCashAccount` (`accounts.service.ts`, also used by `getSandboxBaseline`) so starting cash = spendable accounts counted in total balance only — investments, insurance, liabilities and unused credit limits excluded; active installment EMIs per category + open borrowed debts due within 30 days (including overdue) = mandatory monthly payments; category estimates = scheduled recurring monthly equivalent + `max(0, 3-completed-cycle historical average − scheduled − installment)` so recurring bills/installments are never double-counted; installments/rent/insurance categories are kept essential via defaults; categories include uncategorised and scheduled-only rows; uses configurable `monthStartDay` and `getCategoryMonthlyTrends(months: 4, grouping: 'exact')` completed cycles. Read-only, all accounts.
  - **Screen** (`src/app/survival.tsx`, Analysis template; Drawer → Understand → `Survival mode` `shield-outline`; `getSurvivalReport` query scopes transactions/accounts/categories/recurring/debts/settings/shared): survival profile `Chip` selector + hint + Custom retention sliders (`TrackSlider`s); focal `MetricPanel` \"You can sustain yourself for\" with large remaining days, estimated depletion date and monthly burn, supporting copy comparing essentials-only/reduced/current plus accessible cash, monthly/daily burn and \"No future income counted.\"; Emergency fund progress (`ListGroup`/`KeyValueRow` + `ProgressBar` + coverage copy); Profiles at a glance list rows (retention percentages, days, burn, selectable); Balance depletion `ChartFrame` + `LineChart` with readout/legend/data list; Ways to stretch it suggestion rows with icons; Classify your expenses editor (category swatch/name, monthly amount, Essential/Flexible/Discretionary chips, custom marker); assumptions `InfoBanner`. Loading/error/empty states; full Privacy Mode masking (days, dates, amounts, progress bar, chart via `ChartFrame`, suggestions copy, widget).
  - **Widget** (`src/components/widgets.tsx`): optional `survival_mode` \"Survival Mode\" library widget showing cycle runway + essentials-only runway, opens `/survival`; masks under privacy.
  - **Shared/copy refinements**: `isAccessibleCashAccount` added in `accounts.service.ts` and used by both Financial Sandbox baseline and Survival Mode (no behaviour change for seeded data); `sandbox.ts` header comment now accurately describes shared baseline rules and daily depletion; survival service changed from `debtsDueSoon(30)` to `listDebts()` so overdue open borrowed debts are included and dates respect the passed `now`; `ChartFrame` data list masks projection copy under privacy; `getSurvivalReport` categories/relations fit existing `isSpendable` (includes legacy `other` money-like accounts).
  - **Verification**: `npm run typecheck` clean; `npm test` **377/377** (26 files; 17 new survival tests); web export rebuilt; new `scripts/verify-survival.mjs` **65/65** zero console/page errors (drawer → `/survival`; focal 107 days / burn / depletion date / compare copy; emergency fund 118%/7.1 months; four profile rows; chart readout/data list; suggestions; classification; essentials chip 212 days; reduced 138 days; Custom sliders 70/50 → 60/50 (₹41,901.73, 140 days) → 60/60 (₹43,980.20, 133 days) persist across reload; Current restores 107; Fuel → Essential changes essential to ₹31,428 and essentials runway 187 days, persists, restore to Flexible returns defaults; widget library add Survival Mode, Home renders widget; Privacy Mode masks home widget, focal, days/dates, all ₹/••••, emergency progress, chart (`Amounts hidden`), suggestions, projection readout; restore amounts); regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33, `verify-sandbox` 86/86, `verify-time-currency` 63/63, `verify-autopsy` 43/43, `verify-inflation` 40/40, `verify-health-score` 26/26; screenshots `survival-overview.png`, `survival-essentials.png`, `survival-widget-home.png`, `survival-privacy.png`.
  - **Honest gaps / Unverified**: all accounts only (no Home account-scope selector, consistent with other Analysis screens); no new SQLite migration because settings live in the existing `settings` key-value table (backup/restore includes it); borrowed debts without a due date or due more than 30 days out are not amortised into monthly mandatory payments (only EMIs/installments and debts due within 30 days or overdue are counted); daily depletion uses a linear 30-day-month burn (not daily cash-flow timing); category estimates smooth 3 completed cycles and can show fractional minor averages; classification defaults are rule-based (Insurance & Groceries essential; dining out/shopping discretionary) and user can override per category; suggestions are deterministic prompts, not advice; \"reuse sandbox engine\" is via shared accessible-cash rules and deterministic pure-simulation shape while Survival Mode adds daily depletion and three buckets (documented in code); dashboard widget is library-only (not in default presets); Android hardware/TalkBack and dark/320 dp captures of `/survival` **Unverified** (web preview 392 dp light only); Jira status not updated.

### Priorities (user-set, 2026-10-16)
1. **Transaction Inbox + statement import + merchant memory** — **landed**: P1 CSV + staging + merchant memory (Pass 21), P3 OFX/QFX + reconciliation (Pass 30), P2 PDF extraction + confirm-columns + saved per-bank layouts + review split/mark-transfer + Settings → Privacy statement controls (Pass 31). Remaining honest gaps: password-protected PDF success path needs a real fixture/device test, XLSX is low priority. See §7.
2. **Flexible budget cycles** — periods that follow payday / statement cycles. See §7. (Deprioritized by the user on 2026-12-22; chosen instead: Pass 33 subscription intelligence, then Pass 34 Safe-to-Spend v2 + forecast warnings.)
3. Then the rest of §7 in order — **Safe-to-Spend v2 + forecast warnings landed in Pass 34**.

### Known open items
1. **Device palette (Material You wallpaper colours)** — now powered by first-party `@expo/ui`
   (`getMaterialColors`, Android 12+; falls back honestly below that). Needs the Android build
   (works in Expo Go too); web/iOS report it unavailable. The import is guarded to the native
   bridge file only — `@expo/ui` throws if required on web.
2. Unit tests are in place and green (173 tests: money maths, accounting rules, budget maths,
   anchored recurring schedules, investments, duplicate detection, CSV import, date ranges,
   category tree, palette generation, AI privacy/hash/intents/affordability, quick-entry
   schema/resolution/confirmation + bulk-list parsing, statement staging semantics
   (apply vs suggest rules, never-write-suggestions, capture sources), inbox priorities,
   shared-expense splits/balances/items/settlements, records statement grouping/subtotals/month-cycle buckets).
   DB-level scenario tests against a real SQLite (better-sqlite3) remain a nice-to-have.
3. Branding assets — **done (Pass 12)**: `scripts/generate-assets.ps1` + `assets/brand-source.png`; regenerate whenever the mark changes.
4. Recurring editor fields (end date, reminder picker, notes) landed in Pass 36; multi-day
   monthly schedules (Wallet iOS's "1st and 28th") are still not modelled.
5. AI MVP follow-ups: import-time batch categorization, rule-creation from accepted
   corrections, confidence scoring beyond the model's own number, and a shared
   alias map so categorization stops calling DeepSeek for repeat merchants
   (the 30-day cache covers the common case).
6. The composer's split-sheet amount field should move to the shared `AmountInput`.
7. Charts could go further visually (axes labels on gridlines, donut highlights) — the
   scrub/scroll reliability and balance auto-baseline issues are fixed.
8. `npx expo lint` currently fails with ~56 pre-existing errors (mostly the new
   `react-hooks/set-state-in-effect` rule in `theme.tsx`, `FilterSheet`, `CustomRangeSheet`,
   settings screens, plus a couple of unescaped apostrophes). None come from Pass 19 —
   `tsc --noEmit` and the 159 tests are the gate; a lint sweep is its own task.
9. Older screens still use the pre-Pass-19 visual language (uppercase `label` captions and
   back-chevron `ScreenHeader`): settings, reports, detail screens, composer, drawer. See the
   Pass 19 status map for the list.

### Explicitly out of scope for V1
Bank connectivity (no aggregators, no credentials, ever), cloud sync, multi-user,
payment initiation, market data, AI/NL search. **Statement import is in scope** —
file-based CSV/OFX/PDF statement reading is the #1 planned feature (§7 “Transaction
Inbox”); what stays out is any *aggregator* login. SMS/notification capture is a
best-effort convenience only (architecture ready in `src/services/sms/`), never the
only capture path. PDF/XLSX *report export* stays minimal (CSV is the supported
report path) — import and export are different problems.

---

## 5. Hard-won gotchas (do not rediscover these)

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Worker chunk not found` at bundle time | custom `metro.config.js` middleware/transformer overrides | keep the Metro config minimal (wasm assets only) |
| `Unable to resolve wa-sqlite.wasm` | `wasm` missing from `assetExts` | keep `assetExts.push('wasm')` |
| `Unterminated string in JSON` at boot | expo-sqlite's **sync** web bridge truncates results (drizzle's Expo driver is sync-only) | web uses `client.web.ts` (async + `drizzle-orm/sqlite-proxy`) |
| DB never opens / 30 s timeout | COOP/COEP headers missing → no SharedArrayBuffer | serve with `scripts/serve-web.mjs` (headers on by default) |
| `table accounts already exists` | bookkeeping table renamed between drivers | `client.web.ts` adopts `__drizzle_migrations` and tolerates "already exists" statements |
| Empty app in the browser preview | production web export has `__DEV__ === false` | bootstrap seeds demo data on web and marks onboarding complete (release Android keeps the real wizard) |
| Dragging across a chart scrolls the page | the native ScrollView steals horizontal drags inside modals/scroll screens | charts lock the scroll screen (`chartScrubbing` store) on pan activation, use `activeOffsetX`/`failOffsetY`, web `touchAction="pan-y"` |
| Balance charts flatlined near the bottom | zero-based axis for balance data | `LineChart baseline="auto"` for net worth/account/portfolio charts |
| FAB floating over the drawer | FAB rendered as a sibling of `<Drawer>` | render it from `screenLayout` so it lives inside the drawer scene |
| `Cannot find native module 'ExpoUI'` on web | `@expo/ui/jetpack-compose` is Android-only and throws when required on web | only require it in `device-palette.service.native.ts`, guarded + Android-only |
| Recurring "31st" payment drifts to the 28th | date-fns `addMonths` clamps month-end | `anchor_day` column + skip months without the anchored day (`advanceRecurrence`) |
| Inputs hidden behind the keyboard (Android) | RN `Modal` windows do not `adjustResize` | `useKeyboardHeight` lifts the bottom sheet and caps its max height — **Pass 26**: sheets are now `@gorhom/bottom-sheet` portals and use its `interactive` keyboard behavior + `android_keyboardInputMode="adjustResize"` |
| Sheets/modals open squashed, invisible, or a second sheet never appears — Android only, web fine | RN `Modal` + Reanimated on the new architecture (`reanimated#6659`) and multiple native Modal windows | never use React Native `Modal` for app dialogs: `src/components/ui/sheets.tsx` is a single `@gorhom/bottom-sheet` portal (`stackBehavior="push"` for nesting), `GlobalDrawer` is a plain root overlay, and the provider lives in `src/app/_layout.tsx`. Re-run `node scripts/verify-modals.mjs` after touching any of them |
| M3 typography feels enormous on a data-dense finance screen | the official M3 scale is tuned for larger editorial layouts | `theme.tsx` applies a **0.92 density factor** on top of the M3 scale; the user's text-size setting stacks on it. Do not remove this without a device screenshot review |
| Segmented control’s selected pill spills past the right edge | indicator width was measured from the padded/bordered outer container | measure the **inner track** (the `View` with `flex:1, height:36`), keep the indicator as its absolute child, and clip the outer container (`overflow:'hidden'`). Re-run `verify-m3.mjs` (it asserts the geometry) |
| Switches look like the browser default (pink track/teal thumb), not M3 | React Native Web’s `Switch` ignores the M3 `trackColor`/`thumbColor` pair | use `M3Switch` from `ui/controls` everywhere; never render a raw RN `Switch` |
| Bottom nav appears where it isn't needed (composer, settings, detail) | it was rendered for every route except onboarding | `RootBottomNav` renders **only** when `isPrimaryRoute(pathname)` (`/`, `/transactions`, `/budgets`, `/analytics`) from `src/utils/routes.ts`; the FAB and toast offset use the same predicate. Pushed screens must not assume 72dp nav clearance |
| Android back on Settings closes the whole app | the drawer used `router.dismissTo('/settings')`, which **replaced** Home instead of pushing Settings (no history to pop) | use `router.navigate` for pushed destinations; `AndroidBackTrap` falls back to Home when there is no history, and Home uses double-back-to-exit (2 s window) |
| Ledger calendar days become red blocks / white focus rings | activity days were filled with `primaryContainer`, and web focus outlines weren’t suppressed | use `surfaceContainerHigh` for activity, `primaryContainer` only for the selected day, and set `outlineWidth: 0` on calendar day Pressables on web |
| Web preview stretches to the desktop width | there was no viewport constraint | `PhonePreviewFrame` max-width **392dp**, `testID="phone-preview-frame"`; never position fixed overlays outside it |
| Widgets crash/blank after a React Compiler build | compiler memoizes widget components by adding hooks — widget primitives must not use hooks | `'use no memo';` at the top of `src/widgets/components.tsx` |
| Widget data never updates / "Worker chunk" style startup errors | the widget task handler must be registered in the entry point | custom `index.ts` registers the handler, then imports `expo-router/entry` last |
| `expo prebuild --platform android` deleted the release keystore | prebuild clears `android/` | keystore backed up to `%TEMP%\opencode` before prebuild; restore it after (or keep a copy outside `android/`) |
| `react-native-android-widget` plugin generates no widgets | plugin param `widgets` missing (expo install adds the plugin bare) | keep the full plugin config in `app.json` (widgets + fonts) |
| Protocol error (Emulation.setDeviceMetricsOverride) in the verify scripts | Chrome 154 rejects viewport emulation from puppeteer-core 25.x | scripts launch with `defaultViewport: null`; the window size defines the viewport (~500×748 in headless — the OS minimum window width) |
| `/category/<id>` cannot be deep-linked in a verify run | category ids come from `createId` (random per boot) and rows navigate with `router.push`, so ids never appear as hrefs | click a row on `/category-trends` in the same browser session, then screenshot the detail page |
| Verify script clicks the wrong (hidden) control after navigating | the previous Stack screen stays mounted in the DOM with its own interactive copies; `document.querySelector` returns the hidden one first, and a "fall back to all matches" pill check can also mask the next screen's LoadingBlock | scope probes to the *visible* instance (bounding rect > 0), take the last match, and retry clicks that can race the refetch/LoadingBlock |
| Demo amounts 100× too small ("Rapido −₹1.50") | seed literals authored in rupees were written straight into paise fields | keep `_00` on intended-rupee literals in `seed.service.ts` (match the `round` step: `10_00` = nearest ₹10) |
| Theme revamp "doesn't apply" on reload | theme defaults live in the bundle **and** in stored settings; the stored settings win | ship defaults with a `themeVersion` bump (`settings.service.ts` currently 3) and migrate only the previous defaults, never an explicit user choice — and rebuild/reload the export (a dev server serves the old bundle) |
| Bottom-nav layout edits silently do nothing | `(app)/_layout.tsx` renders `BottomNav`, the destination list also feeds the drawer index | edit the destination array in one place (`BottomNav.tsx`) and keep `/analytics` labelled "Insights" so `TopTabs`/drawer/nav never disagree |
| Drawer gets slower the longer the app runs (Android APK) | `DrawerContent` held a `useQuery` that re-runs on **every** `useDbStore.revision` bump (any write anywhere), plus ~50 rows + the nav options were recreated on every drawer open/bump | gate the net-worth query on `useDrawerStatus()` and cache the last value in a ref, `React.memo` the destination rows, `useCallback` `drawerContent`/`screenLayout`, `useMemo` `screenOptions`, and set `freezeOnBlur: true` (the prop alone is enough — no `enableFreeze()` call needed; `DrawerView` destructures it from screen options and passes it to `react-native-screens`' `Screen`) |
| Custom calendar cells (`calendar.tsx`, `DatePickerSheet`, ledger calendar) | hand-rolled month grid | all date picking goes through `src/components/ui/calendar.tsx` (`react-native-calendars`, JS-only so no prebuild, but the APK must be rebuilt); its `dayComponent` receives `DayProps & { date?: DateData }` where `DayProps.date` is a `string`, so custom cells must accept `date?: DateData` and guard |
| Toast invisible / never dismissed | toasts render in the root layout **after** the `<Stack>`, so they paint above modals — but an `onAction` toast used to never auto-dismiss and thin bars were easy to miss | `ToastMessage` now always carries `durationMs` (base 3.4 s, undo 6.5 s, error 5.2 s) and renders a countdown line; pass `{ title }` to show a bold heading with the summary as the muted detail (`toast.undo('₹450 · Zomato', undo, { title: 'Saved' })`) |
| Bulk quick entry never triggers / re-asks the same split | `looksLikeList()` (`,`, `;`, newline) routes to the **list** prompt — a single movement that merely contains a comma (a people list, two items on one bill) must stay in the single flow | the list prompt is told never to split a single movement and to return non-plain fragments in `excluded`; `parseAiCommandList` drops unusable rows and fails with `empty` so the caller falls back to `analyzeQuickEntry`; the list cache slot is `mode: 'list'`, and `AI_PROMPT_VERSION` must be bumped whenever prompt text changes |
| Dashboard flashes spinners / every card rebuilds after any write | `useQuery` used to set `loading: true` at the start of every re-run, and `notifyDbChanged` bumped once per service write (multi-write saves re-ran every subscriber per write) | `useQuery` is stale-while-revalidate (keeps previous data; `loading` only before the first `resolved` result) and `notifyDbChanged` coalesces to one bump per tick — do not "fix" either back to eager loading |
| A screen stuck on its loading state after the data resolved | a query whose value is legitimately `null` (e.g. `getImportBatchBundle` for a missing batch) | `useQuery` tracks a `resolved` flag separately from `data` — `loading = !resolved && !error`; never infer "loading" from `data === null` |
| Revenue/expense analytics influenced by statement imports | an unconfirmed draft must never reach `transactions` | only `/import/[batchId]` (or the explicit “Import without review”) writes rows, through `insertImportedTransactions`; drafts live in `import_drafts` and are deleted when resolved or abandoned |
| Backup restore leaves stale statement drafts | staging tables are wiped by restore but excluded from backup files | `VOLATILE_TABLES` (`import_batches`, `import_drafts`) covers both: excluded from `createBackup`, still in `USER_DATA_TABLE` delete order |
| “Latest Material UI” silently breaks the Android build | `react-native-paper@6.0.0-alpha.x` exists but 5.15.4 is the latest **stable** (published 2026-11-02) and the version tested with Expo 57 / RN 0.86 / RNW 0.21 | install via `npx expo install react-native-paper`; keep Paper imports inside `src/components/ui/paper.tsx` + wrapper internals so a future 6.x upgrade is one layer |
| Charts ignore the new Settings → Charts options | a component imported the palette directly or passed hard-coded `showAverage`/`showGrid` | every chart calls `useChartSettings()`; explicit props still win. `LineChart`/`BarChart` downsample to `maxPoints` and map taps back through the original index array |
| Drawer “closes then reopens” / differs between X and modal | two state machines (native `expo-router/drawer` + root `GlobalDrawer`), and `drawerOpen` was never reset on navigation | only `GlobalDrawer` is opened (header + More), native edge-swipe is disabled, route changes reset the store, and the overlay owns backdrop/X/back close |
| Alerts jump when reduce-motion is off | multiple toasts stacked in a flex-end container, each entering with a spring | one snackbar at a time (newest wins), fade entrance, transform-only countdown; see `ui/feedback.tsx` |
| Web phone frame gets desktop gutters / wrong pair decisions | `useDesignLayout` read window width (500+) while `PhonePreviewFrame` caps the app at 392 dp | `PhonePreviewFrame` measures the frame and supplies `DesignWidthProvider`; `useDesignLayout` reads context width before `useWindowDimensions` |
| Contract redesign work leaves legacy tokens / raw hex | old screens used `theme.colors/spacing/radius/m3`, `GradientBlobs`, legacy variant aliases | use `theme.design` only (`d.color`, `d.space`, `d.shape`, `d.size`, `d.type` or contract `AppText`/`MoneyText` variants); `GradientBlobs` removed; `verify-phase9.mjs` + grep audits guard routes |
| verify-modals fails on Apply after filter preview | FilterSheet primary label is now `Show N transactions` (contract §08 match preview) | updated `verify-modals.mjs` to click prefix `Show ` (falls back to `Apply`) |
| verify-lock fails on app-lock switch | script looked for `input[role="switch"]`; `SettingSwitch` renders a pressable `role="switch"` | updated `verify-lock.mjs` to click the `role="switch"` row containing "Require unlock" |

---

## 6. Wallet by BudgetBakers — research & decisions

Researched `budgetbakers.com/en/features` and Material Design 3's colour/data-viz guidance.

| Wallet feature | Decision |
| --- | --- |
| Smart budgets: recurring + one-time, category tracking, rollover, real-time visual indicators | **Adopted** — budgets support weekly/monthly/yearly/custom (one-time via a custom range), per-category, rollover toggle, and now **circular gauges** with safe-to-spend and end-of-period projection. |
| Interactive charts, trend analysis, forecasting, anomaly detection | **Adopted** — trend/line/bar/donut/flow charts with scrub tooltips, deterministic month-end forecast, and a review queue that flags unusual amounts. |
| Scheduled payments: reminders, subscription management, payment calendar | **Adopted** — recurring + subscriptions with annualised cost, upcoming list, per-launch posting, in-app reminders, calendar view. |
| Receipt scanning & storage, split transactions | **Adopted (local)** — attachments stored on-device, real split editor with balance validation. |
| Reports: CSV/PDF, tax reports, custom ranges | **Partly** — CSV export (transactions + monthly summary), JSON backup/restore, custom periods. PDF/tax-report templates are not in V1. |
| Import transactions from files (YNAB/Monarch-style) | **CSV + JSON done; PDF is the #1 next feature** (user brief 2026-10-16, §7 “Transaction Inbox”) — OFX/QFX follow; the differentiator is the review + merchant-memory loop around it, not the parser. |
| Multi-currency with live exchange rates | **Storage yes, rates no** — currencies are first-class in storage and formatting; there is no FX feed (offline-first). |
| Bank sync (15,000+ banks, PSD2), cloud sync, family sharing, AI/ML categorisation | **Declined for V1** — would require a backend, credentials or network calls, which contradicts the local-first promise. Deterministic rules replace the AI categorisation; **file-based statement import (CSV/OFX/PDF) is the planned next ingestion path, with SMS/notifications kept deliberately best-effort**. |
| Needs vs wants classification | **Declined** — not a Wallet feature, and tags already cover “Trip / Work / Family / Tax” without adding a second taxonomy to maintain. |

Design guidance applied: charts take their colour from the active palette
(`buildChartTokens`) with Material's primary/secondary/tertiary leading multi-series charts;
gauges and count-ups provide the “visual indicators” Wallet is known for; motion respects the
reduce-motion setting.

---

## 7. Next actions (priority order)

1. **Transaction Inbox + statement import + merchant memory** — the #1 next feature (user brief, 2026-10-16). Deliberately prioritised **above** notification/SMS capture: background capture rules vary per Android OEM and can never be the only path. Design, scope and open questions are in “Transaction Inbox + statement import (planned)” below.
2. **Flexible budget cycles** — budgets (and any period the app calls “this month”) should follow a real pay cycle or statement cycle, not just the calendar month (user brief, 2026-10-16). Scope in “Flexible budget cycles (planned)” below.
3. **Safe-to-Spend v2 + forecast warnings** (second brief phases C/D) — **done (Pass 34)**: emergency reserve setting, confirmed expected income, credit-card obligations, day-by-day forecast timeline + calm shortfall/reserve warnings.
4. Recurring editor fields (end date, reminder offsets, notes) — **done (Pass 36)**; multi-day monthly schedules still open.
5. AI follow-ups: import-time batch categorization review, rules created from accepted corrections (this is where merchant memory plugs in), merchant→category alias memory.
6. **Subscription intelligence (phase E)** — **done (Pass 33)**: on-ledger price-increase/drop detection, duplicate + lapsed flags, dedicated `/subscriptions` review screen with update/pause/resume/edit/untrack actions, Inbox suggestions (user chose this over budget cycles and approved on-ledger pricing, no network API).
7. Anomaly detection (phase I): merchant/category vs a 3-month average, paycheck detection — **done (Pass 35)**: Inbox suggestions (`spend_anomaly`, `paycheck_detected`); dedicated screen still future.
8. Quick-entry follow-ups: on-device speech input (the composer relies on the keyboard mic today), a widget “recent transactions” provider, and per-widget configuration screens.
9. SMS ingestion (best-effort convenience only) — the Android native reader over `src/services/sms/`; it must never be the only capture path, and nothing fake ships before it exists.
10. PDF/XLSX **report export** templates (import is item 1 — export is a separate renderer problem).
11. Screenshot review at phone widths once Chrome viewport emulation is usable again (puppeteer/Chrome CDP mismatch — see §5).

> **Pass 16 APK — built (2026-10-07)**: `wallnut-2026-10-07.apk` (74.5 MB, warm build 4m 13s) — verified with `aapt2` to contain all four widget receivers (`Snapshot`, `Balance`, `QuickAdd`, `Upcoming` with labels), `WIDGET_CLICK` + `APPWIDGET_UPDATE` actions, `widgetCategory=home_screen`, `updatePeriodMillis=1800000`, the `wallnut://` deep-link scheme, and the bundled Inter fonts. A fresh APK is needed for Pass 19/20 (theme, calendars, drawer fix, bulk quick entry). Install with `adb install -r <file>.apk`, then add a widget from the launcher — widgets never work in Expo Go.

### Transaction Inbox + statement import (planned — user brief, 2026-10-16)

The user is locked out of aggregators by choice (“I don’t trust 3rd parties with my
banking login”), so their only path today is manual entry. The feature is **not a PDF
uploader** — it is a way to capture transactions Wallnut would otherwise miss, recover
the context behind purchases, and let the user decide what belongs in the ledger:

```
Import (bank statement / export file)  →  Review (staged drafts)  →  Confirm (write to ledger)
```

**Non-negotiables**

- **Staging, not writing.** Extraction never touches the ledger. Drafts live in their own
  tables/status; totals (dashboard, analytics, budgets, safe-to-spend, widgets) must never
  include an unconfirmed draft. The CSV wizard already behaves this way (map → preview →
  dedupe → review → commit) — every new source reuses the same pipeline
  (`src/services/import/pipeline.ts` is pure and unit-tested).
- **Review screen per draft**: date, the bank's raw description, best-effort merchant,
  amount, suggested category (from rules/aliases, explained as “from your saved rule”),
  an optional note prompt, plus split / mark-transfer / skip / **Later**. Confirm in bulk
  or one row at a time. “Later” must survive navigation and app restarts.
- **Duplicate detection warns, never assumes.** Same date + same amount can be two real
  purchases — mark “possible duplicate” with keep-both / skip, and reuse
  `buildFingerprints()` + `findDuplicateGroups()` rather than inventing a second matcher.
- **Merchant memory**: a correction on a reviewed row can be saved as a rule —
  *WHEN merchant matches X → THEN suggest category Y* (via `rules.service` +
  `utils/merchant.ts` aliases). Preselect + explain the source; never silently apply, and
  never auto-reuse a previous transaction's personal note. Add “apply silently” only as an
  explicit per-rule choice.
- **Reconciliation**: at the end of a batch (and from `/review`) compare the statement's
  opening/closing balance and totals against the account's ledger for the same window —
  “statement says ₹X, Wallnut says ₹Y → 2 rows missing, 1 possible duplicate”.
- **Capture status**: add an explicit `transactions.captureSource` (`manual | csv | ofx |
  pdf | sms | notification | widget | ai`) + `importBatchId`. Today nothing records where a
  row came from (`is_reviewed` + `fingerprint` exist; there is no origin column). Surface
  it as a row badge + filter (“Imported”, “Unreviewed”) so “find unreviewed imports” is a
  real query, not a guess.

**Formats — phased, honest about reliability**

| Phase | Format | Notes |
| --- | --- | --- |
| P1 | **CSV** + **review staging + merchant memory** | **Done (Pass 21)** — staging tables, `/import/[batchId]` review screen, capture source badge/filter, suggest-mode merchant memory, Inbox + Data entrances, drafts deleted on resolution and excluded from backups. |
| P2 | **PDF statement** | Picking is solved (`expo-document-picker` + `expo-file-system`, both already used by the import wizard/composer). **First task is a spike**: `pdfjs-dist` under Hermes (needs DOM shims and a worker strategy) vs a native text-extraction module (requires prebuild + a config plugin). Text-based statements then get line/column heuristics + a “confirm the columns” step like the CSV wizard, and a **saved per-bank template** once a layout is confirmed. Scanned/image PDFs and password-protected files must fail with a clear “not supported yet / unlock it yourself first” state — never a fake success. **Never persist the PDF or its password**: read from the cache copy, delete after extraction, ask for passwords per import and discard immediately. |
| P3 | **OFX / QFX** | Structured and easy to validate — cheap now the staging/review layer exists (drafts already carry `ofx` as a source). QIF only if asked. |
| later | XLSX | Reuse the CSV path with a spreadsheet reader; no priority. |

**Security & retention (design the storage layer before the uploader)**

- Payment statements are the most sensitive data the app will ever hold.
- Temporary import vault: keep the original file only while extraction/review runs; delete
  on commit **by default**, with an explicit “keep an encrypted copy” opt-in (and a
  “delete everything from this import” action).
- No statement content, account numbers or raw descriptions in diagnostic logs; review
  backup/restore behaviour for drafts (drafts should not survive a wipe silently).
  **Pass 21:** `import_batches`/`import_drafts` are cleared by restore/wipe but deliberately
  excluded from backup files (`VOLATILE_TABLES` in `db/tables.ts`), and resolved drafts are
  deleted the moment every row is confirmed or skipped.
- Honest encryption statement: today the SQLite file is not encrypted; before shipping
  PDF import, investigate `expo-sqlite` SQLCipher support + `expo-secure-store` for the key,
  or keep drafts file-only in the app cache with immediate deletion. Either way, Settings →
  Privacy must state exactly what is stored and for how long.
- Processing stays on-device (local-first promise). If a cloud OCR/AI step is ever offered,
  it must be opt-in, clearly labelled, and off by default.

**Existing pieces to build on**: `services/import/` (sources/normalize/validate/rules/dedupe/staging),
`screens/DataScreen.tsx` (wizard + backup/restore), `services/review.service.ts` +
`services/inbox.service.ts` + `/review` + `/inbox` (attention queue already lives here),
`utils/rules.ts` + `services/rules.service.ts` (apply + suggest modes), `utils/merchant.ts` +
`services/merchant.service.ts`, `utils/inbox.ts` priorities, `transactions.fingerprint` /
`is_reviewed` / `capture_source` / `import_batch_id`, `/import/[batchId]` review screen.

**Missing**: XLSX import (low priority), PDF password success path verified against a real
encrypted statement (the prompt/error mapping exists; no encrypted fixture is committed),
device hardware verification of native PDF extraction spacing + Android hardware checks
(widgets, keyboard, back, TalkBack) — **Unverified** until a device APK. Split / mark-transfer
editing inside the review sheet and statement retention controls landed in Pass 31; account
numbers are scrubbed from committed batch metadata and originals are never stored.

**Work breakdown (in order — each slice ships and verifies on its own)**

1. ~~`transactions.captureSource` + `importBatchId`~~ — **done (Pass 21)**: migration 0010,
   backup table list, Records badge, Source filter (Imported / Manual entry / Needs review).
2. ~~`import_batches` + `import_drafts` + `staging.service.ts`~~ — **done (Pass 21)**: stage a
   preview, list/resume batches, update/skip/confirm drafts, confirm bulk, abandon; pure
   semantics (draft → row, suggestions never applied) unit-tested.
3. ~~Review screen (`/import/[batchId]`)~~ — **done (Pass 21)**: cards, per-row edit sheet,
   skip, bulk confirm, duplicate handling (“Clear them”, auto-skipped on bulk confirm),
   **Later**, abandon, progress “N of M reviewed”, Inbox + Data entrances. Split / mark
   transfer from the review sheet remain for a later slice.
4. ~~Merchant memory~~ — **done (Pass 21 + Pass 31)**: “Always suggest this category” writes a
   suggest-mode rule + merchant alias; imports preselect it and explain the source
   (“From ‘Remember Amazon’”), nothing applies silently. The per-rule apply/suggest
   choice *is* the “apply silently” switch — the rule editor and rule list now label
   the modes **Apply silently** / **Suggest only** explicitly (Pass 31).
5. ~~Reconciliation card~~ — **done (Pass 30, extended to PDF in Pass 31)**: statement
   opening/closing balance + totals vs the account's ledger for the same window
   (pure comparator in `utils/reconcile.ts`, service reads the window); PDF statements
   detected opening/closing balances and period flow into the same card.
6. ~~PDF~~ — **done (Pass 31)**: extraction bridge `services/import/pdfText(.web|.native).ts`
   (`pdfjs-dist` legacy on web with the fake worker on the main thread; `expo-pdf-text-extract`
   / PDFBox + PDFKit on device), pure line parser + header/column detection + confirm-columns
   step with live row preview, saved per-bank layouts in the `statements` settings group,
   password sheet (value kept in memory only; PDFBox/pdf.js password APIs), honest
   no-text/scanned/invalid states, statement meta for reconciliation, staged review through
   the existing pipeline. The parser handles serial-number columns, day-first/month-first/ISO/
   named-month/compact dates with auto date-order detection, wrapped multi-line transaction
   blocks, broader header/amount variants, dated opening/closing rows and stable month/address-
   independent layout signatures (17 unit tests + server/PDF web verification 81/81).
   Password success path and native extraction spacing on real hardware remain Unverified
   (no encrypted fixture in repo; no device APK built by agents — web/tests only).
7. ~~OFX/QFX parser over the same staging layer~~ — **done (Pass 30)**: pure parser
   (`utils/ofx.ts`), OFX mapping, statement details, migration 0011 `statement_meta`,
   reconciliation, `verify-ofx.mjs` (32 checks).
8. ~~Settings → Privacy retention controls~~ — **done (Pass 31)**: `Settings → Security & privacy`
   → **Statement imports**: “Originals are never kept” statement (files read on device and
   discarded, passwords never stored/logged, no upload), staged batches list with per-import
   **Delete** (“delete everything from this import”) + **Delete all staged data**, saved PDF
   layouts list + delete, and **Delete import history** (completed batch metadata + clears
   `transactions.import_batch_id`, ledger rows and their imported label stay). Resolved batches
   already delete drafts and scrub account number/bank ID from committed metadata; staging
   tables remain excluded from backups and cleared on restore. A “keep an encrypted copy”
   opt-in is deliberately **not** offered because originals are never persisted (SQLite is
   not encrypted) — the UI states this honestly.

### Flexible budget cycles (planned — user brief, 2026-10-16)

Problem stated by the user: “Most budgets are based on a per calendar month cycle. But
depending on how I'm paid each month, I can easily end up in the red until the end of the
month.” The fix is to make the **cycle** a first-class, user-owned object instead of the
single global `monthStartDay` integer.

**Scope**

1. **Cycle model** (`settings.finance`): a list of named cycles —
   `{ id, name, kind: 'month_day' | 'payday' | 'statement', anchorDay?, accountId?, payCadence? }`
   plus `activeCycleId`. `month_day` covers “starts on the 25th” (the existing
   `monthStartDay`, migrated into a default cycle named “Monthly”), `payday` anchors to the
   salary/income deposit day (detected from history, user-confirmable, deterministic
   fallback to `anchorDay`), `statement` mirrors a credit-card account's `statementDay`.
2. **Every “this month” follows the active cycle**: budget progress/pace/rollover, safe-to-spend,
   Home period pills, analytics/insights/reports, category month-on-month, widgets
   (`widgets/snapshot.ts` reads `settings.general.monthStartDay` today), and period labels
   (“25 Sep – 24 Oct”, not “October”).
3. **Per-budget override (optional)**: a budget may pin its own cycle (e.g. the card budget
   follows the statement cycle) — default is the active cycle.
4. **Safety rails**: cycles never change historical bucket boundaries retroactively for
   *past* periods (a cycle change takes effect from the current period forward); label must
   always show the concrete range; a sanity check rejects anchors that would create a
   2-day or 40-day period.

**Implementation notes**: `utils/date.ts` already has `startOfCycle` / `endOfCycle` /
`getPeriodRange(..., { monthStartDay })` and `monthCycleBuckets` — the work is to pass a
cycle *object* (anchor + kind + resolved start) through the services instead of a bare
number, and to add a resolver that maps “now + cycle” → `{ start, end, label }` (pure +
unit-testable). `budgets.period` is `weekly | monthly | yearly | custom`; add
`cycleId?: string | null` and a migration. `accounts.statementDay` already exists for the
card preset. Verification: unit tests for the resolver (incl. payday drift and Feb 28/29),
then screenshots of Budgets + Home with a 25th-anchored cycle showing the right labels and
totals.

**Work breakdown**: (a) pure cycle resolver + tests (`utils/date.ts` / `utils/cycle.ts`) →
(b) settings model + migration (`monthStartDay` → default cycle, Settings → Finance UI) →
(c) thread the resolved cycle through budgets/safe-to-spend/analytics/insights/widgets and
the period labels, with a per-budget override chip in the budget editor.

### Feature roadmap — status map (user's 23-point brief)

| # | Feature | Status |
| --- | --- | --- |
| 2 | Credit cards own system | **Partial** — limit/available/utilisation, statement + due days, min payment in the editor; still to do: statement panel + min/full due surfaced on the card, one-tap "Pay card" (bank → card transfer, never an expense) |
| 3 | Safe-to-spend flagship | **Done (Pass 34)** — global Home focal + breakdown: available cash + confirmed expected income − emergency reserve − upcoming bills − credit-card dues due before payday − planned savings − budget commitments, per-day; Settings → Finance reserve; per-budget safe-to-spend also lives on Budgets |
| 4 | Net worth understands everything + monthly history | **Mostly done** — accounts (+flags) + receivables − payables across every screen and the trend; month table still to do |
| 5 | Statement import | **Done (CSV, JSON, OFX/QFX, PDF)** — shared map/preview/dedupe → staged review → confirm pipeline; OFX/QFX + reconciliation (Pass 30); on-device PDF text extraction, confirm-columns step with live preview, saved per-bank layouts, password sheet, scanned-PDF honest failure, review split + mark-transfer, privacy retention controls (Pass 31). XLSX is the only remaining format (no priority) |
| 6 | SMS transaction detection | **Architecture ready** (`src/services/sms/`); native Android receiver + tri-state setting still to do — **best-effort convenience only, deliberately behind file-based import** |
| 7 | Rules engine | **Done** (rules + editor). Advanced AND/OR conditions are future |
| 8 | Recurring detection | **Done** — `detectRecurringCandidates()` finds monthly patterns from history; confirmed candidates become manual-confirmation schedules (Inbox + Recurring screen); editor fields Notes/End date/Reminder landed Pass 36. Multi-day monthly schedules still to do |
| 9 | Subscription waste detector | **Done (Pass 33)** — on-ledger price-increase detection, duplicate/lapsed flags, dedicated `/subscriptions` review screen (monthly/annual totals from actual charges, one-tap update expected amount, pause/resume, untrack), Inbox suggestions; no external price catalog by design |
| 10 | Cash-flow calendar | **Partial** — day cells show actual spent/income + scheduled markers; expected-monthly per day and payday emphasis to do |
| 11 | Cash-flow forecasting | **Mostly done (Pass 34)** — month-end deterministic forecast + day-by-day actual/scheduled/estimated timeline with shortfall and reserve-dip warnings in ForecastCard (Outlook + Cash flow); longer 30-day line chart still future |
| 12 | Goals with funding | **Mostly done** — target/saved/required-monthly; "behind pace" badge to do |
| 13 | "What changed?" analytics | **Partial** — monthly comparison widget + report; dedicated compact section next |
| 14 | Merchant intelligence | **Done** — merchant detail with totals, average, trend, categories |
| 15 | Tags | **Done** — tags, picker, filtering; a tag report screen is future |
| 16 | Reimbursements | **Partial (Pass 15)** — shared expenses cover split bills, receivables and payback tracking; a reimbursement status on ordinary tagged transactions is still future |
| 17 | Split transactions | **Done** — split editor with balance validation, expanded by `effective_ledger` |
| 18 | Split bills → Money owed | **Done (Pass 15)** — shared expenses: people, groups, 4 split types, payer selection, computed balances, partial settlements; flows into Money Owed + net worth |
| 19 | Powerful search | **Mostly done** — search covers merchant, description, notes, reference, category, account, transfer account and tags; NL search will ride on the AI assistant |
| 20 | Export / backup | **Mostly done** — CSV/JSON export + restore (all 23 tables, rollback-safe); Excel/PDF export stays minimal by design (CSV is the supported report path — import is the priority), automatic local backup to do |
| 21 | App lock | **Done (Pass 13)** — biometrics (native) + salted-hash PIN fallback + auto-lock timeout + Lock now, enforced by the root layout |
| 22 | Privacy mode | **Done** — `security.hideAmounts` masks every amount through `useMoney().format`; eye on the Home hero + long-press the header avatar toggles it |
| 23 | Custom dashboard | **Done** — drag-to-reorder, visibility, per-widget config, presets |

> **Done in Pass 11: safe-to-spend flagship, credit-card payment flow, privacy mode, "What changed?" section, recurring detection.** Everything else stays on the roadmap above.

### Pass 14 — user-requested additions (all landed)

| Request | Status |
| --- | --- |
| Colour picking for accounts | **Done** — colour + icon pickers in the account editor (22 swatches + custom hex, shared `ui/ColorField`) |
| Analytics distinguish accounts by colour | **Done** — "Accounts" section with per-account colours, spending shares, balances; tapping opens the account |
| More account types | **Done** — added **wallet, mortgage, insurance** (mortgage = liability, insurance = non-spendable); 10 types in total |
| One-handed navigation | **Done** — bottom nav (Home · Activity · create · Analytics · More) with the create action in the thumb zone; drawer stays under More/header |
| Detailed reports per area | **Done** — Balance, Outlook, Spending, Credit, Assets added to Reports (cash flow, monthly review and health already existed) |
| Shopping list feature | **Done** — lists with item name/price/qty, tick-off, and one-tap "Create transaction" that writes a single itemised expense (splits per item) |
| Font choices (Poppins etc.) | **Done** — Appearance → Typeface: Inter, Poppins, Manrope, DM Sans, Sora, Outfit, Space Grotesk, Lora; loaded on demand |

### Pass 19 — visual design brief (finance-app reference) — status map

| Brief item | Status |
| --- | --- |
| Green brand identity, light gray-green canvas, white surfaces | **Done** — `botanical` accent + light palette defaults (`themeVersion: 3`) |
| Home hierarchy: status → spending → activity; no decorative graphics, no oversized empty cards | **Done** — default widget order `net_worth → quick_actions → income_expense → category_breakdown → recent_transactions`; hero card is the only filled/gradient surface |
| Quick actions with labels (Add expense / income / Transfer / Budgets) | **Done** — `quick_actions` widget (also in the widget library for custom dashboards) |
| Income vs expense comparison + top-3 categories with progress bars + "View all" | **Done** — `IncomeExpenseWidget` FlowTiles, `CategoryBreakdownWidget` top-3 + Others |
| Transactions: merchant/amount emphasis, quiet metadata, day groups, pill tabs, circular icons | **Done** — statement cards, `rowTimeLabel`, pill tabs (All/Expenses/Income/Transfers), circular icon tiles |
| Insights: total spending + period filters + category chart, Amount/Percentage toggle, insight banner | **Done** — Spending tab (`analytics.tsx` rebuilt); Income/Net worth/Trends host the older sections |
| Bottom nav Home · Transactions · + · Budgets · Insights | **Done** — `BottomNav.tsx`; drawer moved to the header avatar |
| Never signal money direction by colour alone | **Done** — `MoneyText` signs, change pills all carry an arrow, `+`/`−` on deltas |
| Still to restyle (older pattern: uppercase `label` captions, back-chevron `ScreenHeader`) | Settings pages, reports, detail screens (category/merchant/account/budget detail), composer, `/review`, drawer — functional but not yet sentence-cased/`AppHeader`-ised |
| Still to check visually | Narrow-width (320 px) wrap on the Insights period row; RTL; tablets |

### Second-phase brief (shared expenses → intelligence) — status map

| Phase | Feature | Status |
| --- | --- | --- |
| A | Shared expenses / Splitwise-style | **Done (Pass 15)** — groups, dynamic line items, multiple payers per bill, equal/exact/%/shares, exact member balances + fewest-transfer settlement suggestions, settlements between any members, partial settlements + undo, Money Owed + net worth merge, composer "Shared" mode, quiet opt-in reminders; verified end-to-end (`verify-shared` + `verify-trip`) |
| B | Financial Inbox | **Done** — `/inbox` is one attention queue (urgent / action / suggestion / info) over the review queue + recurring candidates + upcoming + goals + shared balances, with dismiss/snooze (`utils/inbox.ts`, `inbox.service.ts`, `verify-inbox.mjs`); the review queue already flags duplicate / uncategorised / unreviewed / large / broken-transfer rows. **Extension planned:** statement-import drafts report into this same queue (§7 “Transaction Inbox”) instead of a parallel surface |
| C | Safe-to-Spend v2 | **Done (Pass 34)** — emergency reserve (Settings → Finance), confirmed expected income before payday, credit-card obligations due before payday, visible breakdown on Home widget sheet + Outlook |
| D | Cash-flow forecast warnings | **Done (Pass 34)** — day-by-day actual/scheduled/estimated timeline + calm shortfall and reserve-dip warnings (never "you will run out") in ForecastCard on Outlook and Cash flow |
| E | Subscription intelligence | **Partial** — annualised summary + detection exist; price-increase detection and a dedicated review screen remain |
| F | Financial health score | **Done (Pass 37)** — transparent deterministic weighted score from five visible components (savings, emergency reserve, budgets, debt load, recurring commitments) with weights, rules and privacy masking on `/reports/health` |
| G | Goal projections | **To do** — projected completion date, contribution slider, cross-goal impact |
| H | What-If simulator | **To do** — copy/simulation model over the real ledger; must never mutate real data |
| I | Anomaly detection | **Done in Inbox (Pass 35)** — merchant/category vs 3-month average (latest completed cycle, ≥1.5× and ≥₹500, top 3) + stable monthly paycheck detection as Inbox suggestions; dedicated anomalies screen not built yet |

> Rules that carry across every phase: AI never computes financial values (the
> deterministic engine answers first, AI only explains); local-first, no bank
> credentials; each phase follows data model → business logic → calculation → UI →
> persistence → restart-verify, and shared expenses may never inflate personal
> spending, settlements may never become income/expense, and credit-card payments
> stay transfers.
>
> Import rules (added 2026-10-16, §7 “Transaction Inbox”): a file never writes to the
> ledger — drafts stay staged until the user confirms; unreviewed drafts never count in
> spending, budgets, safe-to-spend or widgets; duplicate detection warns instead of
> assuming; learned rules only *suggest* unless the user opts into auto-apply; statement
> files and passwords are transient by default and never logged.


---

## 8. Pass log

- **Pass 1 � foundation**: schema (14 tables), services, analytics engine, import pipeline, seed data, theme system.
- **Pass 2 � pass-2 scope**: groups, credit cards, splits UI, adjust/reconcile, rules, goals, money owed, installments, templates, attachments, review queue, calendar, forecast, monthly review, financial health, saved reports, dashboard editor, settings tree.
- **Pass 3 � runtime truth**: web driver switched to the async proxy (the sync bridge truncated results); migration adoption for existing browsers; transfer net-worth fix; net-worth period boundary; 59 unit tests green; `tsc` clean.
- **Pass 4 � palette & motion**: Material tonal palette generator + Appearance controls (palette, device colours, chart colours); charts follow the selected palette; gauge rings for budgets/savings/utilization/goals; count-up hero numbers; bouncy presses on buttons, chips, icon buttons, tabs, FAB; spring gauge sweeps; screen entrance transitions and stack animations; back button falls back to the dashboard on deep links.
- **Pass 5 � breathing room**: dashboard default reduced to six widgets with 24px rhythm and one period control; repeated "This month" labels removed; borderless net-worth hero; budget list trimmed; one-time layout tidy-up for existing databases.
- **Pass 6 — interaction fixes**: tag selection visible in the composer (checkmarks + selected chips) and new tags prompt for a name; review queue no longer floods on expected charges (income and recurring excluded, 6x average with a 10,000 floor, transfers labelled as transfers); launch notification when recurring payments/installments post.
- **Pass 7 — navigation, scope, charts, material**: bottom tabs → searchable hamburger drawer + floating add button; Home account scope selector (All accounts / per-account) that re-scopes the hero and analytics; chart rewrite (scrub vs scroll lock, persistent tooltips, auto-baseline for balances, stronger areas); keyboard-safe bottom sheets; Material You via `@expo/ui` + filled tonal surfaces; Accounts screen rebuilt after review; recurring anchoring fix (month-end skip), overdue visibility, custom-cadence maths, `ai_cache`/`anchor_day` migrations.
- **Pass 8 — AI MVP (DeepSeek)**: provider abstraction + DeepSeek JSON provider; privacy filter; engine-built compact context; intent detection → engine query → deterministic fact → AI explanation; transaction categorization with accept/dismiss in the composer; Home AI insight card; Financial Intelligence assistant screen; affordability ("can I afford ₹X") using pure, tested maths; monthly-review AI block; AI & Intelligence settings (BYO key stored locally, privacy modes, feature toggles, model/base URL, test connection, usage + estimated cost, clear cache); SQLite AI cache with deterministic hashing and TTLs; all AI paths degrade gracefully (disabled / no key / offline / timeout / rate limit / invalid JSON).
- **Pass 9 — brand colour + assistant polish**: merged the stale-feeling indigo identity into a **vivid magenta brand** (`magenta` accent is the new default, one-time migration from the old indigo default); deep violet-tinted dark palette; gradient net-worth hero (deep tonal accent gradient, vivid accent line, white number) and gradient FAB via `expo-linear-gradient`; assistant answers now replace the raw fact instead of repeating it, prompts rewritten for direct, non-padded answers (₹ formatting, essential/discretionary split allowed as a general observation only), suggested-question chips moved to an always-available horizontal rail above the input, prompt versioning invalidates stale cache entries; affordability parser no longer reads the "5" in "ps5" as ₹5 and asks for a price when none is given; per-widget + route-level error boundaries so a single failing card/screen can never kill the app.
- **Crash post-mortem (beta APK)**: the first APK of this pass crashed on reaching the dashboard because its JS bundle referenced `expo-linear-gradient` while the native project had been generated before the package was installed (native module missing → render throw). Lesson recorded in §9: install dependencies first, then build; never rebuild an APK while dependency changes are still landing. The follow-up builds link the module and include crash boundaries.
- **Pass 10 — real notifications, input formatting, first-visit hints, gauges**: local OS notifications via `expo-notifications` (reminders are queued at 9:00 on their date from the same deterministic reminder engine, taps deep-link, permission requested on first enable, refresh on launch + from Settings); rupee compact amounts always use Indian terms (₹1.2L / ₹3.4Cr) even with western digit grouping; every money input (`Field money`, `AmountField`, keypad display) groups digits live while storing the raw value; `ScreenHint` first-visit explainers (dismissed per screen in settings) on Accounts/Budgets/Goals/Money owed/Recurring/Installments/Investments/Calendar/Analytics/Rules/Templates/Tags/Merchants/Review/AI; Analytics gains three Wallet-style health gauges (saved %, budgets used, card used) and a real From/To custom range; Buttons no longer hug the left (parents decide alignment); FAB moved to the bottom-right; Templates now actually prefill the composer (amount/account/category/merchant params were being ignored); fixed IST date-shift bugs (`toISOString` on local midnight) in recurring saves, merchant/category period filters; category colour picker expanded to 22 swatches + custom hex; Appearance presets (Dark · Magenta, AMOLED · Magenta/Blue, Light · Blue/Magenta) and an AMOLED true-black canvas option; greeting/account-scope spacing on Home.
- **Pass 11 — flagship accounting features (from the 23-point brief)**: **Safe to Spend** is now a flagship Home widget (available cash − upcoming bills until next income − planned goal savings − remaining budget commitments, with a per-day figure; auto-placed after the hero once via `dashboard.safeToSpendPlaced`); **credit-card payment flow** — the card panel now has Pay full / Pay minimum buttons that open a prefilled bank→card transfer (payments stay transfers, never expenses) and the composer accepts `to`/`amount` deep-link params; **Privacy mode** — `security.hideAmounts` masks every figure at the `useMoney().format` chokepoint, with an eye toggle in the Home header and a switch in Security; **What changed** section in Analytics (income/spending/saved + biggest category deltas vs previous period); **recurring detection** — `detectRecurringCandidates()` finds monthly patterns from history and the Recurring screen suggests them with Create/Dismiss (created as manual-confirmation schedules); **cash-flow-aware analytics** now fetches the previous period summary.
- **Pass 12 — branding**: the supplied W/₹ mark is now the app identity. `scripts/generate-assets.ps1` derives the full set from `assets/brand-source.png` with System.Drawing (no extra dependencies): `icon.png` (1024, supplied art on white), adaptive foreground + monochrome (black ink, alpha from darkness so anti-aliasing survives), light/dark splash marks, in-app `logo-mark-dark/light.png` and the web favicon. `app.json` wires the white adaptive background, white light splash with the black mark and a `#0A0A13` dark splash with the white mark; the boot screen and drawer header use the mark instead of the "W" tile.
- **Pass 13 — ledger correctness, backup & security**:
  - **Net worth is canonical**: new `services/net-worth.service.ts` + pure `utils/net-worth.ts`. Accounts respect `include_in_net_worth` (archived accounts still hold real money), and open **receivables/payables join as assets/liabilities** — lending no longer looks like a loss, borrowing like income. Home hero, drawer, Accounts hero, Analytics, Health and the AI all read the same aggregation; the trend integrates debt creation/payments per day.
  - **Backup completeness**: all 23 user tables (rules, goals, debts, people, installments, templates, attachments, saved reports were missing), a table-by-table confirmation before restore, deletes moved *inside* the restore transaction (a failed restore now rolls back completely), settings no longer collide on replace, and balances + fingerprints are always recomputed from the restored ledger.
  - **App lock is real**: `security/` (salted-SHA-256 PIN via expo-crypto, PIN pad, full-screen lock overlay), auto-lock timeout setting (immediately/1/5/15 min), biometrics layered on native devices, "Lock now", and a legacy-state guard so the app can never lock without a way in. Verified end-to-end with `scripts/verify-lock.mjs` (enable → set PIN → lock → wrong PIN rejected → unlock → disable).
  - **Imports run local intelligence first**: merchant aliases canonicalise names, the rules engine assigns category/account/type/tags-to-be, `autoReviewImports` decides review state, and rules are re-evaluated at commit so an edit between preview and import still applies. Rules/merchant matching moved to pure `utils/rules.ts` / `utils/merchant.ts` (testable in vitest, no DB import chain).
  - **Forecast**: the cash-flow report now renders `getForecast` with pace-based expected spending (scheduled bills subtracted to avoid double-counting), clearly labelled an estimate with its basis.
  - **Account integrity**: `deleteAccount` counts both transfer legs and blocks on debts/installments/recurring/goals; `mergeUnusedAccount` repoints both transfer legs and every reference; `bulkUpdateAccount` refuses to create self-transfers.
  - **Tests**: 85 green (9 new net-worth cases incl. debt history, 6 import-rule cases).
- **Pass 15 — shared expenses (second product brief, Phase A)**:
  - **Data model**: `shared_groups`, `shared_group_members`, `shared_expenses`,
    `shared_expense_items`, `shared_expense_payers`, `shared_expense_participants`,
    `shared_settlements` (migrations 0005–0008) + backup list. Balances are
    **computed** (`utils/split.ts` + service), never stored — editing or
    deleting an expense can never leave a stale debt.
  - **Multi-payer trips**: every expense can have several payers (split payments)
    and several line items ("Train travel + Hotel stay"). Member balances are
    exact: `Σ paid − Σ share + settlements`; the group screen shows every member's
    balance and a greedy fewest-transfers list ("Amit → You ₹8,250"), including
    transfers between two other members, which can be recorded without touching
    the user's cash.
  - **Accounting (never regress)**: a bill's amount is always the sum of its
    items. Your own cash is the only thing that moves: expense = min(paid, share),
    lending = paid − share, payable = share − paid. The account still drops by
    what you actually paid and net worth only drops by your share. Settlements are
    `debt_payment` rows when the user is a party — never income, never expense.
  - **Splits**: equal, exact, percentage (basis points), shares — paise-safe largest
    remainder; invalid totals are rejected with human-readable errors. The user's
    per-person positions use proportional attribution normalised to the exact cash
    delta, so Money Owed can never disagree with the ledger by a paisa.
  - **Money Owed + net worth merge** the computed balances and dated movements;
    no `debts` rows are written for shared expenses, so nothing double-counts.
  - **UI**: `/shared` overview (owed/owe + groups + people + recent splits), group
    screen (expenses/balances/members/settled tabs, archive, member management),
    shared composer (dynamic item rows → group → split/payer person lists with
    per-person shares → live "what this means" preview), expense detail (items,
    payers, participants, settle up), Money Owed links here, person screen shows
    shared activity + settlements with undo, the main composer's type switch gains
    a **Shared** segment, QuickAdd gains **Shared expense**, drawer entry, optional
    quiet reminders (Settings → Notifications → Shared money owed, default off,
    14-day threshold, in-app only).
  - **A11y/automation**: ListRow/Chip/PickerSheet/QuickAdd/SegmentedControl expose
    button roles + labels, composer person rows are labelled ("Payer Rahul",
    "Split Neha"), and inputs can shrink (`minWidth: 0`) so narrow layouts never
    scroll horizontally.
  - **Tests**: 122 green (17 shared-expense cases incl. the ₹4,000/4-way scenario,
    the ₹30,000 villa split payment, proportional netting, rounding normalisation,
    settlement directions, member balances, settlement suggestions, item totals).
    Verified end-to-end: `scripts/verify-shared.mjs` (42 checks) and
    `scripts/verify-trip.mjs` (43 checks: two payers on one bill, a bill paid by
    someone else, member balances, suggested transfers, cross-member settlement,
    itemised batch with detail view).

- **Pass 16 — AI quick entry + Android widgets (third brief)**: see §4 for the full list. Key invariants: the model only ever produces a validated `AiFinancialCommand` (never SQL); every write goes through the existing services; ambiguous names become questions with local options; confirmation modes gate execution (high-risk never auto-saves); widgets render from a serialized snapshot built by the canonical services and refresh on every ledger/settings change, on app start, and every 30 minutes from Android; the custom entry keeps `expo-router/entry` as the root component.

- **Pass 17 — Wallet-style Records + per-category month-on-month**:
  - **Records statement** (`src/app/(app)/transactions.tsx` rewritten to the Wallet brief): header search + overflow menu, "LAST 30 DAYS"-style period strip with a Σ total, statement groups with subtotals (`WEEK 42`…), rows with circular category icons, reviewed badge, name › account › italic note, red/green amounts and relative dates; period sheet (7D/30D/12W/6M/1Y) and a view-options sheet; search, tabs, advanced filters, swipe actions, multi-select bulk edit and pagination all kept. Grouping resolves from the period via `utils/records.ts` (`resolveRecordsGrouping`: day/week/month); the Σ strip and subtotals come from `summarizeTransactions` / `getDailyTransactionTotals` with the same filters as the list (paging-proof) and exclude transfers unless the Transfers tab is active.
  - **Month-on-month per category**: `/category-trends` page (6M/1Y toggle, total + change card, grouped `BarChart` this-cycle-vs-previous, per-category rows with sparkline and change pill, top movers) with a **month dropdown** — the cycle label opens a `PickerSheet` of the current cycle + the 24 before it; picking a past month re-anchors the whole page (window, previous-cycle card, chart legend "SEP VS AUG") via the service's `anchor` option, and a "This cycle" chip appears to reset; MONTH ON MONTH card on `/category/[id]`, and the `category_monthly` dashboard widget (registry entry, Spending preset, `DEFAULT_WIDGETS`, one-time auto-placement after the donut via `dashboard.categoryTrendsPlaced`). Single source: `getCategoryMonthlyTrends` (`analytics.service.ts`); month buckets shift dates back `monthStartDay − 1` days to respect the user's cycle; refunds net into the month they landed in.
  - **Demo seed corrected** (`seed.service.ts`): randomized ranges were authored in rupees but written into paise fields (100× slips — "Rapido −₹1.50", "More Retail −₹11.90") — fixed to rupee scale; `dayIn` clamps the current month to today, so no future-dated rows (the old `continue` was dead code); the economy was rebalanced for the corrected scale (salary ₹60k, one monthly ATM withdrawal, card payment estimate ₹12–24k vs actual card charges) so Kotak stays ~₹80k with a realistic credit-card balance instead of a −₹1L bank balance.
  - **Verification**: 159 tests green (14 new in `tests/records.test.ts`), `tsc` clean, web export rebuilt; screenshots `records.png`, `trends.png`, `category-detail.png`, `home.png` (widget), `widgets.png` (library), plus the month dropdown flow captured in `category-trends-month-picker.png` / `category-trends-september.png` (open → pick September → "This cycle" resets).

- **Pass 18 — custom range on category detail + shared month picker**:
  - The category page's period strip gains a **Custom** chip wired to `CustomRangeSheet` (`onApply` sets the range and `period='custom'`); the detail page's MONTH ON MONTH card now uses the shared `MonthCyclePicker` (extracted from `/category-trends`, which was refactored onto it) with the "Previous · <month>" row naming the cycle. Side fix: Analytics' `onApply` never set `period='custom'`, so applied ranges were inert — fixed and screenshotted.
  - Dead code dropped from `category/[id].tsx` (unused `previous`/`change` + `Button`/`Chip` imports).
  - **Verification**: throwaway puppeteer flow — trends → click Food & Dining → open the *visible* pill → pick June 2026 (`JUNE 2026` + "vs May" + bars ending June) → "This cycle" resets → Custom chip → apply last-30-days (caption "September 2026 17 → October 2026 16 · edit", SPENT ₹13,770 → ₹20,960) → Analytics Custom → apply (header "September 2026 → October 2026", "previous custom period"). Screenshots: `category-detail-june.png`, `category-detail-custom-sheet.png`, `category-detail-custom.png`, `analytics-custom.png`. 159 tests green, `tsc` clean, export rebuilt.

- **Pass 20 — bulk quick entry, drawer performance, real calendar, receipts-grade toasts**:
  - **Multi-transaction quick entry**: a message with `,`, `;` or a newline runs through `analyzeQuickEntryBatch` (new LIST prompt + `parseAiCommandList` in `src/ai/commands/schema.ts`; same `runAiFeature` cache with `mode: 'list'`). The verification screen (`quick-entry.tsx` phase `'batch'`, rows from `src/components/QuickEntryBatchRow.tsx`) edits name/amount/category/date/account(s) per row via the existing `PickerSheet`/`DatePickerSheet`/`FormSheet` sheets — all local, no second model call — and `Save all` writes every row through `confirmQuickEntryBatch` → `executeQuickEntryBatch`, which stops on the first failure and hands back one undo that reverses the saved rows. Rows that need something bulk entry cannot ask for (loan/split/schedule, missing account) are blocked with an inline reason until the user fixes or deletes them; the model's `excluded` fragments (loans, splits, subscriptions) get an "Enter separately" button that pushes a second quick-entry instance with `?q=` and the forced single-sentence path. One parsed movement with nothing excluded collapses into the classic question → confirm flow, and a list that fails to parse falls back to the single parser, so nothing typed is ever dropped.
  - **Drawer open performance (Android)**: `DrawerContent`'s net-worth `useQuery` now runs only while the drawer is open (`useDrawerStatus`, last value cached in a ref) instead of on every DB revision; destination rows are `React.memo`; `drawerContent`/`screenLayout` are `useCallback`-stable, `screenOptions` is `useMemo`-stable and gains `freezeOnBlur: true` so the two background scenes stop re-rendering during the open animation.
  - **Calendars**: `react-native-calendars` replaces every hand-rolled grid through one wrapper, `src/components/ui/calendar.tsx` (`AppCalendar`, `PickerDayCell`); `DatePickerSheet` keeps its Today/Yesterday/Tomorrow chips and optional `minDate`/`maxDate`, and `src/app/calendar.tsx` rebuilds the ledger month around `LedgerDayCell` (day totals, scheduled markers, selected-day card).
  - **Header / layout**: `HeaderMenuButton` is pinned top-right in `AppHeader` (long-press toggles privacy), and the new `HeaderScrollScreen` keeps header + tabs fixed while content scrolls — Home, Analytics and Budgets are converted (Budgets' `ScreenHint` now sits in the pinned header).
  - **Toast redesigned**: save feedback is a card — tone-tinted icon badge, bold heading with the muted summary under it (`toast.undo('₹450 · Zomato', …, { title: 'Saved' })`, `transaction/new.tsx` uses `Expense saved` / `Transfer saved` + amount · merchant), an Undo pill, and a countdown hairline; *every* toast auto-dismisses now (undo 6.5 s, error 5.2 s, base 3.4 s) instead of action toasts sticking around forever.
  - **Verification**: 165 tests green (6 new: list parsing, bad-entry dropping, `MAX_COMMANDS_PER_MESSAGE` cap, `empty`/`not_an_object` failures, `batchRowIssue`/`isBatchableIntent`), `tsc --noEmit` clean, `expo lint` clean on every touched file, web export rebuilt. Screenshots: `home-batch.png` (home + pinned menu button), `budgets-pass20.png` (fixed header while scrolling), `drawer-open.png` (drawer opened through a throwaway puppeteer click — net worth fetched on open, no console errors), `toast-save.png` (new save toast inside the composer modal), `quick-entry-pass20.png` (disabled state — the AI needs a key to exercise the batch screen).
  - **Still needs a keyed device run**: the batch verification screen and the undo toast can only be exercised with an AI key configured (Settings → AI & Automation); the parse/execute layer is covered by the unit tests.

- **Pass 19 — UI revamp: botanical light theme + Home/Transactions/Insights**:
  - **Tokens**: `src/theme/colors.ts` gains the `botanical` accent and a gray-green light palette plus a retinted dark palette; `heroGradient(base, mode)` in `src/theme/palette.ts` (exposed as `theme.heroGradient`) paints the hero cards. Defaults in `settings.service.ts` are `theme: 'light'`, `accent: 'botanical'`, with `themeVersion: 3` so the migration rewrites only the old defaults (dark/magenta) and preserves explicit choices.
  - **Shared chrome**: `src/components/AppHeader.tsx` (`AppHeader`, `HeaderBell`, `AccountAvatar`, `TopTabs`, `RoundIconButton`) — brand/title + subtitle, search/filter actions, review bell, avatar (opens drawer; long-press toggles privacy). `BottomNav` = Home · Transactions · + · Budgets · Insights. `Chip`/`Button` pill-shaped, `ListRow` icon tiles circular, `SectionHeader` sentence case.
  - **Home**: `NetWorthWidget` rewritten as the hero (gradient, white type, `PeriodPill`, change pill, `onDark` chart, assets/liabilities footer), **new `quick_actions` widget** (`QuickActionsWidget` + registry entry + `DEFAULT_WIDGETS`), `IncomeExpenseWidget` (FlowTile + MiniBars), `CategoryBreakdownWidget` (top-3 + Others), `RecentTransactionsWidget` restyled; `migrateDashboardLayout` recognises the legacy v1/v2 default orders. `index.tsx` assembled as AppHeader → TopTabs → greeting → scope chips → widgets → AI insight → "Customise dashboard".
  - **Transactions**: header/period/tabs/rows restyled as described in §4; period strip is now `PeriodPill` (new `onRequestOpen` prop lets a screen delegate to a richer sheet — `CompactPeriodSheet` keeps the presets + grouping switch), rows live in white statement cards with hairline dividers, right side shows amount + `rowTimeLabel`/`rowDateLabel` + chevron, and the overflow round button opens the view-options sheet (grouping, statement groups, icons, filters).
  - **Insights**: full `analytics.tsx` rebuild into Spending/Income/Net worth/Trends with the hero cards, insight banner, Amount/% category toggle and the redistributed older sections. `getCategoryBreakdown({ kind: 'income' })` powers the income sources card.
  - **Verification**: 159 tests green (records label expectations updated), `tsc --noEmit` clean, `npx expo export --platform web` rebuilt, screenshots `home.png` / `transactions.png` / `insights.png` (light 390×844) plus tab + scroll + dark-mode passes via throwaway puppeteer scripts in `.expo/verify/` (deleted after use). The 20 MB `dist/` swap is enough; Metro must be restarted for a dev-server run because the theme defaults are baked into the bundle.

- **Pass 21 — statement import P1, dashboard quick actions, performance**:
  - **Import (bank statement / export file) → Review (staged drafts) → Confirm (write to ledger)** is now the
    real flow. Migration 0010 adds `import_batches` + `import_drafts` and `transactions.capture_source`
    (backfilled `manual`) + `import_batch_id`. `services/import/staging.service.ts` stages a preview, lists
    pending batches, edits/skips/confirms drafts (bulk and single), abandons a batch, counts pending rows for
    badges, and owns merchant memory (`rememberMerchantForCategory`). Rows are written only through
    `insertImportedTransactions` (balances included) and land as reviewed; a batch fully resolved marks itself
    committed and **deletes its draft copies** (raw statement text). Backups exclude the staging tables.
  - **Rules gained a mode** (`rules.mode: apply | suggest`, existing rules stay `apply`): suggest rules (merchant
    memory) never run on manual entry or in the import writer — they preselect and explain (“From ‘Remember
    Amazon’”) on the review screen, and an applied category/rule always wins. `partitionRulesByMode` is pure and
    unit-tested; `loadEnabledRules(mode)` defaults to `apply` so nothing can silently apply a suggestion.
  - **`/import/[batchId]` review screen**: draft cards (checkbox, merchant, raw statement line, date, category,
    amount, duplicate chip), per-row edit sheet (merchant/type/date/category/note + “Always suggest this
    category”), skip, “Clear them” for duplicates, bulk “Add N transactions” (auto-skips unchecked duplicates),
    progress “N of M reviewed · nothing is in your ledger yet”, **Later**, abandon (deletes the batch), and a
    dashboard fallback when a deep link has no history. The Data wizard’s primary action stages + replaces into
    the review (“Review N transactions”), “Import without review” stays as the fast path; the Data screen and
    the Financial Inbox both surface pending reviews.
  - **Records**: imported rows carry a source badge (“Imported”, “From SMS”, …) and the filter sheet gained a
    **Source** block (Imported / Manual entry / Needs review). `TransactionFilters.importedOnly` /
    `manualOnly` are real SQL clauses.
  - **Dashboard quick actions**: the `quick_actions` widget is now Add expense · Add income · Transfer ·
    **Import**; `ensureQuickActionsWidget()` (one-time, respects deliberate layouts) puts it directly under the
    hero and above Safe-to-spend, and `ensureSafeToSpendWidget` anchors after it when present.
  - **Performance**: stale-while-revalidate `useQuery` (no loading flicker on writes/focus refresh, `null`
    still a real result via a `resolved` flag), coalesced `notifyDbChanged` (one revision bump per tick),
    memoized Home widget tree + `GreetingLine` clock, memoized chart components.
  - **Verification**: `tsc --noEmit` clean, 173 tests (8 new), lint clean on touched files, web export rebuilt;
    `scripts/verify-statement.mjs` (17 checks) + screenshots (`home-pass21`, `statement-review`,
    `statement-edit`, `inbox-statement`, `transactions-imported`, `transactions-imported-badge`).
  - **Still needs a device pass**: nothing here is native-only, but the APK predates Pass 19/20/21 — rebuild
    (`scripts/build-apk.ps1`) before judging animations/scroll on the phone.

- **Pass 22 — Home polish: scope bar, blobs, charts, long-press fixes**:
  - Removed the Home top tabs; rebuilt the account scope bar (balance per pill, account-coloured, All-accounts
    total, in-place Add account, long-press quick actions with haptics); added the `GradientBlobs` backdrop;
    donut round caps/gaps + gradient bars; fixed the double long-press wiring on Records rows (+ memoized the
    per-row pan gesture, tuned the FlatList); cached widget config parsing; header menu privacy long-press now
    toasts. Full detail in §4 and §8 (Pass 21/22 entries). Screenshots: `home-pass22`, `scope-actions`,
    `scope-add-account`, `analytics-via-nav`, `records-longpress`.

- **Pass 23 — drawer/navigation fix**:
  - Moved Budgets into the drawer shell (`(app)/budgets.tsx`) so the header menu opens the drawer and the bottom
    nav stays visible there. Added `components/drawer-bridge.ts` (superseded by Pass 24's `GlobalDrawer`).

- **Pass 24 — UX pass: drawer everywhere, shape, settings cleanup, seamless gradients**:
  - Reusable `DrawerMenu` + root `GlobalDrawer` overlay; menu button on `ScreenHeader` and custom headers; active
    rows via `usePathname`; removed `drawer-bridge`. Added `cornerStyle` (`round`/`boxy`) with `themeVersion 4`
    migration and dynamic `theme.radius`; rebuilt Appearance; trimmed Settings; fixed the clipped gradient blob,
    reused the backdrop on the three primary screens, and added a third gradient stop. Full detail in §4
    (Pass 24 entry).

- **Pass 26 — Android sheet/modal reliability (2026-11-07)**:
  - Removed every React Native `Modal` from the dialog path. `BottomSheet`, `PickerSheet`, `FormSheet` and
    `DatePickerSheet` are now one `@gorhom/bottom-sheet` portal (`BottomSheetModalProvider` in the root layout),
    so the plus sheet, filters, nested pickers, date pickers and confirmations cannot hit the Android new-arch
    Modal/Reanimated window corruption or the one-native-dialog limitation. Nested sheets use
    `stackBehavior="push"` (parent stays open underneath); filter multi-select pickers gained a Done footer;
    Android back closes the top sheet; the keyboard uses the library's interactive behavior. `GlobalDrawer`
    is a plain root overlay too. `scripts/verify-modals.mjs` is the 33-check regression pass. Full detail in §4
    (Pass 26 entry).

- **Pass 27 — Material 3 Expressive overhaul (2026-11-07)**:
  - New `theme/m3.ts` token system (color roles, type scale, shape, spacing, sizes, expressive/standard springs) and
    a Material 3 tonal palette default (`themeVersion 6`). Type runs at 92% M3 density; semantic money colours stay
    fixed. Shared components (buttons, chips, connected button group, cards, lists, app/nav bars, FAB, sheets,
    fields, snackbar, calendar, keypad, calculator, drawer, switches) were rebuilt on the M3 roles. The web preview
    is a 392dp phone frame; the bottom nav is global; Android back pops pages and double-back exits; the ledger
    calendar no longer paints red blocks. `scripts/verify-m3.mjs` (14 checks) covers the frame, drawer push/back,
    global nav, segmented geometry, date picker and ledger calendar. Full status board in §11.

- **Pass 30 — Transaction Inbox OFX/QFX + reconciliation + Android lock fix (2026-12-21)**:
  - OFX/QFX statements import through the existing staged pipeline: pure parser (`src/utils/ofx.ts`),
    OFX mapping, "Statement details" → preview → staged review; migration `0011` adds
    `import_batches.statement_meta`; `getImportReconciliation` compares statement closing balance +
    net movement against ledger movement including staged drafts (honest "Can't reconcile" when
    balance/currency is unavailable). New `scripts/verify-ofx.mjs` (32 checks) and
    `tests/ofx-reconcile.test.ts` (14 tests).
  - Android crash fix: `ProgressBar`/`M3Switch` in `src/components/ui/controls.tsx` passed React
    Native's `Easing` into Reanimated `withTiming`; in release the non-worklet easing broke the UI
    runtime as soon as widgets mounted underneath the lock screen. `Easing` now comes from
    `react-native-reanimated`. PIN verification in `LockScreen` / `PinSetupSheet` also guards hashing
    errors instead of leaving an unhandled rejection.
  - Verified: `tsc --noEmit` clean; `npm test` 212/212 (14 files); web regressions m3 14/14,
    modals 33/33, notifications 10/10, lock 8/8, phase9 21/21, ofx 32/32; Android x86_64 debug
    emulator verified PIN setup/hash/unlock, biometrics enable prompt, auto lock prompt, cold start.

- **Pass 31 — PDF statement import, review split/transfer, statement privacy (2026-12-22)**:
  - PDF import (P2) through the shared staged pipeline with a pure line parser (`utils/pdf-statement.ts`),
    on-device extraction bridge (`pdfText.web.ts` pdfjs-dist legacy, `pdfText.native.ts` expo-pdf-text-extract /
    PDFBox + PDFKit), confirm-columns step with live row preview, saved per-bank layout templates
    (`statements` settings group), password sheet (in-memory only), honest no-text/invalid states and
    PDF statement facts feeding reconciliation.
  - Review edit sheet gained split-across-categories (shared `SplitSheet` extracted from the composer)
    and mark-as-transfer with an “Other account” picker; migration `0012` adds `import_drafts.transfer_account_id`
    + `splits`; confirm writes split rows + real directional transfer rows atomically through existing
    services, with reconciliation projecting transfer drafts by their original sign.
  - Settings → Security & privacy “Statement imports” group: originals-never-kept statement, per-import /
    bulk staged-data deletion, saved layouts deletion, import-history deletion; committed batch metadata
    is scrubbed of account number/bank ID when resolved. Rules editor/list wording: Apply silently / Suggest only.
  - Verified: typecheck clean; 224 unit tests; web export rebuilt; new `verify-pdf.mjs` 75/75 + zero console
    errors; all prior web regressions re-run green (verify-statement.mjs modernised); Android JS export +
    `expo-pdf-text-extract` autolink + `:expo-pdf-text-extract:compileDebugKotlin` BUILD SUCCESSFUL.
    Unverified: password-protected PDF success path in browser (no encrypted fixture), native extraction on
    real Android hardware (next APK), 10k-row perf/TalkBack as before. Full detail in §4.

- **Pass 42 — Financial Survival Mode (Jira Phase 1 #5 / WALLN-16, 2026-12-22)**:
  - Pure daily-runway engine `utils/survival.ts` (17 tests) with essential/flexible/discretionary buckets, four survival profiles (custom clamping), daily depletion timeline, emergency fund target/progress, per-profile summaries and ranked suggestions; `survival` settings group; `survival.service.ts` sharing accessible-cash rules with Sandbox, 3-cycle category averages without double-counting recurring/installments, mandatory EMIs + borrowed debts due within 30 days incl. overdue; `/survival` Analysis screen (profile chips, focal 107 days, emergency fund progress, profile comparison, depletion chart, ways to stretch, classification editor, assumptions, privacy masking); drawer entry; optional `survival_mode` dashboard widget; `verify-survival.mjs` 65/65.
  - Verified: `npm run typecheck` clean; `npm test` 377/377 (26 files); web export rebuilt; `verify-survival.mjs` 65/65 zero console errors; regressions `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33, `verify-sandbox` 86/86, `verify-time-currency` 63/63, `verify-autopsy` 43/43, `verify-inflation` 40/40, `verify-health-score` 26/26. Jira not updated.

- **Pass 41 — Time-Based Currency (Jira Phase 1 #4 / WALLN-15, 2026-12-22)**:
  - Pure `utils/time-currency.ts` (10 tests), `timeCurrency` settings group, `time-currency.service.ts` + `useTimeCurrency` hook, `/settings/time` settings page, `/time` Time & money Analysis screen, drawer + settings hub entries, Records row + transaction detail working time, affordability resolver fact/data integration, optional `time_currency` widget, full privacy masking.
  - Verified: `npm run typecheck` clean; `npm test` 360/360 (25 files); web export rebuilt; `verify-time-currency.mjs` 63/63 zero console errors; `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33. Jira not updated.

- **Pass 40 — Financial Autopsy (Jira Phase 1 #3 / WALLN-14, 2026-12-22)**:
  - Pure variance engine `utils/autopsy.ts` (16 tests) with exact reconciliation + bucket classifier + waterfall builder + suggestions; service `services/autopsy.service.ts`; shared `WaterfallChart`; `/autopsy` Analysis screen with month/baseline pickers, monthly summary, suggestions, waterfall, buckets, frequency, expandable factor cards with transaction drill-down, top merchant links, full privacy masking; drawer entry.
  - Verified: `npm run typecheck` clean; `npm test` 350/350 (24 files); web export rebuilt; `verify-autopsy.mjs` 43/43 zero console errors; `verify-phase9` 21/21, `verify-m3` 14/14. Jira not updated.

- **Pass 39 — Personal Inflation Index (Jira Phase 1 #2 / WALLN-13, 2026-12-22)**:
  - `price_observations` migration 0015 + backup table + `prices` domain; seeded receipt basket + automatic shopping-list conversion capture; pure `utils/inflation.ts` (14 tests); `inflation.service.ts` (item basket + subscription price histories + spending frequency/ticket decomposition); `/inflation` Analysis screen with chart, categories, biggest increases, price-history sheet, spending decomposition and privacy masking; drawer entry.
  - Verified: `npm run typecheck` clean; `npm test` 334/334 (23 files); web export rebuilt; `verify-inflation.mjs` 40/40 zero console errors; `verify-phase9` 21/21, `verify-m3` 14/14, `verify-shopping` fixed + 11/11. Jira not updated.

- **Pass 38 — Financial Sandbox (Jira Phase 1 #1 / WALLN-12, 2026-12-22)**:
  - Pure simulation engine (`utils/sandbox.ts`, 20 tests), baseline builder + scenario CRUD (`financial-simulation.service.ts`), `sandbox_scenarios` migration 0014 + backup table + `sandbox` db domain, `/sandbox` list + compare, `/sandbox/new` wizard with event editor + `TrackSlider`, `/sandbox/[id]` detail with horizon chips, chart, comparisons, risk warnings, edit/delete; drawer entry.
  - Verified: `npm run typecheck` clean; `npm test` 320/320 (22 files); web export rebuilt; `verify-sandbox.mjs` 86/86 zero console errors; `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33. Jira not updated.

- **Pass 37 — Financial health score (phase F, 2026-12-22)**:
  - Pure `utils/health-score.ts` rubric + `tests/health-score.test.ts` (11 tests); `getFinancialHealth` returns weighted score, band and five component scores; `/reports/health` rebuilt around the focal score + component rows with weights/rules/status + privacy masking; reports hub shows the score and masks derived figures under privacy.
  - Verified: `npm run typecheck` clean; `npm test` 300/300 (21 files); web export rebuilt; `verify-health-score.mjs` 26/26 zero console errors; screenshots `health-score.png`, `health-score-privacy.png`.

- **Pass 36 — Recurring editor fields (2026-12-22)**:
  - Recurring editor gains Notes, optional End date (DatePickerSheet + Remove end date + validation), and Reminder chips (on the day / 1 / 3 / 7 days before); rows show saved note and end-date/reminder flags; `/recurring?edit=` timer cleanup.
  - Verified: `npm run typecheck` clean; lint clean on recurring screen; web export rebuilt; `verify-recurring-editor.mjs` 27/27 zero console errors; `verify-subscriptions` 49/49. Multi-day monthly schedules remain future.

- **Pass 35 — Anomaly + paycheck detection (2026-12-22)**:
  - Pure `utils/anomalies.ts` (`findSpendAnomalies`, `detectPaychecks`) + `services/anomalies.service.ts` (latest completed cycle vs 3 completed cycles; categories + merchants; stable monthly income detection); Inbox `spend_anomaly` (top 3, privacy-safe copy, drill-down) + `paycheck_detected` (Information, dismissible).
  - Verified: `npm run typecheck` clean; `npm test` 289/289 (20 files; 10 new anomaly tests); web export rebuilt; `verify-anomalies.mjs` 14/14 zero console errors; `verify-inbox`, `verify-subscriptions`, `verify-notifications` green.

- **Pass 34 — Safe-to-Spend v2 + forecast warnings (2026-12-22)**:
  - Safe-to-Spend now includes a user-set emergency reserve (Settings → Finance), confirmed expected income before payday, and credit-card balances due before the horizon; pure `utils/safe-to-spend.ts` + rewritten service; Home widget calculation sheet and Outlook breakdown updated with privacy-safe rows.
  - Forecast gained `kind` lines, a day-by-day timeline (overdue events clamped to today, estimates spread evenly with remainder on the last day), `lowestPoint` and structured shortfall / below-reserve warnings; `ForecastCard` renders calm dated warnings and a Balance outlook key-point list; shared by Outlook and Cash flow.
  - Verified: `npm run typecheck` clean; `npm test` 279/279 (19 files; 25 new tests); web export rebuilt; `verify-safe-to-spend.mjs` 42/42 zero console errors; `verify-phase9` 21/21, `verify-m3` 14/14, `verify-subscriptions` 49/49. Detail in §4 / DESIGN_CHECKLIST.md.

- **Pass 33 — Subscription intelligence (on-ledger, 2026-12-22)**:
  - Pure subscription engine (`src/utils/subscriptions.ts`), service (`src/services/subscriptions.service.ts`), `/subscriptions` Ledger-template review screen, price-rise/duplicate/lapsed Inbox suggestions, Recurring card `Review` entry + `/recurring?edit=<id>` deep link, Drawer entry, seed Netflix raise (₹649 → ₹799 while schedule expects ₹649).
  - Verified: `npm run typecheck` clean; `npm test` 254/254 (17 files); web export rebuilt; `verify-subscriptions.mjs` 49/49 with zero console errors; `verify-inbox`, `verify-m3`, `verify-modals`, `verify-notifications`, `verify-phase9` all green. Full detail in §4 / DESIGN_CHECKLIST.md.

- **Pass 32 - Performance engineering overhaul (2026-12-22)**:
  - Dev-only instrumentation (`src/utils/perf.ts`, `__WALLNUT_PERF__`), synthetic benchmark account/driver (`scripts/perf-bench.mjs`), deterministic SQLite A/B (`scripts/perf-sql-bench.mjs`), baseline/after artifacts in `.expo/`.
  - Records: keyset cursor pagination (`listTransactionsPage`, deterministic `(date, created_at, id)` order, internal date-order index hint), incremental load-more with generation/dedupe, flattened `FlatList` headers+rows with memoized rows/headers.
  - DB/query layer: 14-domain invalidation with dependency map, per-tick coalescing and legacy full fallback; 93 annotated `notifyDbChanged` calls; `useQuery` scopes + bounded 120-entry LRU cache + in-flight dedupe + focus gating + reset on restore/wipe/sample. Index-only migration `0013_serious_umar.sql` adds `transactions_date_order_idx` and `transactions_reviewed_date_idx` (minimal after wider indexes increased write cost). Review duplicate-twin N+1 batched; merchant alias aggregation moved to raw SQL group + pure JS merge; category breakdown and budget progress parallelized.
  - Home/widgets/startup/memory: urgent-only inbox lookup, scoped/cached Home shell, removed 250 ms focus timer (day-rollover only), deferred below-fold widgets, hidden widgets skipped, scoped/cached widget queries, shared midnight timer, background-paused `useNow`, widget auto-refresh domain filter; bootstrap critical/deferred split with lock gating before first ready render; lazy AI composer and backup/export modules; revision+scope-aware drawer summary cache; notification sync dedupe.
  - Tests/verification: 241/241 unit tests (16 files; 11 new performance/regression tests), `yarn typecheck` clean, web export rebuilt, all 9 web regressions green (m3 14/14, modals 33/33, notifications 10/10, lock verified, phase9 21/21, statement, ofx 32/32, pdf 81/81, inbox 10/10). Web-preview benchmark timings are noisy due shared-machine CPU contention; same-run keyset vs offset (~65x at 100k), urgent-only vs full inbox (~6x at 100k), deterministic SQLite A/B, and index insert overhead are recorded in `PERFORMANCE.md`. Android device targets remain **Unverified**.

### Verification commands
`npm run typecheck` · `npm test` · `npx expo export --platform web` · `node scripts/serve-web.mjs 8081` · `node scripts/verify-m3.mjs http://localhost:8081` · `node scripts/verify-modals.mjs http://localhost:8081` · `node scripts/verify-web.mjs http://localhost:8081 home 390 844 "Assets"` · `node scripts/verify-statement.mjs http://localhost:8081` · `node scripts/verify-pdf.mjs http://localhost:8081` · `node scripts/verify-web.mjs http://localhost:8081/quick-entry quick-entry 390 844 "Quick Entry"` · `node scripts/verify-web.mjs http://localhost:8081/settings/widgets settings-widgets 390 844 "Widgets enabled"` · `node scripts/capture-screens.mjs http://localhost:8081 390 844` · `node scripts/verify-lock.mjs http://localhost:8081` · `node scripts/verify-shopping.mjs http://localhost:8081` · `node scripts/verify-shared.mjs http://localhost:8081` · `node scripts/verify-trip.mjs http://localhost:8081` · `node scripts/verify-inbox.mjs http://localhost:8081` · `node scripts/verify-web.mjs http://localhost:8081/transactions transactions 390 844 "Transactions"` · `node scripts/verify-web.mjs http://localhost:8081/analytics insights 390 844 "Total spending"` · `node scripts/verify-web.mjs http://localhost:8081/category-trends trends 390 844 "MONTH ON MONTH"` · `node scripts/verify-web.mjs http://localhost:8081/settings/dashboard widgets 390 844 "Widgets"` · `node scripts/verify-subscriptions.mjs http://localhost:8081` · `node scripts/verify-safe-to-spend.mjs http://localhost:8081` · `node scripts/verify-anomalies.mjs http://localhost:8081` · `node scripts/verify-recurring-editor.mjs http://localhost:8081` · `node scripts/verify-health-score.mjs http://localhost:8081` · `node scripts/verify-sandbox.mjs http://localhost:8081` · `node scripts/verify-inflation.mjs http://localhost:8081` · `node scripts/verify-autopsy.mjs http://localhost:8081` · `node scripts/verify-time-currency.mjs http://localhost:8081` · `node scripts/verify-survival.mjs http://localhost:8081`

> Widgets are native: verify them only in a real build (`npx expo prebuild --platform android` then `scripts/build-apk.ps1`), never in Expo Go or the web preview.

> `verify-web.mjs` now waits ~2.5 s after the first marker before screenshotting: the drawer contains ₹ text immediately, which made the old "wait for ₹" heuristic screenshot loading widgets. Use a marker that only exists in the main screen (`"Assets"`, `"Spendable"`, `"All schedules"`).

---

## 9. Building the APK (Android)

Toolchain lives outside the repo (no admin needed):

```
C:\Users\<you>\.toolchain\
  jdk17\                 Temurin/Zulu JDK 17 (extracted)
  android-sdk\           Android SDK (cmdline-tools + platform-tools + platform 36 + build-tools 36)
```

One-time setup:

```powershell
# 1. JDK (Azul CDN is fast; Adoptium was throttled on this network)
curl.exe -L -o "$env:USERPROFILE\.toolchain\jdk17.zip" https://cdn.azul.com/zulu/bin/zulu17.54.21-ca-jdk17.0.13-win_x64.zip
Expand-Archive "$env:USERPROFILE\.toolchain\jdk17.zip" "$env:USERPROFILE\.toolchain"

# 2. Android command-line tools
curl.exe -L -o "$env:USERPROFILE\.toolchain\cmdline-tools.zip" https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip
# extract so the tools land in .toolchain\android-sdk\cmdline-tools\latest

# 3. SDK packages (accepts licences)
powershell -ExecutionPolicy Bypass -File scripts/setup-android.ps1
```

Then build + install:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-apk.ps1
adb install -r wallnut-YYYY-MM-DD.apk      # or copy the APK to the phone and tap it
```

Notes:
* `scripts/build-apk.ps1` creates `android/app/wallnut-release.keystore` on first run and wires the
  signing config via `gradle.properties` (`WALLNUT_*` properties) � keep the keystore to publish updates.
* The APK is universal for real devices (arm64-v8a + armeabi-v7a), New Architecture + Hermes enabled.
* `app.json` uses the placeholder Expo icons until the branding pass (`scripts/generate-assets.mjs`).
* A cold release build takes ~29 minutes on this machine (mostly C++ for reanimated/worklets);
  warm rebuilds after JS-only changes are much faster. Expect ~70 MB.
* The release bundle embeds the JS at `createBundleReleaseJsAndAssets` time, so always rebuild
  after source changes — running the old APK will not pick up new code.

### Toolchain actually installed on this machine
- JDK 17.0.13 (Zulu): `C:\Users\bhavy\.toolchain\zulu17.54.21-ca-jdk17.0.13-win_x64`
- Android SDK: **`C:\Android\Sdk`** (cmdline-tools/latest, build-tools 36.0.0, cmake, ndk, platform-tools, platform 36) — `build-apk.ps1` expects exactly this path
- Gradle 9.3.1 (manual): `C:\Users\bhavy\.toolchain\gradle-9.3.1\bin\gradle.bat`
- Release keystore: `android/app/wallnut-release.keystore` (alias `wallnut`, passwords in `android/gradle.properties`)
- Gradle JVM memory raised to 4096m for the New Architecture release build
- Network note: adoptium.net is throttled here (~65 KB/s); use the Azul CDN or Google's dl.google.com (both >1 MB/s)
- **Latest APK: `wallnut-2026-10-07.apk` (74.5 MB, Pass 16: AI quick entry + Android widgets)** — warm build 4 m 13 s; package `com.wallnut.app`, versionCode 1, signed with the existing keystore so `adb install -r` updates in place and keeps app data (migration 0009 `widget_snapshots` applies on first launch). Verified with `aapt2`: 4 widget receivers + `home_screen` category + 30-minute updates + `wallnut://` scheme + Inter widget fonts. Note: `expo prebuild` clears `android/` — back up `android/app/wallnut-release.keystore` first and restore it before building. **Passes 17–21 are JS-only, but the release embeds the bundle at build time — rebuild (`scripts/build-apk.ps1`) before judging the new theme/statement-import/perf work on the phone (migration 0010 applies on first launch).**

---

## 10. CI/CD (GitHub Actions)

Branches: `main` is the release line, `development` is where work happens.
Merging `development` into `main` is what ships.

- **`.github/workflows/android-release.yml`** — builds the signed release APK and
  publishes it as a **GitHub Release** (tag `v<version>-b<run>`, APK
  `wallnut-<version>-b<run>.apk`). It runs **only when `main` changes** — i.e. when
  `development` is merged into `main` — plus manual `workflow_dispatch` runs
  (manual runs upload the APK as a workflow artifact without creating a release).
- **Versioning per build**: `versionCode` = workflow run number (unique, strictly
  increasing), `versionName` = `<app.json version>+b<run>` (e.g. `1.0.0+b42`).
  Implemented by `scripts/ci/set-version.mjs`, which runs before `expo prebuild`.
- **Signing**: CI uses the same release keystore as local builds, so
  `adb install -r` updates the installed app in place. Repo secrets
  (Settings → Secrets and variables → Actions): `WALLNUT_KEYSTORE_BASE64`
  (base64 of `android/app/wallnut-release.keystore`), `WALLNUT_STORE_PASSWORD`,
  `WALLNUT_KEY_ALIAS`, `WALLNUT_KEY_PASSWORD`. `scripts/ci/setup-signing.mjs`
  decodes the keystore, adds the `WALLNUT_*` properties + the 4096 m heap to
  `gradle.properties` and patches `app/build.gradle` exactly like
  `scripts/build-apk.ps1` does locally. To recreate the base64 value:
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes('android/app/wallnut-release.keystore'))`.
- **`.github/workflows/ci.yml`** — typecheck + unit tests on every push to
  `development` and on PRs into `main`. Lint is deliberately not gated (the
  react-hooks v6 rules flag many pre-existing patterns — see open items).
- The runner reproduces the local toolchain: JDK 17 (Temurin), Android platform
  36, build-tools 36.0.0, NDK 27.1.12297006, cmake 3.22.1 — the versions pinned
  by `node_modules/react-native/gradle/libs.versions.toml`.
- Built APK files are gitignored (`*.apk`) — release assets live on the
  Releases page, not in the repo.
- **Verified end-to-end**: run #2 built and released
  [`v1.0.0-b2`](https://github.com/panchalbhavya2210/wallnut/releases/tag/v1.0.0-b2)
  (~16 min). The downloaded APK reports `versionCode=2`, `versionName=1.0.0+b2`,
  and its signer SHA-256 matches the local keystore exactly — so installed local
  builds update in place via `adb install -r`.

---

## 11. Material 3 Expressive overhaul — status board

> **Resume here.** This is the living checklist for the M3 Expressive redesign.
> Pass 27 landed the foundations and the high-traffic chrome; the rest of the
> custom inner components and screens are listed below. Update the checkboxes as
> work lands — the next session should not have to rediscover any decision.

### Research & decisions

| Source | What we took |
| --- | --- |
| [Start building with M3 Expressive](https://m3.material.io/blog/building-with-m3-expressive) | 14 expressive components, spring motion physics, emphasized typography, 35-shape library + morph, vibrant color, expressive tactics |
| [What's new at I/O 2026](https://m3.material.io/blog/whats-new-at-io26) | Expressive layout system, 8dp spacing system, expressive lists/menus/search, Compose-first Android |
| [Design tokens](https://m3.material.io/foundations/design-tokens) | Reference → system → component tokens; roles over raw values |
| [Color roles](https://m3.material.io/styles/color/roles) | Primary/secondary/tertiary/error, surfaces + containers, outline, inverse, fixed roles |
| [Motion](https://m3.material.io/styles/motion/overview) | Spatial springs (overshoot) vs effects springs (no overshoot), fast/default/slow |
| [Components](https://m3.material.io/components) | Buttons, nav bar, bottom sheets, text fields, lists, menus, search, FAB menu, etc. |
| [Develop: Web](https://m3.material.io/develop/web) | Material Web exists, but this app is React Native + react-native-web; we implement the tokens natively, not `@material/web` |

**Non-negotiables**

- One token source: `src/theme/m3.ts`; components never hardcode hex/radius/size values.
- `theme.colors` is a compatibility map of M3 roles. New code uses `theme.m3.color`.
- Semantic money colours never change with the palette (positive/negative/warning).
- Type runs at **92% M3 density** (`theme.tsx`); intentional for a finance app.
- The web preview is a **392dp phone frame**; native is unchanged.
- The bottom navigation is rendered **once at the root** and stays visible on pushed screens.
- Never reintroduce React Native `Modal` for app dialogs (see Pass 26 and §5).
- Every screen with a fixed bottom bar needs **+72dp** bottom clearance for the global nav.

**Calendar library decision (2026-11-07):** keep `react-native-calendars` (maintained, JS-only, works on native + web, already powers every date picker). The M3 work replaced the ledger day cells and theme; swapping in another library would duplicate the calendar and risk the sheet/nesting stack. Revisit only if the library is deprecated or a date-picker feature cannot be met.

### Components

| Area | Status | Notes |
| --- | --- | --- |
| M3 tokens (`theme/m3.ts`, `material.ts`, `palette.ts`, `theme.tsx`) | ✅ Done | Roles, type scale, shape, spacing, sizes, springs, 0.92 density |
| Typography (`typography.ts`, `AppText`) | ✅ Done | Legacy variants map to M3 roles; M3 role names accepted directly |
| Color roles + tonal palette default + themeVersion 6 migration | ✅ Done | `palette: 'material'` default; `wallnut` classic preserved |
| Button / IconButton / Chip / SegmentedControl / ProgressBar | ✅ Done | Filled/tonal/text/error buttons; connected button group; indicator overflow fixed |
| Switch (`M3Switch`) | ✅ Done | Custom 52×32 M3 switch; RN Switch ignored M3 colors on web |
| Card / ListGroup / ListRow / SectionHeader / ScreenHeader | ✅ Done | Filled cards, 64dp rows, M3 section headers |
| AppHeader / HeaderMenuButton / BottomNav / QuickAddFab | ✅ Done | Global flexible nav, 48dp actions, primary-container FAB |
| BottomSheet / Picker / Form / DatePicker / Field / AmountField | ✅ Done | Portal sheets, M3 search field, filled text fields |
| Toast / Snackbar / EmptyState / ErrorBlock / InfoBanner | ✅ Done | Inverse-surface snackbar + countdown; inner states inherit M3 colors |
| DrawerMenu / DrawerRow / GlobalDrawer | ✅ Done | M3 navigation drawer, secondary-container active row, back deferral |
| Calendar (`PickerDayCell`, `LedgerDayCell`, `calendarTheme`) | ✅ Done | M3 date picker; ledger cells use surfaceContainerHigh for activity, primaryContainer for selected; web focus ring removed |
| PeriodPicker / AccountScope / AmountKeypad / AmountCalculator | ✅ Done | M3 chips, pills, keypad/calculator keys |
| Charts (`charts.tsx`) | 🟡 Partial | Colors/typography inherit M3; tooltip/legend styling and spring reveal still to polish |
| Gauge / count-up | ✅ Done | M3 primary/track + expressive spring |
| Home widgets (`widgets.tsx`) | 🟡 Partial | WidgetCard, quick actions, FlowTiles done; some inner cards still use legacy spacing/idioms |
| Analytics inner (`MetricTile`, `ChangePill`, insight banner, tabs) | 🟡 Partial | Shared Card/SectionHeader/Type inherit M3; metric/change pills still to formalize |
| Transactions inner (`TransactionRow`, `FilterSheet`, `ViewOptionsSheet`, `BulkActionBar`) | 🟡 Partial | Chips, switches, segmented, bulk bar done; row/period pills to review on device |
| AI cards (`AiInsightCard`, `AiMonthlyReview`) | 🟡 Partial | Insight card done; monthly review still legacy |
| ForecastCard / SettleSheet / QuickEntryBatchRow / AccountEditor | 🟡 Partial | Forecast, Settle and batch rows moved to M3; AccountEditor internals still to review |
| ColorField / SwipeableRow / WidgetBoundary / backdrop blobs | ✅ Done | Color swatches, swipe actions, error card and M3 primary/tertiary backdrop |
| Material 3 FAB menu / split button / toolbars / loading indicator / search view | ⬜ Future | Expressive additions from the I/O 2026 update; not required for the baseline |
| Tablet navigation rail / medium window layouts | ⬜ Future | M3 adaptive layout; app is phone-first today |

### Screens

| Screen | Status | Notes |
| --- | --- | --- |
| Home | 🟡 Partial | Hero, scope pills, quick actions, flow tiles, section chrome done; inner widgets still being converted |
| Transactions (Records) | 🟡 Partial | Header, tabs, period pill, filter sheet, view options, bulk bar done; row polish pending |
| Insights (all four tabs) | 🟡 Partial | Chrome/cards/type done; metric tiles and some chart legends pending |
| Budgets | 🟡 Partial | Header/cards/gauges inherit M3; editor inner fields to review |
| Settings hub + Appearance | ✅ Done | ListGroup/ListRow/ScreenHeader, color system + motion controls, M3 switches |
| Calendar (ledger) | ✅ Done | Red block cells removed; selected/today/activity states cleaned up |
| Drawer + GlobalDrawer | ✅ Done | M3 drawer, search, net-worth card, active indicator |
| Composer (`transaction/new`) | 🟡 Partial | Fields/keypad/sheets done; custom header still pre-M3; bottom nav clearance added |
| Quick Entry | 🟡 Partial | Sheets/fields/buttons done; custom chrome/empty states pending |
| Transaction detail | ⬜ To do | Header, action rows, split/tag/attachment sections |
| Accounts / Account detail / Account editor | 🟡 Partial | Account list/hero cards now M3; detail/editor inner panes still to review |
| Goals / Debts / Shared / Recurring / Installments / Investments / Shopping | ⬜ To do | Shared components already shift the visual language; each screen's custom cards/rows need a pass |
| Review / Inbox / Rules / Templates / Tags / Merchants / Categories | ⬜ To do | ListGroup/rows inherit; custom hero/filter chrome pending |
| Data & Import / statement review | ⬜ To do | Wizard cards, mapping/preview tables, review rows |
| Reports (balance/spending/credit/assets/outlook) | ⬜ To do | Report cards/metric grids |
| Settings subpages (finance, transactions, notifications, security, AI, widgets, dashboard) | 🟡 Partial | Shared list/field/switch M3; custom sections to review |
| Onboarding / LockScreen / +not-found / AI screen | ⬜ To do | Old visual language; onboarding should become a single M3 expressive moment |

### Next actions (in order)

1. **Finish the inner components**: `MetricTile`/`ChangePill`, `AiMonthlyReview`, `ForecastCard`, `SettleSheet`, `QuickEntryBatchRow`, `AccountEditor`, `ColorField`, `SwipeableRow`, chart tooltip/legend, widget inner cards.
2. **Screen passes**: Accounts → transaction detail → composer header → goals/debts/shared → recurring/installments/investments → review/inbox/rules/templates/tags/merchants/categories → data/import → reports → settings subpages → onboarding/lock/AI/404.
3. **Device pass (must)**: build the APK (`scripts/build-apk.ps1`) and verify on Android: bottom nav on every screen, Settings back (pop, no exit), double-back-to-exit, drawer back, sheet back/keyboard, M3 switch appearance, calendar selection, 48dp touch targets.
4. **Adaptive pass (optional)**: navigation rail/medium layouts for tablets and foldables; expressive FAB menu, split button, toolbars and loading indicator.
5. **Accessibility/contrast audit**: check every M3 role pair on light/dark and all 19 accents; keep the semantic money colours fixed.

### Verification commands

```bash
npm run typecheck
npm test
npx expo export --platform web
node scripts/serve-web.mjs 8081
node scripts/verify-m3.mjs http://localhost:8081
node scripts/verify-modals.mjs http://localhost:8081
node scripts/verify-web.mjs http://localhost:8081 home 390 844 "Net worth"
```

> The web build is the preview only. Android is the primary target; anything touching `BackHandler`, `Switch`, the keyboard or safe-area insets must be checked on a real APK.
