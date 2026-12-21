# Wallnut · Android interface contract

Version 1.0 · React Native / Expo · Material 3 Expressive · Local first

Read this before changing any visible surface. Apply it to new screens, existing screens touched by a change, sheets, dialogs, widgets and navigation. This is a target design based on Wallnut's feature inventory. Component names describe responsibilities. Map them to the repository before creating anything.

## 01 · Rules for the implementing agent

1. Open the target route, its parent navigator, shared controls, theme provider and data selectors. Trace the primary task from entry to success and back. Capture the current screen with synthetic data.
2. Identify one primary question, one primary action and one template from §06. A read-only screen may have zero primary actions. Write these decisions in the change summary.
3. Reuse or extend shared primitives first. Never fork a button, money label, chart legend, row or header to fix a single route. Check all consumers of a modified primitive.
4. Screens compose primitives using named variants. Raw colors, arbitrary gaps, ad hoc typography, elevation, radii and motion timings belong only in shared token definitions. Geometry derived from measured space, safe areas and chart data is allowed.
5. Preserve routes, deep links, dashboard arrangements, preferences, privacy, accounting, capture and review semantics. A visual redesign grants no permission to change financial math, introduce telemetry, add network requests or ship planned features.
6. Resolve conflicts in this order — privacy and correct figures, accessibility and reachability, explicit user preferences, task completion, visual defaults. Document the exact conflict, affected widths and shared fallback. Aesthetic preference alone never justifies an exception.
7. Run §13. Report untested states honestly. A build passing alone does not establish visual completion.

## 02 · Visual direction

Make Wallnut feel like a carefully typeset personal ledger. Use warm paper, dark ink, deep petrol and a single pale mint focal surface. A strong number, a clear time period and aligned columns create the identity. Most content sits directly on the page. Use color sparingly enough that an overdue bill is immediately obvious.

**Default Home composition.** A slim toolbar opens onto a soft mint Safe to Spend panel. The amount sits left, its time basis directly below. A fine separator introduces the daily amount and breakdown link. The next block shows upcoming obligations as plain rows. Recent activity shares the same left edge and amount column. No welcome banner, motivational quote, carousel dots or duplicate balance summary.

**Signature detail.** On the focal panel only, use a short horizontal rule between the amount and supporting details. A progress track may replace the rule only when it represents a real, labeled ratio. Never add decorative charts, fake trends, background currency symbols, gradients, glow, glass blur, floating islands or ornamental shadows.

## 03 · Layout and spacing

All lengths are React Native logical units (dp). Type uses scalable text. Values are minimums where content can grow. Measure the available window after horizontal insets and any persistent rail. Recompute on rotation, split screen, keyboard changes and font changes. Do not scale an entire mockup by screen width.

| Available width | Outer gutter per side | Section gap | Focal padding | Columns |
|---|---:|---:|---:|---|
| Under 360 | 12 | 20 | 16 | One |
| 360–479 | 16 | 24 | 20 | One, optional metric pair |
| 480–599 | 20 | 24 | 20 | One, optional metric pair |
| 600–839 | 24 | 28 | 24 | Centered reading column up to 640 |
| 840 and up | 32 | 32 | 24 | List/detail when useful, otherwise centered |

- Maximum combined width 1120. Master pane 320–400, gap 24, detail at least 360. Collapse to a pushed detail route if either pane fails. Preserve selection, focus and scroll offset. Forms cap at 560 even in a wide pane.
- Metric pairs require two related values, each with at least 156 usable dp including its padding, and a 12 gap. Stack when either label or amount fails to fit or effective text scale exceeds 1.2. Never horizontally scroll money to make a pair fit.
- One owner per inset. The shell owns system bars, the screen owns outside gutters, the section owns gaps, the component owns interior padding. Never add horizontal page padding again inside a plain list.
- One vertical scroll owner per pane. For long pages use a virtualized list with header and footer. Never wrap a vertical virtualized list in a vertical ScrollView. Horizontal scrolling is reserved for scopes, filters and tabs with accessible alternatives.
- End scroll content 24 above the last obstruction. If navigation overlays the list, add its measured height including any protruding FAB and bottom inset once. If navigation is in flow, add only 24. Verify the last row can clear all controls.

### Spacing vocabulary

| Token | dp | Use |
|---|---:|---|
| none | 0 | Flush rows and joined surfaces |
| micro | 2 | Optical alignment or title-to-metadata gap only |
| tight | 4 | Value and qualifier, label and helper |
| related | 8 | Icon and text, heading and list, grouped controls |
| item | 12 | Row columns, paired controls, field subgroups |
| block | 16 | Fields, regular panel padding, chart and legend |
| roomy | 20 | Compact section gap, default hero padding |
| section | 24 | Independent sections, footer clearance |
| wide | 28 | Medium-window section gap |
| break | 32 | Wide-window sections, major form boundary |
| empty | 48 | Empty-state top breathing room only |

Use parent gap or one sibling margin, never both on the same boundary. A divider occupies StyleSheet.hairlineWidth and adds no vertical margin to a row. Align section titles, plain rows and panel exteriors on the gutter. Inside a panel, align every child to its own shared inset.

**392 dp reference.** Gutter 16, usable width 360. Focal panel starts at x16, content at x36, interior width 320. A metric pair is 174 + 12 + 174. Plain ledger icon occupies x16–56, title begins at x68, amount ends at x376. At 320 dp, gutter 12 gives 296 usable and forces a single metric column. Mirror logical start/end in RTL while maintaining readable currency ordering.

**Density.** Comfortable is the default. Compact changes ordinary row vertical padding from 12 to 8 and two-line row minimum from 68 to 60. Keep outer gutters, font scale, form controls and interaction targets unchanged. Never compress warnings.

## 04 · Type, numbers and icons

Use the selected bundled family throughout. For a fresh default use Manrope. Preserve all eight font choices. Map weights to actual loaded faces. Use a tested system fallback for missing glyphs, digits or rupee support. Never synthesize bold by drawing twice.

| Role | Size / leading | Weight | Allowed use |
|---|---|---:|---|
| display | 36 / 44 | 700 | One focal amount per page |
| amountEntry | 32 / 40 | 600 | Editable amount only |
| metric | 24 / 32 | 700 | Summary or secondary figure |
| title | 22 / 28 | 700 | Toolbar or sheet title |
| section | 18 / 24 | 600 | Section heading |
| body | 16 / 24 | 400 | Explanations, fields |
| row | 16 / 22 | 500 | Merchant, setting or account |
| money | 16 / 22 | 600 | Ledger amount, right aligned |
| action | 14 / 20 | 600 | Buttons, tabs, chips and links |
| meta | 13 / 18 | 400 | Date, account and supporting detail |
| caption | 12 / 16 | 500 | Chart ticks and navigation labels only |

- Use sentence case and default tracking. No uppercase sections, letter-spaced labels or emoji as controls. One toolbar title per page. Never repeat it immediately in the body.
- Use tabular figures where the selected font supports them. Apply the existing money formatter for locale, currency precision, grouping and sign. Example for en-IN: ₹1,23,456.78. Preserve exact ledger precision. Whole-value summaries may omit zero fractions. Suppress negative zero.
- Use − for expenses, + for income, and a directional transfer icon with source and destination for transfers. Show the correct signed leg in account scope. Label refunds explicitly. Expense totals can stay neutral when the label already establishes direction.
- Measure actual formatted strings. Under pressure, let the left label wrap to two lines, then move the full amount onto its own aligned line. For display amounts try metric style once, then allow grouping-boundary breaks with an accessible full value. Keep decimal digits attached. Never ellipsize money, clip signs, blanket-disable text scaling or silently round to fit.
- Icons use the existing single library and consistent outline weight. Sizes 16 inline, 20 row, 24 toolbar, 28 FAB. Category tile 40 square with 12 radius. Only selected navigation may switch to a filled glyph. Every icon-only control needs a spoken action label.

## 05 · Color, surface and shape

These are the fallback palette tokens. Map the existing 19 accents and wallpaper palettes into the same roles. Respect the user's selected theme. Validate actual foreground/background pairs and fall back to the role pair together if a generated combination fails.

| Role | Light | Dark | Use |
|---|---|---|---|
| canvas | #F7F8F5 | #101413 | Page and plain lists |
| surface | #FFFFFF | #191E1C | Raised content and sheets |
| mutedSurface | #EBEFEB | #242B28 | Input fill, neutral selection group |
| ink | #17201D | #F0F4F1 | Titles and principal amounts |
| mutedInk | #52605A | #B6C2BB | Secondary text |
| divider | #DCE3DE | #343D39 | Decorative separators only |
| outline | #68766F | #92A099 | Required control boundaries |
| primary | #00675B | #86DCCA | Actions, links, focus |
| onPrimary | #FFFFFF | #00382F | Content on primary |
| focal | #D5F3EA | #153D35 | Single highlighted surface |
| onFocal | #103C33 | #D7FFF3 | All focal content |
| income | #14653A | #83DCA3 | Positive flow |
| expense | #A33230 | #FFAAA3 | Negative flow and errors |
| warning | #805000 | #F4C475 | Attention, approaching limit |

AMOLED overrides canvas to #000000 and surface to #121614. Recheck all pairs. Never use user-selected account colors behind text without a contrast check. Prefer a small swatch and neutral label. Normal text must reach 4.5:1, control boundaries and meaningful graphics 3:1. Pair every status with words or a symbol. More expenses and more income have different meanings. A rising arrow describes direction only.

| Element | Round / boxy radius | Treatment |
|---|---|---|
| Focal panel | 24 / 12 | Flat tint, no border |
| Independent panel | 16 / 8 | Surface on canvas, no shadow |
| Input and ordinary button | 12 / 8 | Fill or outline |
| Sheet top corners | 28 / 12 | Solid surface, scrim behind |
| Dialog | 24 / 12 | Solid surface |
| Chip and selected nav indicator | Pill / 8 | Compact selection cue |
| Track | Pill / 4 | Clip fill to track |

Use elevation only for transient overlays and the raised Add control. Never stack shadow, border and tint. No nested cards. A component inside a panel uses spacing or a divider. An ordinary list, page section, heading, chart legend or settings group never needs its own enclosing card by default.

## 06 · Choose the screen before drawing controls

| Template | Use for | Required reading order |
|---|---|---|
| Overview | Home, account overview | Scope → focal answer → next obligation → recent evidence |
| Ledger | Records, debts, subscriptions, inbox | Period or scope → active filters → grouped rows → footer |
| Analysis | Insights, reports, trends | Period → metric → comparison → plot → ranked evidence |
| Detail | Transaction, goal, merchant, account | Identity → exact figure and status → explanation → related records |
| Editor | Add, edit, rule, split, reconciliation | Task → required inputs → optional details → validation → commit |
| Wizard | Onboarding, import, restore | Step and purpose → decision → consequences → next action |
| Preferences | Settings, dashboard editor | Section label → current values → related controls → separated destructive area |

A single route may transition between templates after explicit navigation. Do not put an editor, analytics dashboard and complete ledger into one scrolling detail page.

### Navigation contract

- Preserve the existing Home, Transactions, Add, Budgets, Insights and More entry points. Add launches the composer and never takes selected-tab state. Keep the current parent selected on pushed screens. Preserve the existing bottom bar on pushes. Full-screen modal tasks may cover it and must provide Close or Back.
- Top bar minimum 56 plus system inset. Leading action 48, title flexes, trailing actions 48 each, maximum two. Root gets the drawer affordance, pushed screens get Back. On narrow screens move the least important action to overflow. Keep privacy reachable. No second title banner.
- Bottom bar minimum 72 plus system inset. Each item owns at least 48 by 48, icon 24, label gap 4, caption below. Add diameter 56 with a reserved slot. Size the bar from measured labels. If labels collide, first use approved short labels such as “Records”. If still crowded, use labeled active destination and icons for inactive items with accessible names and long-press hints. Keep full names in the drawer. Never shrink targets.
- At widths where six controls cannot fit, expose More through the labeled drawer and retain the four destinations plus Add if they fit. Below that, use the drawer for destinations and a toolbar Add action. No clipped controls.
- Back dismisses keyboard, then active overlay, then selection/search mode, then current route, one layer per press. Warn on dirty drafts. Preserve Home's double-back exit and deep-link fallback to Home. Returning from details restores period, query, expanded groups and scroll position.
- Drawer width min(360, available width − 56). Keep search at top and preserve the existing Overview, Money, Understand, Tools and App groups. Filter by title and aliases. Close immediately on selection. Avoid recomputing balances, opening databases or mounting destination trees while the drawer animates.

## 07 · Component decision table

| Need | Required control | Constraints |
|---|---|---|
| Commit the main task | Filled button | One per active task, 52 minimum, 20 horizontal padding, explicit verb |
| Secondary action | Tonal or outlined button | 48 minimum, 16 horizontal padding, maximum one beside primary |
| Navigate to more detail | Text link or row | 48 target, descriptive destination, chevron for navigation |
| Immediate independent setting | Switch row | Toggle on row press exactly once, no chevron |
| Select several items | Checkboxes | Show selected count and clear action |
| Choose one of 2–3 short options | Segmented control | 48 minimum, equal cells, visible selected state |
| Choose one longer option | Radio list | Use sheet for short list, searchable page for large inventory |
| Refine existing results | Filter chip | 32 visual height in 48 slot, 8 horizontal gap, selected icon |
| Change content view | Tabs | 48 minimum, underline active view, scroll selected tab into sight |
| Select date or period | Period button and picker | Show actual range for custom periods and nonstandard cycles |
| Rare row action | Overflow menu | Verb labels, destructive action last and separated |
| Reversible result | Snackbar | One visible, above obstruction, Undo only when supported |
| Immediate irreversible choice | Dialog | Name affected object and consequence, explicit destructive verb |
| Short contextual task | Bottom sheet | One purpose, one scroll owner, visible close control |
| Multiple dependent fields or steps | Full-screen editor | Keep draft, visible validation, persistent commit area |

The global Add control remains available on browsing screens. Never duplicate it with another filled “Add transaction” button on a populated page. Use a contextual empty-state action when it teaches the first step.

### LedgerRow

- Horizontal anatomy is 40 icon, 12 gap, flexible label column, 12 gap, trailing exact amount. Amount column is intrinsic. If label space falls below 96, move the amount below the label. Do not reserve space for an invisible chevron.
- One-line minimum 56, two-line 68, vertical padding 12 for two lines. Merchant or payee first, category and account below. Right side holds amount then at most one status. Show dates in group headers when already grouped.
- Align day subtotal to the same trailing edge as row amounts. Day header minimum 40 without actions or 48 interactive. Insert a separator above the next group. Avoid divider lines on every row when the rhythm is already clear.
- Tap opens detail. Long press enters multi-select with a visible alternative in overflow. Swipe reveals up to two labeled actions. Never execute irreversible deletion by swipe alone. Disable swipe while selecting. Selection replaces the toolbar with count, cancel and relevant bulk actions.

### Fields and sheets

- Persistent label 14/20 above the input, gap 4, control minimum 52, horizontal inset 16. Helper or inline error 4 below. Leave 16 between complete field groups. A placeholder gives an example and never replaces the label.
- Validate on blur and submit. Once an error is shown, update as the user fixes it. Focus and scroll to the first invalid field. Preserve entered values on failure. Show what unlocks a disabled action.
- Footer uses 12 vertical padding plus the bottom inset when applicable. Above the keyboard, remove redundant bottom inset. Use a single keyboard avoidance strategy. The focused field, error and action must remain reachable in landscape.
- Sheet handle 32 × 4 centered, 8 above, 12 below. Title and Close share a 48 minimum row. Content padding 16, section spacing 24. Wrap short content. Cap at 85% of usable height, then scroll body with fixed actions. Switch to full-screen for multi-step tasks, large text crowding or a keyboard leaving fewer than 160 dp for the body. No stacked sheets. Replace the sheet content or push an editor.
- Dialog width up to 400 with at least 24 side clearance, 24 interior padding, 12 between title and body, 24 before actions. Stack buttons if labels collide. Back cancels. Avoid generic “Yes”, “OK” and “Are you sure?”.

## 08 · Screen blueprints

### Home and all dashboard presets

1. Toolbar with Wallnut title, privacy and Inbox. If scope is enabled, follow with one 48-high account strip and 8 gap before the first widget. Only the toolbar stays fixed.
2. Fresh Overview preset uses Safe to Spend as the focal answer. Show “Safe to spend”, exact available amount, “Until 31 Dec” or the actual boundary, then the separator and “₹640 per day” with “View calculation”. Example values are fixtures. Never infer a payday. Negative availability needs a plain shortfall explanation.
3. Calculation view lists available cash and each deduction from the canonical selector. Display scope and period. If a metric cannot honor single-account scope, label it “All accounts” beside the figure or hide that variant. Never silently mix scopes.
4. Follow with up to three upcoming items, then five recent records. Each section links to its complete list. Show one actionable urgent notice above ordinary sections when needed. Never repeat it in a second warning panel.
5. Honor existing user order, hidden widgets, sizes and periods. Promote only the first visible eligible large summary to focal styling. Other summaries use metric type. Never force a hidden widget back. An empty dashboard offers “Choose widgets”.
6. Widget size rules — small shows label, value and one qualifier. Medium adds one trend OR two supporting rows. Large adds a labeled chart or up to five rows with destination link. Expand a requested size for accessibility and keep the preference intact. Apply this to every widget family including AI, health, goals and installments.
7. Edit mode exposes drag handles, Hide, Configure and Move up/down. Keep draft order until Done. Cancel restores the original. No active navigation under a drag. Reordering must work without dragging.

### Transactions, search and calendar

Show search and filter actions in the toolbar. Place period and grouped net result on one line when possible. Show chips only for active restrictions with “Clear all”. Move grouping, sort and uncommon filters into the filter sheet. Preview the match count on Apply. Preserve the old result until Apply. A zero-result search retains the query and offers “Clear filters”.

Calendar uses a seven-column grid with a selected date, today outline and labeled legend. Use one dot per activity type up to three. Never squeeze totals into date cells. Where seven 48 dp targets cannot fit, switch to a date-grouped agenda with month picker and previous/next controls. Selecting a date reveals the matching ledger below.

### Add and edit money

Open Add directly into the last valid entry context with the amount focused. Make the selected type unmistakable before entry. Use Expense / Income / Transfer, then amount, account, category or destination, date, then optional note. Keep splits, tags, receipt and review settings under “More details”. Reveal any populated optional field on edit. Show transfer source and destination together and reject identical accounts.

Use one numeric input surface at a time. Custom keypad has three equal columns, 8 gaps, 52 minimum key height and a labeled delete key. Keep decimal precision and paste handling consistent with the money service. Collapse the custom pad when editing text. Show split remainder immediately beside the split heading. Save once, disable duplicate submission, wait for persistence, then return to the invoking context. Failed saves keep the draft and offer retry.

### Budgets, goals and recurring commitments

- Budgets lead with remaining amount and cycle. Each category row shows spent / limit, a single 8-high track and optional labeled pace marker. Cap graphical fill at 100% and state the exact overage. Explain rollover in detail. Keep existing circular gauges for a single focused budget, never a stack of rings.
- Goals show saved / target and remaining amount. Contribution opens amount and funding account together. Distinguish actual contributions from projections.
- Recurring, subscriptions and installments group Overdue, Due soon and Later. Show amount, next occurrence and cadence. Separate Post from Skip and show the affected date. Display annualized cost as an estimate with its period. Installment detail includes remaining payments and next charge.

### Accounts, investments, debts and shared expenses

Lead Accounts with canonical net worth and a breakdown link. Group by existing account group, show account type and signed balance. Account color stays on the icon. Reconciliation shows recorded balance, entered balance and resulting adjustment before confirmation. Archived accounts remain discoverable.

For cards, distinguish outstanding balance, statement due, available credit and due date. Label full and minimum payment amounts. Show source account and payment destination before posting the transfer. Investments show valuation date. Never present stale valuation as live data.

Use “You owe” and “Owed to you” alongside person and amount. For shared bills separate group total, paid by you and your share. Multi-payer and split totals each show their own remainder. Show proposed settlements as suggestions until confirmed. Partial settlements show the outstanding amount. Undo must update all linked views.

### Insights, reports and merchant detail

Use Spending / Income / Net worth / Trends tabs and a shared period selector. Preserve period during drill-down. Lead with a plain-language comparison such as “₹820 more than November”. Place one primary chart below it, followed by ranked tappable evidence. Keep “What changed?” beside the comparison. Hide unrelated secondary charts behind meaningful destinations.

Group the eight reports by question in a text list. Each row gets a name and one sentence explaining what it answers. Category and merchant detail inherit the originating filters, show net values and refunds, then expose matching transactions. Never reset to the current month on Back.

### Inbox, review, import and export

Inbox groups actions by urgency. Each item states what happened, why it matters and one next action. Dismissal hides a suggestion only. Review items keep reason badges and visible resolution controls. Never treat dismissal as ledger confirmation.

Import order is file → mapping → preview → staged review → confirmation. Show “No records saved yet” until commit, then real counts for saved, skipped and failed rows. Distinguish possible duplicates from confirmed matches. Persist staged work on Later. Confirm abandonment separately. Export shows format, range and scope before device sharing. Report success only after the file operation succeeds. Restore previews replacement scope and consequences.

### AI, utilities and settings

- AI Quick Entry shows parsed actions as readable rows with amount, account and type. Resolve ambiguities before execution. Respect Always / Smart / Auto. Distinguish proposed, saved and failed items. Never retry successful rows in a failed batch.
- AI explanations follow the locally calculated answer. Indicate enabled sharing level before external use. Disabled AI leaves local tools usable. Avoid repeated key prompts.
- Shopping lists keep quantity, unit price and total visible. Preview the single resulting itemized expense. Templates prefill the editor. Rules show match conditions, priority and suggest/apply mode. Alias and category merges preview affected records.
- Preferences use plain grouped rows with current value on the trailing edge. Preview theme and type using a real ledger row with synthetic values. Isolate wipe and reseed below explanatory text. Onboarding asks currency, name and first account in sequence. Do not add a login or promotional tour.
- Android widgets inherit privacy, use one primary value and a labeled destination. Small sizes drop secondary details first. Deep links honor lock before opening a destination.

## 09 · Charts that answer a question

| Question | Chart | Limits |
|---|---|---|
| How has my balance changed? | Line | 2.5 dp stroke, up to two comparable series |
| Which category changed most? | Ranked horizontal bars | Five preview rows then View all |
| Where did money go? | Donut with ranked legend | Four largest plus Other, full breakdown on tap |
| How do periods compare? | Grouped columns | Two series, up to seven groups on phones |
| Am I on track? | Linear progress | One target, one labeled pace marker |

Plot height 184 on phones, 224 on wide screens. Sparkline 48, always paired with a textual summary. Allow 16 between plot and legend. Start bars at zero. Lines may use a labeled narrower domain. Show a zero reference when values cross it. Never smooth a curve into fictitious highs or lows. Separate projections with a dashed line and text. Missing observations are gaps. For zero totals use an empty explanation. For mixed-signed category totals use bars instead of a donut.

Limit phone axes to four readable ticks each. Thin labels before changing type. Use compact notation only on axes with exact values in selection details. Show selected date, amount and comparison in a stable readout above the chart. Tap selects, vertical drag scrolls, horizontal scrubbing starts only after clear horizontal intent. Provide previous/next controls and an accessible data list. Legend rows include name, amount and share. Use primary for the focus series and muted ink with a distinct stroke for comparison. Validate chart colors against the actual plot background.

## 10 · Fluid interaction and performance

| Interaction | Timing | Behavior |
|---|---:|---|
| Touch down | Immediate | Local ripple or 8% ink state layer |
| Release or selection | 120 ms | Fade state layer or move indicator |
| Content disclosure | 180 ms | Reveal body in place, keep trigger anchored |
| Sheet entry / exit | 260 / 200 ms | Translate vertically with scrim |
| Route and drawer | Native navigator | Never layer a second transition on top |
| Reduced motion | 0 ms custom movement | Instant state change, retain focus and feedback |

Use ease-out for entrances and ease-in for exits. Honor system and app reduced-motion settings when either asks for reduction. No number rolling, automatic chart replay, bounce on every press, staggered ledger rows or animations that delay input. A new gesture interrupts the old transition from its current position. Haptics are optional on successful save or reorder pickup only.

Keep expensive SQLite reads, formatting loops and chart aggregation out of animation handlers. Subscribe by scope and period. Use stable row keys and memoize expensive derived values. Never assume a fixed row height for scaled text. Keep the last valid view during same-scope refresh. On scope change, never show old figures under a new label. Test a release build with 10,000 synthetic transactions. Record press feedback, drawer opening, filter changes and rapid scrolling. Target visible press response within 100 ms and smooth frame pacing at the device refresh rate. Investigate stalls with a trace before adding caches.

## 11 · States, safety and language

| State | Required presentation |
|---|---|
| Initial local load | Preserve shell. After 200 ms show a static placeholder matching final geometry. Never flash ₹0 |
| True empty | One short heading, one useful sentence, one action such as “Add account” |
| Filtered empty | Keep context and show “Clear filters” |
| Partial data | Render available sections with local retry in the failed section |
| Failure | Say what failed, whether changes were saved and how to recover |
| Success | Update the visible record immediately after commit. Use a snackbar only for useful confirmation or Undo |
| Pending write | Keep action width stable, announce progress and guard against double taps |
| Offline | Normal local operation. Explain unavailable network features only where invoked |
| Locked | Opaque lock surface before any amount, deep-link content or previous screen becomes visible |

Privacy Mode uses a constant mask such as •••• for money. Replace values before rendering and accessibility labeling. Suppress amount-derived charts, axes, percentages, trend arrows and revealing tooltips. Cover widgets, search, drawer, notifications, transitions, recent-app previews and share previews. Never leak amounts through TalkBack, hidden labels, debug logs or screenshots used for testing. Where a surface cannot refresh reliably, use a private placeholder. Explain that exported financial files contain real values before sharing. Keep the app lock independent of visual masking.

Use direct, calm language. Prefer “₹240 over budget” to judgment. Prefer “Couldn't save this expense. Your entries are still here.” to an error code. Say “Delete 8 transactions” when that is the consequence. No guilt, jokes about debt, generic AI advice or unexplained scores. Offer Undo only when the operation can genuinely be reversed. A timed message cannot be the only route to a critical action.

## 12 · Accessibility and shared implementation

- Every interactive region is at least 48 × 48. Keep hit regions inside their parent and disjoint. Decorative icons stay out of the accessibility tree. Every gesture has a visible alternative.
- Announce a ledger row in meaningful order — merchant, transaction type, signed amount, date, account and status. Expose edit and selection as separate actions. In privacy mode announce “Amount hidden”. Use the correct role, checked, selected, expanded, disabled and busy states.
- Focus the new screen heading or primary editor field. Trap modal focus, hide the background from assistive technologies and restore focus to the launcher on close. Announce validation and committed changes once. Provide a visible 2 dp focus ring with 2 dp clearance.
- Test effective text scale 1.0, 1.3 and 2.0. Grow containers, stack action rows, move supporting labels below values and allow scrolling. Never globally cap font size. Test the widest bundled font, missing glyph fallback, dark mode and high contrast.
- Shared ownership should cover Screen, AppBar, Section, MoneyText, LedgerRow, MetricPanel, StatusLabel, Field, ActionButton, Sheet, PeriodPicker, ChartFrame, EmptyState and PrivacyBoundary. These are roles, not required file names. Adapt the existing theme and components.
- Add scoped lint checks for raw hex colors, arbitrary spacing and direct font sizes in changed screen files where tooling supports them. Keep token definitions and measured geometry explicit. Test MoneyText overflow, privacy labels, row selection, focus restoration and insets at component level. Never silence failures by deleting assertions.

## 13 · Definition of done

Implement in this order when redesigning the entire app. First map shared primitives and capture baseline screens. Then build Home, Transactions and Add as the reference flow. Verify them before migrating other routes by template. Finish with overlays, Android widgets and the web preview. Preserve existing user configurations throughout.

### Required fixtures and checks

| Test | Pass condition |
|---|---|
| 320 × 640, large text | Stacked summaries, reachable actions, no clipped amount or horizontal page scroll |
| 360 × 800, Android gesture navigation | Final row clears FAB, system gesture area and footer |
| 392 × 844, default scale | §03 coordinates match within 1 dp, one focal surface and aligned trailing values |
| 412 × 915, dark and AMOLED | Distinct surfaces, readable selection and chart contrast |
| Landscape with keyboard | Focused field and errors reachable, no doubled inset |
| 600 and 840 dp widths | Correct centering or pane transition, selection survives resize |
| ₹0, −₹0.01, ₹12,34,56,789.99 and long merchant | No clipped signs, accidental rounding or overlap |
| Empty, filtered, loading, failed write | Correct recovery action and retained draft |
| Privacy and lock | No visible or spoken amounts before unlock or during masked transitions |
| 10,000 entries and repeated drawer opens | No lost taps, duplicate routes or full-list remount on drawer toggle |

### Walkthroughs for affected flows

- Home → switch account → open calculation → Back. Verify scope, exact figures and position.
- Add → enter expense → split incorrectly → correct remainder → tap Save twice. Verify exactly one record.
- Records → filter → open merchant → Back → select rows → cancel. Verify query and position.
- Import → edit a staged row → Later → resume → confirm. Verify no premature ledger changes.
- Enable privacy → open Insights → background → return via widget. Verify masking and lock order.
- With TalkBack, complete the primary task without swiping a row, dragging an item or reading a chart visually.

### Required agent handoff

Report the routes and shared primitives changed, primary task per route, before/after captures with synthetic data, tested widths and themes, accessibility results, actual commands and outcomes, outstanding failures and justified exceptions. Use the repository's Yarn scripts. Mark unavailable device checks **Unverified**. Do not claim Android verification from the web preview.

Reject the change if a figure is clipped, a control is unreachable, a private value leaks, a scope silently changes, a destructive gesture lacks protection, a draft disappears on failure, or a screen introduces a new visual convention without a shared rule.
