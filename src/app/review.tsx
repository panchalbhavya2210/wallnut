import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Button, Chip } from '@/components/ui/controls';
import { Divider, ListGroup, ListRow, ScrollScreen, ScreenHeader, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import {
  approveMany,
  approveReviewItem,
  REVIEW_REASON_LABELS,
  getReviewQueue,
  findDuplicateGroups,
  reviewItemSubtitle,
  type DuplicatePair,
  type ReviewItem,
  type ReviewReason,
} from '@/services/review.service';
import { bulkUpdateCategory, deleteTransaction } from '@/services/transactions.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { listStagedStatementReconciliations } from '@/services/import/staging.service';
import { formatDayMonth } from '@/utils/date';

/**
 * Review queue — DESIGN.md §08 Inbox/review: grouped by reason, each row keeps
 * its reason badges and visible resolution controls. Nothing is auto-deleted;
 * duplicates are always confirmed by the user.
 */

const REASON_ORDER: ReviewReason[] = [
  'uncategorised',
  'unreviewed',
  'duplicate',
  'large',
  'transfer_incomplete',
  'missing_merchant',
];

const REASON_GROUP_TITLES: Record<ReviewReason, string> = {
  uncategorised: 'Needs a category',
  unreviewed: 'Imported — not reviewed',
  duplicate: 'Possible duplicates',
  large: 'Unusual amount',
  transfer_incomplete: 'Transfer destination missing',
  missing_merchant: 'Missing merchant',
};

const REASON_TONES: Record<ReviewReason, StatusTone> = {
  uncategorised: 'warning',
  unreviewed: 'neutral',
  duplicate: 'warning',
  large: 'warning',
  transfer_incomplete: 'negative',
  missing_merchant: 'warning',
};

export default function ReviewScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [filter, setFilter] = useState<'all' | 'uncategorised' | 'duplicate' | 'large'>('all');
  const [categoryPickerFor, setCategoryPickerFor] = useState<string | null>(null);

  const query = useQuery(async () => {
    const [items, duplicates, categories, statements] = await Promise.all([
      getReviewQueue(120),
      findDuplicateGroups(),
      listCategories(),
      listStagedStatementReconciliations(),
    ]);
    return { items, duplicates, categories, statements };
  }, []);

  const items = query.data?.items ?? [];
  const duplicates = query.data?.duplicates ?? [];
  const statements = query.data?.statements ?? [];
  const filtered = items.filter((item) => (filter === 'all' ? true : item.reasons.includes(filter)));

  const counts = {
    all: items.length,
    uncategorised: items.filter((item) => item.reasons.includes('uncategorised')).length,
    duplicate: items.filter((item) => item.reasons.includes('duplicate')).length,
    large: items.filter((item) => item.reasons.includes('large')).length,
  };

  const visibleIds = new Set(filtered.map((item) => item.id));
  const duplicatePairs: DuplicatePair[] = duplicates
    .map((pair) => ({
      ...pair,
      transactions: pair.transactions.filter((entry) => visibleIds.has(entry.id)),
    }))
    .filter((pair) => pair.transactions.length >= 2);
  const pairedIds = new Set<string>();
  for (const pair of duplicatePairs) {
    for (const entry of pair.transactions) pairedIds.add(entry.id);
  }

  const visibleGroups = REASON_ORDER.filter((reason) => filter === 'all' || filter === reason)
    .map((reason) => ({
      reason,
      items: filtered.filter((item) => item.reasons.includes(reason)),
    }))
    .filter((group) =>
      group.reason === 'duplicate'
        ? group.items.length > 0 || duplicatePairs.length > 0
        : group.items.length > 0,
    );

  const sideBySide = layout.width >= 600;

  const openTransaction = (item: ReviewItem) => {
    router.push(`/transaction/${item.id}` as never);
  };

  const approveItem = async (item: ReviewItem) => {
    await approveReviewItem(item.id);
    toast.show('Reviewed');
  };

  const deleteDuplicate = async (item: ReviewItem) => {
    const ok = await confirm({
      title: 'Delete this duplicate?',
      message: 'Keep the other copy — only this row is removed.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteTransaction(item.id);
    toast.show('Duplicate removed');
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Review"
        subtitle={
          items.length === 0
            ? statements.length > 0
              ? `${statements.length} staged statement${statements.length === 1 ? '' : 's'} to reconcile`
              : 'Everything is reviewed'
            : `${items.length} ${items.length === 1 ? 'transaction needs' : 'transactions need'} attention`
        }
        hint={{
          id: 'review',
          message: 'Transactions Wallnut thinks need a look: duplicates, missing categories, unusual amounts. Mark reviewed, fix or delete each one.',
        }}
        right={
          items.length > 0 ? (
            <Button
              label="Approve all"
              size="sm"
              variant="secondary"
              onPress={async () => {
                const ok = await confirm({
                  title: `Mark all ${items.length} as reviewed?`,
                  message: 'They stay in your ledger — this only clears the review flag.',
                  confirmLabel: 'Mark reviewed',
                });
                if (!ok) return;
                await approveMany(items.map((item) => item.id));
                toast.success('All reviewed');
              }}
            />
          ) : undefined
        }
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Checking your ledger…" />
      ) : query.error ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {statements.length > 0 ? (
            <ListGroup title="Staged statements to reconcile">
              {statements.map(({ batch, reconciliation }) => {
                const result = reconciliation.result;
                const tone: StatusTone =
                  result.status === 'matched' ? 'positive' : result.status === 'difference' ? 'warning' : 'neutral';
                const statusLabel =
                  result.status === 'matched' ? 'Matched' : result.status === 'difference' ? 'Difference' : 'No balance';
                const subtitle =
                  result.status === 'matched'
                    ? `Matches ${reconciliation.accountName} after staged rows`
                    : result.status === 'difference'
                      ? `Closes ${result.headline.includes('above') ? 'above' : 'below'} the ledger after staged rows`
                      : (result.reason ?? 'No statement balance to compare.');
                return (
                  <ListRow
                    key={batch.id}
                    title={batch.fileName ?? `${batch.source.toUpperCase()} statement`}
                    subtitle={`${batch.pending} staged row${batch.pending === 1 ? '' : 's'} · ${subtitle}`}
                    icon="document-text-outline"
                    iconColor={
                      result.status === 'matched'
                        ? d.color.income
                        : result.status === 'difference'
                          ? d.color.warning
                          : d.color.mutedInk
                    }
                    value={<StatusLabel label={statusLabel} tone={tone} />}
                    onPress={() => router.push(`/import/${batch.id}` as never)}
                    chevron
                  />
                );
              })}
            </ListGroup>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              title="Nothing to review"
              message={
                statements.length > 0
                  ? 'No ledger rows are flagged — finish the staged statement above to reconcile it.'
                  : "Wallnut flags uncategorised rows, unreviewed imports, likely duplicates and unusually large expenses. You're all clear."
              }
            />
          ) : (
            <View style={{ gap: layout.sectionGap }}>
              {duplicates.length > 0 ? (
                <InfoBanner
                  tone="warning"
                  message={`${duplicates.length} possible duplicate group${duplicates.length === 1 ? '' : 's'} matched more than once. Wallnut never auto-deletes: duplicates are always yours to confirm.`}
                />
              ) : null}

              {/* Filter + summary */}
              <View style={{ gap: d.space.related }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                  <Chip label={`All ${counts.all}`} selected={filter === 'all'} onPress={() => setFilter('all')} />
                  <Chip
                    label={`Needs category ${counts.uncategorised}`}
                    selected={filter === 'uncategorised'}
                    onPress={() => setFilter('uncategorised')}
                  />
                  <Chip
                    label={`Duplicates ${counts.duplicate}`}
                    selected={filter === 'duplicate'}
                    onPress={() => setFilter('duplicate')}
                  />
                  <Chip label={`Unusual ${counts.large}`} selected={filter === 'large'} onPress={() => setFilter('large')} />
                </View>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Showing {filtered.length} of {items.length} flagged {items.length === 1 ? 'transaction' : 'transactions'}
                </AppText>
              </View>

          {visibleGroups.map((group) => {
            const duplicateEntries =
              group.reason === 'duplicate'
                ? [
                    ...duplicatePairs.map((pair) => ({ kind: 'pair' as const, pair })),
                    ...group.items
                      .filter((item) => !pairedIds.has(item.id))
                      .map((item) => ({ kind: 'item' as const, item })),
                  ]
                : [];
            return (
              <View key={group.reason} style={{ gap: d.space.related }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: d.space.related,
                  }}>
                  <AppText variant="section" style={{ color: d.color.ink, flex: 1 }}>
                    {REASON_GROUP_TITLES[group.reason]}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {group.items.length}
                  </AppText>
                </View>

                <View>
                  {group.reason === 'duplicate'
                    ? duplicateEntries.map((entry, index) => (
                        <React.Fragment
                          key={entry.kind === 'pair' ? `pair:${entry.pair.fingerprint}` : `item:${entry.item.id}`}>
                          {index > 0 ? <Divider /> : null}
                          {entry.kind === 'pair' ? (
                            <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
                              <View style={{ gap: d.space.tight }}>
                                <AppText variant="action" style={{ color: d.color.ink }}>
                                  Keep both if these are separate entries
                                </AppText>
                                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                  Delete this one removes only that copy — Wallnut never deletes duplicates automatically.
                                </AppText>
                              </View>
                              <View
                                style={{
                                  flexDirection: sideBySide ? 'row' : 'column',
                                  gap: d.space.item,
                                }}>
                                {entry.pair.transactions.map((row, rowIndex) => (
                                  <React.Fragment key={row.id}>
                                    {rowIndex > 0 && !sideBySide ? <Divider /> : null}
                                    <View style={{ flex: sideBySide ? 1 : undefined, minWidth: 0 }}>
                                      <ReviewItemRow
                                        item={row}
                                        onOpen={() => openTransaction(row)}
                                        onSetCategory={() => setCategoryPickerFor(row.id)}
                                        onApprove={() => void approveItem(row)}
                                        onDelete={() => void deleteDuplicate(row)}
                                      />
                                    </View>
                                  </React.Fragment>
                                ))}
                              </View>
                            </View>
                          ) : (
                            <ReviewItemRow
                              item={entry.item}
                              onOpen={() => openTransaction(entry.item)}
                              onSetCategory={() => setCategoryPickerFor(entry.item.id)}
                              onApprove={() => void approveItem(entry.item)}
                              onDelete={() => void deleteDuplicate(entry.item)}
                            />
                          )}
                        </React.Fragment>
                      ))
                    : group.items.map((item, index) => (
                        <React.Fragment key={item.id}>
                          {index > 0 ? <Divider /> : null}
                          <ReviewItemRow
                            item={item}
                            onOpen={() => openTransaction(item)}
                            onSetCategory={() => setCategoryPickerFor(item.id)}
                            onApprove={() => void approveItem(item)}
                            onDelete={() => void deleteDuplicate(item)}
                          />
                        </React.Fragment>
                      ))}
                </View>
              </View>
            );
          })}
            </View>
          )}
        </View>
      )}

      <PickerSheet
        visible={Boolean(categoryPickerFor)}
        onClose={() => setCategoryPickerFor(null)}
        title="Choose category"
        items={buildCategoryTree(query.data?.categories ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({
            id: child.id,
            label: child.name,
            icon: child.icon as IconName,
            color: child.color,
            section: parent.name,
          })),
        ])}
        onSelect={async (item) => {
          if (!categoryPickerFor) return;
          await bulkUpdateCategory([categoryPickerFor], item.id);
          await approveReviewItem(categoryPickerFor);
          setCategoryPickerFor(null);
          toast.success(`Categorised as ${item.label}`);
        }}
      />
    </ScrollScreen>
  );
}

/* ------------------------------- Review row -------------------------------- */

function ReviewItemRow({
  item,
  onOpen,
  onSetCategory,
  onApprove,
  onDelete,
}: {
  item: ReviewItem;
  onOpen: () => void;
  onSetCategory: () => void;
  onApprove: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const title = item.merchant || item.description || 'Transaction';
  const meta = `${formatDayMonth(new Date(item.date))} · ${item.accountName ?? 'account'} · ${reviewItemSubtitle(item)}`;

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: d.space.related }}>
        <View style={{ flexGrow: 1, flexBasis: 140, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            {title}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {meta}
          </AppText>
        </View>
        <MoneyText
          amount={item.amount}
          variant="money"
          tone="auto"
          style={{ marginLeft: 'auto', textAlign: 'right', flexShrink: 1 }}
        />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
        {item.reasons.map((reason) => (
          <StatusLabel key={reason} label={REVIEW_REASON_LABELS[reason]} tone={REASON_TONES[reason]} />
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
        <Button label="Open" variant="ghost" onPress={onOpen} accessibilityLabel={`Open ${title}`} />
        {item.reasons.includes('uncategorised') ? (
          <Button
            label="Set category"
            variant="secondary"
            onPress={onSetCategory}
            accessibilityLabel={`Set category for ${title}`}
          />
        ) : null}
        <Button label="Mark reviewed" onPress={onApprove} accessibilityLabel={`Mark ${title} reviewed`} />
        {item.reasons.includes('duplicate') ? (
          <Button
            label="Delete this one"
            variant="danger"
            onPress={onDelete}
            accessibilityLabel={`Delete duplicate ${title}`}
          />
        ) : null}
      </View>
    </View>
  );
}
