/**
 * Time-based currency — pure working-time maths.
 *
 * effectiveHourlyRate = (monthlyIncome − workRelatedExpenses) ÷
 *                       (workingDaysPerMonth × (workingHoursPerDay + commutingHoursPerDay))
 * workingMinutes = purchaseAmount ÷ effectiveHourlyRate × 60
 *
 * No network, no AI, integer minor units for money. Working time is derived
 * from the user's real amounts, so Privacy Mode masks it together with amounts.
 */

export interface TimeCurrencySettings {
  /** Master switch: show working time across the app. */
  enabled: boolean;
  /** Derive monthly income from salary transactions instead of the manual value. */
  autoIncome: boolean;
  /** Manual monthly take-home income (minor units). */
  monthlyIncome: number;
  workingDaysPerMonth: number;
  workingHoursPerDay: number;
  /** Optional daily commute, folded into the effective hourly rate. */
  commutingHoursPerDay: number;
  /** Monthly work-related expenses deducted before the hourly rate (minor units). */
  workRelatedExpenses: number;
}

export type TimeIncomeSource = 'salary' | 'history' | 'manual' | 'none';

export interface ResolvedTimeCurrency extends TimeCurrencySettings {
  resolvedIncome: number;
  incomeSource: TimeIncomeSource;
  monthlyWorkHours: number;
  /** Minor units per hour (can be fractional paise; display with money.format(Math.round(rate))). */
  effectiveHourlyRate: number;
  /** True only when enabled and a positive rate can be calculated. */
  canCalculate: boolean;
}

export function monthlyWorkHoursFor(
  settings: Pick<TimeCurrencySettings, 'workingDaysPerMonth' | 'workingHoursPerDay' | 'commutingHoursPerDay'>,
): number {
  const days = Math.max(0, Number(settings.workingDaysPerMonth) || 0);
  const daily = Math.max(0, Number(settings.workingHoursPerDay) || 0);
  const commute = Math.max(0, Number(settings.commutingHoursPerDay) || 0);
  return days * (daily + commute);
}

export function effectiveHourlyRate(
  settings: Pick<
    TimeCurrencySettings,
    'workingDaysPerMonth' | 'workingHoursPerDay' | 'commutingHoursPerDay' | 'workRelatedExpenses' | 'monthlyIncome'
  >,
  income: number = settings.monthlyIncome,
): number {
  const hours = monthlyWorkHoursFor(settings);
  const netIncome = Math.max(0, (Number.isFinite(income) ? income : 0) - Math.max(0, Number(settings.workRelatedExpenses) || 0));
  if (hours <= 0 || netIncome <= 0) return 0;
  return netIncome / hours;
}

export function resolveTimeCurrency(
  settings: TimeCurrencySettings,
  resolvedIncome: number,
  incomeSource: TimeIncomeSource,
): ResolvedTimeCurrency {
  const income = Math.max(0, Math.round(Number.isFinite(resolvedIncome) ? resolvedIncome : 0));
  const monthlyWorkHours = monthlyWorkHoursFor(settings);
  const rate = effectiveHourlyRate(settings, income);
  return {
    ...settings,
    resolvedIncome: income,
    incomeSource,
    monthlyWorkHours,
    effectiveHourlyRate: rate,
    canCalculate: settings.enabled && rate > 0,
  };
}

/** Working minutes required for an amount; null when the rate is unusable. */
export function workingMinutesForAmount(amountMinor: number, rateMinorPerHour: number): number | null {
  if (!Number.isFinite(rateMinorPerHour) || rateMinorPerHour <= 0) return null;
  if (!Number.isFinite(amountMinor)) return null;
  return (Math.abs(amountMinor) / rateMinorPerHour) * 60;
}

export interface WorkDuration {
  totalMinutes: number;
  hours: number;
  minutes: number;
}

export function splitWorkDuration(totalMinutes: number): WorkDuration {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
    return { totalMinutes: 0, hours: 0, minutes: 0 };
  }
  const rounded = Math.max(1, Math.round(totalMinutes));
  return {
    totalMinutes: rounded,
    hours: Math.floor(rounded / 60),
    minutes: rounded % 60,
  };
}

export function formatWorkDuration(totalMinutes: number, style: 'compact' | 'long' = 'compact'): string {
  const duration = splitWorkDuration(totalMinutes);
  if (style === 'compact') {
    if (duration.hours > 0) {
      return duration.minutes > 0 ? `${duration.hours}h ${duration.minutes}m` : `${duration.hours}h`;
    }
    return `${duration.minutes}m`;
  }
  const hourWord = duration.hours === 1 ? 'hour' : 'hours';
  const minuteWord = duration.minutes === 1 ? 'minute' : 'minutes';
  if (duration.hours > 0) {
    return duration.minutes > 0
      ? `${duration.hours} ${hourWord} ${duration.minutes} ${minuteWord}`
      : `${duration.hours} ${hourWord}`;
  }
  return `${duration.minutes} ${minuteWord}`;
}

export interface WorkTimeResult {
  duration: WorkDuration;
  compact: string;
  long: string;
}

export function workTimeForAmount(amountMinor: number, rateMinorPerHour: number): WorkTimeResult | null {
  const totalMinutes = workingMinutesForAmount(amountMinor, rateMinorPerHour);
  if (totalMinutes === null) return null;
  const duration = splitWorkDuration(totalMinutes);
  return {
    duration,
    compact: formatWorkDuration(duration.totalMinutes, 'compact'),
    long: formatWorkDuration(duration.totalMinutes, 'long'),
  };
}
