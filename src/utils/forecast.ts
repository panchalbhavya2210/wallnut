import { addDays, fromISODate, toISODate } from '@/utils/date';

/**
 * Forecast v2 pure timeline + warnings.
 *
 * Builds a day-by-day projected spendable balance from today to the cycle end:
 *   • starting balance is the actual balance right now
 *   • scheduled events (recurring bills/income, installments, debts due, card
 *     due dates) land on their date; overdue events are treated as today
 *   • variable spending is spread evenly over the days after today and clearly
 *     marked as an estimate
 * Warnings are deterministic and calm — a projected shortfall or a dip below
 * the emergency reserve, never "you will run out".
 */

export type ForecastLineKind = 'scheduled' | 'estimated';

export interface ForecastEvent {
  date: string;
  /** Signed minor units: income positive, outflows negative. */
  amount: number;
  label?: string;
}

export interface ForecastTimelinePoint {
  date: string;
  /** Net scheduled movement that day (signed minor units). */
  scheduled: number;
  /** Estimated variable spending share that day (negative or zero). */
  estimated: number;
  /** Projected end-of-day spendable balance. */
  balance: number;
}

export interface ForecastWarning {
  kind: 'shortfall' | 'below_reserve';
  /** First date the projected balance is below the threshold (0 or the reserve). */
  date: string;
  /** Date of the lowest projected balance. */
  lowestDate: string;
  lowest: number;
  /** Positive gap below the threshold at the lowest point. */
  amount: number;
  reserve: number;
}

export interface ForecastTimelineInput {
  asOf: string;
  monthEnd: string;
  startingBalance: number;
  events: ForecastEvent[];
  /** Positive magnitude of variable spending to spread over days after `asOf`. */
  estimatedTotal?: number;
  emergencyReserve?: number;
}

export interface ForecastTimelineResult {
  timeline: ForecastTimelinePoint[];
  lowest: ForecastTimelinePoint | null;
  warnings: ForecastWarning[];
}

export function buildForecastTimeline(input: ForecastTimelineInput): ForecastTimelineResult {
  const start = fromISODate(input.asOf);
  const end = fromISODate(input.monthEnd);
  if (!start || !end || toISODate(end) < input.asOf) {
    return { timeline: [], lowest: null, warnings: [] };
  }

  const dates: string[] = [];
  let cursor = start;
  let guard = 0;
  const endTime = end.getTime();
  while (cursor.getTime() <= endTime && guard++ < 400) {
    dates.push(toISODate(cursor));
    cursor = addDays(cursor, 1);
  }
  if (dates.length === 0) return { timeline: [], lowest: null, warnings: [] };

  const indexByDate = new Map(dates.map((date, index) => [date, index]));
  const scheduledByDay = new Array<number>(dates.length).fill(0);
  for (const event of input.events) {
    if (!Number.isFinite(event.amount)) continue;
    const date = event.date < dates[0]! ? dates[0]! : event.date;
    const index = indexByDate.get(date);
    if (index === undefined) continue; // beyond the horizon
    scheduledByDay[index] = (scheduledByDay[index] ?? 0) + Math.round(event.amount);
  }

  const estimatedByDay = new Array<number>(dates.length).fill(0);
  const estimatedTotal = Math.max(0, Math.round(input.estimatedTotal ?? 0));
  if (estimatedTotal > 0) {
    const remainingDays = dates.length - 1; // days after today
    if (remainingDays <= 0) {
      estimatedByDay[0] = -estimatedTotal;
    } else {
      const perDay = Math.floor(estimatedTotal / remainingDays);
      let assigned = 0;
      for (let index = 1; index < dates.length; index++) {
        const share = index === dates.length - 1 ? estimatedTotal - assigned : perDay;
        estimatedByDay[index] = -share;
        assigned += share;
      }
    }
  }

  let balance = Math.round(input.startingBalance);
  const timeline: ForecastTimelinePoint[] = dates.map((date, index) => {
    const scheduled = scheduledByDay[index] ?? 0;
    const estimated = estimatedByDay[index] ?? 0;
    balance += scheduled + estimated;
    return { date, scheduled, estimated, balance };
  });

  let lowest = timeline[0]!;
  for (const point of timeline) {
    if (point.balance < lowest.balance) lowest = point;
  }

  const reserve = Math.max(0, Math.round(input.emergencyReserve ?? 0));
  const warnings: ForecastWarning[] = [];
  if (lowest.balance < 0) {
    const first = timeline.find((point) => point.balance < 0) ?? lowest;
    warnings.push({
      kind: 'shortfall',
      date: first.date,
      lowestDate: lowest.date,
      lowest: lowest.balance,
      amount: -lowest.balance,
      reserve,
    });
  } else if (reserve > 0 && lowest.balance < reserve) {
    const first = timeline.find((point) => point.balance < reserve) ?? lowest;
    warnings.push({
      kind: 'below_reserve',
      date: first.date,
      lowestDate: lowest.date,
      lowest: lowest.balance,
      amount: reserve - lowest.balance,
      reserve,
    });
  }

  return { timeline, lowest, warnings };
}
