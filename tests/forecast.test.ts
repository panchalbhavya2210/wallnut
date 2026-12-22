import { describe, expect, it } from 'vitest';

import { buildForecastTimeline } from '@/utils/forecast';

describe('buildForecastTimeline', () => {
  it('builds one point per day from today to month end and carries scheduled events', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-23',
      startingBalance: 100_00,
      events: [
        { date: '2026-12-21', amount: -30_00 },
        { date: '2026-12-22', amount: 50_00 },
      ],
    });
    expect(result.timeline.map((point) => point.date)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ]);
    expect(result.timeline.map((point) => point.balance)).toEqual([100_00, 70_00, 120_00, 120_00]);
    expect(result.timeline[1]!.scheduled).toBe(-30_00);
    expect(result.timeline[2]!.scheduled).toBe(50_00);
    expect(result.lowest).toMatchObject({ date: '2026-12-21', balance: 70_00 });
    expect(result.warnings).toEqual([]);
  });

  it('treats overdue events as today and ignores events beyond the horizon', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-22',
      startingBalance: 50_00,
      events: [
        { date: '2026-12-15', amount: -20_00 }, // overdue → today
        { date: '2026-12-25', amount: -999_00 }, // beyond month end → ignored
      ],
    });
    expect(result.timeline[0]).toMatchObject({ date: '2026-12-20', scheduled: -20_00, balance: 30_00 });
    expect(result.timeline[result.timeline.length - 1]!.balance).toBe(30_00);
  });

  it('spreads estimated spending over the days after today with the remainder on the last day', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-23', // 3 days after today
      startingBalance: 100_00,
      events: [],
      estimatedTotal: 100_00,
    });
    const shares = result.timeline.map((point) => point.estimated);
    expect(shares).toEqual([0, -33_33, -33_33, -33_34]);
    expect(result.timeline.map((point) => point.balance)).toEqual([100_00, 66_67, 33_34, 0]);
  });

  it('keeps the final projected balance equal to starting + scheduled + estimated', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-31',
      startingBalance: 500_00,
      events: [
        { date: '2026-12-21', amount: -120_00 },
        { date: '2026-12-25', amount: 300_00 },
        { date: '2026-12-28', amount: -80_00 },
      ],
      estimatedTotal: 45_00,
    });
    const scheduledTotal = result.timeline.reduce((sum, point) => sum + point.scheduled, 0);
    const estimatedTotal = result.timeline.reduce((sum, point) => sum + point.estimated, 0);
    expect(scheduledTotal).toBe(100_00);
    expect(estimatedTotal).toBe(-45_00);
    expect(result.timeline[result.timeline.length - 1]!.balance).toBe(500_00 + 100_00 - 45_00);
  });

  it('warns about a projected shortfall without negative-zero noise', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-30',
      startingBalance: 100_00,
      events: [{ date: '2026-12-25', amount: -250_00 }],
    });
    expect(result.lowest).toMatchObject({ date: '2026-12-25', balance: -150_00 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      kind: 'shortfall',
      date: '2026-12-25',
      lowestDate: '2026-12-25',
      lowest: -150_00,
      amount: 150_00,
    });
  });

  it('reports the first day below zero and the deepest point when estimates keep draining', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-28',
      monthEnd: '2026-12-30',
      startingBalance: 100_00,
      events: [],
      estimatedTotal: 300_00,
    });
    // 150_00 estimated on the 29th and 30th: -50_00 then -200_00.
    expect(result.timeline.map((point) => point.balance)).toEqual([100_00, -50_00, -200_00]);
    expect(result.warnings[0]).toMatchObject({
      kind: 'shortfall',
      date: '2026-12-29',
      lowestDate: '2026-12-30',
      lowest: -200_00,
      amount: 200_00,
    });
  });

  it('warns when the balance stays positive but dips below the emergency reserve', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-23',
      startingBalance: 1000_00,
      events: [{ date: '2026-12-21', amount: -300_00 }],
      emergencyReserve: 800_00,
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      kind: 'below_reserve',
      date: '2026-12-21',
      lowestDate: '2026-12-21',
      lowest: 700_00,
      amount: 100_00,
      reserve: 800_00,
    });
  });

  it('emits only the shortfall warning when the balance also dips below the reserve', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-22',
      startingBalance: 100_00,
      events: [{ date: '2026-12-21', amount: -200_00 }],
      emergencyReserve: 500_00,
    });
    expect(result.warnings.map((warning) => warning.kind)).toEqual(['shortfall']);
  });

  it('stays quiet when the balance never reaches the reserve', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-22',
      startingBalance: 1000_00,
      events: [{ date: '2026-12-21', amount: -100_00 }],
      emergencyReserve: 500_00,
    });
    expect(result.warnings).toEqual([]);
    expect(result.lowest).toMatchObject({ balance: 900_00 });
  });

  it('handles a single-day horizon (month end is today)', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-31',
      monthEnd: '2026-12-31',
      startingBalance: 200_00,
      events: [{ date: '2026-12-31', amount: -50_00 }],
      estimatedTotal: 30_00,
    });
    expect(result.timeline).toHaveLength(1);
    expect(result.timeline[0]).toMatchObject({
      date: '2026-12-31',
      scheduled: -50_00,
      estimated: -30_00,
      balance: 120_00,
    });
  });

  it('returns an empty result for an invalid horizon', () => {
    const result = buildForecastTimeline({
      asOf: '2026-12-20',
      monthEnd: '2026-12-19',
      startingBalance: 100_00,
      events: [],
    });
    expect(result).toEqual({ timeline: [], lowest: null, warnings: [] });
  });
});
