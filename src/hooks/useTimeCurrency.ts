import { useQuery } from '@/hooks/useQuery';
import { resolveTimeCurrencyConfig } from '@/services/time-currency.service';
import { useSettingsStore } from '@/stores/settings.store';
import type { ResolvedTimeCurrency } from '@/utils/time-currency';

/**
 * Shared resolved working-time config. Mounts one shared query (cacheKey
 * `timeCurrency.config`) over transaction and settings changes; returns null
 * while the first resolution is in flight.
 */
export function useTimeCurrency(): ResolvedTimeCurrency | null {
  const settings = useSettingsStore((state) => state.timeCurrency);
  const query = useQuery(
    () => resolveTimeCurrencyConfig(),
    [
      settings.enabled,
      settings.autoIncome,
      settings.monthlyIncome,
      settings.workingDaysPerMonth,
      settings.workingHoursPerDay,
      settings.commutingHoursPerDay,
      settings.workRelatedExpenses,
    ],
    {
      scopes: ['transactions', 'settings'],
      cacheKey: 'timeCurrency.config',
      name: 'timeCurrency.config',
    },
  );
  return query.data;
}
