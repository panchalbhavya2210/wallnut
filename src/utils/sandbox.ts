import { differenceInCalendarDays, fromISODate } from '@/utils/date';

/**
 * Financial Sandbox — deterministic, date-based simulation engine (pure).
 *
 * A scenario starts from the user's real financial position and applies
 * hypothetical events on top; it never writes to the ledger. The ledger is only
 * read by the service to build the baseline. Survival Mode (WALLN-16) shares
 * this engine's deterministic pure-simulation approach and baseline rules
 * (accessible cash, recurring/installment equivalents), disabling future
 * employment income and projecting daily depletion instead of monthly points.
 *
 * Monthly model:
 *   income − fixed expenses − budget-based variable spending = monthly savings
 *   monthly savings − planned goal savings − investment contributions = cash flow
 *
 * Investment contributions and planned goal savings move money without changing
 * net worth; new loans/EMIs, one-time purchases and spending changes reduce both
 * cash and net worth. All amounts are signed integer minor units.
 */

export const SANDBOX_HORIZONS = [3, 6, 12, 24, 60] as const;
export type SandboxHorizon = (typeof SANDBOX_HORIZONS)[number];

export type SandboxEventType =
  | 'salary_change'
  | 'job_loss'
  | 'additional_income'
  | 'new_loan'
  | 'major_purchase'
  | 'move_city'
  | 'living_expense_change'
  | 'subscription_cancel'
  | 'investment_contribution';

export interface SandboxEvent {
  id: string;
  type: SandboxEventType;
  /**
   * Per-type meaning:
   *  • salary_change: signed monthly income change (+ raise, − cut)
   *  • job_loss: optional lost-income override; 0 uses the baseline monthly income
   *  • additional_income: positive monthly extra income
   *  • new_loan: positive monthly EMI outflow
   *  • major_purchase: positive one-time outflow
   *  • move_city: signed monthly living-cost change (+ costs more, − costs less)
   *  • living_expense_change: signed monthly spending change
   *  • subscription_cancel: positive monthly saving
   *  • investment_contribution: positive monthly transfer to investments (cash out, net worth neutral)
   */
  amount: number;
  /** 0-based offset from the first projected month (0 = this coming month). */
  startMonth: number;
  /** How many months a recurring event lasts; null or 0 = through the horizon. */
  durationMonths: number | null;
  /** Optional one-time cost applied in startMonth (moving costs, fees). */
  oneTimeAmount?: number;
}

export interface SandboxBaseline {
  startingCash: number;
  startingNetWorth: number;
  monthlyIncome: number;
  /** Recurring expense schedules (including subscriptions) + installment EMIs. */
  fixedExpenses: number;
  /** Informational subset of fixedExpenses that are subscriptions. */
  subscriptions: number;
  /** Monthly equivalent of budgets that do not overlap fixed-expense categories. */
  budgetSpending: number;
  /** Planned goal contributions per month (earmarking, net-worth neutral). */
  plannedSavings: number;
  /** Recurring transfers into investment accounts (cash out, net-worth neutral). */
  investmentContributions: number;
  emergencyReserve: number;
}

export type SandboxWarningKind = 'cash_negative' | 'below_reserve' | 'negative_savings';

export interface SandboxWarning {
  kind: SandboxWarningKind;
  /** First month index (1-based) the condition applies. */
  month: number;
  /** Positive magnitude of the shortfall / excess / reserve gap at the worst point. */
  amount: number;
  /** Emergency reserve used for below_reserve warnings. */
  reserve?: number;
}

export interface SandboxMonthPoint {
  month: number; // 0 = today, 1..horizon = end of each projected month
  cash: number;
  netWorth: number;
  /** Change in cash this month. */
  cashFlow: number;
  /** Change in net worth this month (income − expenses). */
  savings: number;
  /** Active new-loan EMIs this month. */
  activeEmi: number;
}

export interface SandboxTrajectory {
  horizonMonths: number;
  points: SandboxMonthPoint[];
  /** Projected savings in the first month. */
  monthlySavings: number;
  /** Sum of monthly savings over the horizon (net-worth growth). */
  cumulativeSavings: number;
  endingCash: number;
  endingNetWorth: number;
  lowestCash: number;
  lowestCashMonth: number;
  /** Highest total monthly EMI from new_loan events. */
  peakMonthlyEmi: number;
  warnings: SandboxWarning[];
}

export interface SandboxComparison {
  baseline: SandboxTrajectory;
  simulated: SandboxTrajectory;
  deltas: {
    monthlySavings: number;
    cumulativeSavings: number;
    endingCash: number;
    endingNetWorth: number;
  };
}

/** Monthly equivalent of a budget amount for any supported budget period. */
export function budgetMonthlyEquivalent(budget: {
  amount: number;
  period: 'weekly' | 'monthly' | 'yearly' | 'custom';
  startDate: string;
  endDate?: string | null;
}): number {
  const amount = Math.max(0, Math.round(budget.amount));
  switch (budget.period) {
    case 'weekly':
      return Math.round((amount * 52) / 12);
    case 'yearly':
      return Math.round(amount / 12);
    case 'custom': {
      const start = fromISODate(budget.startDate);
      const end = fromISODate(budget.endDate);
      const days = start && end ? Math.max(1, differenceInCalendarDays(end, start) + 1) : 30;
      return Math.round((amount * 30) / days);
    }
    case 'monthly':
    default:
      return amount;
  }
}

interface MonthEffect {
  income: number;
  expense: number;
  cashTransfer: number;
  emi: number;
}

function eventEffect(
  baseline: SandboxBaseline,
  event: SandboxEvent,
  month: number,
): MonthEffect {
  const effect: MonthEffect = { income: 0, expense: 0, cashTransfer: 0, emi: 0 };
  const start = 1 + Math.max(0, Math.floor(event.startMonth));
  const duration = event.durationMonths === null || event.durationMonths === undefined ? null : Math.max(1, Math.floor(event.durationMonths));
  const active = month >= start && (duration === null || month < start + duration);
  const amount = Math.round(event.amount);

  switch (event.type) {
    case 'salary_change':
      if (active) effect.income += amount;
      break;
    case 'job_loss':
      if (active) effect.income -= amount > 0 ? amount : baseline.monthlyIncome;
      break;
    case 'additional_income':
      if (active) effect.income += Math.abs(amount);
      break;
    case 'new_loan':
      if (active) {
        effect.expense += Math.abs(amount);
        effect.emi += Math.abs(amount);
      }
      break;
    case 'major_purchase':
      if (month === start) effect.expense += Math.abs(amount);
      break;
    case 'move_city':
      if (active) effect.expense += amount;
      if (month === start && event.oneTimeAmount) effect.expense += Math.abs(Math.round(event.oneTimeAmount));
      break;
    case 'living_expense_change':
      if (active) effect.expense += amount;
      break;
    case 'subscription_cancel':
      if (active) effect.expense -= Math.abs(amount);
      break;
    case 'investment_contribution':
      if (active) effect.cashTransfer += Math.abs(amount);
      break;
    default:
      break;
  }
  return effect;
}

export function simulateSandbox(
  baseline: SandboxBaseline,
  events: SandboxEvent[],
  horizonMonths = 12,
): SandboxTrajectory {
  const horizon = Math.max(1, Math.min(120, Math.round(horizonMonths)));
  const points: SandboxMonthPoint[] = [
    {
      month: 0,
      cash: Math.round(baseline.startingCash),
      netWorth: Math.round(baseline.startingNetWorth),
      cashFlow: 0,
      savings: 0,
      activeEmi: 0,
    },
  ];

  let cash = Math.round(baseline.startingCash);
  let netWorth = Math.round(baseline.startingNetWorth);
  let cumulativeSavings = 0;
  let peakMonthlyEmi = 0;
  let lowestCash = Number.POSITIVE_INFINITY;
  let lowestCashMonth = 0;

  for (let month = 1; month <= horizon; month++) {
    let income = baseline.monthlyIncome;
    let expense = baseline.fixedExpenses + baseline.budgetSpending;
    let cashTransfer = baseline.plannedSavings + baseline.investmentContributions;
    let emi = 0;

    for (const event of events) {
      const effect = eventEffect(baseline, event, month);
      income += effect.income;
      expense += effect.expense;
      cashTransfer += effect.cashTransfer;
      emi += effect.emi;
    }

    const savings = income - expense;
    const cashFlow = savings - cashTransfer;
    cash += cashFlow;
    netWorth += savings;
    cumulativeSavings += savings;
    if (emi > peakMonthlyEmi) peakMonthlyEmi = emi;
    if (cash < lowestCash) {
      lowestCash = cash;
      lowestCashMonth = month;
    }
    points.push({ month, cash, netWorth, cashFlow, savings, activeEmi: emi });
  }

  if (!Number.isFinite(lowestCash)) {
    lowestCash = cash;
    lowestCashMonth = 0;
  }

  const monthlySavings = points[1]?.savings ?? 0;
  const warnings: SandboxWarning[] = [];

  if (lowestCash < 0) {
    const firstNegative = points.find((point) => point.month > 0 && point.cash < 0);
    warnings.push({
      kind: 'cash_negative',
      month: firstNegative?.month ?? lowestCashMonth,
      amount: -lowestCash,
      reserve: baseline.emergencyReserve,
    });
  } else if (baseline.emergencyReserve > 0 && lowestCash < baseline.emergencyReserve) {
    const firstBelow = points.find((point) => point.month > 0 && point.cash < baseline.emergencyReserve);
    warnings.push({
      kind: 'below_reserve',
      month: firstBelow?.month ?? lowestCashMonth,
      amount: baseline.emergencyReserve - lowestCash,
      reserve: baseline.emergencyReserve,
    });
  }

  const firstNegativeSavings = points.find((point) => point.month > 0 && point.savings < 0);
  if (firstNegativeSavings) {
    warnings.push({
      kind: 'negative_savings',
      month: firstNegativeSavings.month,
      amount: -firstNegativeSavings.savings,
    });
  }

  return {
    horizonMonths: horizon,
    points,
    monthlySavings,
    cumulativeSavings,
    endingCash: cash,
    endingNetWorth: netWorth,
    lowestCash,
    lowestCashMonth,
    peakMonthlyEmi,
    warnings,
  };
}

export function compareSandbox(
  baseline: SandboxBaseline,
  events: SandboxEvent[],
  horizonMonths = 12,
): SandboxComparison {
  const base = simulateSandbox(baseline, [], horizonMonths);
  const simulated = simulateSandbox(baseline, events, horizonMonths);
  return {
    baseline: base,
    simulated,
    deltas: {
      monthlySavings: simulated.monthlySavings - base.monthlySavings,
      cumulativeSavings: simulated.cumulativeSavings - base.cumulativeSavings,
      endingCash: simulated.endingCash - base.endingCash,
      endingNetWorth: simulated.endingNetWorth - base.endingNetWorth,
    },
  };
}

/** Event type metadata for the wizard (labels and amount meaning). */
export const SANDBOX_EVENT_INFO: Record<
  SandboxEventType,
  { label: string; hint: string; monthly: boolean; signed: boolean; oneTime?: boolean; durationDefault: number | null }
> = {
  salary_change: {
    label: 'Salary change',
    hint: 'A raise or pay cut that changes monthly income.',
    monthly: true,
    signed: true,
    durationDefault: null,
  },
  job_loss: {
    label: 'Job loss',
    hint: 'Removes your current monthly income for a period.',
    monthly: true,
    signed: false,
    durationDefault: 6,
  },
  additional_income: {
    label: 'Additional income',
    hint: 'Extra monthly income such as freelance or rent.',
    monthly: true,
    signed: false,
    durationDefault: null,
  },
  new_loan: {
    label: 'New loan or EMI',
    hint: 'Adds a monthly EMI outflow.',
    monthly: true,
    signed: false,
    durationDefault: 12,
  },
  major_purchase: {
    label: 'Major purchase',
    hint: 'A one-time expense in a chosen month.',
    monthly: false,
    signed: false,
    durationDefault: null,
  },
  move_city: {
    label: 'Move to another city',
    hint: 'Changes monthly living costs and can add a one-time moving cost.',
    monthly: true,
    signed: true,
    oneTime: true,
    durationDefault: null,
  },
  living_expense_change: {
    label: 'Living expense change',
    hint: 'A rise or cut in everyday spending.',
    monthly: true,
    signed: true,
    durationDefault: null,
  },
  subscription_cancel: {
    label: 'Cancel subscriptions',
    hint: 'Saves a monthly amount by cancelling subscriptions.',
    monthly: true,
    signed: false,
    durationDefault: null,
  },
  investment_contribution: {
    label: 'Investment contribution',
    hint: 'Moves cash into investments every month — net worth stays the same.',
    monthly: true,
    signed: false,
    durationDefault: null,
  },
};
