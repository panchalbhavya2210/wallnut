# Wallnut redesign checklist — DESIGN.md v1.0

Mandatory contract: [`DESIGN.md`](./DESIGN.md). Jira epic: **WALLN-36** (phases WALLN-37…WALLN-45).
Work in phase order; complete each phase before the next. Update this checklist as routes/components land.

**Last updated:** Phase 9 complete (web preview + headless verification). Android hardware checks (widgets, keyboard, back-button, TalkBack) remain **Unverified** — run on a device build.

## Phase status

- [x] **Phase 1 — Design tokens and shared components** (WALLN-37)
- [x] **Phase 2 — Navigation and application shell** (WALLN-38)
- [x] **Phase 3 — Home dashboard** (WALLN-39) — §08 Home, focal Safe to Spend + calculation sheet, urgent notice, default order, size variants, draft edit mode with drag + Move up/down/Hide/Show/Configure; dark/wide visual checks in Phase 9
- [x] **Phase 4 — Transactions and transaction composer** (WALLN-40) — Transactions rebuilt on contract (period + total, underline tabs, active-filter chips, plain ledger groups, LedgerRow rows, review status, bottom clearance); composer: type-first order, amount entry + calculator, contract field rows, single numeric pad (collapsed while typing), More details disclosure, populated optionals revealed on edit, transfer source/destination validation, ref-guarded save, draft kept on failure with inline Retry; SplitSheet tokenised with shared AmountField + remainder beside heading; calendar §08 rewrite (7-column dot grid, labeled legend, month picker/prev-next, no amounts in cells, agenda fallback when <7×48 dp, selected-day ledger); filter sheet contract-styled with live "Show N transactions" match preview on Apply; AmountKeypad/Display + sheets Field/PickerSheet + ScreenHint tokenised; layout width now follows the measured phone frame (392 web preview gutter 16)
- [x] **Phase 5 — Accounts, budgets and financial management** (WALLN-41)
- [x] **Phase 6 — Insights, charts and reports** (WALLN-42)
- [x] **Phase 7 — All remaining screens and utilities** (WALLN-43)
- [x] **Phase 8 — Settings, overlays, dialogs and bottom sheets** (WALLN-44)
- [x] **Phase 9 — Performance, accessibility and visual verification** (WALLN-45) — web preview verified; Android hardware, TalkBack and 10k-row performance **Unverified** (see Phase 9 record)

## Shared tokens & primitives (Phase 1)

| Role / token | Implementation | Status |
| --- | --- | --- |
| Contract colour roles (§05) | `src/theme/design.ts` (`DESIGN_LIGHT_COLORS`, `DESIGN_DARK_COLORS`, AMOLED overrides, accent/wallpaper mapping, contrast validation) | [x] |
| Layout metrics & spacing (§03) | `layoutForWidth`, `canUseMetricPair`, `designSpace`, `useDesignLayout` | [x] |
| Type roles & defaults (§04) | `designTypeMetrics`, `buildDesignTypography`, Manrope default, 8 families preserved | [x] |
| Shape scale (§05) | `designShapeFor`, `designShape` (round/boxy) | [x] |
| Motion timings (§10) | `designMotion` (120/180/260/200 ms; reduced 0) | [x] |
| Component sizes | `designSizes` (48 touch, 52 primary, 48 secondary, 56/68 rows, 56 bar, 72 nav, 56 add, 32 chip, 184/224 charts, 0.85 sheet cap) | [x] |
| Screen / ScrollScreen / HeaderScrollScreen | `src/components/ui/layout.tsx` (responsive gutters, 640 reading column, 1120 max) | [x] |
| AppBar | `src/components/ui/primitives.tsx` (`AppBar`, `AppBarAction`) | [x] |
| Section | `primitives.tsx` `Section`, `SectionHeader` | [x] |
| MoneyText | `src/components/ui/text.tsx` (contract money role, true minus, Privacy Mode constant mask + “Amount hidden”) | [x] |
| LedgerRow | `primitives.tsx` (`LedgerRow`: 40 icon, 12 gaps, <96 dp amount stack, 56/68 rows, compact 60, no swipe-only delete) | [x] |
| MetricPanel | `primitives.tsx` (focal flat tint + signature rule; panel/bare variants) | [x] |
| StatusLabel | `primitives.tsx` (words/symbol, semantic tones) | [x] |
| Field | `primitives.tsx` (persistent label, 52 control, helper/error, 12/8 radius, focus ring) | [x] |
| ActionButton / Button | `src/components/ui/controls.tsx` (52 primary/48 secondary, input radius, Paper state layer) | [x] |
| IconButton / Chip / SegmentedControl / ProgressBar / M3Switch / SettingSwitch / LinkRow | `controls.tsx` | [x] |
| Sheet / BottomSheet | `src/components/ui/sheets.tsx` (handle 32×4, 48 title/close row, 16 padding, 0.85 cap, `Sheet` alias) | [x] |
| PeriodPicker | `src/components/PeriodPicker.tsx` (chips, period sheets, 48 targets, tokens) | [x] |
| ChartFrame / ChartLegendRow | `src/components/ui/chart-frame.tsx` (184/224 heights, readout, privacy mask, data list slot) | [x] |
| EmptyState / LoadingBlock / ErrorBlock / InfoBanner / ToastHost | `src/components/ui/feedback.tsx` (single snackbar, static loader, calm copy) | [x] |
| PrivacyBoundary / SkeletonBlock | `primitives.tsx` | [x] |
| Cards & list groups (§05 no nested cards) | `layout.tsx` (`Card`, `ListGroup` plain rows, `ListRow`, `Divider`, `Row`, `KeyValueRow`) | [x] |
| Legacy `AppHeader`, `ScreenHeader`, `TopTabs` | `ScreenHeader` adapted; `AppHeader`/`TopTabs` migrate in Phase 2 | [ ] Phase 2 |
| Charts (`charts.tsx`) | Existing chart API still legacy palette hooks; migrate into `ChartFrame`/§09 contract | [ ] Phase 6 |
| Calendar | Existing `ui/calendar.tsx`; §08 seven-column rules in Phase 4/8 | [ ] Phase 4 |
| Drawer/BottomNav/GlobalDrawer/QuickAdd | Existing structure; §06 navigation contract | [ ] Phase 2 |
| App/widget palette consumers | Widget snapshot uses palette tokens; widget layouts per §08 | [ ] Phase 7 |

## Navigation & shell (Phase 2 — done)

- [x] `src/app/_layout.tsx` — Manrope preload, root bottom nav persists on pushed screens via `shouldShowBottomNav`, drawer summary prefetch, boot/error states tokenised
- [x] `src/app/(app)/_layout.tsx` — drawer shell width min(360, W−56), tokens, edge swipe off
- [x] `src/components/BottomNav.tsx` — solid 84 dp bar (§06 min 72), 48+ targets, 24 icons, 12/16 captions, 4 gap, 56 dp Add in reserved slot, six controls ≥540 inner width, “Records” short label <440, active-only labels >1.2 text scale, persistent parent tab, More in drawer below 540
- [x] `src/components/QuickAdd.tsx` — Add sheet tokenised (focal Ask Wallnut row, 84 dp primary actions, 56 dp secondary rows); floating FAB no longer rendered
- [x] `src/components/AppHeader.tsx` — leading drawer affordance + title/brand + max 2 trailing 48 dp actions, privacy + Inbox options, tokens; TopTabs 48 dp underline
- [x] `src/components/HeaderMenuButton.tsx` — 48×48 leading affordance, long-press privacy, tokens
- [x] `src/components/DrawerContent.tsx` — search at top, plain net-worth row, 5 preserved groups, 40 tiles, 56/64 rows, active focal row, close on selection, summary prefetch
- [x] `src/components/GlobalDrawer.tsx` — width min(360, W−56) measured, 260/200 ms (0 reduced), immediate close on destination, shadow-only drawer, scrim token
- [x] `src/components/AndroidBackTrap.tsx` — overlay deferred, selection mode exits before route, Home double-back, deep-link Home fallback
- [x] `src/app/(app)/transactions.tsx` — Android back exits search before route
- [x] `src/components/PhonePreviewFrame.tsx` — 392 dp frame tokenised
- [x] `src/utils/routes.ts` — `isImmersiveRoute`, `shouldShowBottomNav`, `primaryTabForPath`, `BOTTOM_NAV_HEIGHT`
- [x] `src/components/NotificationPanel.tsx` — inherits Phase 1 BottomSheet/control tokens; final content pass in Phase 8
- [x] `src/app/home.tsx` (deep-link redirect, unchanged), `+not-found.tsx` (true empty state: heading, one sentence, dashboard button)
- [x] ScrollScreen/HeaderScrollScreen + ToastHost clearance uses measured bar height only when bar is shown

## Routes by phase

### Phase 2 — shell routes
- [x] `(app)/_layout.tsx`
- [x] `_layout.tsx`
- [ ] `(app)/index.tsx` — shell done in Phase 2; Home widgets in Phase 3

### Phase 3 — Home dashboard
- [x] `(app)/index.tsx` — no greeting banner/blobs; 48 dp account strip + 8 gap; focal Safe to Spend (single eligible focal, exact amount, actual boundary, signature rule, per-day, View calculation sheet with scope/warning + full breakdown); toolbar privacy + Inbox; empty "Choose widgets"; default order safe_to_spend → recurring_upcoming → recent_transactions → net_worth (metric, non-focal) → quick_actions → income_expense → category_breakdown; upcoming 3 / recent 5; links to complete lists
- [~] `src/components/widgets.tsx` — 29 widget families; flat panels/no gradient; size content rules applied to Safe to Spend, Net Worth, Category Breakdown, Recent Transactions, Upcoming (remaining widget families still need size variants)
- [~] Edit mode — draft order until Done / Cancel restores; Move up/down buttons; long-press drag handle reorder; Hide + Hidden widgets Show; draft Configure sheet (width/height/period/chart/average/grid); remaining widget families size variants still open
- [x] `src/components/AccountScope.tsx` — 48 dp single-line scope strip, long-press actions preserved, focal selected state
- [x] `src/components/AiInsightCard.tsx` — inherited tokens; still shown below widgets
- [x] Urgent notice above ordinary sections — single urgent Inbox item via InfoBanner (title/detail/Review action), never repeated elsewhere
- [x] Widget size rules across families — Safe to Spend, Net Worth, Spending Trend, Net Worth Trend, Savings Rate, Spending Pace, Cash Flow, Category Breakdown, Category Trends, Budgets, Recent, Upcoming, Top Merchants, Largest Expenses, Account Balances, Monthly Comparison, Goals, Installments, Reminders, Review Queue adapt row counts/charts to compact/medium/tall; metric summary tiles already show label/value/qualifier
- [~] Visual verification — light 392 captured; dark/AMOLED, 320/600/840 widths, Android device still open (Phase 9)

### Phase 4 — Transactions & composer
- [x] `(app)/transactions.tsx` — removed blobs/focus outline; one-line period + grouped total; body search field (52 dp); underline All/Expenses/Income/Transfers tabs; active restriction chips + Clear all; plain ledger groups without cards/dividers; 40 dp week range header with trailing subtotal; rows rebuilt on `LedgerRow` (40 icon tile, 12 gaps, exact trailing amount, ≤1 status, no chevron, no icon-overlay tick); review toggle moved to status; bulk/selection path; bottom clearance `BOTTOM_NAV_HEIGHT + 48`
- [x] `ui/primitives.tsx` — `LedgerRow` gained `leading` slot for selection checkbox
- [x] `BottomNav.tsx` — web focus outline artifact removed
- [x] Composer rewrite (type order, amount focus, More details, single numeric input, draft/retry) — contract composer with inline Retry on failed save; custom pad 3 equal columns/8 gap/52 min/labeled delete, collapses while typing
- [x] calendar agenda fallback — dot grid with labeled legend at ≥336 dp usable width; date-grouped agenda with month picker + prev/next below; selected day ledger below; no totals in date cells
- [x] filter match preview on Apply — live `Show N transactions` label via `countTransactions` (160 ms debounce, same tab/period/search scope)

### Phase 5 — Accounts, budgets & financial management
- [x] `accounts/index.tsx` — focal net-worth panel + plain breakdown; collapsible group headers with totals; plain account rows with icon-tile colour only, signed trailing balances, archived word, card utilisation 8 dp track
- [x] `account/[id].tsx` — focal balance/outstanding panel; credit card panel with 8 dp utilisation track + Pay full/minimum; investment panel with valuation date; ChartFrame-protected history; plain flows/recent ledger rows; reconcile/archive actions
- [x] `account-groups.tsx` — plain ListGroups, reorder up/down, indented account sub-rows, contract FormSheet with inline error
- [x] `adjust.tsx` — editor template: account chooser, actual balance field, flat difference panel, causes, largest recent rows, primary adjustment button with inline error
- [x] `(app)/budgets.tsx` — AppHeader kept, GradientBlobs/gauges removed; focal "Left this period" panel; rows with single 8 dp track capped at 100%, labeled pace, exact remaining/overage words
- [x] `budget/[id].tsx` — focal remaining/overage panel with labeled pace marker, outlook rows, plain-language pace banner, ledger rows, separated delete, edit FormSheet
- [x] `goals/index.tsx` — linear 8 dp tracks (no ring stack), saved of target, remaining/required monthly wording, Add money/Edit actions, inline errors
- [x] `goal/[id].tsx`
- [x] `debts/index.tsx` — "Money owed" grouped plain rows with signed worded balances
- [x] `debt/new.tsx` — editor template with direction segmented control and inline error/retry
- [x] `person/[id].tsx` — focal net balance with words, plain shared/debt rows, settle action
- [x] `shared/index.tsx` — focal owed/owe panel + net, plain Groups/People/Recent splits ListGroups, contract New group sheet
- [x] `shared/group/[id].tsx` — summary panel, SegmentedControl tabs, plain lists, suggested transfers with Record buttons, member/settlement 48 dp actions, SettleSheet + forms preserved
- [x] `shared/expense/new.tsx` — complex composer restyled (plain sections, 48 dp select rows, contract fields, inline split remainder, accounting preview, anchored commit footer, inline failure/Retry)
- [x] `shared/expense/[id].tsx` — detail template: focal total bill, items/payers/meaning/participants plain sections, settle action
- [x] `recurring/index.tsx` — grouped Overdue / Due soon / Later rows, always-visible 48 dp Post and Skip with date context, annualised estimate, contract editor with inline error
- [x] `installments.tsx` — grouped rows, 8 dp paid track, details sheet with context + cancel/delete confirms, editor fields
- [x] `investments.tsx` — focal portfolio value with manual-valuation qualifier, plain holdings rows with dated valuations and signed gains, allocation tracks
- [x] `shopping.tsx` — plain item rows with qty × price totals, 48 dp tick/remove controls, single-result expense preview before convert, contract forms

### Phase 6 — Insights, charts & reports
- [x] `(app)/analytics.tsx` — Analysis template on the existing four tabs; period + both-dates caption; plain-language comparison panel; signed metric panels; charts via `ChartFrame` with privacy masks; ranked plain rows; all queries/drill-downs preserved
- [x] `category/[id].tsx`
- [x] `category-trends.tsx`
- [x] `merchant/[name].tsx`
- [x] `reports/index.tsx` — reports grouped by question, plain `LinkRow`s with one-sentence explanations
- [x] `reports/cashflow.tsx`
- [x] `reports/monthly.tsx`
- [x] `reports/health.tsx`
- [x] `reports/balance.tsx`
- [x] `reports/outlook.tsx` — focal safe-to-spend panel + labeled linear track, ForecastCard, upcoming rows
- [x] `reports/spending.tsx`
- [x] `reports/credit.tsx`
- [x] `reports/assets.tsx`
- [x] `src/components/charts.tsx` + `useChartColors` / `useChartSettings` — contract tokens (no legacy palette refs), Line 2.5 stroke + zero reference when values cross zero, tooltip on surface tokens, BarList/FlowBars 8 dp tracks, contract type roles

### Phase 7 — remaining screens & utilities
- [x] `onboarding.tsx` (currency → name → first account; no login/promo) — 3-step wizard, step words + labeled progress bar, 560 dp form column, persistent footer action, inline error keeps drafts
- [x] `inbox.tsx` — grouped by urgency, plain rows, priority words, one next action, dismiss/snooze
- [x] `review.tsx` — reason groups, visible resolution controls, duplicate pairs at ≥600 dp
- [x] `data.tsx` (import/export/backup/restore) — `DataScreen` wizard steps, “No records saved yet”, mapping rows, preview counts, export format/range/scope + privacy note, restore preview sheet with explicit confirm
- [x] `rules.tsx`
- [x] `templates.tsx`
- [x] `tags.tsx`
- [x] `merchants.tsx`
- [x] `categories.tsx`
- [x] `ai.tsx`
- [x] `quick-entry.tsx`
- [x] `settings/index.tsx`
- [x] `settings/appearance.tsx`
- [x] `settings/charts.tsx`
- [x] `settings/dashboard.tsx`
- [x] `settings/finance.tsx`
- [x] `settings/transactions.tsx`
- [x] `settings/notifications.tsx`
- [x] `settings/security.tsx`
- [x] `settings/ai.tsx`
- [x] `settings/widgets.tsx`
- [x] `settings/data.tsx`
- [x] `settings/about.tsx`
- [x] Android widgets (`src/widgets/components.tsx` etc.) — brand header sentence case (no letter-spacing), privacy masking unchanged, deep links unchanged
- [x] `transaction/[id].tsx`, `import/[batchId].tsx` (Phase 4 detail/review routes migrated with 7A)
- [x] `src/widgets/components.tsx` + dashboard `src/components/widgets.tsx` legacy token scrub (zero legacy refs), Gauge/AnimatedMoney no bounce/count-up

### Phase 8 — settings, overlays, dialogs & sheets
- [x] All `BottomSheet` call sites + `PickerSheet`, `DatePickerSheet`, `AmountSheet`, `AmountField`, `ColorField` — shared `Field`/`AmountField`/`FormSheet`/`PickerSheet`/`DatePickerSheet` on contract tokens, handle 32×4, 48 dp title/close, 16 content pad, 0.85 cap; all call sites reviewed and legacy fields removed (rule editor, tags, categories, etc.)
- [x] Dialogs/confirm (`ui/confirm.tsx`), overflow menus, selection bars, snackbars — confirm surface tokens; single snackbar host with countdown; SwipeableRow tokenised with timing (no spring) and labelled actions
- [x] Settings pages final Preference-template pass — every settings page on plain `ListGroup` rows, trailing values, `SettingSwitch` whole-row toggles, destructive areas isolated
- [x] Privacy/lock surfaces (`security/LockScreen.tsx`, `PinPad.tsx`, lock overlay) — opaque canvas lock, token PIN dots/keys (3-col, 8 gap, 52 dp), labelled delete, biometrics 48 dp

### Phase 9 — verification
- [~] 320×640 large text; 360×800 gesture nav; 392×844 ref; 412×915 dark/AMOLED; landscape keyboard; 600/840 panes — web preview verified at 320 (default + extra-large text), 392, 600, 840 widths, light + dark + AMOLED; 412×915 and landscape keyboard not separately captured; device gesture-nav/insets **Unverified**
- [~] ₹0, −₹0.01, ₹12,34,56,789.99, long merchant; empty/filtered/loading/failed-write/privacy/lock — privacy/lock/empty states + ₹1,23,45,678.99 with long merchant verified in browser; extreme fixtures (₹0, −₹0.01, ₹12,34,56,789.99) covered by money unit tests + `LedgerRow` 96 dp stacking logic, not screenshot fixtures
- [~] 10,000 entries + repeated drawer opens; performance budgets; accessibility/TalkBack pass — web-preview synthetic benchmark + regressions in PERFORMANCE.md (up to 100k synthetic rows; keyset pagination and urgent-only inbox measured); physical-device 10k trace and TalkBack still **Unverified**
- [~] §13 walkthroughs + handoff report — automated: 50 static routes, dynamic detail drill-downs, filter → nested pickers → apply, composer, calendar, notifications, app-lock flow, privacy mode, dark/AMOLED, 320/600/840 widths, long amount/merchant; not re-run: statement import walkthrough, 10k performance trace, TalkBack script

## Phase 1 verification record

- Baseline captured at commit `663f2f4` → `screenshots/baseline-phase1/` (20 screens, 392×844).
- Phase 1 after captures: `screenshots/01-home.png` … `screenshots/20-import-export.png` plus `phase1-home.png`.
- Phase 2: `scripts/verify-m3.mjs` 14/14 (bottom nav preserved on pushed screens, nav label 12 px), `scripts/verify-modals.mjs` 33/33, `scripts/verify-notifications.mjs` 10/10; screenshots `m3-phone-frame.png`, `modal-global-drawer.png`, `modal-quick-add.png`, `phase2-home.png`.
- Note: DESIGN.md §06 (“preserve bottom bar on pushes”) supersedes the earlier `today.md` preference that hid it outside primary tabs; `verify-m3` updated accordingly. `today.md` is historical.
- `npm run typecheck` — clean.
- `npm test` — 198/198 passing (13 files; new `tests/design.test.ts` 13 tests covering tokens, palette/contrast, responsive gutters, shape, motion, sizes, Manrope default).
- `scripts/verify-modals.mjs` — 33/33 passed.
- `scripts/verify-m3.mjs` — 14/14 passed.
- Remaining lint: pre-existing `set-state-in-effect` errors in `sheets.tsx`/`PeriodPicker.tsx` (Pass 26-era code); no new lint errors in Phase 1 files.
- Not yet visually verified: dark/AMOLED captures, 320/600/840 widths, landscape keyboard, Android hardware (widgets/sheets/keyboard/back) — **Unverified** until Phase 9 / device build.

## Phases 4–9 verification record (2026-12-21)

- **Commands actually run**
  - `npm run typecheck` — clean (0 errors).
  - `npm test` — 198/198 passing (13 files).
  - `npx expo export --platform web` — succeeded; served with `node scripts/serve-web.mjs 8081` (COOP/COEP headers).
  - `node scripts/verify-m3.mjs` — 14/14 (phone frame 392, drawer/back, bottom nav on pushed screens, segmented-control geometry, picker + ledger calendars, compact type).
  - `node scripts/verify-modals.mjs` — 33/33 (quick-add sheet, composer navigation, global drawer over pushed Settings, filter → nested account picker → nested date picker → apply, view-options → filter; Apply label now previews `Show N transactions`).
  - `node scripts/verify-notifications.mjs` — 10/10.
  - `node scripts/verify-lock.mjs` — 8/8 (enable lock → set/confirm PIN → Lock now → wrong PIN rejected → correct PIN unlocks → disable clears PIN) — switch lookup updated to `role="switch"` SettingSwitch rows.
  - `node scripts/verify-phase9.mjs` — 21/21: privacy masks Home + Insights amounts and chart plots, amounts restore on toggle; dark + AMOLED canvas is true black; 320 dp frame with no overflow; calendar switches to date-grouped agenda at 320 dp; 320 dp with Extra-large text no overflow; 600 dp Insights and 840 dp Home/Accounts render; large amount `₹1,23,45,678.99` and long merchant render in the composer; zero console errors.
  - `node scripts/capture-screens.mjs http://localhost:8081 500 900` — 50/50 static routes captured with markers found, zero unmatched routes/console errors; screenshots `screenshots/01-home.png` … `50-onboarding.png`.
  - Throwaway detail-navigation smoke (accounts → account detail, transactions → transaction detail, merchants → merchant detail, budgets → budget detail, category-trends → category detail) — 11/11, zero console errors; screenshots `phase9-account-detail.png`, `phase9-transaction-detail.png`, `phase9-merchant-detail.png`, `phase9-budget-detail.png`, `phase9-category-detail.png`.
- **Audits**
  - `src/` contains zero `theme.colors|theme.spacing|theme.radius|theme.m3`, `GradientBlobs`, `textTransform`/`letterSpacing`/`toUpperCase` styling or raw hex colours in routes/components; `src/components/ui/backdrop.tsx` (decorative blobs) deleted.
  - `useDesignLayout` now consumes the measured phone-frame width (`DesignWidthProvider` from `PhonePreviewFrame`) so web preview gutters follow 392 dp (16 dp) rather than the desktop window.
- **Visual captures (synthetic demo data)**
  - 392 dp light: `01-home` … `50-onboarding` plus `phase4-filter`, `phase4-composer`, `phase4-calendar`.
  - Dark + AMOLED: `phase9-home-dark-amoled.png`, `phase9-analytics-dark-amoled.png`, `phase9-settings-dark-amoled.png`.
  - Privacy: `phase9-privacy-home.png`, `phase9-privacy-insights.png`.
  - Widths: `phase9-home-320.png`, `phase9-calendar-320-agenda.png`, `phase9-home-320-xlarge.png`, `phase9-analytics-600.png`, `phase9-home-840.png`, `phase9-accounts-840.png`.
  - Long values: `phase9-composer-long.png`.
  - Lock: `app-lock.png`, `security-pin.png`.
- **Not verified / outstanding (honest)**
  - Android hardware build: widgets (RemoteViews render + launcher pin), keyboard behavior, hardware back gestures, Material You device palette, TalkBack traversal — **Unverified** (web preview only; OTA/APK build not triggered by this pass).
  - 10,000-transaction performance trace and landscape-keyboard + 412×915 captures — **Unverified**.
  - Extreme money fixtures `₹0`, `−₹0.01`, `₹12,34,56,789.99` are covered by formatting unit tests + `LedgerRow` 96 dp stacking but were not injected as screenshot fixtures; `₹1,23,45,678.99` was verified visually.
  - `npx expo lint` still reports pre-existing `react-hooks/set-state-in-effect` findings in older shared code (`AiInsightCard`, `AiMonthlyReview`, `confirm.tsx`, `sheets.tsx`, `LockScreen.tsx`, `SwipeableRow.tsx`, etc.) — not introduced by this pass' visual work.
  - Shared-service observations left untouched (by design, presentation-only): archived accounts/groups are filtered by `getAccountGroupsSummary`; no `updateTag`/category-merge service exists.

## Pass 31 record — PDF statement import, review split/transfer, statement privacy (2026-12-22)

- **Contract surfaces touched**: `DataScreen` import wizard map step (`Confirm PDF columns` — Detected columns chips, layout name field, date-order/amount/balance chips, recognised rows preview, warnings), PDF password `BottomSheet` with contract `Field`, review edit sheet (`BottomSheet` + nested `PickerSheet`/`DatePickerSheet` + shared `SplitSheet`), Settings → Security & privacy Preferences rows (`ListGroup` + buttons), `rules.tsx` mode wording. All tokens/controls are existing contract primitives; no raw colours, spacing, radii or type roles added.
- **Routes affected**: `/data` (+ `/settings/data`), `/import/[batchId]`, `/settings/security`, `/rules`.
- **Primary tasks verified (web preview, headless Chrome)**: import a PDF statement → confirm columns → preview → stage → edit staged row (split across two categories; mark credit as transfer with another account) → reconciliation matched → confirm → ledger rows + transaction detail splits/transfer → second PDF from same bank auto-applies saved layout → privacy controls list/delete staged batch, saved layout and import history → signed-amount card PDF recognised and live option change → no console errors. `scripts/verify-pdf.mjs` **75/75**.
- **Commands**: `npm run typecheck` clean; `npm test` 230/230 (15 files); `npx expo export --platform web` rebuilt; web regressions `verify-m3` 14/14, `verify-modals` 33/33, `verify-notifications` 10/10, `verify-lock` 8/8, `verify-phase9` 21/21, `verify-ofx` 32/32, `verify-statement` updated + passing, `verify-pdf` 81/81 (including synthetic serial-number + month-name layout and wrapped rows). Per `AGENTS.md` (standing user rule) no local APK/prebuild/Gradle build is run here — verification is unit tests + web preview only.
- **Captures**: `screenshots/phase9-pdf-columns.png`, `phase9-pdf-preview.png`, `phase9-pdf-review-matched.png`, `phase9-pdf-edit-sheet.png`, `phase9-pdf-split.png`, `phase9-pdf-review-split.png`, `phase9-pdf-review-transfer.png`, `phase9-pdf-imported.png`, `phase9-pdf-detail-splits.png`, `phase9-pdf-detail-transfer.png`, `phase9-pdf-layout-reused.png`, `phase9-pdf-signed-layout.png`, `phase9-pdf-serial-layout.png`, `phase9-privacy-statements.png`.
- **Unverified**: Android/iOS hardware extraction (PDFBox/PDFKit) + keyboard/back/TalkBack/widget behaviour on device — requires a rebuilt APK by the user (new native dependency `expo-pdf-text-extract`); password-protected PDF success path in a real browser (no encrypted fixture committed; prompt + error mapping implemented); 412×915 / landscape keyboard captures not re-run.

## Pass 33 record — Subscription intelligence (2026-12-22)

- **Contract surfaces touched**: no new primitives or tokens. New route `/subscriptions` composes existing contract primitives — `ScreenHeader` (Back + menu), `MetricPanel` focal, `ListGroup`/`KeyValueRow`/`Divider`, `LedgerRow` (40 icon / 12 gap / intrinsic trailing amount + one `StatusLabel`), `StatusLabel`, `Button` (filled primary Update, tonal secondary Details/Pause/Resume/Edit, ghost Not a subscription), `BottomSheet` with title/close, `EmptyState`, `ErrorBlock`, `InfoBanner`, `LoadingBlock`, `confirm` for "Stop tracking". Colours/spacing/radii/type come only from `theme.design`/shared primitives; money renders via `MoneyText`/`money.format`; Inbox detail strings contain no figures so Privacy Mode cannot leak through plain text.
- **Routes affected**: new `/subscriptions` (Ledger template: focal summary → Needs review findings → All subscriptions grouped rows → action sheet); `/recurring` (Subscriptions card gains `Review` header link and its rows open `/subscriptions`; accepts `/recurring?edit=<id>` to open that schedule once); `/inbox` (new dismissible `subscription_price_increase` / `subscription_duplicate` / `subscription_lapsed` suggestions with `Review` action); Drawer → Money → `Subscriptions` entry.
- **Primary task per route**: `/subscriptions` — understand monthly/yearly subscription cost and resolve a detected price rise (`Update to ₹799` → finding and Inbox item clear) or pause/resume/edit/untrack a subscription. `/inbox` — see the price rise, review it, or ignore it (re-surfaces when the amount changes again). `/recurring` — reach the subscription review screen or edit a schedule from the deep link.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **254/254** (17 files; `tests/subscriptions.test.ts` 13 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-subscriptions.mjs` **49/49** with zero console/page errors; regressions re-run green `verify-inbox` (dynamic 8→7→8), `verify-m3` 14/14, `verify-modals` 33/33, `verify-notifications` 10/10, `verify-phase9` 21/21.
- **Captures (synthetic seed, 392 dp web preview, light)**: `subscriptions-overview.png` (focal + Needs review + rows), `subscriptions-sheet.png`, `subscriptions-updated.png`, `subscriptions-paused.png`, `subscriptions-edit-schedule.png`, `subscriptions-untrack-confirm.png`, `inbox-subscription.png`.
- **Accessibility**: rows expose spoken merchant, cadence/next date, monthly amount and status badge, with `Opens subscription details and actions` hint; all buttons use explicit labels (`Update Netflix expected amount to ₹799`, `Open Netflix details`); destructive untrack is confirmation-sheet protected and names the object; Privacy Mode masks all focal/finding/sheet money and spoken amounts (`Amount hidden`).
- **Unverified / outstanding**: 392 dp light web preview only for the new route — dark/AMOLED, 320 dp large-text, landscape keyboard and TalkBack traversal were not separately captured (no new layout primitives introduced); Android hardware/widgets/back/keyboard remain unverified as before (no local APK per `AGENTS.md`). One-off higher charges are presented as a price-rise candidate until the user updates or ignores; off-ledger list-price comparison is deliberately not done.

## Pass 34 record — Safe-to-Spend v2 + forecast warnings (2026-12-22)

- **Contract surfaces touched**: Settings → Finance gained a `Safe to spend` `ListGroup` with the shared `AmountField` (emergency reserve) + helper copy; Home `SafeToSpendWidget` calculation sheet rows extended (existing `BottomSheet` + `Row`/`MoneyText`); Outlook "How it adds up" `ListGroup`/`KeyValueRow` rows added; `ForecastCard` now returns a warning `InfoBanner` group above its `Card` plus a `Balance outlook` key-point list using `KeyValueRow` + `MoneyText` (shared by Outlook and Cash flow). No new primitives, raw colours, spacing, radii or type roles; no nested cards; money stays on `MoneyText`/`money.format` so Privacy Mode masks every new figure.
- **Routes affected**: `/settings/finance` (emergency reserve), Home `(app)/index` safe-to-spend widget (focal + calculation sheet + dashboard widget variant), `/reports/outlook` (breakdown rows, focal/info copy, shared ForecastCard), `/reports/cashflow` (shared ForecastCard timeline + warnings).
- **Primary task per route**: Home — read Safe to spend and open View calculation to see every deduction add up including the reserve; Settings → Finance — set the emergency reserve (persisted); Outlook — read the forward-looking picture (reserve-aware safe to spend, full breakdown, forecast warnings, balance outlook); Cash flow — same forecast warnings/timeline below the statement.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **279/279** (19 files; `tests/safe-to-spend.test.ts` 14 + `tests/forecast.test.ts` 11 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-safe-to-spend.mjs` **42/42** with zero console/page errors; regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-subscriptions` 49/49.
- **Captures (synthetic seed, 392 dp web preview, light)**: `safe-to-spend-sheet.png` (calculation sheet with v2 eligible rows), `safe-to-spend-home-reserve.png` (reserve set → zero + shortfall copy + reserve row), `safe-to-spend-outlook-warning.png` (reserve-aware focal + How it adds up + forecast warning), `safe-to-spend-cashflow-warning.png`.
- **Accessibility / states**: warning banners use `InfoBanner` (icon + text, never colour alone) with calm dated language and no "run out"; privacy mode yields a generic warning sentence plus masked amounts; Settings reserve persists in SQLite across reload; zero-value rows hidden in the sheet; math clamped ≥0 and per-day integer minor units.
- **Unverified / outstanding**: Android hardware/back/keyboard/TalkBack **Unverified** (web preview only; no local APK per AGENTS.md); dark/AMOLED and 320 dp captures were not separately taken for the three touched screens (only existing contract primitives + `verify-phase9` privacy/dark/320 regressions on shared Home widgets); credit-card obligation row reads ₹0 in the browser run because the demo card has no `paymentDueDay` (logic covered by unit tests); shortfall warning path is unit-tested while the reserve-dip warning path is browser-verified; timeline is a key-point list rather than a chart.

## Pass 35 record — Anomaly + paycheck detection (2026-12-22)

- **Contract surfaces touched**: no new primitives or screens. Financial Inbox (`/inbox`) renders new `spend_anomaly` and `paycheck_detected` items through the existing priority groups, item row anatomy, `StatusLabel`, `MoneyText` (amount) and action buttons; detail copy intentionally contains no money figures or amount-derived percentages so Privacy Mode only masks the structured amount field. No raw colours, spacing, radii or type roles added.
- **Routes affected**: `/inbox` (new suggestion/information items; existing item links to `/merchant/<name>` or `/category/<id>`); `/merchant/[name]` and `/category/[id]` are existing drill-downs opened from them.
- **Primary task per route**: `/inbox` — notice an unusually high category/merchant last cycle or a detected salary stream, open the evidence or ignore it; dismissal hides the suggestion and a later period with the same merchant produces a new refKey.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **289/289** (20 files; `tests/anomalies.test.ts` 10 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-anomalies.mjs` **14/14** with zero console/page errors; regressions re-run green `verify-inbox` (dynamic 12→11→12), `verify-subscriptions` 49/49, `verify-notifications` 10/10.
- **Capture**: `screenshots/inbox-anomalies-paycheck.png` (seed inbox with up to three "spending is up" suggestions and the Kotak Salary Credit paycheck item).
- **Accessibility / language**: explanations use plain words ("Well above the 3-month average in November 2026", "Monthly income detected · next expected around 1 Jan"), never guilt or an unexplained score; anomalies have one next action (View → evidence) plus Ignore; paycheck is informational with Ignore only; no amount is spoken in detail text, amounts render via `MoneyText`.
- **Unverified / outstanding**: Android hardware/TalkBack **Unverified** (web preview only); findings live only in the Inbox (no dedicated anomaly/paycheck screen); detected paycheck is not yet wired into Safe-to-Spend payday selection; top 3 anomalies only; dark/AMOLED and 320 dp not separately captured for this inbox addition.

## Pass 36 record — Recurring editor fields (2026-12-22)

- **Contract surfaces touched**: `/recurring` create/edit `FormSheet` gains shared `Field` (Notes), `PickerField` + `DatePickerSheet` (End date) with a ghost `Button` ("Remove end date"), and the shared `Chip` row (Reminder: On the day / 1 day before / 3 days before / 7 days before); schedule rows display the saved note plus muted flag words for end date / non-default reminder. All existing contract primitives/tokens, no raw values.
- **Routes affected**: `/recurring` (editor fields + row display; `?edit=<id>` deep link still opens the editor once).
- **Primary task per route**: `/recurring` — edit a schedule's notes, optional end date and reminder lead time, get inline validation when the end date precedes the next occurrence, save, and see the settings persist on reopen and in the schedule row.
- **Commands actually run**: `npm run typecheck` clean; `npx eslint src/app/recurring/index.tsx` clean; `npx expo export --platform web` rebuilt; `node scripts/verify-recurring-editor.mjs` **27/27** zero console/page errors (fields render → choosing Yesterday as end date blocks Save with inline error → remove end date → note + 7 days before chip → save → row shows note + reminder → reopen shows persisted values from SQLite); `verify-subscriptions` 49/49 still green.
- **Captures (392 dp web preview, light)**: `screenshots/recurring-editor-fields.png`, `screenshots/recurring-editor-error.png`.
- **Validation / safety**: destructive-ish removal of end date is reversible and needs no dialog; invalid end date keeps the draft and shows "End date must be on or after the next occurrence."; reminder chips expose `aria-selected` state via shared `Chip`; empty notes save as null; end dates persist as ISO dates.
- **Unverified / outstanding**: multi-day monthly schedules (e.g. 1st and 28th) remain unmodelled; Android keyboard/back/date-picker behaviour and dark/320 dp captures **Unverified** (web preview only, no local APK per AGENTS.md).

## Pass 37 record — Financial health score (2026-12-22)

- **Contract surfaces touched**: `/reports/health` Analysis template rebuilt with existing contract primitives only — `MetricPanel` focal (score `/ 100`, band words, linear `ProgressBar` share track), `Section`, `ListGroup` of custom component rows (label + `MoneyText`-style score text, `StatusLabel` status words, 8 dp `ProgressBar` track, weight and rule meta lines), `KeyValueRow` descriptive sections, `InfoBanner` rubric caveat; reports hub `LinkRow` subtitle updated (shows score, privacy-masked). No new primitives or raw tokens.
- **Routes affected**: `/reports/health` (focal score → Score components with rules/weights → existing descriptive sections → caveat); `/reports` (health row subtitle includes score; masks derived reserve months under Privacy Mode).
- **Primary task per route**: `/reports/health` — read the overall score and band, see exactly how each of the five components is weighted and scored in plain words, then inspect the underlying six-month figures; Privacy Mode masks every amount-derived value.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **300/300** (21 files; `tests/health-score.test.ts` 11 new); `npx eslint` clean on `health.tsx`, `utils/health-score.ts` (no new findings); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-health-score.mjs` **26/26** zero console/page errors.
- **Captures (synthetic seed, 392 dp web preview, light)**: `screenshots/health-score.png` (score 70/100 · Steady, component rows with tracks, weights and rules), `screenshots/health-score-privacy.png` (masked focal and component scores, bars/statuses suppressed, reserve months masked).
- **Accessibility / language**: status and band always shown as words + colour (`StatusLabel`); every rule and weight is stated on screen; calm direct copy with no guilt/advice ("It describes your data — it is not advice."); four-decimal-free values; privacy mode masks scores, bands, `/100` suffixes, statuses and bars without leaking derived direction.
- **Unverified / outstanding**: Android hardware/TalkBack **Unverified** (web preview only); dark/AMOLED and 320 dp captures of the rebuilt report not separately taken; rubric thresholds are a transparent product choice rather than a validated financial model; score not yet surfaced on Home.

## Pass 38 record — Financial Sandbox (Jira WALLN-12, 2026-12-22)

- **Contract surfaces touched**: new shared `TrackSlider` (`src/components/ui/track-slider.tsx`: tokenised 8 dp track + 16 dp thumb, 48 dp row, minus/plus `IconButton`s, `accessibilityRole="adjustable"` with increment/decrement actions, `accessibilityValue`); new shared sandbox parts (`SandboxEventEditor` on `FormSheet` + `AmountField` + `Chip` + `SegmentedControl`, `SandboxParts`: warning `InfoBanner` group, comparison `KeyValueRow`, event rows); `/sandbox` uses `ScreenHeader`, `MetricPanel` focal, `Section`, `ListGroup`/`ListRow`/`KeyValueRow`, `PickerSheet`, `EmptyState`, `InfoBanner`; `/sandbox/new` wizard uses `Field`, `Section`, `ListGroup`, `MetricPanel`, `SandboxEventEditor`; `/sandbox/[id]` uses horizon `Chip` row, `MetricPanel`, `SandboxWarningBanners`, comparison `ListGroup`, `ChartFrame` + `ChartLegendRow` + `LineChart`, event timeline, `confirm` for delete. Only `theme.design` tokens; no raw colours/spacing/radii.
- **Routes affected**: new `/sandbox` (list + compare), `/sandbox/new` (create/edit wizard; existing scenario via `?id=`), `/sandbox/[id]` (scenario detail); Drawer → Money → `Financial Sandbox` (`flask-outline`).
- **Primary task per route**: `/sandbox` — see the baseline from real data, create/open a scenario, compare two saved scenarios at 12 months; `/sandbox/new` — name a scenario, add/edit/remove hypothetical events with type-specific fields and sliders, preview 12-month impact, save; `/sandbox/[id]` — switch horizons 3–60 months, read monthly savings/savings/cash/net worth/EMI vs current path, see risk warnings and projected net worth chart, edit or delete (confirmed).
- **Commands actually run**: `npm run typecheck` clean; `npm test` **320/320** (22 files; `tests/sandbox.test.ts` 20 new); `npm run db:generate` produced migration `0014_talented_inertia.sql` + bundle (38 tables); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-sandbox.mjs` **86/86** zero console/page errors; regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33.
- **Captures (synthetic seed, 392 dp web preview, light)**: `sandbox-home-empty.png`, `sandbox-wizard-build.png`, `sandbox-wizard-preview.png`, `sandbox-detail-12.png`, `sandbox-detail-24.png`, `sandbox-home-compare.png`, `sandbox-detail-privacy.png`.
- **Privacy / accessibility**: focal/summary/chart values masked (`money.format` / `MoneyText`); chart shows `ChartFrame` privacy fallback; comparison and event summaries mask amounts; warnings keep dates/months without amounts when hidden; sliders expose value text, increment/decrement actions and labelled +/- buttons; event type choices have visible labels + hint; delete is a named confirmation sheet; empty/preview validation copy guides the first scenario.
- **Unverified / outstanding**: Android hardware/keyboard/back/TalkBack, dark/AMOLED and 320 dp large-text captures **Unverified** (web preview only, no local APK per AGENTS.md); amount entry uses `AmountField` (start/duration are `TrackSlider` sliders; chart is the shared interactive `LineChart` with scrub tooltips rather than draggable event handles); budget caps in the demo seed make baseline monthly savings small/negative; no Sandbox widget/Inbox integration; no duplicate-scenario action yet.

## Pass 39 record — Personal Inflation Index (Jira WALLN-13, 2026-12-22)

- **Contract surfaces touched**: none new — `/inflation` uses existing contract primitives (`ScreenHeader`, `MetricPanel` focal, `Section`, `ListGroup`/`ListRow`/`KeyValueRow`, `StatusLabel`, `MoneyText`/`AppText`, `Button`, `ChartFrame` + `ChartLegendRow` + `LineChart`, `BottomSheet`, `InfoBanner`, `EmptyState`/`ErrorBlock`/`LoadingBlock`) and `theme.design` tokens only. All money/percent output goes through `money.format`/`money.percent`/`MoneyText`; `ChartFrame` supplies the privacy fallback and accessible data list.
- **Routes affected**: new `/inflation` (Analysis template: focal personal inflation → how measured/confidence → baseline basket cost chart → category breakdown → biggest price increases → full item price history → frequency vs average-cost spending decomposition → caveat); Drawer → Understand → `Personal inflation` (`pulse-outline`).
- **Primary task per route**: `/inflation` — read the personal inflation percentage and monthly cost impact of maintaining the same lifestyle, check confidence and basket composition, inspect category/price-item breakdown and item price history sheets, and see how much spending change came from frequency vs average cost; switches clearly to labelled spending growth when no unit prices exist.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **334/334** (23 files; `tests/inflation.test.ts` 14 new); `npm run db:generate` produced migration `0015_nebulous_glorian.sql` + bundle (39 tables); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-inflation.mjs` **40/40** zero console/page errors; regressions `verify-phase9` 21/21, `verify-m3` 14/14, stale `verify-shopping.mjs` copy updated and passing 11/11.
- **Captures (synthetic seed, 392 dp web preview, light)**: `inflation-overview.png`, `inflation-item-sheet.png`, `inflation-privacy.png`.
- **Accessibility / privacy**: confidence and changes always carry words (`High confidence`, signed amounts + percentages, `/month`); item rows open a sheet with titled history rows; privacy masks focal percent/amounts, list and sheet values, chart (`Amounts hidden`) and percentages while factual counts remain; empty state routes to Shopping lists; spending-growth fallback is visibly labelled as not unit-price inflation.
- **Unverified / outstanding**: Android hardware/TalkBack, dark/AMOLED and 320 dp captures **Unverified** (web preview only, no local APK per AGENTS.md); real item-level inflation needs shopping-list/receipt observations over two different dates (single observations are skipped); no manual price entry or receipt OCR; pack-size/unit changes are matched by name only; subscription price enrichment depends on schedules marked as subscriptions; spending-growth fallback path is unit-tested and rendered logic exists but the seeded browser run exercises the price basket path.

## Pass 40 record — Financial Autopsy (Jira WALLN-14, 2026-12-22)

- **Contract surfaces touched**: new feature component `WaterfallChart` (measured Views, tokenised colors/radii from `theme.design`, spoken bar labels, selected state; hosted in `ChartFrame` for privacy fallback, legend rows and accessible data list). `/autopsy` composes existing primitives: `ScreenHeader`, `MonthCyclePicker`, `SegmentedControl`, `MetricPanel` focal, `Section`, `ListGroup`/`ListRow`, custom summary/suggestion/factor rows using `AppText`/`MoneyText`/`StatusLabel`/`IconName`, `InfoBanner`, `EmptyState`/`ErrorBlock`/`LoadingBlock`. Factor cards use surface/panel tokens; money labels wrap (no ellipsis on amounts). No raw colors/spacing outside tokens and semantic category swatches.
- **Routes affected**: new `/autopsy` (Analysis template: month + baseline selector → focal savings change → monthly summary → suggested next steps → savings waterfall → where spending changed → more purchases than usual → contributing factors with transaction drill-down → top merchant changes → caveat); Drawer → Understand → `Financial autopsy` (`compass-outline`); transactions link to `/transaction/[id]` and merchant rows to `/merchant/[name]` (existing routes).
- **Primary task per route**: `/autopsy` — pick a cycle and baseline, read the reconciled savings change, understand which income/category factors drove it, see recurring vs one-off vs discretionary/essential spending, open a factor to see its rule-based explanation and largest transactions, and act on a grounded suggestion; Privacy Mode masks all amounts/percentages and the waterfall.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **350/350** (24 files; `tests/autopsy.test.ts` 16 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-autopsy.mjs` **43/43** zero console/page errors; regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14.
- **Captures (synthetic seed, 392 dp web preview, light)**: `autopsy-overview.png`, `autopsy-factor-expanded.png`, `autopsy-month-picker.png`, `autopsy-privacy.png`.
- **Accessibility / privacy**: waterfall bars are buttons with spoken labels and selected state; factor headers expose expanded state and impact in their accessible label; transaction rows announce merchant/date/open; verdict/focal/reconciliation text states the direction in words; privacy masks all money/percentages and the chart (`Amounts hidden`) while keeping structure/words; chart data list provides a non-visual alternative.
- **Unverified / outstanding**: Android hardware/TalkBack, dark/AMOLED and 320 dp large-text captures **Unverified** (web preview only, no local APK per AGENTS.md); all accounts only (no account-scope selector); transparent rule-based bucket classification may put unusual rows in a neighbouring bucket; suggestions are deterministic prompts, not personalised advice; monthly baseline averages can yield fractional “usual” counts/amounts; waterfall caps at 5 factor bars + Other.

## Pass 41 record — Time-Based Currency (Jira WALLN-15, 2026-12-22)

- **Contract surfaces touched**: new settings page `/settings/time` uses existing Preferences primitives (`ScreenHeader`, `ListGroup`/`KeyValueRow`, `SettingSwitch`, `TrackSlider`, `AmountField`, `MetricPanel panel`, `InfoBanner`, `Button`); new `/time` Analysis screen uses `ScreenHeader` with trailing Edit text `Button`, `MetricPanel` focal, `SegmentedControl`, `Section`, `ListGroup`/`ListRow`/`KeyValueRow`, `ProgressBar`, `EmptyState`/`ErrorBlock`/`LoadingBlock`, `InfoBanner`; Records `LedgerRow` status column gains a muted meta line `≈ Xh Ym work`; transaction detail focal supporting adds a meta line; widget uses existing `WidgetCard`/`AppText`; all colors/spacing/type via `theme.design` tokens and `money.format`/`MoneyText`.
- **Routes affected**: new `/settings/time` (linked from Settings hub "Time-based currency" row); new `/time` Time & money (Drawer → Understand → Time & money; Settings link/Edit); `/settings` (hub row); `/transactions` (working time beneath expense amounts when enabled and privacy not active); `/transaction/[id]` (working time line in focal panel); `/settings/dashboard` widget library gains optional `Working Time` widget; AI affordability resolution gains working-time fact/data.
- **Primary task per route**: `/settings/time` — turn working time on/off, choose automatic salary detection or manual income, adjust days/hours/commute/work expenses and read the live effective hourly rate; `/time` — read cycle working time, toggle category values between working time and money, inspect biggest purchases in work time and the formula; `/transactions` — see working time below expense amounts; `/settings` — discover the feature; widget — glance at cycle work time.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **360/360** (25 files; `tests/time-currency.test.ts` 10 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-time-currency.mjs` **63/63** zero console/page errors; regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33.
- **Captures (synthetic seed, 392 dp web preview, light)**: `time-settings.png`, `time-overview.png`, `time-category-money.png`, `time-records.png`, `time-privacy.png`.
- **Accessibility / privacy**: sliders expose value text + labelled decrease/increase buttons; switches expose `role="switch"` with title/subtitle labels; Records rows announce `about X of work` in their spoken label; privacy removes work-time lines on rows and masks all amounts/hours/percentages/example text on `/time` and settings preview; disabled state hides everywhere with explicit copy and empty state; transfers/income/refunds don't show work time.
- **Unverified / outstanding**: Android hardware/TalkBack, dark/AMOLED and 320 dp captures **Unverified** (web preview only, no local APK per AGENTS.md); affordability integration not browser-exercised end-to-end (needs AI question flow; pure maths + resolver typecheck cover it); widget is optional library entry not default dashboard; auto-income detection picks the largest detected paycheck and may be surprising with multiple income streams; work time rounds to the nearest minute.

## Pass 42 record — Financial Survival Mode (Jira WALLN-16, 2026-12-22)

- **Contract surfaces touched**: new `/survival` Analysis screen composes existing primitives only — `ScreenHeader` with hint, `Chip` profile selector, `TrackSlider` custom retention sliders, `MetricPanel` focal, `Section`, `ListGroup`/`KeyValueRow`/`ListRow`, `ProgressBar`, `ChartFrame` + `ChartLegendRow` + `LineChart`, `InfoBanner`, `EmptyState`/`ErrorBlock`/`LoadingBlock`, custom suggestion rows using existing tokenised icon tiles (`hexToRgba`), `MoneyText`/`AppText`, `useTheme`/`useDesignLayout`. Optional dashboard widget uses existing `WidgetCard`/`AppText`. No raw colors, spacing, radii or typography outside `theme.design` tokens.
- **Routes affected**: new `/survival` (Drawer → Understand → `Survival mode`; no route/settings changes elsewhere); `/settings/dashboard` widget library gains optional `Survival Mode` widget; `/` Home renders the widget if added; settings persistence via existing `survival` group in the settings table (backup/restore covered). No new migration.
- **Primary task per route**: `/survival` — pick a survival profile (or Custom percentages), read remaining days, depletion date, monthly/daily burn and accessible cash, compare profile runways, check emergency-fund progress, inspect the balance depletion chart, read ways to stretch the runway, and reclassify categories essential/flexible/discretionary; `/` widget — glance at current runway and essentials-only runway and open `/survival`.
- **Commands actually run**: `npm run typecheck` clean; `npm test` **377/377** (26 files; `tests/survival.test.ts` 17 new); `npx expo export --platform web` rebuilt; served with `node scripts/serve-web.mjs 8081`; `node scripts/verify-survival.mjs` **65/65** zero console/page errors; regressions re-run green `verify-phase9` 21/21, `verify-m3` 14/14, `verify-modals` 33/33, `verify-sandbox` 86/86, `verify-time-currency` 63/63, `verify-autopsy` 43/43, `verify-inflation` 40/40, `verify-health-score` 26/26.
- **Captures (synthetic seed, 392 dp web preview, light)**: `survival-overview.png`, `survival-essentials.png`, `survival-widget-home.png`, `survival-privacy.png`.
- **Accessibility / privacy**: profile chips are buttons with labels; custom sliders expose adjustable role, value text and labelled increase/decrease buttons; classification chips use button labels Essential/Flexible/Discretionary and custom marker text; chart has spoken accessibility label plus visible data-list sentence; focal uses `MetricPanel` testID; Privacy Mode masks all `₹` amounts, days, dates, percentages, suggestion day gains, emergency progress bar, chart plot (ChartFrame fallback \"Amounts hidden\") and projection data list, and the widget shows `••••` / \"Amounts hidden\"; loading/error/empty states supported; fixed 30-day burn and linear projection are disclosed in the assumptions banner.
- **Unverified / outstanding**: Android hardware/TalkBack, dark/AMOLED and 320 dp large-text captures **Unverified** (web preview only, no local APK per AGENTS.md); all accounts only (no account-scope selector); borrowed debts with no due date or due beyond 30 days are not amortised into monthly mandatory payments; daily depletion is a linear 30-day-month burn; category estimates smooth 3 completed cycles and may show fractional minor averages; classification defaults are rule-based and overridable; suggestions are deterministic prompts, not financial advice; sandbox-engine reuse is through shared accessible-cash rules and deterministic pure simulation rather than a direct call into the monthly sandbox engine; widget is library-only; Jira status not updated.
