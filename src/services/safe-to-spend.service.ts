import { listAccounts } from '@/services/accounts.service';
import { getBudgetProgressList } from '@/services/budgets.service';
import { getGoalsProgress } from '@/services/goals.service';
import { getUpcoming } from '@/services/recurring.service';
import { useSettingsStore } from '@/stores/settings.store';
import { differenceInCalendarDays, getPeriodRange, toISODate } from '@/utils/date';
import {
  computeSafeToSpendMath,
  confirmedIncomeBeforeHorizon,
  creditCardObligationsDue,
  pickPrimaryIncomeSchedule,
  type IncomeScheduleLike,
} from '@/utils/safe-to-spend';

/**
 * Safe to spend — the flagship number (v2).
 *
 * available cash + confirmed expected income before next payday − emergency
 * reserve − upcoming bills (until payday) − credit-card payments due in that
 * window − planned goal savings − what remaining budgets intend to spend,
 * divided by the days until that horizon. Every input comes from the financial
 * engine and is returned in the breakdown, so the rows the UI shows always add
 * up to the headline figure.
 */

export interface SafeToSpendBreakdown {
  available: number;
  /** Auto-post income landing before the horizon (not manual-confirm income). */
  expectedIncome: number;
  /** Protected buffer excluded from spending (Settings → Finance). */
  emergencyReserve: number;
  upcomingBills: number;
  /** Credit-card balances due on or before the horizon. */
  creditCardObligations: number;
  plannedSavings: number;
  budgetCommitments: number;
  safe: number;
  perDay: number;
  days: number;
  nextIncomeDate: string | null;
  nextIncomeLabel: string | null;
}

export async function getSafeToSpend(monthStartDay = 1, emergencyReserve?: number): Promise<SafeToSpendBreakdown> {
  const [accounts, budgets, upcoming, goals] = await Promise.all([
    listAccounts(),
    getBudgetProgressList(),
    getUpcoming(60),
    getGoalsProgress(),
  ]);

  const today = new Date();
  const todayISO = toISODate(today);
  const reserve = Math.max(
    0,
    Math.round(emergencyReserve ?? useSettingsStore.getState().finance.emergencyReserve ?? 0),
  );

  const available = accounts
    .filter(
      (account) =>
        account.includeInTotalBalance &&
        (account.type === 'bank' || account.type === 'cash' || account.type === 'savings' || account.type === 'wallet'),
    )
    .reduce((sum, account) => sum + account.currentBalance, 0);

  const incomeEntries = upcoming
    .filter((entry) => entry.recurring.type === 'income')
    .map((entry) => ({
      entry,
      schedule: {
        id: entry.recurring.id,
        merchant: entry.recurring.merchant,
        amount: entry.recurring.amount,
        frequency: entry.recurring.frequency,
        interval: entry.recurring.interval,
        nextDate: toISODate(entry.nextDate),
        autoPost: entry.recurring.autoPost,
        isPaused: entry.recurring.isPaused,
        isActive: entry.recurring.isActive,
      } satisfies IncomeScheduleLike,
    }));
  const incomeSchedules = incomeEntries.map((item) => item.schedule);
  const primarySchedule = pickPrimaryIncomeSchedule(incomeSchedules, todayISO);
  const primaryEntry = primarySchedule
    ? (incomeEntries.find((item) => item.schedule.id === primarySchedule.id)?.entry ?? null)
    : null;

  const fallbackEnd = getPeriodRange('thisMonth', { monthStartDay }).end;
  const horizon = primaryEntry ? primaryEntry.nextDate : fallbackEnd;
  const horizonISO = toISODate(horizon);

  const expectedIncome = confirmedIncomeBeforeHorizon(
    incomeSchedules,
    primaryEntry ? primaryEntry.recurring.id : null,
    todayISO,
    horizonISO,
  );

  const upcomingBills = upcoming
    .filter((entry) => entry.recurring.type !== 'income' && toISODate(entry.nextDate) <= horizonISO)
    .reduce((sum, entry) => sum + entry.recurring.amount, 0);

  const creditCardObligations = creditCardObligationsDue(
    accounts.map((account) => ({
      type: account.type,
      currentBalance: account.currentBalance,
      paymentDueDay: account.paymentDueDay ?? null,
    })),
    todayISO,
    horizonISO,
  );

  const plannedSavings = goals.reduce((sum, goal) => sum + (goal.requiredMonthly ?? 0), 0);
  const budgetCommitments = budgets.reduce((sum, budget) => sum + Math.max(0, budget.remaining), 0);

  const days = Math.max(1, differenceInCalendarDays(horizon, today) + 1);
  const { safe, perDay } = computeSafeToSpendMath({
    available,
    expectedIncome,
    emergencyReserve: reserve,
    upcomingBills,
    creditCardObligations,
    plannedSavings,
    budgetCommitments,
    days,
  });

  return {
    available,
    expectedIncome,
    emergencyReserve: reserve,
    upcomingBills,
    creditCardObligations,
    plannedSavings,
    budgetCommitments,
    safe,
    perDay,
    days,
    nextIncomeDate: primaryEntry ? toISODate(primaryEntry.nextDate) : null,
    nextIncomeLabel: primaryEntry ? primaryEntry.recurring.merchant : null,
  };
}
