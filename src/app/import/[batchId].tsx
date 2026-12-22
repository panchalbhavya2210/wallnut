import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, Divider, KeyValueRow, ScrollScreen, ScreenHeader, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { StatusLabel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { BottomSheet, DatePickerSheet, Field, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { ACCOUNT_TYPE_LABELS, listAccounts } from '@/services/accounts.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import {
  abandonImportBatch,
  confirmImportDrafts,
  getImportBatchBundle,
  getImportReconciliation,
  parseDraftSplits,
  rememberMerchantForCategory,
  skipImportDrafts,
  updateImportDraft,
  type ImportDraftPatch,
  type ImportReconciliation,
} from '@/services/import/staging.service';
import type { TransactionSplitInput } from '@/services/transactions.service';
import { SplitSheet } from '@/components/SplitSheet';
import type { ImportDraft } from '@/db/schema';
import { formatDayMonth, fromISODate, toISODate } from '@/utils/date';

/**
 * Statement review — DESIGN.md §08 Wizard template: step and purpose →
 * decision → consequences → next action. One row per staged draft; nothing
 * reaches the ledger until the user confirms it here.
 */
export default function ImportReviewScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const params = useLocalSearchParams<{ batchId: string }>();
  const batchId = typeof params.batchId === 'string' ? params.batchId : '';

  const query = useQuery(async () => {
    const [bundle, categories, accounts] = await Promise.all([getImportBatchBundle(batchId), listCategories(), listAccounts()]);
    return { bundle, categories, accounts };
  }, [batchId]);

  // Explicit user overrides of the default inclusion (pending + not a duplicate).
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ImportDraft | null>(null);

  const bundle = query.data?.bundle ?? null;
  const drafts = useMemo(() => query.data?.bundle?.drafts ?? [], [query.data?.bundle?.drafts]);
  const categories = useMemo(() => query.data?.categories ?? [], [query.data?.categories]);
  const accounts = useMemo(() => query.data?.accounts ?? [], [query.data?.accounts]);
  const categoryItems = useMemo(
    () =>
      buildCategoryTree(categories).flatMap((parent) => [
        { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
        ...parent.children.map((child) => ({
          id: child.id,
          label: child.name,
          icon: child.icon as IconName,
          color: child.color,
          section: parent.name,
        })),
      ]),
    [categories],
  );

  const isIncluded = (draft: ImportDraft): boolean => overrides[draft.id] ?? !draft.duplicateOf;

  const included = useMemo(
    () => drafts.filter((draft) => draft.status === 'pending' && (overrides[draft.id] ?? !draft.duplicateOf)),
    [drafts, overrides],
  );
  const includedKey = included.map((draft) => draft.id).join(',');
  const reconciliationQuery = useQuery(
    () => getImportReconciliation(batchId, { plannedDraftIds: included.map((draft) => draft.id) }),
    [batchId, includedKey],
  );
  const reconciliation = reconciliationQuery.data ?? null;
  const pendingCount = drafts.filter((draft) => draft.status === 'pending').length;
  const resolvedCount = drafts.filter((draft) => draft.status !== 'pending').length;
  const duplicatesSkipped = drafts.filter((draft) => draft.status === 'pending' && draft.duplicateOf && !isIncluded(draft)).length;
  const pendingDuplicates = drafts.filter((draft) => draft.status === 'pending' && draft.duplicateOf).length;
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const refresh = query.refresh;

  /** Deep links have no history to pop; fall back to the dashboard. */
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/' as never);
  };

  /* --------------------------------- Actions -------------------------------- */

  const confirmSelected = async () => {
    if (included.length === 0) return;
    setBusy(true);
    try {
      // Rows left unchecked *because* they look like duplicates are skipped —
      // the warning already told the user they would be left out. Rows the
      // user unticked deliberately stay staged for Later.
      const duplicateIds = drafts
        .filter((draft) => draft.status === 'pending' && draft.duplicateOf && !isIncluded(draft))
        .map((draft) => draft.id);
      const confirmedIds = included.map((draft) => draft.id);

      const inserted = await confirmImportDrafts(confirmedIds);
      if (duplicateIds.length > 0) await skipImportDrafts(duplicateIds);
      const remaining = pendingCount - confirmedIds.length - duplicateIds.length;

      toast.success(`${inserted} transaction${inserted === 1 ? '' : 's'} added to your ledger`, {
        title: 'Import complete',
      });
      if (remaining <= 0) {
        leave();
      } else {
        refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save these rows');
    } finally {
      setBusy(false);
    }
  };

  const skipAllDuplicates = async () => {
    const ids = drafts.filter((draft) => draft.status === 'pending' && draft.duplicateOf).map((draft) => draft.id);
    if (ids.length === 0) return;
    setBusy(true);
    try {
      await skipImportDrafts(ids);
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const abandon = async () => {
    const ok = await confirm({
      title: 'Abandon this import?',
      message: 'Every staged row and the statement data behind it are deleted. Nothing has reached your ledger yet.',
      confirmLabel: 'Delete & abandon',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await abandonImportBatch(batchId);
      toast.show('Import abandoned');
      leave();
    } finally {
      setBusy(false);
    }
  };

  const saveEdits = async (draft: ImportDraft, patch: ImportDraftPatch, remember: boolean) => {
    setBusy(true);
    try {
      await updateImportDraft(draft.id, patch);
      if (remember && patch.categoryId && draft.merchant) {
        await rememberMerchantForCategory({ merchant: draft.merchant, categoryId: patch.categoryId, rawMerchant: draft.rawDescription });
        toast.success(`Wallnut will suggest this for “${draft.merchant}”`);
      }
      setEditing(null);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the row');
    } finally {
      setBusy(false);
    }
  };

  const skipOne = async (draft: ImportDraft) => {
    setBusy(true);
    try {
      await skipImportDrafts([draft.id]);
      setEditing(null);
      refresh();
    } finally {
      setBusy(false);
    }
  };

  /* ----------------------------------- UI ----------------------------------- */

  if (query.loading && !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Review transactions" subtitle="Opening the staged rows…" />
        <LoadingBlock label="Loading staged rows…" />
      </ScrollScreen>
    );
  }

  if (query.error) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Review transactions" />
        <ErrorBlock message={query.error.message} onRetry={refresh} />
      </ScrollScreen>
    );
  }

  if (!bundle) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Review transactions" />
        <EmptyState
          title="This import is finished"
          message="There is nothing left to review — the batch was completed or deleted. Your ledger only received the rows you confirmed."
          actionLabel="Back"
          onAction={leave}
        />
      </ScrollScreen>
    );
  }

  const subtitle =
    bundle.batch.status === 'committed'
      ? 'Import complete'
      : drafts.length > 0
        ? `${resolvedCount} of ${drafts.length} reviewed`
        : 'Nothing left to review';

  const stats: { label: string; value: number }[] = [
    { label: 'Staged', value: drafts.length },
    { label: 'Possible duplicates', value: bundle.batch.duplicateRows },
    { label: 'Invalid skipped', value: bundle.batch.invalidRows },
  ];
  if (bundle.batch.confirmedRows > 0) stats.push({ label: 'Saved', value: bundle.batch.confirmedRows });
  if (bundle.batch.skippedRows > 0) stats.push({ label: 'Skipped', value: bundle.batch.skippedRows });

  const sourceLabel = bundle.batch.fileName ?? `a ${bundle.batch.source} file`;

  return (
    <ScrollScreen>
      <ScreenHeader title="Review transactions" subtitle={subtitle} />

      {drafts.length === 0 ? (
        <View style={{ gap: layout.sectionGap }}>
          <EmptyState
            title="Import complete"
            message={`${bundle.batch.confirmedRows} saved · ${bundle.batch.skippedRows} skipped · ${bundle.batch.invalidRows} invalid skipped. The staged statement data has been deleted.`}
            actionLabel="Back"
            onAction={leave}
          />
          {reconciliation?.statement ? <ReconciliationCard reconciliation={reconciliation} /> : null}
        </View>
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {/* Summary counts */}
          <View style={{ gap: d.space.item }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.section }}>
              {stats.map((stat) => (
                <View key={stat.label} style={{ flexGrow: 1, flexBasis: 84, gap: d.space.micro }}>
                  <AppText variant="metric" style={{ color: d.color.ink }}>
                    {stat.value}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {stat.label}
                  </AppText>
                </View>
              ))}
            </View>
          </View>

          <InfoBanner
            title={
              bundle.batch.confirmedRows > 0
                ? `${bundle.batch.confirmedRows} transaction${bundle.batch.confirmedRows === 1 ? '' : 's'} saved so far`
                : 'No records saved yet'
            }
            message={
              bundle.batch.confirmedRows > 0
                ? `${pendingCount} staged row${pendingCount === 1 ? '' : 's'} still waiting for a decision. Rows you skip or leave unchecked stay out of your ledger.`
                : `Rows from ${sourceLabel} are staged on this device. No records saved yet — only the rows you confirm are written to your ledger; possible duplicates are left unchecked by default.`
            }
          />

          {reconciliation?.statement ? <ReconciliationCard reconciliation={reconciliation} /> : null}

          {/* Staged rows */}
          <View>
            {drafts.map((draft, index) => {
              const checked = draft.status === 'pending' ? isIncluded(draft) : draft.status === 'confirmed';
              const category = (draft.categoryId ?? draft.suggestedCategoryId)
                ? categoryById.get(draft.categoryId ?? draft.suggestedCategoryId ?? '')
                : null;
              const isSuggestionOnly = !draft.categoryId && Boolean(draft.suggestedCategoryId);
              const transferTo =
                draft.type === 'transfer' && draft.transferAccountId
                  ? (accounts.find((account) => account.id === draft.transferAccountId)?.name ?? null)
                  : null;
              const splitCount = parseDraftSplits(draft.splits).length;
              return (
                <React.Fragment key={draft.id}>
                  {index > 0 ? <Divider /> : null}
                  <DraftRow
                    draft={draft}
                    checked={checked}
                    categoryName={category?.name ?? 'Uncategorised'}
                    isSuggestionOnly={isSuggestionOnly}
                    transferTo={transferTo}
                    splitCount={splitCount}
                    busy={busy}
                    onToggle={() => {
                      if (busy) return;
                      setOverrides((current) => ({ ...current, [draft.id]: !checked }));
                    }}
                    onEdit={() => {
                      if (!busy) setEditing(draft);
                    }}
                  />
                </React.Fragment>
              );
            })}
          </View>

          {/* Footer actions */}
          <View style={{ gap: d.space.item }}>
            <Button
              label={
                included.length === 0
                  ? 'Nothing selected'
                  : `Add ${included.length} transaction${included.length === 1 ? '' : 's'}`
              }
              fullWidth
              loading={busy}
              disabled={included.length === 0}
              onPress={() => void confirmSelected()}
            />
            <AppText variant="meta" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
              {duplicatesSkipped > 0
                ? `${duplicatesSkipped} possible duplicate${duplicatesSkipped === 1 ? '' : 's'} will be left out.`
                : 'Only the checked rows are written — the staged statement data is deleted afterwards.'}
            </AppText>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
              {pendingDuplicates > 0 ? (
                <Button
                  label="Clear duplicates"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void skipAllDuplicates()}
                  style={{ flexGrow: 1, flexBasis: 140 }}
                />
              ) : null}
              <Button
                label="Later"
                variant="secondary"
                disabled={busy}
                onPress={leave}
                style={{ flexGrow: 1, flexBasis: 140 }}
              />
            </View>

            <View style={{ marginTop: d.space.related, gap: d.space.related }}>
              <Divider />
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Abandoning deletes every staged row and its statement data. Nothing has reached your ledger.
              </AppText>
              <Button
                label="Abandon import"
                variant="danger"
                fullWidth
                disabled={busy}
                onPress={() => void abandon()}
              />
            </View>
          </View>
        </View>
      )}

      {/* ------------------------------ Edit sheet ------------------------------ */}
      {editing && bundle ? (
        <DraftEditSheet
          draft={editing}
          sourceAccountId={bundle.batch.accountId}
          categoryItems={categoryItems}
          accounts={accounts.filter((account) => account.id !== (editing.accountId ?? bundle.batch.accountId))}
          onClose={() => setEditing(null)}
          onSubmit={(patch, remember) => void saveEdits(editing, patch, remember)}
          onSkip={() => void skipOne(editing)}
          busy={busy}
        />
      ) : null}
    </ScrollScreen>
  );
}

/* --------------------------- Reconciliation card --------------------------- */

/**
 * Statement vs ledger card (DESIGN.md §08). Uses the pure comparator's result:
 * closing balance and net movement are compared with the ledger after counting
 * the staged rows the user is about to confirm. Amounts for the statement side
 * use the statement's own currency and go through `money.format`, so Privacy
 * Mode masks them like everything else.
 */
function ReconciliationCard({ reconciliation }: { reconciliation: ImportReconciliation }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { result, statement, plannedCount } = reconciliation;
  if (!statement) return null;

  const tone: 'positive' | 'warning' | 'neutral' =
    result.status === 'matched' ? 'positive' : result.status === 'difference' ? 'warning' : 'neutral';
  const statusLabel =
    result.status === 'matched' ? 'Matched' : result.status === 'difference' ? 'Difference' : 'Can’t reconcile';
  const statementCurrency = statement.currency ?? money.currency;
  const formatStatement = (minor: number) => money.format(minor, { currency: statementCurrency });
  const periodLabel =
    statement.periodStart && statement.periodEnd
      ? `${formatDayMonth(new Date(statement.periodStart))} – ${formatDayMonth(new Date(statement.periodEnd))}`
      : statement.periodEnd
        ? `Until ${formatDayMonth(new Date(statement.periodEnd))}`
        : null;
  const closingAsOf = statement.closingAsOf ? formatDayMonth(new Date(statement.closingAsOf)) : null;
  const plannedNote =
    plannedCount > 0
      ? `Includes ${plannedCount} staged row${plannedCount === 1 ? '' : 's'}`
      : 'Current ledger balance';

  return (
    <Card>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: d.space.related,
          marginBottom: d.space.related,
        }}>
        <AppText variant="section" style={{ color: d.color.ink, flex: 1 }}>
          Statement reconciliation
        </AppText>
        <StatusLabel label={statusLabel} tone={tone} />
      </View>

      <AppText variant="row" style={{ color: d.color.ink }}>
        {result.status === 'matched'
          ? `Matches your ledger${closingAsOf ? ` as of ${closingAsOf}` : ''}.`
          : result.status === 'difference'
            ? result.headline
            : (result.reason ?? 'No statement balance to compare.')}
      </AppText>
      {periodLabel ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.tight }}>
          Statement period {periodLabel}
          {statement.currency ? ` · ${statement.currency}` : ''}
        </AppText>
      ) : null}

      {result.status !== 'unavailable' ? (
        <View style={{ marginTop: d.space.item }}>
          {result.statementClosing !== null ? (
            <>
              <KeyValueRow
                label="Statement closing"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {formatStatement(result.statementClosing)}
                  </AppText>
                }
              />
              <Divider />
            </>
          ) : null}
          {result.statementClosing !== null ? (
            <>
              <KeyValueRow
                label="Wallnut closing"
                value={
                  <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                    <MoneyText amount={result.expectedClosing} variant="money" tone="neutral" showSign={false} />
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {plannedNote}
                    </AppText>
                  </View>
                }
              />
              <Divider />
            </>
          ) : null}
          {result.closingDiff !== null ? (
            <>
              <KeyValueRow
                label="Difference"
                value={
                  <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                    <AppText
                      variant="money"
                      style={{ color: result.closingDiff === 0 ? d.color.income : d.color.warning }}>
                      {result.closingDiff === 0
                        ? money.format(0, { sign: 'never' })
                        : money.format(result.closingDiff, { sign: 'always' })}
                    </AppText>
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {result.closingDiff === 0
                        ? 'Exact match'
                        : result.closingDiff > 0
                          ? 'Statement is above the ledger'
                          : 'Statement is below the ledger'}
                    </AppText>
                  </View>
                }
              />
              <Divider />
            </>
          ) : null}
          {result.statementMovement !== null && result.expectedMovement !== null ? (
            <>
              <KeyValueRow
                label="Statement net movement"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {formatStatement(result.statementMovement)}
                  </AppText>
                }
              />
              <Divider />
              <KeyValueRow
                label="Wallnut movement"
                value={<MoneyText amount={result.expectedMovement} variant="money" tone="neutral" showSign />}
              />
              {result.movementDiff !== null && result.movementDiff !== 0 ? (
                <>
                  <Divider />
                  <KeyValueRow
                    label="Movement difference"
                    value={
                      <AppText variant="money" style={{ color: d.color.warning }}>
                        {money.format(result.movementDiff, { sign: 'always' })}
                      </AppText>
                    }
                  />
                </>
              ) : null}
              <Divider />
            </>
          ) : null}
          <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
            {result.status === 'matched'
              ? plannedCount > 0
                ? 'Confirm these rows and the ledger will match the statement closing balance.'
                : 'The ledger and the statement closing balance agree.'
              : plannedCount > 0
                ? 'Staged rows are counted as if confirmed. A difference usually means rows are missing from one side, or a possible duplicate was left out.'
                : 'A difference usually means rows are missing from one side, or a row was skipped.'}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

/* -------------------------------- Draft row -------------------------------- */

function DraftRow({
  draft,
  checked,
  categoryName,
  isSuggestionOnly,
  transferTo,
  splitCount,
  busy,
  onToggle,
  onEdit,
}: {
  draft: ImportDraft;
  checked: boolean;
  categoryName: string;
  isSuggestionOnly: boolean;
  transferTo: string | null;
  splitCount: number;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const pending = draft.status === 'pending';
  const title = draft.merchant || draft.rawDescription || 'Statement row';
  const dateLabel = draft.date ? formatDayMonth(new Date(draft.date)) : 'No date';
  const showRaw = Boolean(draft.merchant && draft.rawDescription && draft.rawDescription !== draft.merchant);

  const checkboxLabel = checked
    ? `Included: ${title}. Leave this row out of the import`
    : pending
      ? `Left out: ${title}. Include this row in the import`
      : `Not included: ${title}`;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: d.space.tight,
        opacity: pending ? 1 : 0.65,
      }}>
      <Pressable
        onPress={onToggle}
        disabled={!pending || busy}
        accessibilityRole="checkbox"
        accessibilityLabel={checkboxLabel}
        accessibilityState={{ checked, disabled: !pending || busy }}
        style={({ pressed }) => ({
          width: d.size.touchTarget,
          height: d.size.touchTarget,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: d.shape.input,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <Ionicons
          name={checked ? 'checkbox-outline' : 'square-outline'}
          size={d.size.iconToolbar}
          color={checked ? d.color.primary : d.color.mutedInk}
          accessible={false}
        />
      </Pressable>

      <Pressable
        onPress={onEdit}
        disabled={!pending || busy}
        accessibilityRole="button"
        accessibilityLabel={pending ? `Edit ${title}` : title}
        accessibilityState={{ disabled: !pending || busy }}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          gap: d.space.tight,
          paddingVertical: d.space.item,
          borderRadius: d.shape.input,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: d.space.related }}>
          <AppText variant="row" style={{ color: d.color.ink, flexGrow: 1, flexBasis: 120, minWidth: 0 }}>
            {title}
          </AppText>
          {draft.amount !== null ? (
            <MoneyText
              amount={draft.amount}
              variant="money"
              tone="neutral"
              style={{ marginLeft: 'auto', textAlign: 'right', flexShrink: 1 }}
            />
          ) : (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              No amount
            </AppText>
          )}
        </View>

        {showRaw ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Statement text: “{draft.rawDescription}”
          </AppText>
        ) : null}

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {dateLabel} ·{' '}
          {draft.type === 'transfer'
            ? `Transfer with ${transferTo ?? 'another account'}`
            : splitCount > 0
              ? `${splitCount} splits`
              : categoryName}
        </AppText>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
          {!pending ? (
            <StatusLabel
              label={draft.status === 'confirmed' ? 'Saved' : 'Skipped'}
              tone={draft.status === 'confirmed' ? 'positive' : 'neutral'}
            />
          ) : null}
          {pending && !checked ? <StatusLabel label="Left out" tone="neutral" /> : null}
          {draft.duplicateOf ? (
            <StatusLabel label="Possible duplicate" tone="warning" icon="alert-circle-outline" />
          ) : null}
          {isSuggestionOnly && draft.suggestedRuleName ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              From your saved rule “{draft.suggestedRuleName}”
            </AppText>
          ) : null}
        </View>
      </Pressable>

      {pending ? (
        <IconButton
          icon="create-outline"
          onPress={onEdit}
          disabled={busy}
          accessibilityLabel={`Edit ${title}`}
        />
      ) : null}
    </View>
  );
}

/* ------------------------------ Draft edit sheet --------------------------- */

function DraftEditSheet({
  draft,
  sourceAccountId,
  categoryItems,
  accounts,
  onClose,
  onSubmit,
  onSkip,
  busy,
}: {
  draft: ImportDraft;
  sourceAccountId: string;
  categoryItems: { id: string; label: string; icon: IconName; color: string; section?: string }[];
  accounts: { id: string; name: string; type: string }[];
  onClose: () => void;
  onSubmit: (patch: ImportDraftPatch, remember: boolean) => void;
  onSkip: () => void;
  busy: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const [merchant, setMerchant] = useState(draft.merchant ?? '');
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [type, setType] = useState<'expense' | 'income' | 'refund' | 'adjustment' | 'transfer'>(
    draft.type === 'income' || draft.type === 'refund' || draft.type === 'adjustment' || draft.type === 'transfer'
      ? draft.type
      : 'expense',
  );
  const [categoryId, setCategoryId] = useState<string | null>(draft.categoryId ?? draft.suggestedCategoryId ?? null);
  const [date, setDate] = useState<string>(draft.date ?? '');
  const [transferAccountId, setTransferAccountId] = useState<string | null>(draft.transferAccountId ?? null);
  const [splits, setSplits] = useState<TransactionSplitInput[]>(() =>
    parseDraftSplits(draft.splits).map((split) => ({
      categoryId: split.categoryId,
      amount: split.amount,
      note: split.note ?? undefined,
    })),
  );
  const [remember, setRemember] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'category' | 'date' | 'account' | 'split'>('none');
  const [validationError, setValidationError] = useState<string | null>(null);

  const totalAbs = Math.abs(draft.amount ?? 0);
  const canSplit = type === 'expense' || type === 'income' || type === 'refund';
  const selectedCategory = categoryItems.find((item) => item.id === categoryId) ?? null;
  const selectedAccount = accounts.find((account) => account.id === transferAccountId) ?? null;
  const dateLabel = date ? formatDayMonth(new Date(date)) : 'No date';
  const splitSum = splits.reduce((sum, split) => sum + Math.round(split.amount), 0);
  const splitsValid = splits.length === 0 || splitSum === totalAbs;
  const rememberable = type !== 'transfer' && Boolean(draft.merchant) && Boolean(categoryId);

  const submit = () => {
    setValidationError(null);
    if (type === 'transfer') {
      if (!transferAccountId) {
        setValidationError('Choose the other account for this transfer.');
        return;
      }
      if (transferAccountId === sourceAccountId) {
        setValidationError('Choose two different accounts for a transfer.');
        return;
      }
    }
    if (canSplit && splits.length > 0 && !splitsValid) {
      setValidationError('Splits must add up to the row amount.');
      return;
    }
    onSubmit(
      {
        merchant: merchant.trim() || null,
        notes: notes.trim() || null,
        type,
        categoryId: type === 'transfer' ? null : categoryId,
        date: date || draft.date || undefined,
        transferAccountId: type === 'transfer' ? transferAccountId : null,
        splits: canSplit
          ? splits.length > 0
            ? splits.map((split) => ({
                categoryId: split.categoryId,
                amount: Math.round(split.amount),
                note: split.note ?? null,
              }))
            : null
          : null,
      },
      remember && rememberable,
    );
  };

  return (
    <>
      <BottomSheet
        visible
        onClose={onClose}
        title="Edit this row"
        footer={
          <View style={{ gap: d.space.tight }}>
            {validationError ? (
              <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
                {validationError}
              </AppText>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
              <Button
                label="Skip row"
                variant="secondary"
                disabled={busy}
                onPress={onSkip}
                style={{ flexGrow: 1, flexBasis: 120 }}
              />
              <Button
                label="Save changes"
                loading={busy}
                style={{ flexGrow: 2, flexBasis: 160 }}
                onPress={submit}
              />
            </View>
          </View>
        }>
        <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
          {draft.rawDescription ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Statement text: “{draft.rawDescription}”
            </AppText>
          ) : null}

          <Field label="Merchant" value={merchant} onChangeText={setMerchant} placeholder="Merchant name" />

          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Type
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {(['expense', 'income', 'refund', 'transfer'] as const).map((option) => (
                <Chip
                  key={option}
                  label={
                    option === 'expense' ? 'Expense' : option === 'income' ? 'Income' : option === 'refund' ? 'Refund' : 'Transfer'
                  }
                  selected={type === option}
                  onPress={() => {
                    setType(option);
                    setValidationError(null);
                  }}
                />
              ))}
            </View>
            {type === 'transfer' ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Transfers move money between your accounts and never count as spending. A credit moves money from the
                picked account into this one; a debit moves it the other way.
              </AppText>
            ) : null}
          </View>

          {type === 'transfer' ? (
            <View style={{ gap: d.space.tight }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Other account
              </AppText>
              <Pressable
                onPress={() => setSheet('account')}
                accessibilityRole="button"
                accessibilityLabel={`Other account: ${selectedAccount?.name ?? 'Choose account'}. Change account`}
                style={({ pressed }) => ({
                  minHeight: d.size.touchTarget,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: d.space.related,
                  paddingHorizontal: d.size.fieldHorizontalInset,
                  borderRadius: d.shape.input,
                  borderWidth: 1,
                  borderColor: d.color.outline,
                  backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
                })}>
                <AppText
                  variant="body"
                  style={{ color: selectedAccount ? d.color.ink : d.color.mutedInk, flex: 1 }}
                  numberOfLines={2}>
                  {selectedAccount?.name ?? (accounts.length === 0 ? 'No other account — add one first' : 'Choose account')}
                </AppText>
                <AppText variant="action" style={{ color: d.color.primary }}>
                  Change
                </AppText>
              </Pressable>
            </View>
          ) : null}

          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Date
            </AppText>
            <Pressable
              onPress={() => setSheet('date')}
              accessibilityRole="button"
              accessibilityLabel={`Date: ${dateLabel}. Change date`}
              style={({ pressed }) => ({
                minHeight: d.size.touchTarget,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: d.space.related,
                paddingHorizontal: d.size.fieldHorizontalInset,
                borderRadius: d.shape.input,
                borderWidth: 1,
                borderColor: d.color.outline,
                backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
              })}>
              <AppText variant="body" style={{ color: d.color.ink }}>
                {dateLabel}
              </AppText>
              <AppText variant="action" style={{ color: d.color.primary }}>
                Change
              </AppText>
            </Pressable>
          </View>

          {type !== 'transfer' ? (
            <View style={{ gap: d.space.tight }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Category
              </AppText>
              <Pressable
                onPress={() => setSheet('category')}
                accessibilityRole="button"
                accessibilityLabel={`Category: ${selectedCategory?.label ?? 'Uncategorised'}. Change category`}
                style={({ pressed }) => ({
                  minHeight: d.size.touchTarget,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: d.space.related,
                  paddingHorizontal: d.size.fieldHorizontalInset,
                  borderRadius: d.shape.input,
                  borderWidth: 1,
                  borderColor: d.color.outline,
                  backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
                })}>
                <AppText variant="body" style={{ color: d.color.ink, flex: 1 }} numberOfLines={2}>
                  {selectedCategory?.label ?? 'Uncategorised'}
                </AppText>
                <AppText variant="action" style={{ color: d.color.primary }}>
                  Change
                </AppText>
              </Pressable>
            </View>
          ) : null}

          {canSplit && totalAbs > 0 ? (
            <View style={{ gap: d.space.tight }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Splits
              </AppText>
              <Button
                label={
                  splits.length > 0
                    ? `${splits.length} split${splits.length === 1 ? '' : 's'} · ${money.format(splitSum)} of ${money.format(totalAbs)}`
                    : 'Split across categories'
                }
                variant="secondary"
                icon="git-branch-outline"
                disabled={busy}
                onPress={() => setSheet('split')}
                style={{ alignSelf: 'flex-start' }}
              />
              {splits.length > 0 && !splitsValid ? (
                <AppText variant="meta" style={{ color: d.color.warning }}>
                  Splits must add up to {money.format(totalAbs)} to save this row.
                </AppText>
              ) : null}
              {splits.length > 0 ? (
                <Button
                  label="Clear splits"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => setSplits([])}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
            </View>
          ) : null}

          <Field label="Note (optional)" value={notes} onChangeText={setNotes} placeholder="Add context for later" />

          {rememberable ? (
            <Pressable
              onPress={() => setRemember((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityLabel="Always suggest this category"
              accessibilityState={{ checked: remember }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: d.space.item,
                minHeight: d.size.touchTarget,
                padding: d.space.item,
                borderRadius: d.shape.input,
                backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
              })}>
              <Ionicons
                name={remember ? 'checkbox-outline' : 'square-outline'}
                size={d.size.iconToolbar}
                color={remember ? d.color.primary : d.color.mutedInk}
                accessible={false}
              />
              <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  Always suggest this category
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Saves a rule for “{draft.merchant}” — future imports preselect it and say where it came from. It never
                  applies silently.
                </AppText>
              </View>
            </Pressable>
          ) : null}
        </View>
      </BottomSheet>

      <PickerSheet
        visible={sheet === 'category'}
        onClose={() => setSheet('none')}
        title="Choose category"
        selectedId={categoryId}
        items={categoryItems}
        onSelect={(item) => {
          setCategoryId(item.id);
          setValidationError(null);
          setSheet('none');
        }}
      />

      <DatePickerSheet
        visible={sheet === 'date'}
        onClose={() => setSheet('none')}
        value={fromISODate(date) ?? new Date()}
        onSelect={(picked) => {
          setDate(toISODate(picked));
          setSheet('none');
        }}
      />

      <PickerSheet
        visible={sheet === 'account'}
        onClose={() => setSheet('none')}
        title="Transfer account"
        selectedId={transferAccountId}
        items={accounts.map((account) => ({
          id: account.id,
          label: account.name,
          subtitle:
            account.type && account.type in ACCOUNT_TYPE_LABELS
              ? ACCOUNT_TYPE_LABELS[account.type as keyof typeof ACCOUNT_TYPE_LABELS]
              : undefined,
          icon: 'wallet-outline' as IconName,
        }))}
        onSelect={(item) => {
          setTransferAccountId(item.id);
          setValidationError(null);
          setSheet('none');
        }}
      />

      <SplitSheet
        visible={sheet === 'split'}
        onClose={() => setSheet('none')}
        total={totalAbs}
        splits={splits}
        onSplits={(next) => {
          setSplits(next);
          setValidationError(null);
        }}
        categories={categoryItems}
      />
    </>
  );
}
