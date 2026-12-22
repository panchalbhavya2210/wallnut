import React from 'react';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ListRow, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { useSettingsStore } from '@/stores/settings.store';

/**
 * Settings hub — Preferences template (DESIGN.md §06/§08): plain grouped rows
 * directly on the canvas with the current value on the trailing edge and a
 * chevron only on navigation rows. Every row changes real behaviour.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const general = useSettingsStore((state) => state.general);
  const appearance = useSettingsStore((state) => state.appearance);
  const dashboard = useSettingsStore((state) => state.dashboard);
  const charts = useSettingsStore((state) => state.charts);
  const ai = useSettingsStore((state) => state.ai);
  const widgets = useSettingsStore((state) => state.widgets);
  const timeCurrency = useSettingsStore((state) => state.timeCurrency);

  const themeLabel = appearance.theme === 'system' ? 'System' : appearance.theme === 'dark' ? 'Dark' : 'Light';
  const cornerLabel = appearance.cornerStyle === 'boxy' ? 'Boxy' : 'Round';

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Settings"
        subtitle={`${general.currency} · ${themeLabel} · ${cornerLabel} corners`}
      />

      <ListGroup title="Personalise" style={{ marginBottom: layout.sectionGap }}>
        <ListRow
          title="Theme & colours"
          subtitle="Dark mode, primary colour, semantic colours, shape and text"
          icon="color-palette-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {themeLabel}
            </AppText>
          }
          onPress={() => router.push('/settings/appearance')}
          chevron
        />
        <ListRow
          title="Charts"
          subtitle="Style, colours, grid, averages, animation and point budget"
          icon="stats-chart-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {`${charts.trendStyle === 'bar' ? 'Bars' : charts.trendStyle === 'area' ? 'Area' : 'Line'} · ${
                charts.colorSource === 'category' ? 'Category' : 'Theme'
              }`}
            </AppText>
          }
          onPress={() => router.push('/settings/charts' as never)}
          chevron
        />
        <ListRow
          title="AI & Automation"
          subtitle="Quick entry, DeepSeek explanations, privacy"
          icon="sparkles-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {ai.enabled ? (ai.apiKey.trim() ? 'On' : 'Key needed') : 'Off'}
            </AppText>
          }
          onPress={() => router.push('/settings/ai' as never)}
          chevron
        />
        <ListRow
          title="Widgets"
          subtitle="Android home-screen widgets and privacy"
          icon="apps-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {widgets.enabled ? (widgets.showAmounts ? 'Amounts on' : 'Amounts hidden') : 'Off'}
            </AppText>
          }
          onPress={() => router.push('/settings/widgets' as never)}
          chevron
        />
        <ListRow
          title="Dashboard"
          subtitle="Widgets, order, sizes, presets"
          icon="grid-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {dashboard.density === 'compact' ? 'Compact' : 'Comfortable'}
            </AppText>
          }
          onPress={() => router.push('/settings/dashboard')}
          chevron
        />
        <ListRow
          title="Finance"
          subtitle="Currency, month start, default accounts"
          icon="calculator-outline"
          onPress={() => router.push('/settings/finance')}
          chevron
        />
        <ListRow
          title="Time-based currency"
          subtitle="Working time below amounts, income and work hours"
          icon="time-outline"
          value={
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {timeCurrency.enabled ? 'On' : 'Off'}
            </AppText>
          }
          onPress={() => router.push('/settings/time' as never)}
          chevron
        />
        <ListRow
          title="Transactions"
          subtitle="Grouping, icons, deletion confirmation"
          icon="receipt-outline"
          onPress={() => router.push('/settings/transactions')}
          chevron
        />
        <ListRow
          title="Notifications"
          subtitle="In-app reminders for bills, budgets, debts"
          icon="notifications-outline"
          onPress={() => router.push('/settings/notifications')}
          chevron
        />
      </ListGroup>

      <ListGroup title="Data & privacy">
        <ListRow
          title="Import, export & backup"
          icon="swap-vertical-outline"
          onPress={() => router.push('/data')}
          chevron
        />
        <ListRow
          title="Merchant names"
          subtitle="Group messy merchant strings"
          icon="storefront-outline"
          onPress={() => router.push('/merchants')}
          chevron
        />
        <ListRow
          title="App lock"
          subtitle="Fingerprint / face unlock on the Android app"
          icon="lock-closed-outline"
          onPress={() => router.push('/settings/security')}
          chevron
        />
        <ListRow
          title="About Wallnut"
          icon="information-circle-outline"
          onPress={() => router.push('/settings/about')}
          chevron
        />
      </ListGroup>
    </ScrollScreen>
  );
}
