import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { BottomSheet } from '@/components/ui/sheets';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { useQuery } from '@/hooks/useQuery';
import { getInbox } from '@/services/inbox.service';
import { countInboxItems, INBOX_PRIORITY_LABELS, type InboxItem } from '@/utils/inbox';
import { useSettingsStore } from '@/stores/settings.store';

/**
 * The notification panel behind the header bell (DESIGN.md §08 Inbox).
 *
 * It is not a second inbox: it surfaces the same derived attention queue
 * (review, upcoming bills, detected subscriptions, money owed), plus the daily
 * check-in, and hands each row to its real screen. Nothing is stored here.
 */
export function NotificationPanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Notifications" maxHeightRatio={0.82}>
      {visible ? <NotificationContent onClose={onClose} /> : null}
    </BottomSheet>
  );
}

function NotificationContent({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const dailyReminder = useSettingsStore((state) => state.notifications.dailyReminder);
  const query = useQuery(() => getInbox(), []);
  const items = query.data ?? [];
  const counts = countInboxItems(items);
  const visibleItems = items.slice(0, 6);

  const openItem = (item: InboxItem) => {
    onClose();
    if (item.href) router.push(item.href as never);
    else router.push('/inbox' as never);
  };

  return (
    <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
      <View style={{ flexDirection: 'row', gap: d.space.related }}>
        <SummaryPill label="Urgent" value={counts.urgent} tone={d.color.expense} />
        <SummaryPill label="Action" value={counts.action} tone={d.color.warning} />
        <SummaryPill label="Ideas" value={counts.suggestion} tone={d.color.primary} />
      </View>

      {dailyReminder ? (
        <Pressable
          onPress={() => {
            onClose();
            router.push('/transaction/new?type=expense' as never);
          }}
          accessibilityRole="button"
          accessibilityLabel="Today’s check-in. Add today’s spending while it is still fresh."
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.item,
            minHeight: 64,
            padding: d.space.block,
            borderRadius: d.shape.panel,
            backgroundColor: pressed ? d.color.primary : d.color.focal,
          })}>
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: d.color.primary,
            }}>
            <Ionicons name="add" size={d.size.iconRow} color={d.color.onPrimary} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
            <AppText variant="row" style={{ color: d.color.onFocal }}>
              Today’s check-in
            </AppText>
            <AppText variant="meta" style={{ color: d.color.onFocal }}>
              Add today’s spending while it is still fresh.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.onFocal} accessible={false} />
        </Pressable>
      ) : null}

      {query.loading && !query.data ? <LoadingBlock label="Checking what needs you…" /> : null}
      {!query.loading && visibleItems.length === 0 ? (
        <EmptyState
          compact
          title="Nothing needs you"
          message="Bills, reviews and suggestions will appear here the moment they do."
        />
      ) : null}

      {visibleItems.length > 0 ? (
        <View>
          {visibleItems.map((item, index) => (
            <React.Fragment key={item.id}>
              {index > 0 ? (
                <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
              ) : null}
              <Pressable
                onPress={() => openItem(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${INBOX_PRIORITY_LABELS[item.priority]}: ${item.detail}`}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: d.size.ledgerRowGap,
                  minHeight: d.size.ledgerRowTwoLine,
                  paddingVertical: d.space.item,
                  backgroundColor: pressed ? d.color.pressed : 'transparent',
                })}>
                <View
                  style={{
                    width: d.size.ledgerIcon,
                    height: d.size.ledgerIcon,
                    borderRadius: d.shape.categoryTile,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: d.color.mutedSurface,
                  }}>
                  <Ionicons name={item.icon as never} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                  <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                    {item.title}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={2}>
                    {INBOX_PRIORITY_LABELS[item.priority]} · {item.detail}
                  </AppText>
                </View>
                {item.amount !== null ? (
                  <MoneyText amount={item.amount} variant="money" tone={item.amount < 0 ? 'auto' : 'neutral'} showSign={item.amount !== 0} />
                ) : null}
                <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      ) : null}

      {items.length > visibleItems.length ? (
        <Pressable
          onPress={() => {
            onClose();
            router.push('/inbox' as never);
          }}
          accessibilityRole="button"
          accessibilityLabel={`See all ${items.length} in Financial Inbox`}
          style={{ minHeight: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
          <AppText variant="action" style={{ color: d.color.primary }}>
            See all {items.length} in Financial Inbox
          </AppText>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', gap: d.space.related }}>
        <Button
          label="Financial Inbox"
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          onPress={() => {
            onClose();
            router.push('/inbox' as never);
          }}
        />
        <Button
          label="Settings"
          variant="ghost"
          size="sm"
          style={{ flex: 1 }}
          onPress={() => {
            onClose();
            router.push('/settings/notifications' as never);
          }}
        />
      </View>
    </View>
  );
}

function SummaryPill({ label, value, tone }: { label: string; value: number; tone: string }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flex: 1,
        paddingVertical: d.space.item,
        paddingHorizontal: d.space.related,
        borderRadius: d.shape.input,
        backgroundColor: d.color.mutedSurface,
        gap: d.space.micro,
        alignItems: 'center',
      }}>
      <AppText variant="metric" style={{ color: tone }}>
        {value}
      </AppText>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {label}
      </AppText>
    </View>
  );
}
