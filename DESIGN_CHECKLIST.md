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
