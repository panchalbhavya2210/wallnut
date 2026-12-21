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
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import {
  abandonImportBatch,
  confirmImportDrafts,
  getImportBatchBundle,
  getImportReconciliation,
  rememberMerchantForCategory,
  skipImportDrafts,
  updateImportDraft,
  type ImportReconciliation,
} from '@/services/import/staging.service';
import type { ImportDraft } from '@/db/schema';
import { formatDayMonth } from '@/utils/date';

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
    const [bundle, categories] = await Promise.all([getImportBatchBundle(batchId), listCategories()]);
    return { bundle, categories };
  }, [batchId]);

  // Explicit user overrides of the default inclusion (pending + not a duplicate).
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ImportDraft | null>(null);
  const [sheet, setSheet] = useState<'none' | 'category' | 'date'>('none');

  const bundle = query.data?.bundle ?? null;
  const drafts = useMemo(() => query.data?.bundle?.drafts ?? [], [query.data?.bundle?.drafts]);
  const categories = useMemo(() => query.data?.categories ?? [], [query.data?.categories]);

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

  const saveEdits = async (draft: ImportDraft, patch: Parameters<typeof updateImportDraft>[1], remember: boolean) => {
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
              return (
                <React.Fragment key={draft.id}>
                  {index > 0 ? <Divider /> : null}
                  <DraftRow
                    draft={draft}
                    checked={checked}
                    categoryName={category?.name ?? 'Uncategorised'}
                    isSuggestionOnly={isSuggestionOnly}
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
      {editing ? (
        <DraftEditSheet
          draft={editing}
          categoryName={
            (editing.categoryId ?? editing.suggestedCategoryId)
              ? (categoryById.get(editing.categoryId ?? editing.suggestedCategoryId ?? '')?.name ?? 'None')
              : 'Uncategorised'
          }
          onClose={() => setEditing(null)}
          onPickCategory={() => setSheet('category')}
          onPickDate={() => setSheet('date')}
          onSubmit={(patch, remember) => void saveEdits(editing, patch, remember)}
          onSkip={() => void skipOne(editing)}
          busy={busy}
        />
      ) : null}

      <PickerSheet
        visible={sheet === 'category' && Boolean(editing)}
        onClose={() => setSheet('none')}
        title="Choose category"
        selectedId={editing?.categoryId ?? editing?.suggestedCategoryId ?? null}
        items={buildCategoryTree(categories).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({
            id: child.id,
            label: child.name,
            icon: child.icon as IconName,
            color: child.color,
            section: parent.name,
          })),
        ])}
        onSelect={(item) => {
          if (!editing) return;
          // Keep the sheet open so the "remember" choice is made together.
          setEditing({ ...editing, categoryId: item.id });
          setSheet('none');
        }}
      />

      <DatePickerSheet
        visible={sheet === 'date' && Boolean(editing)}
        onClose={() => setSheet('none')}
        value={editing?.date ? new Date(editing.date) : new Date()}
        onSelect={(date) => {
          if (!editing) return;
          setEditing({
            ...editing,
            date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
          });
          setSheet('none');
        }}
      />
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
  busy,
  onToggle,
  onEdit,
}: {
  draft: ImportDraft;
  checked: boolean;
  categoryName: string;
  isSuggestionOnly: boolean;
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
          {dateLabel} · {categoryName}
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
  categoryName,
  onClose,
  onPickCategory,
  onPickDate,
  onSubmit,
  onSkip,
  busy,
}: {
  draft: ImportDraft;
  categoryName: string;
  onClose: () => void;
  onPickCategory: () => void;
  onPickDate: () => void;
  onSubmit: (
    patch: { categoryId?: string | null; date?: string; merchant?: string | null; notes?: string | null; type?: 'expense' | 'income' | 'refund' | 'adjustment' },
    remember: boolean,
  ) => void;
  onSkip: () => void;
  busy: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [merchant, setMerchant] = useState(draft.merchant ?? '');
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [type, setType] = useState<'expense' | 'income' | 'refund' | 'adjustment'>(
    draft.type === 'income' || draft.type === 'refund' || draft.type === 'adjustment' ? draft.type : 'expense',
  );
  const [remember, setRemember] = useState(false);

  const rememberable = Boolean(draft.merchant) && Boolean(draft.categoryId ?? draft.suggestedCategoryId);
  const dateLabel = draft.date ? formatDayMonth(new Date(draft.date)) : 'No date';

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Edit this row"
      footer={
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
            onPress={() =>
              onSubmit(
                {
                  merchant: merchant.trim() || null,
                  notes: notes.trim() || null,
                  type,
                  categoryId: draft.categoryId ?? draft.suggestedCategoryId ?? null,
                  date: draft.date ?? undefined,
                },
                remember,
              )
            }
          />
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
            {(['expense', 'income', 'refund'] as const).map((option) => (
              <Chip
                key={option}
                label={option === 'expense' ? 'Expense' : option === 'income' ? 'Income' : 'Refund'}
                selected={type === option}
                onPress={() => setType(option)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Date
          </AppText>
          <Pressable
            onPress={onPickDate}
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

        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Category
          </AppText>
          <Pressable
            onPress={onPickCategory}
            accessibilityRole="button"
            accessibilityLabel={`Category: ${categoryName}. Change category`}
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
              {categoryName}
            </AppText>
            <AppText variant="action" style={{ color: d.color.primary }}>
              Change
            </AppText>
          </Pressable>
        </View>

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
                Saves a rule for “{draft.merchant}” — future imports preselect it and say where it came from. It never applies silently.
              </AppText>
            </View>
          </Pressable>
        ) : null}
      </View>
    </BottomSheet>
  );
}
