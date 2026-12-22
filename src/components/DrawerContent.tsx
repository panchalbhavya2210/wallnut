import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDrawerStatus, type DrawerContentComponentProps } from 'expo-router/drawer';

import { useTheme, type Theme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { AppText } from './ui/text';
import { useMoney } from '@/hooks/useMoney';
import { getNetWorthSummary } from '@/services/analytics.service';
import { useDbStore } from '@/stores/db.store';
import { useSettingsStore } from '@/stores/settings.store';
import { useUiStore } from '@/stores/ui.store';
import { perf } from '@/utils/perf';
import type { IconName } from './ui/layout';

/**
 * Drawer menu — the app's navigation hub. A searchable, grouped index of every
 * destination, with the net-worth summary near the top. It is shared by the
 * in-shell drawer and the root-level overlay (GlobalDrawer), so pushed screens
 * get the same menu without losing their place in the stack.
 */

export interface DrawerDestination {
  label: string;
  detail?: string;
  icon: IconName;
  /** Drawer screen name (navigates in place) or href (pushes). */
  screen?: string;
  href?: string;
  keywords: string;
}

interface DestinationGroup {
  title: string;
  items: DrawerDestination[];
}

const GROUPS: DestinationGroup[] = [
  {
    title: 'Overview',
    items: [
      { label: 'Home', detail: 'Balance, actions and recent activity', icon: 'home-outline', screen: 'index', href: '/', keywords: 'home dashboard widgets overview' },
      { label: 'Transactions', detail: 'Full ledger, search and filters', icon: 'receipt-outline', screen: 'transactions', href: '/transactions', keywords: 'records ledger history search' },
      { label: 'Budgets', detail: 'Category limits and pace', icon: 'pie-chart-outline', screen: 'budgets', href: '/budgets', keywords: 'limits spending safe to spend category' },
      { label: 'Insights', detail: 'Spending, categories and merchants', icon: 'stats-chart-outline', screen: 'analytics', href: '/analytics', keywords: 'charts stats reports insights analytics trends merchants' },
    ],
  },
  {
    title: 'Money',
    items: [
      { label: 'Accounts', icon: 'wallet-outline', href: '/accounts', keywords: 'balance bank cash credit card wallet groups reconcile' },
      { label: 'Goals', icon: 'flag-outline', href: '/goals', keywords: 'savings target contribute' },
      { label: 'Money owed', icon: 'people-outline', href: '/debts', keywords: 'lending debt loan borrowed person owed' },
      { label: 'Shared expenses', icon: 'people-circle-outline', href: '/shared', keywords: 'split splitwise group trip settle share bill' },
      { label: 'Recurring & subscriptions', icon: 'repeat-outline', href: '/recurring', keywords: 'bills planned payments subscription salary rent' },
      { label: 'Subscriptions', detail: 'Yearly cost and price changes', icon: 'card-outline', href: '/subscriptions', keywords: 'subscriptions price increase yearly cost review duplicates lapsed' },
      { label: 'Financial Sandbox', detail: 'What-if projections, ledger untouched', icon: 'flask-outline', href: '/sandbox', keywords: 'sandbox what if simulate scenario projection job loss loan purchase move city' },
      { label: 'Installments', icon: 'layers-outline', href: '/installments', keywords: 'emi monthly charges split purchase' },
      { label: 'Investments', icon: 'trending-up-outline', href: '/investments', keywords: 'portfolio stocks mutual funds gains' },
      { label: 'Shopping lists', icon: 'basket-outline', href: '/shopping', keywords: 'groceries shopping items prices list record' },
    ],
  },
  {
    title: 'Understand',
    items: [
      { label: 'Categories', icon: 'pricetag-outline', href: '/categories', keywords: 'category name colour icon budget uncategorised' },
      { label: 'Merchant names', detail: 'Clean up how banks write shops', icon: 'storefront-outline', href: '/merchants', keywords: 'merchants aliases stores names normalise' },
      { label: 'Category trends', detail: 'Month-on-month by category', icon: 'bar-chart-outline', href: '/category-trends', keywords: 'category month over month monthly compare trends spending growth' },
      { label: 'Personal inflation', detail: 'Your own cost of living', icon: 'pulse-outline', href: '/inflation', keywords: 'inflation price increases cost of living basket receipts groceries' },
      { label: 'Financial autopsy', detail: 'Why your savings moved', icon: 'compass-outline', href: '/autopsy', keywords: 'autopsy why savings changed variance month factor waterfall' },
      { label: 'Time & money', detail: 'Purchases in working hours', icon: 'time-outline', href: '/time', keywords: 'time working hours salary hourly rate afford work' },
      { label: 'Survival mode', detail: 'How long cash lasts without income', icon: 'shield-outline', href: '/survival', keywords: 'survival runway emergency fund job loss cash days essentials' },
      { label: 'Reports', icon: 'document-text-outline', href: '/reports', keywords: 'cash flow monthly review health summary' },
      { label: 'Financial Inbox', detail: 'What needs your attention', icon: 'mail-unread-outline', href: '/inbox', keywords: 'inbox attention review duplicates subscriptions suggestions unrestored' },
      { label: 'Review queue', icon: 'checkmark-done-outline', href: '/review', keywords: 'needs review duplicates uncategorised' },
      { label: 'Calendar', icon: 'calendar-outline', href: '/calendar', keywords: 'day month schedule bills' },
    ],
  },
  {
    title: 'Tools',
    items: [
      { label: 'Import & export', detail: 'CSV, JSON and backups', icon: 'swap-vertical-outline', href: '/data', keywords: 'backup restore csv json data export' },
      { label: 'Transaction rules', icon: 'git-branch-outline', href: '/rules', keywords: 'automation categorise rules' },
      { label: 'Quick templates', icon: 'flash-outline', href: '/templates', keywords: 'reuse frequent transaction shortcut' },
      { label: 'Tags', icon: 'pricetags-outline', href: '/tags', keywords: 'labels trip work tax' },
      { label: 'Financial Intelligence', detail: 'Ask about your money', icon: 'sparkles-outline', href: '/ai', keywords: 'ai assistant deepseek ask question intelligence' },
    ],
  },
  {
    title: 'App',
    items: [
      { label: 'Settings', icon: 'settings-outline', href: '/settings', keywords: 'appearance finance notifications security about preferences' },
      { label: 'Help & feedback', icon: 'help-circle-outline', href: '/settings/about', keywords: 'help about feedback version support' },
    ],
  },
];

function isFocused(destination: DrawerDestination, pathname: string): boolean {
  if (!destination.href) return false;
  if (destination.href === '/') return pathname === '/' || pathname === '/index';
  return pathname === destination.href || pathname.startsWith(`${destination.href}/`);
}

interface DrawerSummary {
  netWorth: number;
  count: number;
}

/**
 * The drawer's net-worth snapshot is prefetched while the app is idle and kept
 * warm across drawer opens. Opening the drawer must never start a database
 * query during the slide animation.
 */
let drawerSummary: DrawerSummary | null = null;
let drawerSummaryRevision: number | null = null;
let drawerSummaryRequest: Promise<DrawerSummary> | null = null;
let drawerSummaryRequestRevision: number | null = null;
let drawerSummaryScopeVersion: number | null = null;

const DRAWER_SCOPES = ['accounts', 'transactions', 'debts', 'shared'] as const;

function loadDrawerSummary(): Promise<DrawerSummary> {
  const revision = useDbStore.getState().revision;
  const scopeVersion = useDbStore.getState().domainVersions.accounts
    + useDbStore.getState().domainVersions.transactions
    + useDbStore.getState().domainVersions.debts
    + useDbStore.getState().domainVersions.shared;
  if (drawerSummary && drawerSummaryRevision === revision && drawerSummaryScopeVersion === scopeVersion) {
    return Promise.resolve(drawerSummary);
  }
  if (drawerSummaryRequest && drawerSummaryRequestRevision === revision) return drawerSummaryRequest;
  const stop = perf.timer('drawer.summaryLoad', 'query');
  const request = getNetWorthSummary()
    .then((summary) => {
      const next = { netWorth: summary.netWorth, count: summary.accounts.length };
      drawerSummary = next;
      drawerSummaryRevision = revision;
      drawerSummaryScopeVersion = scopeVersion;
      return next;
    })
    .finally(() => {
      if (drawerSummaryRequest === request) {
        drawerSummaryRequest = null;
        drawerSummaryRequestRevision = null;
      }
      stop();
    });
  drawerSummaryRequest = request;
  drawerSummaryRequestRevision = revision;
  return request;
}

/** Called while the drawer is closed so opening it never starts SQLite work. */
export function prefetchDrawerSummary(): void {
  void loadDrawerSummary().catch(() => undefined);
}

function useDrawerSummary(active: boolean): DrawerSummary | null {
  const revision = useDbStore((state) => state.revision);
  const scopeVersion = useDbStore(
    (state) => DRAWER_SCOPES.reduce((sum, domain) => sum + (state.domainVersions[domain] ?? 0), 0),
  );
  const [summary, setSummary] = useState<DrawerSummary | null>(() =>
    drawerSummary && drawerSummaryRevision === revision && drawerSummaryScopeVersion === scopeVersion ? drawerSummary : null,
  );

  useEffect(() => {
    const cachedFresh =
      drawerSummary !== null && drawerSummaryRevision === revision && drawerSummaryScopeVersion === scopeVersion;
    if (cachedFresh) return;
    // While the menu is open and cached, never start a query: a write elsewhere
    // must not turn into jank in the middle of the slide. If the cache is cold
    // or stale when the drawer opens, wait past the 260 ms slide before reading.
    let cancelled = false;
    const delay = active ? 300 : 450;
    const timer = setTimeout(() => {
      void loadDrawerSummary()
        .then((next) => {
          if (!cancelled) setSummary(next);
        })
        .catch(() => undefined);
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, revision, scopeVersion]);

  const cachedFresh =
    drawerSummary !== null && drawerSummaryRevision === revision && drawerSummaryScopeVersion === scopeVersion;
  return cachedFresh ? drawerSummary : summary;
}

export function DrawerMenu({
  active,
  onNavigate,
  onClose,
}: {
  active: boolean;
  onNavigate: (destination: DrawerDestination) => void;
  /** Present when the menu is the root overlay, where an explicit close is needed. */
  onClose?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const insets = useSafeAreaInsets();
  const money = useMoney();
  const pathname = usePathname();
  const [search, setSearch] = useState('');
  const userName = useSettingsStore((state) => state.general.userName);
  const summary = useDrawerSummary(active);

  const query = search.trim().toLowerCase();
  const groups = useMemo(() => {
    if (!query) return GROUPS;
    return GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          (item.detail ?? '').toLowerCase().includes(query) ||
          item.keywords.includes(query),
      ),
    })).filter((group) => group.items.length > 0);
  }, [query]);

  return (
    <View style={{ flex: 1, backgroundColor: d.color.canvas, paddingTop: insets.top }}>
      {/* Brand + close */}
      <View
        style={{
          paddingHorizontal: d.space.block,
          paddingTop: d.space.item,
          paddingBottom: d.space.related,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: d.space.related,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flex: 1, minWidth: 0 }}>
          <Image
            source={theme.mode === 'dark' ? require('../../assets/images/logo-mark-dark.png') : require('../../assets/images/logo-mark-light.png')}
            style={{ width: 28, height: 28 }}
            resizeMode="contain"
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="title" style={{ color: d.color.ink }}>
              Wallnut
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
              {userName ? `Signed for ${userName}` : 'Local-first finance'}
            </AppText>
          </View>
        </View>
        {onClose ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={({ pressed }) => ({
              width: d.size.touchTarget,
              height: d.size.touchTarget,
              borderRadius: d.shape.input,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? d.color.pressed : 'transparent',
            })}>
            <Ionicons name="close" size={d.size.iconToolbar} color={d.color.ink} />
          </Pressable>
        ) : null}
      </View>

      {/* Search at top */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          marginHorizontal: d.space.block,
          paddingLeft: d.size.fieldHorizontalInset,
          paddingRight: d.space.tight,
          minHeight: 52,
          backgroundColor: d.color.mutedSurface,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
        }}>
        <Ionicons name="search" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search settings & tools"
          placeholderTextColor={d.color.mutedInk}
          autoCorrect={false}
          accessibilityLabel="Search destinations"
          style={{
            flex: 1,
            paddingVertical: 0,
            color: d.color.ink,
            fontFamily: d.type.body.fontFamily,
            fontSize: d.type.body.fontSize,
            lineHeight: d.type.body.lineHeight,
          }}
        />
        {search ? (
          <Pressable
            onPress={() => setSearch('')}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} />
          </Pressable>
        ) : null}
      </View>

      {/* Net worth summary (plain row, no nested card) */}
      <Pressable
        onPress={() => onNavigate({ label: 'Accounts', icon: 'wallet-outline', href: '/accounts', keywords: '' })}
        accessibilityRole="button"
        accessibilityLabel={summary ? `Net worth ${money.format(summary.netWorth)}, ${summary.count} accounts` : 'Net worth, tap to manage accounts'}
        style={({ pressed }) => ({
          marginHorizontal: d.space.block,
          marginTop: d.space.related,
          paddingVertical: d.space.item,
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          borderBottomWidth: 1,
          borderBottomColor: d.color.divider,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Net worth
          </AppText>
          <AppText variant="metric" style={{ color: d.color.ink }}>
            {summary ? money.format(summary.netWorth) : '—'}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {summary
              ? `${summary.count} account${summary.count === 1 ? '' : 's'} · tap to manage`
              : 'Preparing your summary…'}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} />
      </Pressable>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + d.space.section }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {groups.map((group) => (
          <View key={group.title} style={{ marginTop: d.space.section }}>
            <AppText
              variant="section"
              style={{
                color: d.color.ink,
                paddingHorizontal: d.space.block,
                marginBottom: d.space.related,
              }}>
              {group.title}
            </AppText>
            {group.items.map((destination) => (
              <DrawerRow
                key={destination.label}
                destination={destination}
                focused={isFocused(destination, pathname)}
                theme={theme}
                onPress={onNavigate}
              />
            ))}
          </View>
        ))}

        {groups.length === 0 ? (
          <View style={{ alignItems: 'center', padding: d.space.section, gap: d.space.related }}>
            <Ionicons name="search" size={d.size.iconRow} color={d.color.mutedInk} />
            <AppText variant="body" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
              Nothing matches “{search}”.
            </AppText>
            <Pressable
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
              <AppText variant="action" style={{ color: d.color.primary }}>
                Clear search
              </AppText>
            </Pressable>
          </View>
        ) : null}

        <View style={{ alignItems: 'center', gap: d.space.micro, paddingTop: d.space.section, paddingHorizontal: d.space.block }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Wallnut · v1.0
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
            Your data never leaves this device.
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}

/** Routes that live inside the drawer shell (not pushed on the root stack). */
const DRAWER_SHELL_ROUTES = new Set(['/', '/transactions', '/budgets', '/analytics']);

export function WallnutDrawerContent(props: DrawerContentComponentProps) {
  const status = useDrawerStatus();
  const pathname = usePathname();
  const { navigate, closeDrawer } = props.navigation;

  useEffect(() => {
    useUiStore.getState().setNativeDrawerOpen(status === 'open');
    return () => useUiStore.getState().setNativeDrawerOpen(false);
  }, [status]);

  const go = useCallback(
    (destination: DrawerDestination) => {
      if (destination.screen) {
        navigate(destination.screen as never);
        closeDrawer();
        return;
      }
      if (!destination.href) return;
      closeDrawer();
      if (pathname === destination.href) return;
      if (DRAWER_SHELL_ROUTES.has(destination.href)) {
        router.dismissTo(destination.href as never);
        return;
      }
      router.navigate(destination.href as never);
    },
    [navigate, closeDrawer, pathname],
  );

  return <DrawerMenu active={status === 'open'} onNavigate={go} />;
}

/**
 * One destination row. Memoized: re-rendering ~50 rows inside the open
 * animation was the other half of the slow drawer.
 */
const DrawerRow = React.memo(function DrawerRow({
  destination,
  focused,
  theme,
  onPress,
}: {
  destination: DrawerDestination;
  focused: boolean;
  theme: Theme;
  onPress: (destination: DrawerDestination) => void;
}) {
  const d = theme.design;
  const tint = focused ? d.color.onFocal : d.color.mutedInk;
  const label = focused ? d.color.onFocal : d.color.ink;
  const detail = focused ? d.color.onFocal : d.color.mutedInk;
  return (
    <Pressable
      onPress={() => onPress(destination)}
      accessibilityRole="button"
      accessibilityLabel={destination.detail ? `${destination.label}, ${destination.detail}` : destination.label}
      accessibilityState={{ selected: focused }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        minHeight: destination.detail ? 64 : 56,
        paddingVertical: d.space.related,
        paddingHorizontal: d.space.related,
        marginHorizontal: d.space.block,
        borderRadius: d.shape.input,
        backgroundColor: focused ? d.color.focal : pressed ? d.color.pressed : 'transparent',
      })}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: focused ? hexToRgba(d.color.onFocal, 0.12) : d.color.mutedSurface,
        }}>
        <Ionicons name={destination.icon} size={d.size.iconRow} color={tint} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" style={{ color: label }} numberOfLines={1}>
          {destination.label}
        </AppText>
        {destination.detail ? (
          <AppText variant="meta" style={{ color: detail }} numberOfLines={1}>
            {destination.detail}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
});
