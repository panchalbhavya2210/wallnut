import { desc, eq, inArray } from 'drizzle-orm';

import { getDb, getSqlite } from '@/db/client';
import {
  importBatches,
  importDrafts,
  type ImportBatch,
  type ImportDraft,
  type Transaction,
} from '@/db/schema';
import { listCategories } from '@/services/categories.service';
import { upsertMerchantAlias } from '@/services/merchant.service';
import { createRule } from '@/services/rules.service';
import { insertImportedTransactions, type ImportedTransactionSplit } from '@/services/transactions.service';
import { notifyDbChanged } from '@/stores/db.store';
import { createId } from '@/utils/id';
import { transactionFingerprint } from '@/utils/hash';
import { captureSourceFor, stagedDraftToDraftTransaction, toTransactionRows, type DraftTransaction, type ImportPreview, type ImportSourceId } from './pipeline';
import { reconcileImport, type ReconciliationResult } from '@/utils/reconcile';
import type { StatementMeta } from '@/utils/ofx';

/**
 * Statement import staging — the review layer between a file and the ledger.
 *
 * A file never writes to `transactions`. It becomes an `import_batches` row
 * plus `import_drafts` rows; the user reviews the drafts and confirms what
 * belongs in the ledger. Drafts hold the raw statement text (the most
 * sensitive data in the app) and are deleted the moment every row is resolved
 * or the batch is abandoned — nothing survives silently.
 *
 * Duplicate detection warns, never assumes: a fingerprint match stays staged
 * as "possible duplicate" and is skipped by default, but the user can keep it.
 */

/* ------------------------------- Staging ---------------------------------- */

export interface StageImportOptions {
  source: ImportSourceId;
  fileName?: string | null;
  accountId: string;
  defaultCategoryId?: string | null;
  /** Statement facts (OFX/QFX balances, period, currency) kept for reconciliation. */
  statement?: StatementMeta | null;
}

export interface StageImportResult {
  batchId: string;
  staged: number;
  duplicates: number;
}

/** The `import_batches.source` enum is the statement formats we stage. */
function batchSourceFor(source: ImportSourceId): ImportBatch['source'] {
  switch (source) {
    case 'json':
      return 'json';
    case 'ofx':
      return 'ofx';
    case 'pdf':
      return 'pdf';
    case 'sms':
      return 'sms';
    case 'xlsx':
      return 'xlsx';
    default:
      return 'csv';
  }
}

/** The batch enum keeps only the row types a statement can contain. */
function draftTypeFor(type: DraftTransaction['type']): ImportDraftType {
  return type === 'income' || type === 'refund' || type === 'adjustment' || type === 'transfer' ? type : 'expense';
}

/**
 * Persists a preview as a staged batch. Invalid rows are counted but never
 * staged; duplicates are staged with their fingerprint match noted.
 */
export async function stageImportPreview(preview: ImportPreview, options: StageImportOptions): Promise<StageImportResult> {
  const db = getDb();
  const categories = await listCategories();
  const categoryByName = new Map(categories.map((category) => [category.name.toLowerCase(), category.id]));

  const now = Date.now();
  const batchId = createId('imp');
  const stageable = preview.items.filter((item) => item.status !== 'invalid' && item.draft.date && item.draft.amount !== null);

  const draftRows: ImportDraft[] = stageable.map((item, index) => {
    const draft = item.draft;
    const ruleCategory = draft.categoryId ?? null;
    const statementCategory = draft.categoryName ? (categoryByName.get(draft.categoryName.toLowerCase()) ?? null) : null;
    const suggestedCategoryId = draft.suggestedCategoryId ?? null;
    return {
      id: createId('drf'),
      batchId,
      sourceRow: draft.sourceRow,
      date: draft.date,
      amount: draft.amount,
      type: draftTypeFor(draft.type),
      merchant: draft.merchant,
      description: draft.description,
      rawDescription: draft.description ?? draft.merchant,
      accountId: draft.accountId ?? null,
      transferAccountId: null,
      splits: null,
      categoryId: ruleCategory ?? statementCategory,
      categorySource: ruleCategory ? 'rule' : statementCategory ? 'statement' : suggestedCategoryId ? 'suggestion' : null,
      suggestedCategoryId,
      suggestedRuleName: draft.suggestedRuleName ?? null,
      reference: draft.reference,
      notes: draft.notes,
      fingerprint: item.fingerprint,
      duplicateOf: item.duplicateOf ?? null,
      errors: JSON.stringify(item.errors),
      status: 'pending',
      transactionId: null,
      createdAt: now + index,
      updatedAt: now + index,
    };
  });

  await db.insert(importBatches).values({
    id: batchId,
    source: batchSourceFor(options.source),
    fileName: options.fileName?.trim() || null,
    accountId: options.accountId,
    defaultCategoryId: options.defaultCategoryId ?? null,
    status: 'staged',
    totalRows: draftRows.length,
    confirmedRows: 0,
    skippedRows: 0,
    duplicateRows: preview.counts.duplicate,
    invalidRows: preview.counts.invalid,
    statementMeta: options.statement ? JSON.stringify(options.statement) : null,
    createdAt: now,
    updatedAt: now,
    committedAt: null,
  });

  if (draftRows.length > 0) {
    await db.insert(importDrafts).values(draftRows);
  }

  notifyDbChanged(['imports']);
  return { batchId, staged: draftRows.length, duplicates: preview.counts.duplicate };
}

/* -------------------------------- Reads ----------------------------------- */

export interface ImportBatchSummary extends ImportBatch {
  /** Drafts still waiting for a decision. */
  pending: number;
}

export async function listStagedImportBatches(): Promise<ImportBatchSummary[]> {
  const db = getDb();
  const batches = await db.select().from(importBatches).where(eq(importBatches.status, 'staged')).orderBy(desc(importBatches.createdAt));
  if (batches.length === 0) return [];

  const sqlite = getSqlite();
  const counts = await sqlite.getAllAsync<{ batch_id: string; pending: number }>(
    "SELECT batch_id, COUNT(*) AS pending FROM import_drafts WHERE status = 'pending' GROUP BY batch_id",
  );
  const pendingByBatch = new Map(counts.map((row) => [row.batch_id, row.pending]));
  return batches
    .map((batch) => ({ ...batch, pending: pendingByBatch.get(batch.id) ?? 0 }))
    .filter((batch) => batch.pending > 0);
}

export interface ImportBatchBundle {
  batch: ImportBatch;
  drafts: ImportDraft[];
}

export async function getImportBatchBundle(batchId: string): Promise<ImportBatchBundle | null> {
  const db = getDb();
  const batches = await db.select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
  const batch = batches[0];
  if (!batch) return null;
  const drafts = await db.select().from(importDrafts).where(eq(importDrafts.batchId, batchId)).orderBy(importDrafts.sourceRow);
  return { batch, drafts };
}

/** Cheap count for badges and the Inbox — never renders the drafts. */
export async function countPendingImportDrafts(): Promise<{ batches: number; drafts: number }> {
  const sqlite = getSqlite();
  const result = await sqlite.getFirstAsync<{ batches: number; drafts: number }>(
    `SELECT
       (SELECT COUNT(*) FROM import_batches WHERE status = 'staged') AS batches,
       (SELECT COUNT(*) FROM import_drafts WHERE status = 'pending') AS drafts`,
  );
  return { batches: Number(result?.batches ?? 0), drafts: Number(result?.drafts ?? 0) };
}

/* -------------------------------- Writes ---------------------------------- */

export interface ImportDraftSplit {
  categoryId: string;
  /** Unsigned portion of the row amount in minor units. */
  amount: number;
  note?: string | null;
}

export interface ImportDraftPatch {
  date?: string;
  categoryId?: string | null;
  merchant?: string | null;
  notes?: string | null;
  accountId?: string | null;
  type?: 'expense' | 'income' | 'refund' | 'adjustment' | 'transfer';
  /** Destination account when the row is marked as a transfer. */
  transferAccountId?: string | null;
  /** Split allocations; `null` clears them. Must add up to the row amount. */
  splits?: ImportDraftSplit[] | null;
}

/** Parses the persisted split JSON, tolerating old/absent drafts. */
export function parseDraftSplits(raw: string | null | undefined): ImportDraftSplit[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is ImportDraftSplit =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as ImportDraftSplit).categoryId === 'string' &&
          typeof (entry as ImportDraftSplit).amount === 'number',
      )
      .map((entry) => ({
        categoryId: entry.categoryId,
        amount: Math.round(entry.amount),
        note: typeof entry.note === 'string' ? entry.note : null,
      }));
  } catch {
    return [];
  }
}

function validateDraftSplits(splits: ImportDraftSplit[], totalAbs: number): void {
  if (splits.length === 0) return;
  for (const split of splits) {
    if (!split.categoryId) throw new Error('Every split needs a category.');
    if (!Number.isFinite(split.amount) || split.amount <= 0) {
      throw new Error('Every split needs an amount above zero.');
    }
  }
  const sum = splits.reduce((total, split) => total + Math.round(split.amount), 0);
  if (sum !== Math.round(totalAbs)) throw new Error('Splits must add up to the row amount.');
}

/** Local edits to a staged draft. Nothing here touches the ledger. */
export async function updateImportDraft(draftId: string, patch: ImportDraftPatch): Promise<void> {
  const db = getDb();
  const rows = await db.select().from(importDrafts).where(eq(importDrafts.id, draftId)).limit(1);
  const current = rows[0];
  if (!current) throw new Error('Draft not found.');
  if (current.status !== 'pending') return;

  const batchRows = await db.select().from(importBatches).where(eq(importBatches.id, current.batchId)).limit(1);
  const batch = batchRows[0];

  const nextType = patch.type ?? current.type;
  const nextAccountId = patch.accountId === undefined ? current.accountId : patch.accountId;
  const sourceAccountId = nextAccountId ?? batch?.accountId ?? null;
  const nextTransferAccountId =
    nextType === 'transfer'
      ? patch.transferAccountId === undefined
        ? current.transferAccountId
        : patch.transferAccountId
      : null;
  if (nextType === 'transfer') {
    if (!nextTransferAccountId) throw new Error('Choose the other account for this transfer.');
    if (nextTransferAccountId === sourceAccountId) throw new Error('Choose two different accounts for a transfer.');
  }

  let nextSplitsRaw = current.splits;
  if (patch.splits !== undefined) {
    if (patch.splits === null || patch.splits.length === 0) {
      nextSplitsRaw = null;
    } else {
      if (nextType === 'transfer') throw new Error('Transfers cannot be split.');
      if (current.amount === null) throw new Error('This row needs an amount before it can be split.');
      validateDraftSplits(patch.splits, Math.abs(current.amount));
      nextSplitsRaw = JSON.stringify(
        patch.splits.map((split) => ({
          categoryId: split.categoryId,
          amount: Math.round(split.amount),
          note: split.note ?? null,
        })),
      );
    }
  }
  if (nextType === 'transfer' && nextSplitsRaw) nextSplitsRaw = null;

  const nextCategoryId =
    nextType === 'transfer'
      ? null
      : patch.categoryId === undefined
        ? current.categoryId
        : patch.categoryId;

  await db
    .update(importDrafts)
    .set({
      date: patch.date ?? current.date,
      categoryId: nextCategoryId,
      categorySource:
        nextType === 'transfer'
          ? null
          : patch.categoryId === undefined
            ? current.categorySource
            : patch.categoryId
              ? 'manual'
              : null,
      merchant: patch.merchant === undefined ? current.merchant : patch.merchant,
      notes: patch.notes === undefined ? current.notes : patch.notes,
      accountId: nextAccountId,
      transferAccountId: nextTransferAccountId,
      splits: nextSplitsRaw,
      type: nextType,
      updatedAt: Date.now(),
    })
    .where(eq(importDrafts.id, draftId));
}

export type ImportDraftType = ImportDraft['type'];

/** Pure: reconstructs the pipeline draft shape from a staged row. */
export const draftToDraftTransaction = stagedDraftToDraftTransaction;

/* ----------------------------- Reconciliation ----------------------------- */

/** Parses the persisted statement metadata, tolerating old/absent batches. */
export function parseStatementMeta(raw: string | null | undefined): StatementMeta | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    const str = (key: string) =>
      typeof record[key] === 'string' && (record[key] as string).length > 0 ? (record[key] as string) : null;
    const num = (key: string) => {
      const candidate = record[key];
      return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null;
    };
    const format = str('format');
    return {
      format: (format === 'qfx' || format === 'csv' || format === 'json' || format === 'pdf' ? format : 'ofx') as StatementMeta['format'],
      fileName: str('fileName'),
      institution: str('institution'),
      bankId: str('bankId'),
      accountNumber: str('accountNumber'),
      accountType: str('accountType'),
      currency: str('currency'),
      periodStart: str('periodStart'),
      periodEnd: str('periodEnd'),
      closingBalance: num('closingBalance'),
      closingAsOf: str('closingAsOf'),
      availableBalance: num('availableBalance'),
      netMovement: num('netMovement'),
      transactionCount: num('transactionCount'),
    };
  } catch {
    return null;
  }
}

/** Signed ledger effect of a staged draft, mirroring `toTransactionRows`. */
export function draftSignedAmount(draft: { type: ImportDraft['type']; amount: number | null }): number {
  const amount = draft.amount ?? 0;
  if (draft.type === 'income' || draft.type === 'refund') return Math.abs(amount);
  if (draft.type === 'adjustment' || draft.type === 'transfer') return amount;
  return -Math.abs(amount);
}

export interface ImportReconciliation {
  batchId: string;
  source: ImportBatch['source'];
  accountId: string;
  accountName: string;
  statement: StatementMeta | null;
  result: ReconciliationResult;
  /** Pending drafts counted in the projection. */
  plannedCount: number;
  pendingCount: number;
  duplicateCount: number;
}

export interface ImportReconciliationOptions {
  /**
   * Pending draft ids the user currently has checked — the projection counts
   * only these. Defaults to pending rows that are not possible duplicates.
   */
  plannedDraftIds?: string[];
}

interface LedgerSide {
  closingBalance: number;
  closingAsOf: string | null;
  movementInPeriod: number | null;
  ledgerCountInPeriod: number | null;
}

/**
 * Compares an OFX/QFX statement's closing balance and net movement with the
 * account's ledger, counting the staged drafts the user is about to confirm as
 * if they were already saved. Pure math lives in `utils/reconcile.ts`; this
 * function only reads the local ledger/drafts. Returns null for unknown batches.
 */
export async function getImportReconciliation(
  batchId: string,
  options: ImportReconciliationOptions = {},
): Promise<ImportReconciliation | null> {
  const bundle = await getImportBatchBundle(batchId);
  if (!bundle) return null;
  const { batch, drafts } = bundle;
  const sqlite = getSqlite();
  const account = await sqlite.getFirstAsync<{
    name: string;
    currency: string;
    initial_balance: number;
    current_balance: number;
  }>('SELECT name, currency, initial_balance, current_balance FROM accounts WHERE id = ?', batch.accountId);
  if (!account) return null;

  const statement = parseStatementMeta(batch.statementMeta);
  const asOf = statement?.closingAsOf ?? null;

  const sumForAccount = async (where: string, params: (string | number)[]) => {
    const own = await sqlite.getFirstAsync<{ total: number; count: number }>(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM transactions WHERE account_id = ? AND ${where}`,
      batch.accountId,
      ...params,
    );
    const incoming = await sqlite.getFirstAsync<{ total: number; count: number }>(
      `SELECT COALESCE(SUM(-amount), 0) AS total, COUNT(*) AS count FROM transactions WHERE is_transfer = 1 AND transfer_account_id = ? AND ${where}`,
      batch.accountId,
      ...params,
    );
    return {
      total: Number(own?.total ?? 0) + Number(incoming?.total ?? 0),
      count: Number(own?.count ?? 0) + Number(incoming?.count ?? 0),
    };
  };

  let closingBalance = account.current_balance;
  if (asOf) {
    const upToDate = await sumForAccount('date <= ?', [asOf]);
    closingBalance = Math.round(account.initial_balance + upToDate.total);
  }

  const hasPeriod = Boolean(statement?.periodStart && statement?.periodEnd);
  let movementInPeriod: number | null = null;
  let ledgerCountInPeriod: number | null = null;
  if (statement?.periodStart && statement?.periodEnd) {
    const within = await sumForAccount('date >= ? AND date <= ?', [statement.periodStart, statement.periodEnd]);
    movementInPeriod = within.total;
    ledgerCountInPeriod = within.count;
  }

  const pendingDrafts = drafts.filter((draft) => draft.status === 'pending');
  const duplicateCount = pendingDrafts.filter((draft) => Boolean(draft.duplicateOf)).length;
  const plannedSet = options.plannedDraftIds ? new Set(options.plannedDraftIds) : null;
  const plannedDrafts = pendingDrafts
    .filter((draft) => (plannedSet ? plannedSet.has(draft.id) : !draft.duplicateOf))
    .filter(
      (draft) =>
        (draft.accountId ?? batch.accountId) === batch.accountId &&
        Boolean(draft.date) &&
        draft.amount !== null,
    );

  let plannedNetMovement = 0;
  let plannedMovement = 0;
  for (const draft of plannedDrafts) {
    const signed = draftSignedAmount(draft);
    if (!asOf || (draft.date !== null && draft.date <= asOf)) plannedNetMovement += signed;
    if (hasPeriod && draft.date && draft.date >= statement!.periodStart! && draft.date <= statement!.periodEnd!) {
      plannedMovement += signed;
    }
  }

  const ledger: LedgerSide = {
    closingBalance,
    closingAsOf: asOf,
    movementInPeriod,
    ledgerCountInPeriod,
  };
  const result = reconcileImport({
    statement: statement
      ? {
          currency: statement.currency,
          periodStart: statement.periodStart,
          periodEnd: statement.periodEnd,
          closingBalance: statement.closingBalance,
          closingAsOf: statement.closingAsOf,
          netMovement: statement.netMovement,
          transactionCount: statement.transactionCount,
        }
      : null,
    ledger: {
      accountId: batch.accountId,
      accountName: account.name,
      currency: account.currency,
      closingBalance: ledger.closingBalance,
      closingAsOf: asOf,
      movementInPeriod: ledger.movementInPeriod,
      ledgerCountInPeriod: ledger.ledgerCountInPeriod,
    },
    planned: {
      netMovement: plannedNetMovement,
      movementInPeriod: hasPeriod ? plannedMovement : plannedNetMovement,
      count: plannedDrafts.length,
    },
  });

  return {
    batchId: batch.id,
    source: batch.source,
    accountId: batch.accountId,
    accountName: account.name,
    statement,
    result,
    plannedCount: plannedDrafts.length,
    pendingCount: pendingDrafts.length,
    duplicateCount,
  };
}

export interface StagedStatementReconciliation {
  batch: ImportBatchSummary;
  reconciliation: ImportReconciliation;
}

/** Staged batches that carry statement balances, for the Review screen. */
export async function listStagedStatementReconciliations(): Promise<StagedStatementReconciliation[]> {
  const staged = await listStagedImportBatches();
  const results: StagedStatementReconciliation[] = [];
  for (const batch of staged) {
    if (!batch.statementMeta) continue;
    const reconciliation = await getImportReconciliation(batch.id);
    if (reconciliation) results.push({ batch, reconciliation });
  }
  return results;
}

/** Recomputes a batch's counters; deletes drafted copies once nothing is pending. */
async function refreshBatch(batchId: string): Promise<void> {
  const db = getDb();
  const drafts = await db.select().from(importDrafts).where(eq(importDrafts.batchId, batchId));
  const confirmed = drafts.filter((draft) => draft.status === 'confirmed').length;
  const skipped = drafts.filter((draft) => draft.status === 'skipped').length;
  const pending = drafts.filter((draft) => draft.status === 'pending').length;
  const now = Date.now();

  if (pending === 0) {
    // Retention default: resolved drafts (raw statement text) are deleted.
    await db.delete(importDrafts).where(eq(importDrafts.batchId, batchId));
    // Account numbers are only needed while reading the statement — drop them
    // from the committed batch metadata so reconciliation can still run on the
    // period/balance facts without keeping the full account number around.
    const batchRows = await db.select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
    const batch = batchRows[0];
    let scrubbedMeta = batch?.statementMeta ?? null;
    if (scrubbedMeta) {
      const meta = parseStatementMeta(scrubbedMeta);
      if (meta && (meta.accountNumber || meta.bankId)) {
        scrubbedMeta = JSON.stringify({ ...meta, accountNumber: null, bankId: null });
      }
    }
    await db
      .update(importBatches)
      .set({
        status: 'committed',
        confirmedRows: confirmed,
        skippedRows: skipped,
        statementMeta: scrubbedMeta,
        updatedAt: now,
        committedAt: now,
      })
      .where(eq(importBatches.id, batchId));
  } else {
    await db
      .update(importBatches)
      .set({ confirmedRows: confirmed, skippedRows: skipped, updatedAt: now })
      .where(eq(importBatches.id, batchId));
  }
}

/**
 * Confirms staged drafts: writes ONLY the selected rows through the existing
 * transaction service (balances included) and marks each draft confirmed.
 * Rows are written as reviewed — the review screen is the review.
 */
export async function confirmImportDrafts(draftIds: string[]): Promise<number> {
  if (draftIds.length === 0) return 0;
  const db = getDb();
  const rows = await db.select().from(importDrafts).where(inArray(importDrafts.id, draftIds));
  const pending = rows.filter((draft) => draft.status === 'pending' && draft.date && draft.amount !== null);
  if (pending.length === 0) return 0;

  const batchIds = Array.from(new Set(pending.map((draft) => draft.batchId)));
  const batches = await db.select().from(importBatches).where(inArray(importBatches.id, batchIds));
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));

  const transactionRows: Transaction[] = [];
  const links: { draftId: string; transactionId: string }[] = [];
  const splitsByTransaction: Record<string, ImportedTransactionSplit[]> = {};
  for (const draft of pending) {
    const batch = batchById.get(draft.batchId);
    if (!batch) continue;
    const sourceAccountId = draft.accountId ?? batch.accountId;
    if (draft.type === 'transfer') {
      if (!draft.transferAccountId) throw new Error('Choose the other account for this transfer before saving.');
      if (draft.transferAccountId === sourceAccountId) {
        throw new Error('Choose two different accounts for a transfer.');
      }
    }
    const splits = parseDraftSplits(draft.splits);
    if (splits.length > 0) {
      if (draft.type === 'transfer') throw new Error('Transfers cannot be split.');
      validateDraftSplits(splits, Math.abs(draft.amount ?? 0));
    }
    // A transfer row stores only the source leg. A debit leaves the draft's
    // account; a credit (money in) came FROM the picked account INTO it, so
    // the picked account is the source leg and the draft account is the mirror.
    let rowAccountId = sourceAccountId;
    let rowDraft = draftToDraftTransaction(draft);
    if (draft.type === 'transfer' && draft.transferAccountId) {
      const incoming = (draft.amount ?? 0) > 0;
      rowAccountId = incoming ? draft.transferAccountId : sourceAccountId;
      rowDraft = {
        ...rowDraft,
        accountId: rowAccountId,
        transferAccountId: incoming ? sourceAccountId : draft.transferAccountId,
        type: 'transfer',
      };
    }
    const fingerprint =
      draft.fingerprint ??
      transactionFingerprint({
        date: draft.date!,
        amount: draft.amount!,
        merchant: draft.merchant,
        accountId: rowAccountId,
        reference: draft.reference,
        description: draft.description,
      });
    const [row] = toTransactionRows([{ draft: rowDraft, fingerprint, isReviewed: true }], {
      accountId: rowAccountId,
      categoryIdByName: new Map(),
      defaultCategoryId: batch.defaultCategoryId,
      captureSource: captureSourceFor(batch.source as ImportSourceId),
      importBatchId: batch.id,
    });
    if (!row) continue;
    if (splits.length > 0) splitsByTransaction[row.id] = splits;
    transactionRows.push(row);
    links.push({ draftId: draft.id, transactionId: row.id });
  }

  if (transactionRows.length === 0) return 0;

  await insertImportedTransactions(transactionRows, splitsByTransaction);

  const now = Date.now();
  for (const link of links) {
    await db
      .update(importDrafts)
      .set({ status: 'confirmed', transactionId: link.transactionId, updatedAt: now })
      .where(eq(importDrafts.id, link.draftId));
  }
  for (const batchId of batchIds) await refreshBatch(batchId);

  notifyDbChanged(['imports']);
  return transactionRows.length;
}

/** Skips drafts without writing anything to the ledger. */
export async function skipImportDrafts(draftIds: string[]): Promise<void> {
  if (draftIds.length === 0) return;
  const db = getDb();
  const rows = await db.select().from(importDrafts).where(inArray(importDrafts.id, draftIds));
  const batchIds = Array.from(new Set(rows.filter((draft) => draft.status === 'pending').map((draft) => draft.batchId)));
  if (batchIds.length === 0) return;

  await db
    .update(importDrafts)
    .set({ status: 'skipped', updatedAt: Date.now() })
    .where(inArray(importDrafts.id, draftIds));
  for (const batchId of batchIds) await refreshBatch(batchId);
  notifyDbChanged(['imports']);
}

/** Abandons a staged batch: every draft copy is deleted immediately. */
export async function abandonImportBatch(batchId: string): Promise<void> {
  const db = getDb();
  await db.delete(importDrafts).where(eq(importDrafts.batchId, batchId));
  await db.delete(importBatches).where(eq(importBatches.id, batchId));
  notifyDbChanged(['imports']);
}

/* ---------------------------- Retention controls --------------------------- */

export interface StatementDataSummary {
  stagedBatches: number;
  stagedDrafts: number;
  committedBatches: number;
}

/** Counts what statement-import data is currently on this device. */
export async function getStatementDataSummary(): Promise<StatementDataSummary> {
  const sqlite = getSqlite();
  const row = await sqlite.getFirstAsync<{
    staged_batches: number;
    staged_drafts: number;
    committed_batches: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM import_batches WHERE status = 'staged') AS staged_batches,
       (SELECT COUNT(*) FROM import_drafts WHERE status = 'pending') AS staged_drafts,
       (SELECT COUNT(*) FROM import_batches WHERE status = 'committed') AS committed_batches`,
  );
  return {
    stagedBatches: Number(row?.staged_batches ?? 0),
    stagedDrafts: Number(row?.staged_drafts ?? 0),
    committedBatches: Number(row?.committed_batches ?? 0),
  };
}

/** Deletes every staged batch and draft copy. Nothing in the ledger changes. */
export async function deleteAllStagedImportData(): Promise<void> {
  const db = getDb();
  const stagedBatches = await db.select({ id: importBatches.id }).from(importBatches).where(eq(importBatches.status, 'staged'));
  const ids = stagedBatches.map((batch) => batch.id);
  if (ids.length > 0) {
    await db.delete(importDrafts).where(inArray(importDrafts.batchId, ids));
  }
  await db.delete(importBatches).where(eq(importBatches.status, 'staged'));
  // Defensive: remove any drafts left pointing at a missing batch.
  await db.delete(importDrafts).where(eq(importDrafts.status, 'pending'));
  notifyDbChanged(['imports']);
}

/**
 * Deletes all statement import history (staged and completed batches, drafts,
 * metadata) while keeping the ledger rows that were confirmed. Rows keep their
 * capture source ("Imported"/"From SMS"…) but lose the link to a deleted batch.
 */
export async function purgeImportHistory(): Promise<void> {
  const db = getDb();
  const sqlite = getSqlite();
  await db.delete(importDrafts);
  await db.delete(importBatches);
  await sqlite.runAsync('UPDATE transactions SET import_batch_id = NULL WHERE import_batch_id IS NOT NULL');
  notifyDbChanged(['imports']);
}

/* ----------------------------- Merchant memory ----------------------------- */

export interface RememberMerchantInput {
  /** Canonical merchant name to match on (e.g. "Amazon"). */
  merchant: string;
  categoryId: string;
  /** Raw statement text, taught to the alias list when it differs. */
  rawMerchant?: string | null;
}

/**
 * "Always suggest this for <merchant>": writes a suggest-mode rule plus a
 * merchant alias. It never applies silently — future imports preselect and
 * explain it ("from your rule: Remember Amazon").
 */
export async function rememberMerchantForCategory(input: RememberMerchantInput): Promise<string> {
  const merchant = input.merchant.trim();
  if (!merchant) throw new Error('No merchant to remember.');
  const rule = await createRule({
    name: `Remember ${merchant}`,
    conditions: [{ field: 'merchant', operator: 'contains', value: merchant }],
    actions: [{ type: 'set_category', value: input.categoryId }],
    mode: 'suggest',
  });
  const raw = input.rawMerchant?.trim();
  if (raw && raw.toLowerCase() !== merchant.toLowerCase()) {
    await upsertMerchantAlias(raw, merchant);
  }
  return rule.id;
}
