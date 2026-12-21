import { useMemo } from 'react';

import { useSettingsStore } from '@/stores/settings.store';
import { formatMoney, formatPercent, parseMoney, type FormatMoneyOptions } from '@/utils/money';

export interface MoneyFormat {
  /** Formats integer minor units using the user's currency + grouping. */
  format: (minor: number, options?: Partial<FormatMoneyOptions>) => string;
  /** Parses user input into integer minor units. */
  parse: (input: string) => number | null;
  currency: string;
  grouping: 'indian' | 'western';
  percent: (value: number, digits?: number) => string;
  /** True while Privacy Mode is masking values. */
  hidden: boolean;
}

/** Constant mask used by Privacy Mode — never leaks digit count or sign. */
export const PRIVACY_MASK = '••••';

export function useMoney(): MoneyFormat {
  const currency = useSettingsStore((state) => state.general.currency);
  const grouping = useSettingsStore((state) => state.general.numberGrouping);
  const showDecimals = useSettingsStore((state) => state.general.showDecimals);
  const hideAmounts = useSettingsStore((state) => state.security.hideAmounts);

  return useMemo(
    () => ({
      currency,
      grouping,
      hidden: hideAmounts,
      format: (minor, options = {}) => {
        // Privacy Mode: replace values at the single formatting chokepoint with
        // a constant mask before rendering, so no screen can leak a figure,
        // its sign, its magnitude or its currency.
        if (hideAmounts) return PRIVACY_MASK;
        return formatMoney(minor, {
          currency,
          grouping,
          decimals: options.decimals ?? (showDecimals ? 2 : 'auto'),
          ...options,
        });
      },
      parse: (input) => parseMoney(input),
      percent: (value, digits) => {
        if (hideAmounts) return PRIVACY_MASK;
        return formatPercent(value, digits);
      },
    }),
    [currency, grouping, showDecimals, hideAmounts],
  );
}
