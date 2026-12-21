import React, { useState } from 'react';
import { Platform, View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, LinkRow, SettingSwitch } from '@/components/ui/controls';
import { InfoBanner } from '@/components/ui/feedback';
import { PickerSheet } from '@/components/ui/sheets';
import { toast } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import { publishWidgetSnapshot } from '@/widgets/publish';
import { pinWallnutWidget } from '@/widgets/pin';
import { WIDGET_LABELS } from '@/widgets/defs';

/**
 * Settings → Widgets — Preferences template (DESIGN.md §06/§08).
 *
 * Widgets are registered home-screen only (the Android provider XML declares
 * `home_screen`), so financial amounts are never offered on the lock screen —
 * a build-time guarantee, hence the informational row instead of a fake toggle.
 */

const WIDGET_SETTING_TO_NAME: Record<string, string> = {
  snapshot: 'Snapshot',
  balance: 'Balance',
  upcoming: 'Upcoming',
  quickAdd: 'QuickAdd',
};

const DEFAULT_WIDGET_OPTIONS = [
  { value: 'snapshot', label: 'Safe to spend' },
  { value: 'balance', label: 'Net worth' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'quickAdd', label: 'Quick add' },
] as const;

type DefaultWidgetValue = (typeof DEFAULT_WIDGET_OPTIONS)[number]['value'];

const AVAILABLE_WIDGETS = [
  { name: 'Snapshot', detail: '2×2 · safe to spend, per-day figure and today’s spending' },
  { name: 'Balance', detail: '4×2 · net worth, available cash and safe to spend' },
  { name: 'Quick Add', detail: '4×2 · expense / income / transfer buttons and Ask Wallnut' },
  { name: 'Upcoming', detail: '4×2 · the next recurring bills and income' },
] as const;

export default function WidgetsSettingsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const widgets = useSettingsStore((state) => state.widgets);
  const updateWidgets = useSettingsStore((state) => state.update);
  const [pinning, setPinning] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const onAndroid = Platform.OS === 'android';
  const defaultWidgetLabel =
    DEFAULT_WIDGET_OPTIONS.find((option) => option.value === widgets.defaultWidget)?.label ?? 'Safe to spend';

  const pin = async () => {
    setPinning(true);
    try {
      const name = WIDGET_SETTING_TO_NAME[widgets.defaultWidget] ?? 'Snapshot';
      const accepted = await pinWallnutWidget(name);
      if (accepted) {
        toast.success(`Add ${WIDGET_LABELS[name as keyof typeof WIDGET_LABELS] ?? name} from the launcher prompt`);
        void publishWidgetSnapshot();
      } else {
        toast.show('This launcher has no pin prompt — add Wallnut from the widget picker instead');
      }
    } finally {
      setPinning(false);
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader title="Widgets" subtitle="Android home screen" />

      <View style={{ gap: layout.sectionGap }}>
        {!onAndroid ? (
          <InfoBanner message="Home-screen widgets are an Android feature and require the Android build (they do not work in Expo Go or on the web)." />
        ) : null}

        <ListGroup title="Widgets">
          <SettingSwitch
            title="Widgets enabled"
            subtitle="When off, added widgets show “Open Wallnut” instead of data"
            value={widgets.enabled}
            onValueChange={(value) => updateWidgets('widgets', { enabled: value })}
          />
          <SettingSwitch
            title="Show amounts"
            subtitle="Turn off to hide every figure on the home screen"
            value={widgets.showAmounts}
            onValueChange={(value) => updateWidgets('widgets', { showAmounts: value })}
          />
          <LinkRow
            title="Default widget"
            subtitle="Widget offered by Add to home screen"
            value={defaultWidgetLabel}
            onPress={() => setPickerOpen(true)}
          />
          {onAndroid ? (
            <View style={{ paddingVertical: d.space.item }}>
              <Button
                label={pinning ? 'Opening launcher…' : 'Add to home screen'}
                loading={pinning}
                onPress={() => void pin()}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          ) : null}
        </ListGroup>

        <ListGroup
          title="Available widgets"
          footer={
            <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
              Values refresh automatically whenever the ledger changes, on app start, and every 30 minutes from Android.
            </AppText>
          }>
          {AVAILABLE_WIDGETS.map((entry) => (
            <View key={entry.name} style={{ paddingVertical: d.space.item, gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                {entry.name}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {entry.detail}
              </AppText>
            </View>
          ))}
        </ListGroup>

        <ListGroup title="Privacy">
          <View style={{ paddingVertical: d.space.item, gap: d.space.tight }}>
            <AppText variant="row" style={{ color: d.color.ink }}>
              Lock screen
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Wallnut widgets are registered for the home screen only, so amounts are never shown on the lock screen. This is
              set when the app is installed and cannot be toggled at runtime — that is exactly why the setting is enforced,
              not faked.
            </AppText>
          </View>
        </ListGroup>
      </View>

      <PickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Default widget"
        items={DEFAULT_WIDGET_OPTIONS.map((option) => ({ id: option.value, label: option.label }))}
        selectedId={widgets.defaultWidget}
        onSelect={(item) => {
          updateWidgets('widgets', { defaultWidget: item.id as DefaultWidgetValue });
          setPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}
