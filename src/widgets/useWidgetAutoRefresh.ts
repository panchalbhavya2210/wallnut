import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useDbStore, type DbDomain } from '@/stores/db.store';
import { useSettingsStore } from '@/stores/settings.store';

import { publishWidgetSnapshot } from './publish';

/** Domains whose changes can alter the Android widget snapshot. */
const WIDGET_REFRESH_DOMAINS: DbDomain[] = [
  'transactions',
  'accounts',
  'budgets',
  'debts',
  'recurring',
  'investments',
  'goals',
  'shared',
  'settings',
  'widgets',
  'merchants',
];

/**
 * Keeps Android home-screen widgets in sync with the ledger.
 *
 * The database revision bus fires on every write (transactions, transfers,
 * settlements, recurring posts, budgets, goals…) and the settings store fires
 * on appearance/widgets changes. Both are debounced into one snapshot rebuild
 * plus a launcher update, so widgets never go stale and never recompute for
 * every keystroke.
 */
export function useWidgetAutoRefresh(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void publishWidgetSnapshot();
      }, 1200);
    };

    schedule(); // publish once when the app becomes ready
    const unsubscribeDb = useDbStore.subscribe((state, previous) => {
      // Tags/rules/templates/import-staging writes do not affect the widget
      // snapshot; ignore them instead of rebuilding RemoteViews for nothing.
      const relevant = WIDGET_REFRESH_DOMAINS.some(
        (domain) => (state.domainVersions[domain] ?? 0) !== (previous.domainVersions[domain] ?? 0),
      );
      if (relevant) schedule();
    });
    const unsubscribeSettings = useSettingsStore.subscribe(schedule);
    return () => {
      unsubscribeDb();
      unsubscribeSettings();
      if (timer) clearTimeout(timer);
    };
  }, [enabled]);
}
