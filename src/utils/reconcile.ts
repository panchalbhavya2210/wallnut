/**
 * Statement reconciliation (pure).
 *
 * Compares what a statement says (closing balance, net movement, period) with
 * what the account's ledger says, including the staged drafts the user is about
 * to confirm. Nothing here touches the database or formats money — callers pass
 * minor units and render with `MoneyText`/`useMoney`.
 *
 * The result is deliberately honest:
 *   - `unavailable` when the file carries no statement balance (e.g. CSV) or
 *     the currencies do not match — never a fake "matched".
 *   - `matched` only when every available comparison is exact (zero diff).
 *   - `difference` otherwise, with the exact signed differences.
 */

export interface StatementFacts {
  currency?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  closingBalance?: number | null;
  closingAsOf?: string | null;
  netMovement?: number | null;
  transactionCount?: number | null;
}

export interface LedgerFacts {
  accountId: string;
  accountName?: string | null;
  currency: string;
  /** Account balance as of `closingAsOf` (current balance if null). */
  closingBalance: number;
  closingAsOf?: string | null;
  /** Signed sum of ledger movements inside the statement period (if known). */
  movementInPeriod?: number | null;
  /** Number of ledger rows affecting the account inside the period (if known). */
  ledgerCountInPeriod?: number | null;
  accountCurrency?: string | null;
}

export interface PlannedDraftFacts {
  /** Signed net movement of the pending drafts planned for confirmation (all). */
  netMovement: number;
  /** Signed net movement of those drafts that fall inside the statement period. */
  movementInPeriod: number;
  count: number;
}

export type ReconciliationStatus = 'matched' | 'difference' | 'unavailable';

export interface ReconciliationResult {
  status: ReconciliationStatus;
  /** Plain-language reason for `unavailable` (or extra context). */
  reason: string | null;
  currency: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  closingAsOf: string | null;
  statementClosing: number | null;
  statementMovement: number | null;
  ledgerClosing: number;
  ledgerMovement: number | null;
  plannedNetMovement: number;
  plannedMovement: number;
  plannedCount: number;
  /** statementClosing − (ledgerClosing + plannedNetMovement) when statementClosing exists. */
  closingDiff: number | null;
  /** statementMovement − (ledgerMovement + plannedMovement) when both exist. */
  movementDiff: number | null;
  expectedClosing: number;
  expectedMovement: number | null;
  closingMatches: boolean | null;
  movementMatches: boolean | null;
  currencyMismatch: boolean;
  /** Plain-language line summarising the outcome for UI cards. */
  headline: string;
}

export function isReconciliationAvailable(statement: StatementFacts | null | undefined): boolean {
  if (!statement) return false;
  return statement.closingBalance !== null && statement.closingBalance !== undefined;
}

export function reconcileImport(input: {
  statement: StatementFacts | null | undefined;
  ledger: LedgerFacts;
  planned?: Partial<PlannedDraftFacts>;
}): ReconciliationResult {
  const { statement, ledger } = input;
  const planned: PlannedDraftFacts = {
    netMovement: input.planned?.netMovement ?? 0,
    movementInPeriod: input.planned?.movementInPeriod ?? input.planned?.netMovement ?? 0,
    count: input.planned?.count ?? 0,
  };

  const expectedClosing = ledger.closingBalance + planned.netMovement;
  const expectedMovement =
    ledger.movementInPeriod !== null && ledger.movementInPeriod !== undefined
      ? ledger.movementInPeriod + planned.movementInPeriod
      : null;
  const statementClosing = statement?.closingBalance ?? null;
  const statementMovement = statement?.netMovement ?? null;
  const statementCurrency = statement?.currency?.toUpperCase() ?? null;
  const ledgerCurrency = (ledger.accountCurrency ?? ledger.currency).toUpperCase();
  const currencyMismatch = Boolean(statementCurrency && statementCurrency !== ledgerCurrency);

  const base = {
    currency: statementCurrency ?? ledgerCurrency,
    periodStart: statement?.periodStart ?? null,
    periodEnd: statement?.periodEnd ?? null,
    closingAsOf: statement?.closingAsOf ?? ledger.closingAsOf ?? null,
    statementClosing,
    statementMovement,
    ledgerClosing: ledger.closingBalance,
    ledgerMovement: ledger.movementInPeriod ?? null,
    plannedNetMovement: planned.netMovement,
    plannedMovement: planned.movementInPeriod,
    plannedCount: planned.count,
    expectedClosing,
    expectedMovement,
  };

  if (!statement) {
    return {
      ...base,
      status: 'unavailable',
      reason: 'This file doesn’t include a statement balance.',
      closingDiff: null,
      movementDiff: null,
      closingMatches: null,
      movementMatches: null,
      currencyMismatch: false,
      headline: 'No statement balance to reconcile.',
    };
  }

  if (currencyMismatch) {
    return {
      ...base,
      status: 'unavailable',
      reason: `The statement is in ${statementCurrency} but the account is in ${ledgerCurrency}.`,
      closingDiff: null,
      movementDiff: null,
      closingMatches: null,
      movementMatches: null,
      currencyMismatch: true,
      headline: `No reconciliation — statement is ${statementCurrency}, account is ${ledgerCurrency}.`,
    };
  }

  const closingDiff = statementClosing !== null ? statementClosing - expectedClosing : null;
  const movementDiff =
    statementMovement !== null && expectedMovement !== null ? statementMovement - expectedMovement : null;
  const closingMatches = closingDiff !== null ? closingDiff === 0 : null;
  const movementMatches = movementDiff !== null ? movementDiff === 0 : null;

  if (closingDiff === null && movementDiff === null) {
    return {
      ...base,
      status: 'unavailable',
      reason: 'The statement has no closing balance or movement to compare.',
      closingDiff: null,
      movementDiff: null,
      closingMatches: null,
      movementMatches: null,
      currencyMismatch: false,
      headline: 'No statement balance to reconcile.',
    };
  }

  const mismatched =
    (closingMatches === false) || (movementMatches === false);
  const status: ReconciliationStatus = mismatched ? 'difference' : 'matched';

  let headline: string;
  if (status === 'matched') {
    headline = 'Matches your ledger.';
  } else if (closingDiff !== null && closingDiff !== 0) {
    const direction = closingDiff > 0 ? 'above' : 'below';
    headline = `Statement closing is ${direction} your ledger after these rows.`;
  } else {
    const direction = (movementDiff ?? 0) > 0 ? 'above' : 'below';
    headline = `Statement movement is ${direction} your ledger after these rows.`;
  }

  return {
    ...base,
    status,
    reason: null,
    closingDiff,
    movementDiff,
    closingMatches,
    movementMatches,
    currencyMismatch: false,
    headline,
  };
}
