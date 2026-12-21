import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { toast, useUiStore } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import {
  BOTTOM_NAV_HEIGHT,
  isPrimaryRoute,
  primaryTabForPath,
  type PrimaryTabKey,
} from '@/utils/routes';
import { AppText } from './ui/text';
import { QuickAddSheet } from './QuickAdd';
import type { IconName } from './ui/layout';

interface NavTab {
  key: PrimaryTabKey;
  label: string;
  shortLabel: string;
  fullLabel: string;
  icon: IconName;
  activeIcon: IconName;
  href: string;
}

const TABS: NavTab[] = [
  {
    key: 'home',
    label: 'Home',
    shortLabel: 'Home',
    fullLabel: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
    href: '/',
  },
  {
    key: 'transactions',
    label: 'Transactions',
    shortLabel: 'Records',
    fullLabel: 'Transactions',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
    href: '/transactions',
  },
  {
    key: 'budgets',
    label: 'Budgets',
    shortLabel: 'Budgets',
    fullLabel: 'Budgets',
    icon: 'wallet-outline',
    activeIcon: 'wallet',
    href: '/budgets',
  },
  {
    key: 'insights',
    label: 'Insights',
    shortLabel: 'Insights',
    fullLabel: 'Insights',
    icon: 'stats-chart-outline',
    activeIcon: 'stats-chart',
    href: '/analytics',
  },
];

/**
 * Persistent bottom navigation (DESIGN.md §06).
 *
 * - Bar minimum 72 dp + system inset (84 dp content height reserves the Add
 *   control's 56 dp slot plus its caption).
 * - Every item owns at least 48×48 with a 24 dp icon, 4 dp gap and caption.
 * - Full six controls fit from ~600 dp; below that More moves to the drawer and
 *   the four destinations + Add remain. Below 480 dp the approved short label
 *   “Records” replaces “Transactions”. At large effective text scale only the
 *   active destination keeps a visible label; all items keep full accessible
 *   names and a long-press name hint.
 * - The raised Add control is a 56 dp circle in its own reserved slot.
 */
export function BottomNav() {
  const theme = useTheme();
  const d = theme.design;
  const insets = useSafeAreaInsets();
  const layout = useDesignLayout();
  const pathname = usePathname();
  const { width: windowWidth, fontScale: systemFontScale } = useWindowDimensions();
  const nativeDrawerOpen = useUiStore((state) => state.nativeDrawerOpen);
  const overlayDrawerOpen = useUiStore((state) => state.drawerOpen);
  const storedTab = useUiStore((state) => state.activeTabKey);
  const setActiveTabKey = useUiStore((state) => state.setActiveTabKey);
  const appFontScale = useSettingsStore((state) => state.appearance.fontScale);

  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const pathTab = primaryTabForPath(pathname);
  const activeKey = pathTab ?? storedTab;
  useEffect(() => {
    if (pathTab && pathTab !== storedTab) setActiveTabKey(pathTab);
  }, [pathTab, storedTab, setActiveTabKey]);

  const effectiveWidth = measuredWidth || Math.max(0, windowWidth - layout.gutter * 2);
  const showMore = effectiveWidth >= 540;
  const useShortLabels = effectiveWidth < 440;
  const appScale = appFontScale === 'large' ? 1.08 : appFontScale === 'xlarge' ? 1.16 : 1;
  const effectiveTextScale = (systemFontScale || 1) * appScale;
  const activeLabelOnly = effectiveTextScale > 1.2;

  const inShell = isPrimaryRoute(pathname);
  const goTab = (href: string) => {
    if (inShell) router.navigate(href as never);
    else router.dismissTo(href as never);
  };
  const openMore = () => {
    const ui = useUiStore.getState();
    if (ui.drawerOpen) ui.closeDrawer();
    else ui.openDrawer();
  };

  const renderTab = (tab: NavTab) => {
    const active = activeKey === tab.key;
    const visibleLabel = tab.shortLabel === 'Records' && !useShortLabels ? tab.label : useShortLabels ? tab.shortLabel : tab.label;
    const showLabel = active || !activeLabelOnly;
    return (
      <Pressable
        key={tab.key}
        onPress={() => goTab(tab.href)}
        onLongPress={activeLabelOnly ? () => toast.show(tab.fullLabel) : undefined}
        accessibilityRole="button"
        accessibilityLabel={tab.fullLabel}
        accessibilityHint={activeLabelOnly ? 'Long-press shows the label' : undefined}
        accessibilityState={{ selected: active }}
        android_ripple={{ color: d.color.ripple, borderless: true }}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: d.size.touchTarget,
          minHeight: d.size.navBar,
          alignItems: 'center',
          justifyContent: 'center',
          gap: d.space.tight,
          opacity: pressed ? 0.72 : 1,
          ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
        })}>
        <View
          style={{
            width: 56,
            height: 32,
            borderRadius: d.shape.chip,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: active ? d.color.focal : 'transparent',
          }}>
          <Ionicons
            name={active ? tab.activeIcon : tab.icon}
            size={d.size.iconToolbar}
            color={active ? d.color.onFocal : d.color.mutedInk}
          />
        </View>
        {showLabel ? (
          <AppText
            variant="caption"
            numberOfLines={1}
            style={{ ...d.type.caption, color: active ? d.color.ink : d.color.mutedInk }}>
            {visibleLabel}
          </AppText>
        ) : null}
      </Pressable>
    );
  };

  const addButton = (
    <Pressable
      key="add"
      onPress={() => setQuickAddOpen(true)}
      accessibilityRole="button"
      accessibilityLabel="Add transaction"
      accessibilityHint="Add an expense, income, transfer or shared expense"
      accessibilityState={{ expanded: quickAddOpen }}
      android_ripple={{ color: d.color.ripple, borderless: true }}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: d.size.touchTarget,
        minHeight: d.size.navBar,
        alignItems: 'center',
        justifyContent: 'center',
        gap: d.space.tight,
        opacity: pressed ? 0.82 : 1,
        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
      })}>
      <View
        style={{
          width: d.size.addDiameter,
          height: d.size.addDiameter,
          borderRadius: d.size.addDiameter / 2,
          backgroundColor: d.color.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Ionicons name="add" size={d.size.iconFab} color={d.color.onPrimary} />
      </View>
      {activeLabelOnly ? null : (
        <AppText variant="caption" numberOfLines={1} style={{ ...d.type.caption, color: d.color.ink }}>
          Add
        </AppText>
      )}
    </Pressable>
  );

  const moreButton = showMore ? (
    <Pressable
      key="more"
      onPress={openMore}
      accessibilityRole="button"
      accessibilityLabel="More destinations"
      accessibilityState={{ selected: overlayDrawerOpen || nativeDrawerOpen, expanded: overlayDrawerOpen }}
      android_ripple={{ color: d.color.ripple, borderless: true }}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: d.size.touchTarget,
        minHeight: d.size.navBar,
        alignItems: 'center',
        justifyContent: 'center',
        gap: d.space.tight,
        opacity: pressed ? 0.72 : 1,
        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
      })}>
      <View
        style={{
          width: 56,
          height: 32,
          borderRadius: d.shape.chip,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: overlayDrawerOpen || nativeDrawerOpen ? d.color.focal : 'transparent',
        }}>
        <Ionicons
          name={overlayDrawerOpen || nativeDrawerOpen ? 'grid' : 'grid-outline'}
          size={d.size.iconToolbar}
          color={overlayDrawerOpen || nativeDrawerOpen ? d.color.onFocal : d.color.mutedInk}
        />
      </View>
      {activeLabelOnly ? null : (
        <AppText variant="caption" numberOfLines={1} style={{ ...d.type.caption, color: d.color.ink }}>
          More
        </AppText>
      )}
    </Pressable>
  ) : null;

  return (
    <>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: d.color.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: d.color.divider,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}>
        <View
          onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}
          style={{
            height: BOTTOM_NAV_HEIGHT,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: layout.gutter,
          }}>
          {renderTab(TABS[0]!)}
          {renderTab(TABS[1]!)}
          {addButton}
          {renderTab(TABS[2]!)}
          {renderTab(TABS[3]!)}
          {moreButton}
        </View>
      </View>

      <QuickAddSheet
        visible={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onNavigate={(href) => {
          setQuickAddOpen(false);
          router.push(href as never);
        }}
      />
    </>
  );
}
