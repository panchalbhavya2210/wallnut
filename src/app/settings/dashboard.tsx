import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { asc, eq } from 'drizzle-orm';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { AppText } from '@/components/ui/text';
import { Button, Chip, IconButton, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { BottomSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { Divider, ListGroup, ScreenHeader, ScrollScreen, type IconName } from '@/components/ui/layout';
import { EmptyState } from '@/components/ui/feedback';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import { getDb } from '@/db/client';
import { dashboardWidgets, type DashboardWidget } from '@/db/schema';
import { getWidgetDefinition, listWidgetDefinitions, WIDGET_PRESETS } from '@/components/widgets';
import { createId } from '@/utils/id';
import { notifyDbChanged } from '@/stores/db.store';
import type { PeriodPreset } from '@/utils/date';
import { PeriodChips } from '@/components/PeriodPicker';
import { useChartSettings } from '@/hooks/useChartSettings';

/**
 * Customise dashboard — Preferences template (DESIGN.md §06/§08): plain
 * grouped controls directly on the canvas. Drag to reorder (or use the move
 * up/down buttons), toggle visibility, size each widget, give any widget its
 * own period, apply presets or reset to the default set.
 */

/** Approximate row height for drag distance → row index. Rows flow and grow. */
const DRAG_STEP = 112;

const PERIOD_LABELS: Record<string, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '3m': '3 months',
  '6m': '6 months',
  '1y': '1 year',
  thisMonth: 'This month',
  lastMonth: 'Last month',
};

function periodLabel(value: string): string {
  return PERIOD_LABELS[value] ?? value;
}

function LabeledControl({
  label,
  helper,
  children,
}: {
  label: string;
  helper?: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <AppText variant="row" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      {children}
      {helper ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

export default function DashboardSettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const density = useSettingsStore((state) => state.dashboard.density);
  const defaultPeriod = useSettingsStore((state) => state.dashboard.defaultPeriod);
  const updateDashboard = useSettingsStore((state) => state.update);
  const [configuring, setConfiguring] = useState<DashboardWidget | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);

  const query = useQuery(async () => {
    const db = getDb();
    return db.select().from(dashboardWidgets).orderBy(asc(dashboardWidgets.position));
  }, []);

  const widgets = query.data ?? [];
  const visible = useMemo(() => widgets.filter((widget) => widget.isVisible), [widgets]);
  const hidden = useMemo(() => widgets.filter((widget) => !widget.isVisible), [widgets]);
  const usedTypes = useMemo(() => new Set(widgets.map((widget) => widget.type)), [widgets]);
  const availableTypes = useMemo(
    () => listWidgetDefinitions().filter((definition) => !usedTypes.has(definition.type)),
    [usedTypes],
  );

  const persistOrder = useCallback(async (ordered: DashboardWidget[]) => {
    const db = getDb();
    for (let index = 0; index < ordered.length; index++) {
      await db.update(dashboardWidgets).set({ position: index }).where(eq(dashboardWidgets.id, ordered[index]!.id));
    }
    notifyDbChanged(['dashboard']);
  }, []);

  const reorder = useCallback(
    async (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const next = [...visible];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return;
      next.splice(toIndex, 0, moved);
      await persistOrder(next);
    },
    [visible, persistOrder],
  );

  const toggleVisibility = async (widget: DashboardWidget, isVisible: boolean) => {
    const db = getDb();
    await db.update(dashboardWidgets).set({ isVisible }).where(eq(dashboardWidgets.id, widget.id));
    if (isVisible) {
      const max = widgets.reduce((value, entry) => Math.max(value, entry.position), -1);
      await db.update(dashboardWidgets).set({ position: max + 1 }).where(eq(dashboardWidgets.id, widget.id));
    }
    notifyDbChanged(['dashboard']);
    toast.show(isVisible ? `${getWidgetDefinition(widget.type)?.title ?? 'Widget'} shown` : 'Widget hidden');
  };

  const addWidget = async (type: string) => {
    const definition = getWidgetDefinition(type);
    if (!definition) return;
    const db = getDb();
    const max = widgets.reduce((value, entry) => Math.max(value, entry.position), -1);
    await db.insert(dashboardWidgets).values({
      id: createId('wdg'),
      type,
      position: max + 1,
      width: definition.defaultWidth,
      height: definition.defaultHeight,
      configuration: '{}',
      isVisible: true,
    });
    notifyDbChanged(['dashboard']);
    setAddingOpen(false);
    toast.show(`${definition.title} added`);
  };

  const applyPreset = async (presetKey: string) => {
    const preset = WIDGET_PRESETS[presetKey];
    if (!preset) return;
    const ok = await confirm({
      title: `Apply the ${preset.label} preset?`,
      message: 'Your current widget arrangement will be replaced. Your data is untouched.',
      confirmLabel: 'Apply preset',
    });
    if (!ok) return;

    const db = getDb();
    await db.delete(dashboardWidgets);
    let position = 0;
    for (const type of preset.widgets) {
      const definition = getWidgetDefinition(type);
      if (!definition) continue;
      await db.insert(dashboardWidgets).values({
        id: createId('wdg'),
        type,
        position: position++,
        width: definition.defaultWidth,
        height: definition.defaultHeight,
        configuration: '{}',
        isVisible: true,
      });
    }
    notifyDbChanged(['dashboard']);
    toast.success(`${preset.label} preset applied`);
  };

  const resetToDefault = async () => {
    await applyPreset('overview');
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Dashboard"
        subtitle={`${visible.length} shown · ${hidden.length} hidden`}
        right={<IconButton icon="add" onPress={() => setAddingOpen(true)} accessibilityLabel="Add widget" />}
      />

      <View style={{ gap: layout.sectionGap }}>
        <ListGroup
          title="Presets"
          footer={
            <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
              Presets swap which widgets appear. Everything stays editable afterwards.
            </AppText>
          }>
          <View style={{ paddingVertical: d.space.item, flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
            {Object.entries(WIDGET_PRESETS).map(([key, preset]) => (
              <Button
                key={key}
                label={preset.label}
                variant="secondary"
                accessibilityLabel={`Apply the ${preset.label} preset`}
                onPress={() => void applyPreset(key)}
              />
            ))}
          </View>
        </ListGroup>

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Shown widgets
          </AppText>
          <View>
            {visible.map((widget, index) => (
              <React.Fragment key={widget.id}>
                {index > 0 ? <Divider /> : null}
                <DraggableWidgetRow
                  widget={widget}
                  index={index}
                  total={visible.length}
                  onReorder={reorder}
                  onToggle={() => void toggleVisibility(widget, false)}
                  onConfigure={() => setConfiguring(widget)}
                  isFirst={index === 0}
                  isLast={index === visible.length - 1}
                  onMoveUp={() => void reorder(index, Math.max(0, index - 1))}
                  onMoveDown={() => void reorder(index, Math.min(visible.length - 1, index + 1))}
                />
              </React.Fragment>
            ))}
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Long-press the handle to drag, or use move up and move down. Tap a widget to configure it.
          </AppText>
        </View>

        {hidden.length > 0 ? (
          <ListGroup title="Hidden widgets">
            {hidden.map((widget) => {
              const definition = getWidgetDefinition(widget.type);
              const title = definition?.title ?? widget.type;
              return (
                <Pressable
                  key={widget.id}
                  onPress={() => void toggleVisibility(widget, true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${title}`}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: d.space.item,
                    minHeight: 56,
                    paddingVertical: d.space.related,
                    backgroundColor: pressed ? d.color.pressed : 'transparent',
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
                    <Ionicons
                      name={(definition?.icon ?? 'apps-outline') as IconName}
                      size={d.size.iconRow}
                      color={d.color.mutedInk}
                      accessible={false}
                    />
                  </View>
                  <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink, flex: 1 }}>
                    {title}
                  </AppText>
                  <AppText variant="action" style={{ color: d.color.primary }}>
                    Show
                  </AppText>
                </Pressable>
              );
            })}
          </ListGroup>
        ) : null}

        <ListGroup title="Density">
          <LabeledControl
            label="Row density"
            helper="Compact tightens row padding; gutters, text size and touch targets stay the same.">
            <SegmentedControl
              options={[
                { value: 'comfortable' as const, label: 'Comfortable' },
                { value: 'compact' as const, label: 'Compact' },
              ]}
              value={density}
              onChange={(value) => updateDashboard('dashboard', { density: value })}
            />
          </LabeledControl>
        </ListGroup>

        <ListGroup
          title="Default period for widgets"
          footer={
            <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
              Individual widgets can override this from their configure sheet.
            </AppText>
          }>
          <View style={{ paddingVertical: d.space.item }}>
            <PeriodChips
              value={defaultPeriod}
              onChange={(period) => updateDashboard('dashboard', { defaultPeriod: period })}
              options={['7d', '30d', '3m', '6m', '1y', 'thisMonth', 'lastMonth']}
            />
          </View>
        </ListGroup>

        <ListGroup title="Available widgets">
          {listWidgetDefinitions().map((definition) => (
            <View
              key={definition.type}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.item,
                minHeight: 56,
                paddingVertical: d.space.item,
              }}>
              <Ionicons name={definition.icon} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
              <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  {definition.title}
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {definition.description}
                </AppText>
              </View>
              {usedTypes.has(definition.type) ? (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  On dashboard
                </AppText>
              ) : (
                <IconButton
                  icon="add"
                  onPress={() => void addWidget(definition.type)}
                  accessibilityLabel={`Add ${definition.title}`}
                />
              )}
            </View>
          ))}
        </ListGroup>

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Reset dashboard
          </AppText>
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            Resetting replaces the widget arrangement with the Overview preset. Your transactions, accounts and budgets are
            untouched.
          </AppText>
          <Button
            label="Reset to default dashboard"
            variant="secondary"
            icon="refresh-outline"
            onPress={() => void resetToDefault()}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      </View>

      {/* Add widget sheet (kept for quick access from the header) */}
      <BottomSheet visible={addingOpen} onClose={() => setAddingOpen(false)} title="Add widget">
        {availableTypes.length === 0 ? (
          <EmptyState
            title="All widgets are shown"
            message="Every widget is already on your dashboard. Hide one to re-add it later."
            compact
          />
        ) : (
          <View>
            {availableTypes.map((definition, index) => (
              <React.Fragment key={definition.type}>
                {index > 0 ? <Divider /> : null}
                <Pressable
                  onPress={() => void addWidget(definition.type)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${definition.title}`}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: d.space.item,
                    minHeight: 56,
                    paddingVertical: d.space.item,
                    backgroundColor: pressed ? d.color.pressed : 'transparent',
                  })}>
                  <View
                    style={{
                      width: d.size.ledgerIcon,
                      height: d.size.ledgerIcon,
                      borderRadius: d.shape.categoryTile,
                      backgroundColor: d.color.focal,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Ionicons name={definition.icon} size={d.size.iconRow} color={d.color.onFocal} accessible={false} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                    <AppText variant="row" style={{ color: d.color.ink }}>
                      {definition.title}
                    </AppText>
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {definition.description}
                    </AppText>
                  </View>
                  <Ionicons name="add" size={d.size.iconRow} color={d.color.primary} accessible={false} />
                </Pressable>
              </React.Fragment>
            ))}
          </View>
        )}
      </BottomSheet>

      {/* Configure sheet */}
      <WidgetConfigSheet
        widget={configuring}
        onClose={() => setConfiguring(null)}
        onChanged={() => query.refresh()}
      />
    </ScrollScreen>
  );
}

/* ------------------------------ Draggable row ------------------------------ */

function DraggableWidgetRow({
  widget,
  index,
  total,
  onReorder,
  onToggle,
  onConfigure,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
}: {
  widget: DashboardWidget;
  index: number;
  total: number;
  onReorder: (from: number, to: number) => void;
  onToggle: () => void;
  onConfigure: () => void;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const definition = getWidgetDefinition(widget.type);
  const translateY = useSharedValue(0);
  const [dragging, setDragging] = useState(false);

  const commit = useCallback(
    (offsetY: number) => {
      const target = Math.max(0, Math.min(total - 1, index + Math.round(offsetY / DRAG_STEP)));
      onReorder(index, target);
      translateY.value = 0;
    },
    [index, total, onReorder, translateY],
  );

  const pan = Gesture.Pan()
    .activateAfterLongPress(220)
    .onStart(() => {
      runOnJS(setDragging)(true);
    })
    .onUpdate((event) => {
      translateY.value = event.translationY;
    })
    .onEnd((event) => {
      runOnJS(commit)(event.translationY);
      runOnJS(setDragging)(false);
    })
    .onFinalize(() => {
      translateY.value = withSpring(0, { damping: 24, stiffness: 280 });
      runOnJS(setDragging)(false);
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    zIndex: dragging ? 10 : 1,
    opacity: dragging ? 0.96 : 1,
  }));

  let config: { period?: PeriodPreset } = {};
  try {
    config = JSON.parse(widget.configuration || '{}') as { period?: PeriodPreset };
  } catch {
    config = {};
  }

  const title = definition?.title ?? widget.type;

  return (
    <Animated.View style={[{ backgroundColor: dragging ? d.color.surface : 'transparent' }, style]}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.item,
          paddingVertical: d.space.related,
          minHeight: 96,
        }}>
        <GestureDetector gesture={pan}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Drag handle for ${title}`}
            accessibilityHint="Long-press and drag, or use the move up and move down buttons"
            style={{
              width: d.size.touchTarget,
              height: d.size.touchTarget,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name="reorder-three-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
          </View>
        </GestureDetector>
        <Pressable
          onPress={onConfigure}
          accessibilityRole="button"
          accessibilityLabel={`Configure ${title}`}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: d.size.touchTarget,
            justifyContent: 'center',
            gap: d.space.micro,
            opacity: pressed ? 0.7 : 1,
          })}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {title}
          </AppText>
          <AppText variant="meta" numberOfLines={2} style={{ color: d.color.mutedInk }}>
            {widget.width === 'half' ? 'Half width' : 'Full width'} ·{' '}
            {config.period ? periodLabel(config.period) : 'Dashboard default'}
          </AppText>
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <IconButton
            icon={isFirst ? 'chevron-up-outline' : 'chevron-up'}
            onPress={onMoveUp}
            disabled={isFirst}
            accessibilityLabel="Move up"
          />
          <IconButton
            icon={isLast ? 'chevron-down-outline' : 'chevron-down'}
            onPress={onMoveDown}
            disabled={isLast}
            accessibilityLabel="Move down"
          />
        </View>
        <IconButton icon="eye-off-outline" onPress={onToggle} accessibilityLabel="Hide widget" />
      </View>
    </Animated.View>
  );
}

/* ----------------------------- Configure sheet ----------------------------- */

function WidgetConfigSheet({
  widget,
  onClose,
  onChanged,
}: {
  widget: DashboardWidget | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const defaultPeriod = useSettingsStore((state) => state.dashboard.defaultPeriod);
  const chartDefaults = useChartSettings();
  const [config, setConfig] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!widget) return;
    try {
      setConfig(JSON.parse(widget.configuration || '{}') as Record<string, unknown>);
    } catch {
      setConfig({});
    }
  }, [widget]);

  if (!widget) return null;
  const definition = getWidgetDefinition(widget.type);
  const period = (config.period as PeriodPreset | undefined) ?? undefined;

  const update = async (patch: Partial<DashboardWidget>) => {
    const db = getDb();
    await db.update(dashboardWidgets).set(patch).where(eq(dashboardWidgets.id, widget.id));
    notifyDbChanged(['dashboard']);
    onChanged();
  };

  const updateConfig = async (patch: Record<string, unknown>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    await update({ configuration: JSON.stringify(next) });
  };

  return (
    <BottomSheet
      visible={Boolean(widget)}
      onClose={onClose}
      title={definition?.title ?? 'Widget'}
      footer={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
          <Button
            label="Remove from dashboard"
            variant="danger"
            onPress={async () => {
              const db = getDb();
              await db.delete(dashboardWidgets).where(eq(dashboardWidgets.id, widget.id));
              notifyDbChanged(['dashboard']);
              onClose();
              onChanged();
              toast.show('Widget removed');
            }}
            style={{ flexGrow: 1, flexBasis: 130 }}
          />
          <Button label="Done" onPress={onClose} style={{ flexGrow: 1, flexBasis: 100 }} />
        </View>
      }>
      <View style={{ gap: d.space.section, paddingBottom: d.space.block }}>
        <View style={{ gap: d.space.related }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            Width
          </AppText>
          <SegmentedControl
            options={[
              { value: 'half' as const, label: 'Half' },
              { value: 'full' as const, label: 'Full' },
            ]}
            value={widget.width === 'half' ? 'half' : 'full'}
            onChange={(value) => void update({ width: value })}
          />
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            Height
          </AppText>
          <SegmentedControl
            options={[
              { value: 'compact' as const, label: 'Compact' },
              { value: 'medium' as const, label: 'Medium' },
              { value: 'tall' as const, label: 'Tall' },
            ]}
            value={widget.height === 'compact' ? 'compact' : widget.height === 'tall' ? 'tall' : 'medium'}
            onChange={(value) => void update({ height: value })}
          />
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            Period
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            <Chip label="Dashboard default" selected={!period} onPress={() => void updateConfig({ period: undefined })} />
            {(['7d', '30d', '3m', '6m', '1y', 'thisMonth', 'lastMonth'] as PeriodPreset[]).map((entry) => (
              <Chip
                key={entry}
                label={periodLabel(entry)}
                selected={period === entry}
                onPress={() => void updateConfig({ period: entry })}
              />
            ))}
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Dashboard default is currently {periodLabel(defaultPeriod).toLowerCase()}.
          </AppText>
        </View>

        {widget.type === 'spending_trend' || widget.type === 'net_worth_trend' ? (
          <View style={{ gap: d.space.related }}>
            <AppText variant="row" style={{ color: d.color.ink }}>
              Chart
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Global default"
                selected={config.chart === undefined}
                onPress={() => void updateConfig({ chart: undefined })}
              />
              <Chip label="Line" selected={config.chart === 'line'} onPress={() => void updateConfig({ chart: 'line' })} />
              <Chip label="Area" selected={config.chart === 'area'} onPress={() => void updateConfig({ chart: 'area' })} />
              <Chip label="Bars" selected={config.chart === 'bar'} onPress={() => void updateConfig({ chart: 'bar' })} />
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Global default is {chartDefaults.trendStyle === 'bar' ? 'bars' : chartDefaults.trendStyle === 'area' ? 'area' : 'line'}.
              A widget choice only affects this card.
            </AppText>
            <SettingSwitch
              title="Average line"
              value={config.showAverage === undefined ? chartDefaults.showAverage : config.showAverage === true}
              onValueChange={(value) => void updateConfig({ showAverage: value })}
            />
            <SettingSwitch
              title="Grid lines"
              value={config.showGrid === undefined ? chartDefaults.showGrid : config.showGrid === true}
              onValueChange={(value) => void updateConfig({ showGrid: value })}
            />
          </View>
        ) : null}

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Widgets read live from your ledger — changes appear on Home immediately.
        </AppText>
      </View>
    </BottomSheet>
  );
}
