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
import { insertImportedTransactions } from '@/services/transactions.service';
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
  return type === 'income' || type === 'refund' || type === 'adjustment' ? type : 'expense';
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

  notifyDbChanged();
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

export interface ImportDraftPatch {
  date?: string;
  categoryId?: string | null;
  merchant?: string | null;
  notes?: string | null;
  accountId?: string | null;
  type?: 'expense' | 'income' | 'refund' | 'adjustment';
}

/** Local edits to a staged draft. Nothing here touches the ledger. */
export async function updateImportDraft(draftId: string, patch: ImportDraftPatch): Promise<void> {
  const db = getDb();
  const rows = await db.select().from(importDrafts).where(eq(importDrafts.id, draftId)).limit(1);
  const current = rows[0];
  if (!current) throw new Error('Draft not found.');
  if (current.status !== 'pending') return;

  await db
    .update(importDrafts)
    .set({
      date: patch.date ?? current.date,
      categoryId: patch.categoryId === undefined ? current.categoryId : patch.categoryId,
      categorySource:
        patch.categoryId === undefined ? current.categorySource : patch.categoryId ? 'manual' : null,
      merchant: patch.merchant === undefined ? current.merchant : patch.merchant,
      notes: patch.notes === undefined ? current.notes : patch.notes,
      accountId: patch.accountId === undefined ? current.accountId : patch.accountId,
      type: patch.type ?? current.type,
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
function draftSignedAmount(draft: { type: ImportDraft['type']; amount: number | null }): number {
  const amount = draft.amount ?? 0;
  if (draft.type === 'income' || draft.type === 'refund') return Math.abs(amount);
  if (draft.type === 'adjustment') return amount;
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
    await db
      .update(importBatches)
      .set({ status: 'committed', confirmedRows: confirmed, skippedRows: skipped, updatedAt: now, committedAt: now })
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
  for (const draft of pending) {
    const batch = batchById.get(draft.batchId);
    if (!batch) continue;
    const fingerprint =
      draft.fingerprint ??
      transactionFingerprint({
        date: draft.date!,
        amount: draft.amount!,
        merchant: draft.merchant,
        accountId: draft.accountId ?? batch.accountId,
        reference: draft.reference,
        description: draft.description,
      });
    const [row] = toTransactionRows([{ draft: draftToDraftTransaction(draft), fingerprint, isReviewed: true }], {
      accountId: draft.accountId ?? batch.accountId,
      categoryIdByName: new Map(),
      defaultCategoryId: batch.defaultCategoryId,
      captureSource: captureSourceFor(batch.source as ImportSourceId),
      importBatchId: batch.id,
    });
    if (!row) continue;
    transactionRows.push(row);
    links.push({ draftId: draft.id, transactionId: row.id });
  }

  if (transactionRows.length === 0) return 0;

  await insertImportedTransactions(transactionRows);

  const now = Date.now();
  for (const link of links) {
    await db
      .update(importDrafts)
      .set({ status: 'confirmed', transactionId: link.transactionId, updatedAt: now })
      .where(eq(importDrafts.id, link.draftId));
  }
  for (const batchId of batchIds) await refreshBatch(batchId);

  notifyDbChanged();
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
  notifyDbChanged();
}

/** Abandons a staged batch: every draft copy is deleted immediately. */
export async function abandonImportBatch(batchId: string): Promise<void> {
  const db = getDb();
  await db.delete(importDrafts).where(eq(importDrafts.batchId, batchId));
  await db.delete(importBatches).where(eq(importBatches.id, batchId));
  notifyDbChanged();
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
