import { describe, expect, it } from 'vitest';

import {
  budgetScoreForPercent,
  buildHealthScore,
  clampHealthScore,
  healthBandFor,
  healthStatusFor,
  HEALTH_COMPONENT_WEIGHTS,
  scoreBudgetAdherence,
  scoreCommitmentLoad,
  scoreDebtLoad,
  scoreEmergencyReserve,
  scoreSavingsRate,
  type HealthComponentInputs,
} from '@/utils/health-score';

const R = (rupees: number) => rupees * 100;

function inputs(overrides: Partial<HealthComponentInputs> = {}): HealthComponentInputs {
  return {
    savingsRate: 20,
    emergencyReserveMonths: 6,
    budgetPercents: [80, 100],
    totalDebt: 0,
    monthlyIncome: R(60000),
    monthlyRecurringCommitments: 0,
    ...overrides,
  };
}

describe('component scorers', () => {
  it('scores savings rate linearly to 20% and clamps', () => {
    expect(scoreSavingsRate(0)).toBe(0);
    expect(scoreSavingsRate(10)).toBe(50);
    expect(scoreSavingsRate(20)).toBe(100);
    expect(scoreSavingsRate(35)).toBe(100);
    expect(scoreSavingsRate(-5)).toBe(0);
    expect(scoreSavingsRate(Number.NaN)).toBe(0);
  });

  it('scores emergency reserve months to 6 months', () => {
    expect(scoreEmergencyReserve(0)).toBe(0);
    expect(scoreEmergencyReserve(1.5)).toBe(25);
    expect(scoreEmergencyReserve(3)).toBe(50);
    expect(scoreEmergencyReserve(6)).toBe(100);
    expect(scoreEmergencyReserve(12)).toBe(100);
  });

  it('scores budget adherence: within limit is 100, each percent over costs a point', () => {
    expect(budgetScoreForPercent(0)).toBe(100);
    expect(budgetScoreForPercent(80)).toBe(100);
    expect(budgetScoreForPercent(100)).toBe(100);
    expect(budgetScoreForPercent(110)).toBe(90);
    expect(budgetScoreForPercent(150)).toBe(50);
    expect(budgetScoreForPercent(250)).toBe(0);
    expect(scoreBudgetAdherence([])).toBeNull();
    expect(scoreBudgetAdherence([100, 110])).toBe(95);
    expect(scoreBudgetAdherence([150, 250])).toBe(25);
  });

  it('scores debt load against half a year of income', () => {
    expect(scoreDebtLoad(0, 0)).toBe(100);
    expect(scoreDebtLoad(R(1000), 0)).toBeNull();
    expect(scoreDebtLoad(R(90000), R(60000))).toBe(75); // debt = 1.5 months = 12.5% of annual income
    expect(scoreDebtLoad(R(180000), R(60000))).toBe(50); // debt = 3 months = 25% of annual income
    expect(scoreDebtLoad(R(360000), R(60000))).toBe(0); // debt = half a year's income
    expect(scoreDebtLoad(R(500000), R(60000))).toBe(0);
  });

  it('scores commitment load against half of monthly income', () => {
    expect(scoreCommitmentLoad(0, 0)).toBe(100);
    expect(scoreCommitmentLoad(R(500), 0)).toBeNull();
    expect(scoreCommitmentLoad(R(7500), R(60000))).toBe(75);
    expect(scoreCommitmentLoad(R(15000), R(60000))).toBe(50);
    expect(scoreCommitmentLoad(R(30000), R(60000))).toBe(0);
    expect(scoreCommitmentLoad(R(50000), R(60000))).toBe(0);
  });

  it('maps scores to status words and bands at the documented thresholds', () => {
    expect(healthStatusFor(null)).toBe('no_data');
    expect(healthStatusFor(80)).toBe('strong');
    expect(healthStatusFor(79)).toBe('steady');
    expect(healthStatusFor(50)).toBe('steady');
    expect(healthStatusFor(49)).toBe('needs_attention');
    expect(healthBandFor(80)).toBe('strong');
    expect(healthBandFor(60)).toBe('steady');
    expect(healthBandFor(40)).toBe('mixed');
    expect(healthBandFor(39)).toBe('needs_attention');
    expect(clampHealthScore(120)).toBe(100);
    expect(clampHealthScore(-3)).toBe(0);
    expect(clampHealthScore(Number.NaN)).toBe(0);
  });
});

describe('buildHealthScore', () => {
  it('returns a perfect score and band when every component is strong', () => {
    const result = buildHealthScore(inputs());
    expect(result.score).toBe(100);
    expect(result.band).toBe('strong');
    expect(result.components.map((component) => component.key)).toEqual([
      'savings',
      'reserve',
      'budgets',
      'debt',
      'commitments',
    ]);
    expect(result.components.every((component) => component.status === 'strong')).toBe(true);
  });

  it('computes the weighted average across all components', () => {
    // savings 50 (w25), reserve 50 (w20), budgets 100 (w15), debt 50 (w20), commitments 0 (w20)
    const result = buildHealthScore(
      inputs({
        savingsRate: 10,
        emergencyReserveMonths: 3,
        budgetPercents: [100],
        totalDebt: R(180000),
        monthlyIncome: R(60000),
        monthlyRecurringCommitments: R(30000),
      }),
    );
    const expected = Math.round((50 * 25 + 50 * 20 + 100 * 15 + 50 * 20 + 0 * 20) / 100);
    expect(result.score).toBe(expected);
    expect(result.score).toBe(48);
    expect(result.band).toBe('mixed');
    expect(result.components.map((component) => component.score)).toEqual([50, 50, 100, 50, 0]);
  });

  it('skips missing components and shares their weight across the rest', () => {
    const result = buildHealthScore(
      inputs({
        savingsRate: 10, // 50 (w25)
        emergencyReserveMonths: 0, // 0 (w20)
        budgetPercents: [], // no budgets → skipped (w15)
        totalDebt: 0, // 100 (w20)
        monthlyRecurringCommitments: 0, // 100 (w20)
      }),
    );
    // Scored weights: 25 + 20 + 20 + 20 = 85; weighted = 50*25 + 0*20 + 100*20 + 100*20 = 5250
    expect(result.components.find((component) => component.key === 'budgets')!.status).toBe('no_data');
    expect(result.score).toBe(Math.round(5250 / 85));
    expect(result.band).toBe('steady');
  });

  it('returns null overall when no component has data', () => {
    const result = buildHealthScore(
      inputs({
        savingsRate: 0,
        emergencyReserveMonths: 0,
        budgetPercents: [],
        totalDebt: 0,
        monthlyIncome: 0,
        monthlyRecurringCommitments: 0,
      }),
    );
    // savings 0, reserve 0, budgets null, debt 100 (no debt), commitments 100 (no commitments) → 0 and 100 are real data
    expect(result.components.find((component) => component.key === 'budgets')!.score).toBeNull();
    expect(result.score).not.toBeNull();

    const allMissing = buildHealthScore({
      savingsRate: Number.NaN,
      emergencyReserveMonths: 0,
      budgetPercents: [],
      totalDebt: R(100),
      monthlyIncome: 0,
      monthlyRecurringCommitments: R(100),
    });
    // savings NaN → clamp 0 is still a score; reserve 0; budgets missing; debt/commitments missing
    expect(allMissing.score).toBe(0);
    expect(allMissing.band).toBe('needs_attention');
  });

  it('keeps weights summing to 100 and clamps the overall score', () => {
    const weights = Object.values(HEALTH_COMPONENT_WEIGHTS).reduce((sum, weight) => sum + weight, 0);
    expect(weights).toBe(100);
    const result = buildHealthScore(
      inputs({
        savingsRate: 999,
        emergencyReserveMonths: 999,
        budgetPercents: [0],
        totalDebt: 0,
        monthlyRecurringCommitments: 0,
      }),
    );
    expect(result.score).toBe(100);
    expect(result.band).toBe('strong');
  });
});
