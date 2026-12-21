import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme';
import { BottomSheet } from '@/components/ui/sheets';
import { AppText } from '@/components/ui/text';
import { Row } from '@/components/ui/layout';

/**
 * Quick-add sheet (the bottom-bar Add control) and the legacy floating helper.
 * DESIGN.md §07: a short contextual task in a bottom sheet with one purpose,
 * one scroll owner and a visible close. No gradients, no floating islands.
 */

const PRIMARY_ACTIONS = [
  { label: 'Expense', icon: 'arrow-up-circle-outline' as const, href: '/transaction/new?type=expense', tintKey: 'expense' as const },
  { label: 'Income', icon: 'arrow-down-circle-outline' as const, href: '/transaction/new?type=income', tintKey: 'income' as const },
  { label: 'Transfer', icon: 'swap-horizontal-outline' as const, href: '/transaction/new?type=transfer', tintKey: 'primary' as const },
];

const SECONDARY_ACTIONS = [
  { label: 'Lend money', subtitle: 'Track money someone owes you', icon: 'person-add-outline' as const, href: '/debt/new?direction=lent' },
  { label: 'Borrow money', subtitle: 'Track money you owe someone', icon: 'person-remove-outline' as const, href: '/debt/new?direction=borrowed' },
  { label: 'Shared expense', subtitle: 'Split a bill and track who owes whom', icon: 'people-circle-outline' as const, href: '/shared/expense/new' },
  { label: 'Goal contribution', subtitle: 'Move money toward a savings goal', icon: 'flag-outline' as const, href: '/goals?action=contribute' },
  { label: 'Balance adjustment', subtitle: 'Correct an account balance', icon: 'options-outline' as const, href: '/adjust' },
  { label: 'Quick templates', subtitle: 'Reuse a frequent transaction', icon: 'flash-outline' as const, href: '/templates' },
];

/** Legacy floating Add helper retained for API compatibility; not rendered by the shell. */
export function QuickAddFab({ bottomOffset = 0, hidden = false }: { bottomOffset?: number; hidden?: boolean }) {
  const theme = useTheme();
  const d = theme.design;
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  if (hidden) return null;

  return (
    <>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          style={({ pressed }) => ({
            position: 'absolute',
            width: d.size.addDiameter,
            height: d.size.addDiameter,
            borderRadius: d.size.addDiameter / 2,
            right: Math.max(insets.right, 16),
            bottom: Math.max(insets.bottom, 12) + 14 + bottomOffset,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: d.color.primary,
            opacity: pressed ? 0.82 : 1,
          })}>
          <Ionicons name="add" size={d.size.iconFab} color={d.color.onPrimary} />
        </Pressable>
      </View>
      <QuickAddSheet
        visible={open}
        onClose={() => setOpen(false)}
        onNavigate={(href) => {
          setOpen(false);
          router.push(href as never);
        }}
      />
    </>
  );
}

export function QuickAddSheet({
  visible,
  onClose,
  onNavigate,
}: {
  visible: boolean;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;

  return (
    <BottomSheet visible={visible} onClose={onClose} title="New">
      <View style={{ gap: d.space.section }}>
        <Pressable
          onPress={() => onNavigate('/quick-entry')}
          accessibilityRole="button"
          accessibilityLabel="Ask Wallnut quick entry"
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.item,
            minHeight: 64,
            padding: d.space.item,
            borderRadius: d.shape.input,
            backgroundColor: d.color.focal,
            opacity: pressed ? 0.85 : 1,
          })}>
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: d.color.onFocal,
            }}>
            <Ionicons name="sparkles" size={d.size.iconRow} color={d.color.focal} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
            <AppText variant="row" style={{ color: d.color.onFocal }}>
              Ask Wallnut
            </AppText>
            <AppText variant="meta" style={{ color: d.color.onFocal }}>
              “Spent 450 at Zomato” — AI interprets, you confirm
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={d.color.onFocal} />
        </Pressable>

        <Row gap="sm">
          {PRIMARY_ACTIONS.map((action) => {
            const tint =
              action.tintKey === 'expense'
                ? d.color.expense
                : action.tintKey === 'income'
                  ? d.color.income
                  : d.color.primary;
            return (
              <Pressable
                key={action.label}
                onPress={() => onNavigate(action.href)}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 84,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: d.space.related,
                  paddingVertical: d.space.item,
                  borderRadius: d.shape.input,
                  backgroundColor: d.color.mutedSurface,
                  opacity: pressed ? 0.78 : 1,
                })}>
                <Ionicons name={action.icon} size={d.size.iconToolbar} color={tint} />
                <AppText variant="action" style={{ color: d.color.ink }}>
                  {action.label}
                </AppText>
              </Pressable>
            );
          })}
        </Row>

        <View>
          {SECONDARY_ACTIONS.map((action, index) => (
            <Pressable
              key={action.label}
              onPress={() => onNavigate(action.href)}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.size.ledgerRowGap,
                minHeight: 56,
                paddingVertical: d.space.item,
                borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: d.color.divider,
                opacity: pressed ? 0.72 : 1,
              })}>
              <View
                style={{
                  width: d.size.ledgerIcon,
                  height: d.size.ledgerIcon,
                  borderRadius: d.shape.categoryTile,
                  backgroundColor: d.color.mutedSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Ionicons name={action.icon} size={d.size.iconRow} color={d.color.mutedInk} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  {action.label}
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {action.subtitle}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={d.color.mutedInk} />
            </Pressable>
          ))}
        </View>
      </View>
    </BottomSheet>
  );
}
