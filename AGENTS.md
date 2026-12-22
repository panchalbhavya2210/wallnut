This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Design contract — MANDATORY (read `DESIGN.md` first)

- **`DESIGN.md` at the repository root is the single source of truth for EVERY visible surface and every UI/UX change** — new screens, existing screens touched by any change, shared components, navigation, sheets, dialogs, charts, widgets, themes, motion, states, privacy masking and accessibility.
- **Follow `DESIGN.md` for every single thing, no exceptions.** It supersedes all older visual notes in `TASKS.md` or anywhere else in the repo. The current design is not an acceptable baseline; do not reuse existing visual choices that contradict `DESIGN.md` and do not treat any task as "too small" for it.
- Before writing or modifying UI code, read `DESIGN.md` completely (all of §01–§13), open the target route, its parent navigator, shared controls, theme provider and data selectors, and trace the primary task from entry to success and back.
- Apply §01 rules and §13 definition of done to every design task. For redesign work, follow the required order: map shared primitives and capture baseline screens → build Home, Transactions and Add as the reference flow and verify them → migrate all remaining routes by template → finish overlays, Android widgets and the web preview. Maintain a checklist of every screen and component; do not stop after a few screens.
- Compose screens from shared primitives and named variants only. Raw colors, arbitrary spacing, ad hoc typography, elevation, radii and motion timings belong only in shared token definitions (§03–§05, §10). Reuse or extend shared primitives instead of forking a per-route button, money label, chart legend, row or header; check all consumers of anything you change.
- Resolve conflicts strictly in this order (§01.6): privacy and correct figures → accessibility and reachability → explicit user preferences → task completion → visual defaults. Aesthetic preference never justifies an exception.
- Visual work must preserve all routes, deep links, preferences, dashboard arrangements, privacy masking, accounting, capture and review semantics. It grants no permission to change financial math, add telemetry/network calls, or ship planned features.
- Every design change needs the handoff required by §13: routes and shared primitives changed, primary task per route, before/after captures with synthetic data, tested widths/themes, accessibility results, actual commands and outcomes, outstanding failures and justified exceptions. Mark unavailable device checks **Unverified**; never claim Android verification from the web preview.
- Reject the change if a figure is clipped, a control is unreachable, a private value leaks, a scope silently changes, a destructive gesture lacks protection, a draft disappears on failure, or a screen introduces a new visual convention without a shared rule.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- **No local APK / native builds (standing user rule):** never run `npx expo prebuild`, `scripts/build-apk.ps1`, Gradle, or any APK build on this machine. Verify changes with `npm run typecheck`, `npm test`, and the web preview (`npx expo export --platform web` → `node scripts/serve-web.mjs 8081` → the `scripts/verify-*.mjs` scripts). The user builds/ships the APK elsewhere.
- **Release workflow (standing user rule):** only after finishing a **major feature / milestone**, push `development` and merge it into `main` — merging to `main` triggers the GitHub app-creation action (~22 minutes). Do **not** push/merge for minor features, fixes, chores or intermediate phases; keep those on `development` until a major milestone is complete. Never trigger the main build casually.
- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Project context (read first)

- **`DESIGN.md` is mandatory for every UI/UX change** — read it completely before touching any screen, component, navigation, sheet, widget, chart, theme or state, and follow its §01 rules and §13 definition of done without exception.
- **Read `TASKS.md` before doing anything.** It carries the architecture map, current status, verification commands and the hard-won gotchas (Metro worker chunking, expo-sqlite web sync bridge, COOP/COEP headers, migration bookkeeping). Keep it updated as work lands — it is the handoff document between sessions.
- Verify UI changes with `node scripts/verify-web.mjs <url> <name> <width> <height> "<waitForText>"` — headless Chrome that writes `screenshots/<name>.png`, dumps the DOM to `.expo/verify/`, and prints console errors plus the app's own `[boot]` timing logs.
- Serve the web build with `node scripts/serve-web.mjs 8081` (isolation headers are required by expo-sqlite); never override Metro's middleware or Babel transformer — migrations are inlined by `scripts/build-migrations.mjs` instead.

