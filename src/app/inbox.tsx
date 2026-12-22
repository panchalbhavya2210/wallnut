import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Card, Divider, ScrollScreen, ScreenHeader, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { approveReviewItem } from '@/services/review.service';
import { bulkUpdateCategory, deleteTransaction } from '@/services/transactions.service';
import { addRecurringFromInbox, getInbox } from '@/services/inbox.service';
import {
  countInboxDismissals,
  dismissInboxItem,
  restoreInboxDismissals,
  snoozeInboxItem,
} from '@/services/dismissals.service';
import {
  countInboxItems,
  inboxSubtitle,
  INBOX_PRIORITY_LABELS,
  INBOX_PRIORITY_ORDER,
  type InboxActionKind,
  type InboxItem,
  type InboxPriority,
} from '@/utils/inbox';

/**
 * Financial Inbox — DESIGN.md §08 Ledger template, grouped by urgency.
 * Each item states what happened, why it matters and one clear next action.
 * Dismissal hides the suggestion only; it is never ledger confirmation.
 */

const PRIORITY_TONES: Record<InboxPriority, StatusTone> = {
  urgent: 'negative',
  action: 'warning',
  suggestion: 'primary',
  info: 'neutral',
};

export default function FinancialInboxScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [categoryPickerFor, setCategoryPickerFor] = useState<InboxItem | null>(null);

  const query = useQuery(async () => {
    const [items, categories] = await Promise.all([getInbox(), listCategories()]);
    return { items, categories };
  }, []);
  const dismissedQuery = useQuery(() => countInboxDismissals(), []);

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const counts = useMemo(() => countInboxItems(items), [items]);
  const groups = useMemo(
    () =>
      INBOX_PRIORITY_ORDER.map((priority) => ({
        priority,
        items: items.filter((item) => item.priority === priority),
      })).filter((group) => group.items.length > 0),
    [items],
  );

  const refresh = () => {
    query.refresh();
    dismissedQuery.refresh();
  };

  const priorityColor = (priority: InboxPriority) =>
    priority === 'urgent'
      ? d.color.expense
      : priority === 'action'
        ? d.color.warning
        : priority === 'suggestion'
          ? d.color.primary
          : d.color.mutedInk;

  const run = async (item: InboxItem, action: InboxActionKind) => {
    switch (action) {
      case 'set_category':
        setCategoryPickerFor(item);
        return;
      case 'approve':
        if (!item.transactionId) return;
        await approveReviewItem(item.transactionId);
        toast.show('Reviewed');
        return;
      case 'open_transaction':
      case 'open':
        if (item.href) router.push(item.href as never);
        return;
      case 'delete_transaction':
        if (!item.transactionId) return;
        {
          const ok = await confirm({
            title: 'Delete this duplicate?',
            message: 'Keep the other copy — only this row is removed.',
            confirmLabel: 'Delete',
            tone: 'danger',
          });
          if (!ok) return;
          await deleteTransaction(item.transactionId);
          toast.show('Duplicate removed');
        }
        return;
      case 'create_recurring':
        if (!item.candidate) return;
        await addRecurringFromInbox(item.candidate);
        toast.success(`${item.candidate.merchant} added as a monthly schedule`);
        return;
      case 'dismiss':
        await dismissInboxItem(item.kind, item.refKey);
        toast.show('Ignored — restore it any time');
        return;
      case 'snooze':
        await snoozeInboxItem(item.kind, item.refKey, 7);
        toast.show('Back in 7 days');
        return;
      default:
        return;
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Inbox"
        subtitle={inboxSubtitle(counts)}
        hint={{
          id: 'inbox',
          message:
            'Everything Wallnut thinks needs a look: duplicates and uncategorised rows, detected subscriptions, upcoming bills, finished goals and money owed to you. Fix it, ignore it, or snooze it.',
        }}
        right={
          items.some((item) => item.kind === 'transaction') ? (
            <Button label="Bulk review" size="sm" variant="secondary" onPress={() => router.push('/review' as never)} />
          ) : undefined
        }
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Checking your ledger…" />
      ) : query.error ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing needs attention"
          message="Duplicates, missing categories, detected subscriptions, upcoming bills and stale balances all land here the moment they need a decision."
          actionLabel="Open records"
          onAction={() => router.push('/(app)/transactions' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {counts.urgent > 0 ? (
            <InfoBanner
              tone="warning"
              message={`${counts.urgent} item${counts.urgent === 1 ? '' : 's'} look wrong and may affect your numbers — handle those first.`}
            />
          ) : null}

          {groups.map((group) => (
            <View key={group.priority} style={{ gap: d.space.related }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: d.space.related,
                }}>
                <AppText variant="section" style={{ color: d.color.ink, flex: 1 }}>
                  {INBOX_PRIORITY_LABELS[group.priority]}
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {group.items.length}
                </AppText>
              </View>

              <View>
                {group.items.map((item, index) => (
                  <React.Fragment key={item.id}>
                    {index > 0 ? <Divider /> : null}
                    <InboxItemRow
                      item={item}
                      color={priorityColor(item.priority)}
                      onAction={(action) => void run(item, action)}
                    />
                  </React.Fragment>
                ))}
              </View>
            </View>
          ))}

          {(dismissedQuery.data ?? 0) > 0 ? (
            <Card>
              <View style={{ gap: d.space.related }}>
                <View style={{ gap: d.space.tight }}>
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {dismissedQuery.data} ignored or snoozed
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Ignored items come back if the underlying fact changes.
                  </AppText>
                </View>
                <Button
                  label="Restore"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    const ok = await confirm({
                      title: 'Restore ignored items?',
                      message: 'Everything you ignored or snoozed will show up again.',
                      confirmLabel: 'Restore',
                    });
                    if (!ok) return;
                    await restoreInboxDismissals();
                    toast.show('Inbox restored');
                    refresh();
                  }}
                  style={{ alignSelf: 'flex-start' }}
                />
              </View>
            </Card>
          ) : null}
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
        onSelect={async (selected) => {
          if (!categoryPickerFor?.transactionId) return;
          await bulkUpdateCategory([categoryPickerFor.transactionId], selected.id);
          await approveReviewItem(categoryPickerFor.transactionId);
          setCategoryPickerFor(null);
          toast.success(`Categorised as ${selected.label}`);
          refresh();
        }}
      />
    </ScrollScreen>
  );
}

/* --------------------------------- Inbox row -------------------------------- */

function InboxItemRow({
  item,
  color,
  onAction,
}: {
  item: InboxItem;
  color: string;
  onAction: (action: InboxActionKind) => void;
}) {
  const theme = useTheme();
  const d = theme.design;

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: hexToRgba(color, theme.mode === 'dark' ? 0.22 : 0.12),
          }}>
          <Ionicons name={item.icon as IconName} size={d.size.iconRow} color={color} accessible={false} />
        </View>

        <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: d.space.related }}>
            <AppText variant="row" style={{ color: d.color.ink, flexGrow: 1, flexBasis: 120, minWidth: 0 }}>
              {item.title}
            </AppText>
            {item.amount !== null ? (
              <MoneyText
                amount={item.amount}
                variant="money"
                tone="auto"
                style={{ marginLeft: 'auto', textAlign: 'right', flexShrink: 1 }}
              />
            ) : null}
          </View>

          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {item.detail}
          </AppText>

          <StatusLabel label={INBOX_PRIORITY_LABELS[item.priority]} tone={PRIORITY_TONES[item.priority]} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
        {item.actions.map((action) => {
          const spec = ACTION_SPECS[action];
          const label = labelForAction(action, item);
          return (
            <Button
              key={action}
              label={label}
              variant={spec.variant}
              onPress={() => onAction(action)}
              accessibilityLabel={`${label}: ${item.title}`}
            />
          );
        })}
      </View>
    </View>
  );
}

const ACTION_SPECS: Record<InboxActionKind, { variant: 'primary' | 'secondary' | 'ghost' | 'danger' }> = {
  approve: { variant: 'primary' },
  set_category: { variant: 'secondary' },
  open_transaction: { variant: 'ghost' },
  open: { variant: 'primary' },
  create_recurring: { variant: 'primary' },
  delete_transaction: { variant: 'danger' },
  dismiss: { variant: 'ghost' },
  snooze: { variant: 'ghost' },
};

function labelForAction(action: InboxActionKind, item: InboxItem): string {
  switch (action) {
    case 'approve':
      return 'Approve';
    case 'set_category':
      return 'Set category';
    case 'open_transaction':
      return 'Open';
    case 'open':
      return item.kind === 'shared_balance'
        ? 'Settle up'
        : item.kind === 'goal_complete'
          ? 'View goal'
          : item.kind === 'import_review'
            ? 'Review'
            : item.kind.startsWith('subscription_')
              ? 'Review'
              : 'View';
    case 'create_recurring':
      return 'Create schedule';
    case 'delete_transaction':
      return 'Delete this one';
    case 'dismiss':
      return 'Ignore';
    case 'snooze':
      return 'Remind later';
    default:
      return 'Open';
  }
}
