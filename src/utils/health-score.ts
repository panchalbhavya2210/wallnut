/**
 * Financial health score — transparent, deterministic component rubric.
 *
 * Every component is a 0–100 score derived from the user's own numbers with a
 * plain rule that the health screen states in words. The overall score is the
 * weighted average of the components that have enough data (missing components
 * are skipped and their weight is shared across the rest). No AI, no advice.
 *
 *   savings      weight 25   0% kept = 0 · 20%+ kept = 100
 *   reserve      weight 20   0 months = 0 · 6+ months of spending covered = 100
 *   budgets      weight 15   within limit = 100 · each percent over limit −1 point
 *   debt         weight 20   0 owed = 100 · debt ≥ half a year's income = 0
 *   commitments  weight 20   0 recurring bills = 100 · bills ≥ half monthly income = 0
 */

export type HealthBand = 'strong' | 'steady' | 'mixed' | 'needs_attention';

export type HealthComponentKey = 'savings' | 'reserve' | 'budgets' | 'debt' | 'commitments';

export type HealthComponentStatus = 'strong' | 'steady' | 'needs_attention' | 'no_data';

export interface HealthComponentInputs {
  /** Savings rate over the recent window, percent (may be negative). */
  savingsRate: number;
  /** Months of spending covered by liquid balances. */
  emergencyReserveMonths: number;
  /** Budget progress percentages (spent / limit × 100); empty when no budgets. */
  budgetPercents: number[];
  /** Money owed (positive magnitude, minor units). */
  totalDebt: number;
  /** Average monthly income (minor units; <= 0 when there is no income history). */
  monthlyIncome: number;
  /** Monthly equivalent of recurring expense schedules (minor units). */
  monthlyRecurringCommitments: number;
}

export interface HealthComponentScore {
  key: HealthComponentKey;
  /** Weight out of 100 (renormalised across scored components for the overall). */
  weight: number;
  score: number | null;
  status: HealthComponentStatus;
}

export interface HealthScoreResult {
  score: number | null;
  band: HealthBand | null;
  components: HealthComponentScore[];
}

export const HEALTH_COMPONENT_WEIGHTS: Record<HealthComponentKey, number> = {
  savings: 25,
  reserve: 20,
  budgets: 15,
  debt: 20,
  commitments: 20,
};

export function clampHealthScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** 0% kept = 0, 20%+ kept = 100, linear between. */
export function scoreSavingsRate(rate: number): number {
  if (!Number.isFinite(rate)) return 0;
  return clampHealthScore((rate / 20) * 100);
}

/** 0 months covered = 0, 6+ months = 100, linear between. */
export function scoreEmergencyReserve(months: number): number {
  if (!Number.isFinite(months)) return 0;
  return clampHealthScore((months / 6) * 100);
}

/** Within limit = 100; each percentage point over the limit costs one point. */
export function budgetScoreForPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  if (percent <= 100) return 100;
  return clampHealthScore(100 - (percent - 100));
}

export function scoreBudgetAdherence(budgetPercents: number[]): number | null {
  if (budgetPercents.length === 0) return null;
  const total = budgetPercents.reduce((sum, percent) => sum + budgetScoreForPercent(percent), 0);
  return clampHealthScore(total / budgetPercents.length);
}

/**
 * 0 owed = 100; linear down to 0 when debt reaches half a year's income.
 * Returns null when there is debt but no income history to compare against.
 */
export function scoreDebtLoad(totalDebt: number, monthlyIncome: number): number | null {
  const debt = Math.max(0, Math.round(totalDebt));
  if (debt === 0) return 100;
  if (!Number.isFinite(monthlyIncome) || monthlyIncome <= 0) return null;
  const annualIncome = monthlyIncome * 12;
  return clampHealthScore(100 * (1 - debt / annualIncome / 0.5));
}

/**
 * 0 commitments = 100; linear down to 0 at half of monthly income or more.
 * Returns null when there are commitments but no income history.
 */
export function scoreCommitmentLoad(monthlyCommitments: number, monthlyIncome: number): number | null {
  const commitments = Math.max(0, Math.round(monthlyCommitments));
  if (commitments === 0) return 100;
  if (!Number.isFinite(monthlyIncome) || monthlyIncome <= 0) return null;
  const ratio = commitments / monthlyIncome;
  return clampHealthScore(100 - ratio * 200);
}

export function healthStatusFor(score: number | null): HealthComponentStatus {
  if (score === null) return 'no_data';
  if (score >= 80) return 'strong';
  if (score >= 50) return 'steady';
  return 'needs_attention';
}

export function healthBandFor(score: number): HealthBand {
  if (score >= 80) return 'strong';
  if (score >= 60) return 'steady';
  if (score >= 40) return 'mixed';
  return 'needs_attention';
}

export function buildHealthScore(inputs: HealthComponentInputs): HealthScoreResult {
  const scores: Record<HealthComponentKey, number | null> = {
    savings: scoreSavingsRate(inputs.savingsRate),
    reserve: scoreEmergencyReserve(inputs.emergencyReserveMonths),
    budgets: scoreBudgetAdherence(inputs.budgetPercents),
    debt: scoreDebtLoad(inputs.totalDebt, inputs.monthlyIncome),
    commitments: scoreCommitmentLoad(inputs.monthlyRecurringCommitments, inputs.monthlyIncome),
  };

  const order: HealthComponentKey[] = ['savings', 'reserve', 'budgets', 'debt', 'commitments'];
  const components: HealthComponentScore[] = order.map((key) => {
    const score = scores[key];
    return {
      key,
      weight: HEALTH_COMPONENT_WEIGHTS[key],
      score: score === null ? null : clampHealthScore(score),
      status: healthStatusFor(score === null ? null : clampHealthScore(score)),
    };
  });

  const scored = components.filter(
    (component): component is HealthComponentScore & { score: number } => component.score !== null,
  );
  const totalWeight = scored.reduce((sum, component) => sum + component.weight, 0);
  if (totalWeight <= 0) return { score: null, band: null, components };

  const weighted = scored.reduce((sum, component) => sum + component.score * component.weight, 0) / totalWeight;
  const score = clampHealthScore(weighted);
  return { score, band: healthBandFor(score), components };
}
