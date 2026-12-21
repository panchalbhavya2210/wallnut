import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { toast, useUiStore } from '@/stores/ui.store';
import { AppBar } from './ui/primitives';
import { AppText } from './ui/text';
import { HeaderMenuButton } from './HeaderMenuButton';

/**
 * Root-screen toolbar (DESIGN.md §06, §08): the drawer affordance leads, the
 * title flexes, and at most two trailing actions sit at 48 dp each. Actions are
 * rendered in priority order and any extras are dropped from the toolbar (screens
 * should pass no more than two).
 */
export function AppHeader({
  title,
  brand,
  subtitle,
  onSearch,
  reviewCount = 0,
  onFilter,
  right,
  sticky,
  showPrivacy,
  showBell,
}: {
  /** Page title — ignored when `brand` is set. */
  title?: string;
  /** Renders the Wallnut mark + wordmark instead of a title. */
  brand?: boolean;
  subtitle?: string;
  onSearch?: () => void;
  /** Review/attention count for the Inbox bell. */
  reviewCount?: number;
  onFilter?: () => void;
  right?: React.ReactNode;
  /** Keeps the canvas background while the page scrolls behind it. */
  sticky?: boolean;
  /** Explicit privacy-mode eye action (Home toolbar contract). */
  showPrivacy?: boolean;
  /** Show the Inbox bell (opens the notification panel). */
  showBell?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const hideAmounts = useSettingsStore((state) => state.security.hideAmounts);
  const updateSettings = useSettingsStore((state) => state.update);

  const togglePrivacy = () => {
    const next = !hideAmounts;
    updateSettings('security', { hideAmounts: next });
    toast.show(next ? 'Amounts hidden' : 'Amounts visible');
  };

  // Keep the contract's maximum of two trailing actions. Priority follows each
  // screen's primary job; extra actions are omitted rather than overflowing on
  // narrow screens. Root gets the drawer affordance as the leading action.
  const actions: React.ReactNode[] = [];
  if (right) actions.push(right);
  if (showPrivacy) {
    actions.push(
      <ToolbarAction
        key="privacy"
        icon={hideAmounts ? 'eye-off-outline' : 'eye-outline'}
        label={hideAmounts ? 'Show amounts' : 'Hide amounts'}
        onPress={togglePrivacy}
        active={hideAmounts}
      />,
    );
  }
  if (showBell) actions.push(<HeaderBell key="bell" count={reviewCount} />);
  if (onSearch) actions.push(<ToolbarAction key="search" icon="search-outline" label="Search transactions" onPress={onSearch} />);
  if (onFilter) actions.push(<ToolbarAction key="filter" icon="options-outline" label="Filters" onPress={onFilter} />);

  return (
    <AppBar
      leading={<HeaderMenuButton />}
      title={title}
      subtitle={subtitle}
      brand={
        brand ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
            <Image
              source={theme.mode === 'dark' ? require('../../assets/images/logo-mark-dark.png') : require('../../assets/images/logo-mark-light.png')}
              style={{ width: 24, height: 24 }}
              resizeMode="contain"
            />
            <AppText variant="title" style={{ color: d.color.ink }}>
              Wallnut
            </AppText>
          </View>
        ) : undefined
      }
      actions={actions.slice(0, 2)}
      style={sticky ? { backgroundColor: d.color.canvas } : undefined}
    />
  );
}

function ToolbarAction({
  icon,
  onPress,
  label,
  active,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  active?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ checked: active }}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? d.color.focal : pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name={icon} size={d.size.iconToolbar} color={active ? d.color.onFocal : d.color.ink} />
    </Pressable>
  );
}

export function HeaderBell({ count = 0 }: { count?: number }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={() => useUiStore.getState().openNotifications()}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${count} notifications need attention` : 'Notifications'}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name="notifications-outline" size={d.size.iconToolbar} color={d.color.ink} />
      {count > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            backgroundColor: d.color.expense,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppText variant="caption" style={{ color: d.color.onExpense, fontSize: 11, lineHeight: 14 }}>
            {count > 9 ? '9+' : count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Primary view tabs (sentence case, 48 dp targets, underline active view).
 */
export function TopTabs<T extends string>({
  tabs,
  value,
  onChange,
  style,
}: {
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: object;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={{ gap: d.space.section }}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            onPress={() => onChange(tab.value)}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
            <AppText
              variant="action"
              style={{
                color: active ? d.color.ink : d.color.mutedInk,
                fontFamily: active ? d.type.action.fontFamily : d.type.row.fontFamily,
              }}>
              {tab.label}
            </AppText>
            <View
              style={{
                height: 2,
                borderRadius: 2,
                marginTop: d.space.tight,
                backgroundColor: active ? d.color.primary : 'transparent',
              }}
            />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Toolbar action button (48 dp target) used by root screen headers. */
export function RoundIconButton({
  icon,
  onPress,
  label,
  tone = 'neutral',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  tone?: 'neutral' | 'accent';
}) {
  const theme = useTheme();
  const d = theme.design;
  const accent = tone === 'accent';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: accent ? d.color.primary : pressed ? d.color.pressed : d.color.mutedSurface,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Ionicons name={icon} size={d.size.iconToolbar} color={accent ? d.color.onPrimary : d.color.ink} />
    </Pressable>
  );
}
