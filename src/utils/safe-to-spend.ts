import { fromISODate, toISODate } from '@/utils/date';
import { monthlyEquivalent, type RecurrenceFrequency } from '@/utils/ledger';

/**
 * Safe-to-Spend v2 pure maths.
 *
 * available cash
 * + confirmed expected income before the next payday
 * − emergency reserve (protected buffer the user sets)
 * − upcoming bills until the next payday (or cycle end)
 * − credit-card payments due before that horizon
 * − planned goal savings
 * − remaining budget commitments
 * = what is genuinely safe to spend, divided by the days left.
 *
 * Kept free of the database so the breakdown the UI shows always adds up to
 * the headline figure and the rules are unit-tested.
 */

export interface SafeToSpendInputs {
  available: number;
  expectedIncome: number;
  emergencyReserve: number;
  upcomingBills: number;
  creditCardObligations: number;
  plannedSavings: number;
  budgetCommitments: number;
  days: number;
}

export interface SafeToSpendMath {
  safe: number;
  perDay: number;
}

export function computeSafeToSpendMath(inputs: SafeToSpendInputs): SafeToSpendMath {
  const raw =
    inputs.available +
    inputs.expectedIncome -
    inputs.emergencyReserve -
    inputs.upcomingBills -
    inputs.creditCardObligations -
    inputs.plannedSavings -
    inputs.budgetCommitments;
  const safe = Math.max(0, Math.round(raw));
  const days = Math.max(1, Math.round(inputs.days));
  return { safe, perDay: Math.round(safe / days) };
}

export interface IncomeScheduleLike {
  id: string;
  merchant?: string;
  amount: number;
  frequency: RecurrenceFrequency;
  interval: number;
  /** ISO date of the next occurrence. */
  nextDate: string;
  /** True when the schedule posts automatically (income we can count on). */
  autoPost: boolean;
  isPaused: boolean;
  isActive?: boolean;
}

/**
 * The next payday boundary: the future income schedule that matters most
 * (largest monthly equivalent; tie → earliest date, then id). Only confirmed
 * date-onward schedules count — overdue or paused ones never shrink the horizon.
 */
export function pickPrimaryIncomeSchedule<T extends IncomeScheduleLike>(schedules: T[], todayISO: string): T | null {
  const candidates = schedules.filter((schedule) => {
    if (schedule.isPaused) return false;
    if (schedule.isActive === false) return false;
    if (!schedule.nextDate || schedule.nextDate < todayISO) return false;
    return Math.round(schedule.amount) > 0;
  });
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => {
    const monthlyDelta =
      monthlyEquivalent(b.amount, b.frequency, b.interval) - monthlyEquivalent(a.amount, a.frequency, a.interval);
    if (monthlyDelta !== 0) return monthlyDelta;
    const dateDelta = a.nextDate.localeCompare(b.nextDate);
    if (dateDelta !== 0) return dateDelta;
    return a.id.localeCompare(b.id);
  })[0]!;
}

/**
 * Confirmed income expected before the next payday: auto-post income
 * schedules (other than the payday schedule itself) landing from today up to
 * but not including the horizon date. Manual-confirm schedules and income
 * landing on payday itself are excluded because that cash is not available
 * before the boundary.
 */
export function confirmedIncomeBeforeHorizon<T extends IncomeScheduleLike>(
  schedules: T[],
  primaryId: string | null,
  todayISO: string,
  horizonISO: string,
): number {
  return schedules
    .filter((schedule) => {
      if (schedule.isPaused || schedule.isActive === false) return false;
      if (!schedule.autoPost) return false;
      if (schedule.id === primaryId) return false;
      if (!schedule.nextDate) return false;
      return schedule.nextDate >= todayISO && schedule.nextDate < horizonISO;
    })
    .reduce((sum, schedule) => sum + Math.max(0, Math.round(schedule.amount)), 0);
}

export interface CreditCardLike {
  type: string;
  currentBalance: number;
  paymentDueDay: number | null;
}

/** Next due date for a card's payment day (rolls to next month when passed). */
export function nextPaymentDueDate(paymentDueDay: number, todayISO: string): string | null {
  if (!Number.isFinite(paymentDueDay) || paymentDueDay <= 0) return null;
  const today = fromISODate(todayISO);
  if (!today) return null;
  const year = today.getFullYear();
  const month = today.getMonth();
  const thisMonthLastDay = new Date(year, month + 1, 0).getDate();
  let due = new Date(year, month, Math.min(Math.round(paymentDueDay), thisMonthLastDay));
  if (toISODate(due) < todayISO) {
    const nextMonthLastDay = new Date(year, month + 2, 0).getDate();
    due = new Date(year, month + 1, Math.min(Math.round(paymentDueDay), nextMonthLastDay));
  }
  return toISODate(due);
}

/**
 * Full outstanding balance of credit cards whose payment falls on or before
 * the horizon. Cards without a due day are left out (no known obligation date).
 */
export function creditCardObligationsDue(
  accounts: CreditCardLike[],
  todayISO: string,
  horizonISO: string,
): number {
  let total = 0;
  for (const account of accounts) {
    if (account.type !== 'credit_card') continue;
    if (account.currentBalance >= 0) continue;
    if (!account.paymentDueDay) continue;
    const due = nextPaymentDueDate(account.paymentDueDay, todayISO);
    if (due && due <= horizonISO) total += Math.round(-account.currentBalance);
  }
  return total;
}
