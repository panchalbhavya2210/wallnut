import { initDatabase } from '@/db/client';
import { Platform } from 'react-native';
import { postDueInstallments } from '@/services/installments.service';
import { postDueRecurring } from '@/services/recurring.service';
import { syncReminderNotifications } from '@/services/notifications.service';
import { seedDefaultCategories } from '@/services/categories.service';
import { seedDefaultMerchantAliases } from '@/services/merchant.service';
import { isDatabaseEmpty, migrateDashboardLayout, ensureSafeToSpendWidget, ensureCategoryMonthlyWidget, ensureQuickActionsWidget, seedDefaultDashboardWidgets, seedDemoData } from '@/services/seed.service';
import { hydrateSettings, useSettingsStore } from '@/stores/settings.store';
import { useBootstrapStore } from '@/stores/bootstrap.store';
import { perf } from '@/utils/perf';

/**
 * Application bootstrap, run once before the UI renders data:
 *   1. open SQLite + apply migrations + create analytics views
 *   2. load persisted settings into the store
 *   3. ensure system rows exist (categories, aliases, dashboard)
 *   4. post due recurring payments and installments
 *   5. in development, seed 6 months of demo data into an empty database
 */

export interface BootstrapResult {
  databaseReady: boolean;
  seeded: boolean;
  postedRecurring: number;
  postedInstallments: number;
}

const BOOTSTRAP_TIMEOUT_MS = 30_000;

let bootstrapPromise: Promise<BootstrapResult> | null = null;

export function bootstrapApp(): Promise<BootstrapResult> {
  if (!bootstrapPromise) {
    bootstrapPromise = withTimeout(runBootstrap(), BOOTSTRAP_TIMEOUT_MS).catch((error) => {
      bootstrapPromise = null;
      throw error;
    });
  }
  return bootstrapPromise;
}

/** Never leave the user staring at a splash screen without an explanation. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Opening the local database timed out. Please reload the app.'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function runBootstrap(): Promise<BootstrapResult> {
  const started = Date.now();
  perf.mark('boot:current');
  const stage = (label: string) => {
    console.log(`[boot] ${label} ${Date.now() - started}ms`);
    perf.mark(`boot:${label.replace(/\s+/g, '-')}`);
    perf.record(`startup.${label.replace(/\s+/g, '_')}`, Date.now() - started, 'startup');
  };

  await initDatabase();
  stage('database ready');
  await hydrateSettings();
  stage('settings hydrated');

  // System rows are idempotent — safe on every launch.
  await seedDefaultCategories();
  await seedDefaultMerchantAliases();
  await seedDefaultDashboardWidgets();
  stage('system data ensured');

  let seeded = false;
  // Development builds and the browser preview auto-seed an empty database so
  // the app is immediately explorable. Settings → Data can wipe or reload it.
  if (__DEV__ || Platform.OS === 'web') {
    const empty = await isDatabaseEmpty();
    if (empty) {
      await seedDemoData();
      seeded = true;
      stage('demo data seeded');
      // Demo data implies a ready-to-explore app: skip the first-run wizard and
      // land on the dashboard. Release builds keep the real onboarding flow.
      const settings = useSettingsStore.getState();
      if (!settings.general.onboarded) {
        settings.update('general', { onboarded: true, userName: settings.general.userName || 'You' });
        stage('demo mode: onboarding marked complete');
      }
    }
  }

  // Scheduled postings run at launch so the ledger stays current without a
  // background service. They are part of the critical path: balances shown
  // after boot must already include due recurrences/installments.
  const recurring = await postDueRecurring();
  const installments = await postDueInstallments();
  stage('schedules posted');

  // Hand the "we posted things for you" facts to the UI so it can say so.
  useBootstrapStore.getState().setResult({
    seeded,
    postedRecurring: recurring.posted,
    recurringTotal: recurring.postedAmount,
    postedInstallments: installments.posted,
  });

  console.log(`[boot] complete in ${Date.now() - started}ms`);
  perf.mark('boot:complete');
  perf.record('startup.total', Date.now() - started, 'startup');

  return {
    databaseReady: true,
    seeded,
    postedRecurring: recurring.posted,
    postedInstallments: installments.posted,
  };
}

let deferredMaintenanceStarted = false;

/**
 * Non-critical startup work, scheduled after the first ready frame:
 *   - local OS notification rescheduling
 *   - one-time dashboard layout tidy-ups / widget placement migrations
 * None of these are needed to paint accurate dashboard data, and deferring
 * them removes several SQL round-trips from the cold-start critical path.
 * Recurring posting, settings hydration, migrations and lock gating stay in
 * `runBootstrap` before the UI is shown.
 */
export function scheduleDeferredMaintenance(): void {
  if (deferredMaintenanceStarted) return;
  deferredMaintenanceStarted = true;
  setTimeout(() => {
    void runDeferredMaintenance().catch((error) => {
      console.warn('[boot] deferred maintenance failed', error);
    });
  }, 0);
}

async function runDeferredMaintenance(): Promise<void> {
  const started = Date.now();
  const stop = perf.timer('startup.deferredMaintenance', 'compute');
  try {
    // Mirror the reminder engine into real OS notifications (local only).
    await syncReminderNotifications()
      .then((result) => {
        if (result.scheduled > 0) console.log(`[boot] scheduled ${result.scheduled} notifications`);
      })
      .catch(() => undefined);

    const tidied = await migrateDashboardLayout();
    if (tidied) console.log('[boot] dashboard layout tidied up');
    const addedSafeToSpend = await ensureSafeToSpendWidget();
    if (addedSafeToSpend) console.log('[boot] safe-to-spend widget added');
    const addedCategoryTrends = await ensureCategoryMonthlyWidget();
    if (addedCategoryTrends) console.log('[boot] category trends widget added');
    const addedQuickActions = await ensureQuickActionsWidget();
    if (addedQuickActions) console.log('[boot] quick actions widget added');
    perf.mark('boot:deferred-complete');
  } finally {
    stop();
    console.log(`[boot] deferred maintenance ${Date.now() - started}ms`);
  }
}
