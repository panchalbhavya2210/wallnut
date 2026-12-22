import { describe, expect, it } from 'vitest';

import {
  effectiveHourlyRate,
  formatWorkDuration,
  monthlyWorkHoursFor,
  resolveTimeCurrency,
  splitWorkDuration,
  workTimeForAmount,
  workingMinutesForAmount,
  type TimeCurrencySettings,
} from '@/utils/time-currency';

const R = (rupees: number) => rupees * 100;

function settings(overrides: Partial<TimeCurrencySettings> = {}): TimeCurrencySettings {
  return {
    enabled: true,
    autoIncome: false,
    monthlyIncome: R(28000),
    workingDaysPerMonth: 22,
    workingHoursPerDay: 8,
    commutingHoursPerDay: 0,
    workRelatedExpenses: 0,
    ...overrides,
  };
}

describe('time-based currency maths', () => {
  it('reproduces the documented example: ₹3,999 at ₹28,000 over 176 hours = 25h 8m', () => {
    const config = settings();
    expect(monthlyWorkHoursFor(config)).toBe(176);
    const rate = effectiveHourlyRate(config);
    expect(rate).toBeCloseTo(R(28000) / 176, 6);
    expect((rate / 100).toFixed(2)).toBe('159.09');
    const work = workTimeForAmount(R(3999), rate);
    expect(work).not.toBeNull();
    expect(work!.duration).toEqual({ totalMinutes: 1508, hours: 25, minutes: 8 });
    expect(work!.compact).toBe('25h 8m');
    expect(work!.long).toBe('25 hours 8 minutes');
  });

  it('folds commuting time into monthly hours and the denominator', () => {
    const config = settings({
      monthlyIncome: R(40000),
      workRelatedExpenses: R(4000),
      workingDaysPerMonth: 20,
      workingHoursPerDay: 8,
      commutingHoursPerDay: 2,
    });
    expect(monthlyWorkHoursFor(config)).toBe(200);
    expect(effectiveHourlyRate(config)).toBeCloseTo(R(36000) / 200, 6);
    expect(workTimeForAmount(R(900), effectiveHourlyRate(config))!.compact).toBe('5h');
  });

  it('deducts monthly work-related expenses from income', () => {
    const withExpenses = settings({ workRelatedExpenses: R(3000) });
    const without = settings();
    expect(effectiveHourlyRate(withExpenses)).toBeCloseTo(R(25000) / 176, 6);
    expect(effectiveHourlyRate(withExpenses)).toBeLessThan(effectiveHourlyRate(without));
  });

  it('returns zero/minutes null when the rate cannot be calculated', () => {
    expect(effectiveHourlyRate(settings({ workingDaysPerMonth: 0 }))).toBe(0);
    expect(effectiveHourlyRate(settings({ workingHoursPerDay: 0 }))).toBe(0);
    expect(effectiveHourlyRate(settings({ monthlyIncome: 0 }))).toBe(0);
    expect(effectiveHourlyRate(settings({ monthlyIncome: R(1000), workRelatedExpenses: R(2000) }))).toBe(0);
    expect(effectiveHourlyRate(settings({ monthlyIncome: Number.NaN }))).toBe(0);
    expect(workingMinutesForAmount(R(100), 0)).toBeNull();
    expect(workingMinutesForAmount(R(100), -5)).toBeNull();
    expect(workTimeForAmount(R(100), 0)).toBeNull();
    expect(workingMinutesForAmount(Number.NaN, 100)).toBeNull();
  });

  it('uses the absolute amount so refunds and negative rows convert cleanly', () => {
    const rate = effectiveHourlyRate(settings());
    expect(workingMinutesForAmount(-R(3999), rate)).toBeCloseTo(workingMinutesForAmount(R(3999), rate)!, 8);
  });
});

describe('formatWorkDuration', () => {
  it('formats minutes and hours compactly', () => {
    expect(formatWorkDuration(1508)).toBe('25h 8m');
    expect(formatWorkDuration(120)).toBe('2h');
    expect(formatWorkDuration(60)).toBe('1h');
    expect(formatWorkDuration(61)).toBe('1h 1m');
    expect(formatWorkDuration(45)).toBe('45m');
    expect(formatWorkDuration(1)).toBe('1m');
    expect(formatWorkDuration(0)).toBe('0m');
    expect(formatWorkDuration(0.4)).toBe('1m');
    expect(formatWorkDuration(-3)).toBe('0m');
  });

  it('formats long wording with singular and plural units', () => {
    expect(formatWorkDuration(1508, 'long')).toBe('25 hours 8 minutes');
    expect(formatWorkDuration(60, 'long')).toBe('1 hour');
    expect(formatWorkDuration(61, 'long')).toBe('1 hour 1 minute');
    expect(formatWorkDuration(120, 'long')).toBe('2 hours');
    expect(formatWorkDuration(45, 'long')).toBe('45 minutes');
    expect(formatWorkDuration(1, 'long')).toBe('1 minute');
    expect(formatWorkDuration(0, 'long')).toBe('0 minutes');
  });

  it('splits durations into hours and minutes', () => {
    expect(splitWorkDuration(1508.2)).toEqual({ totalMinutes: 1508, hours: 25, minutes: 8 });
    expect(splitWorkDuration(0)).toEqual({ totalMinutes: 0, hours: 0, minutes: 0 });
    expect(splitWorkDuration(Number.NaN)).toEqual({ totalMinutes: 0, hours: 0, minutes: 0 });
  });
});

describe('resolveTimeCurrency', () => {
  it('resolves manual income and respects the enabled switch', () => {
    const enabled = resolveTimeCurrency(settings(), R(28000), 'manual');
    expect(enabled).toMatchObject({
      enabled: true,
      autoIncome: false,
      resolvedIncome: R(28000),
      incomeSource: 'manual',
      monthlyWorkHours: 176,
      canCalculate: true,
    });
    expect(enabled.effectiveHourlyRate).toBeCloseTo(R(28000) / 176, 6);
    const disabled = resolveTimeCurrency(settings({ enabled: false }), R(28000), 'manual');
    expect(disabled.canCalculate).toBe(false);
    expect(disabled.effectiveHourlyRate).toBeGreaterThan(0);
  });

  it('resolves auto income sources and clamps invalid negative income', () => {
    const salary = resolveTimeCurrency(settings({ autoIncome: true, monthlyIncome: 0 }), R(60000), 'salary');
    expect(salary.resolvedIncome).toBe(R(60000));
    expect(salary.incomeSource).toBe('salary');
    expect(salary.canCalculate).toBe(true);
    const noIncome = resolveTimeCurrency(settings({ autoIncome: true }), 0, 'none');
    expect(noIncome.canCalculate).toBe(false);
    expect(noIncome.effectiveHourlyRate).toBe(0);
    const negative = resolveTimeCurrency(settings(), -R(500), 'manual');
    expect(negative.resolvedIncome).toBe(0);
    expect(negative.canCalculate).toBe(false);
  });
});
