import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InteractionManager, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, type ErrorBoundaryProps } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { HeaderScrollScreen, Row, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { BottomSheet } from '@/components/ui/sheets';
import { AppHeader } from '@/components/AppHeader';
import { AccountScopeRow } from '@/components/AccountScope';
import { AiInsightCard } from '@/components/AiInsightCard';
import { WidgetBoundary } from '@/components/WidgetBoundary';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { getWidgetDefinition, renderWidget } from '@/components/widgets';
import { PeriodChips } from '@/components/PeriodPicker';
import { useQuery } from '@/hooks/useQuery';
import { usePerfRender } from '@/hooks/usePerf';
import { useUiStore, toast } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import { notifyDbChanged, type DbDomain } from '@/stores/db.store';
import { getDb } from '@/db/client';
import { dashboardWidgets, transactions as transactionsTable, accounts as accountsTable } from '@/db/schema';
import { asc, eq, sql } from 'drizzle-orm';
import type { DashboardWidget } from '@/db/schema';
import { reviewQueueCount } from '@/services/review.service';
import { getUrgentInboxItem } from '@/services/inbox.service';
import { toISODate, type PeriodPreset } from '@/utils/date';

const HOME_SHELL_SCOPES: DbDomain[] = [
  'dashboard',
  'transactions',
  'accounts',
  'categories',
  'recurring',
  'goals',
  'shared',
  'debts',
  'imports',
  'notifications',
  'budgets',
];

/**
 * Home — the financial command centre (DESIGN.md §08).
 *
 * Reading order: toolbar → 48 dp account strip → the single focal summary →
 * upcoming obligations → recent activity → the user's remaining widgets.
 * Only the first visible eligible large summary gets focal styling; every
 * other summary uses metric type. Existing order, hidden widgets, sizes and
 * periods are honoured. Edit mode keeps a draft until Done; Cancel restores.
 * Reordering works with Move up/down buttons (no dragging required).
 */
export default function HomeScreen() {
  usePerfRender('HomeScreen');
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const density = useSettingsStore((state) => state.dashboard.density);
  const scopeAccountId = useUiStore((state) => state.accountScopeId);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardWidget[] | null>(null);
  const [configWidgetId, setConfigWidgetId] = useState<string | null>(null);
  const [deferredReady, setDeferredReady] = useState(false);
  const lastFocusDayRef = useRef('');

  // Below-the-fold widgets mount after the first interaction frame so the
  // focal dashboard cards paint first; hidden widgets never render at all.
  useEffect(() => {
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      if (!cancelled) setDeferredReady(true);
    });
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, []);

  const widgets = useQuery(async () => {
    const db = getDb();
    const all = await db.select().from(dashboardWidgets).orderBy(asc(dashboardWidgets.position));
    const [accountsCount] = await db.select({ count: sql<number>`count(*)` }).from(accountsTable);
    const [transactionsCount] = await db.select({ count: sql<number>`count(*)` }).from(transactionsTable);
    // A badge count, not the full queue: avoids per-row duplicate lookups.
    const reviewCount = await reviewQueueCount();
    // Lightweight urgent-only lookup instead of building the complete inbox.
    const urgent = await getUrgentInboxItem();
    return {
      all,
      isEmpty: Number(transactionsCount?.count ?? 0) === 0 && Number(accountsCount?.count ?? 0) === 0,
      reviewCount,
      urgent,
    };
  }, [], { scopes: HOME_SHELL_SCOPES, cacheKey: 'home.shell', name: 'dashboard.shell' });

  // Refresh relative dates when the calendar day rolls over; same-day focus
  // refreshes are handled by scoped invalidation/dirty tracking in useQuery.
  const refresh = widgets.refresh;
  useFocusEffect(
    useCallback(() => {
      const currentDay = toISODate(new Date());
      if (lastFocusDayRef.current && lastFocusDayRef.current !== currentDay) refresh();
      lastFocusDayRef.current = currentDay;
      return () => undefined;
    }, [refresh]),
  );

  const navigate = useCallback((href: string) => {
    if (editing) return;
    router.push(href as never);
  }, [editing]);

  const allRows = widgets.data?.all ?? [];
  const reviewCount = widgets.data?.reviewCount ?? 0;
  const visibleRows = useMemo(() => {
    const source = draft ?? allRows;
    return source.filter(
      (widget) => widget.isVisible && (editing || widget.type !== 'review_queue' || reviewCount > 0),
    );
  }, [draft, allRows, editing, reviewCount]);

  // Promote only the first visible eligible large summary to focal styling.
  const focalWidgetId = useMemo(() => {
    if (editing) return null;
    const eligible = visibleRows.find(
      (widget) =>
        (widget.type === 'safe_to_spend' || widget.type === 'net_worth') &&
        widget.width === 'full' &&
        widget.height !== 'compact',
    );
    return eligible?.id ?? null;
  }, [editing, visibleRows]);

  const rows = useMemo(() => packWidgets(visibleRows), [visibleRows]);

  const widgetTree = useMemo(
    () => (
      <View style={{ gap: density === 'compact' ? layout.sectionGap - 4 : layout.sectionGap }}>
        {rows.map((row, index) => {
          if (!editing && !deferredReady && index >= 2) return null;
          return (
            <View key={`row-${index}`} style={{ flexDirection: 'row', gap: d.space.item, alignItems: 'flex-start' }}>
              {row.map((widget) => (
                <View key={widget.id} style={{ flex: 1, minWidth: 0 }}>
                  <WidgetBoundary>
                    {renderWidget(widget, navigate, scopeAccountId, widget.id === focalWidgetId)}
                  </WidgetBoundary>
                </View>
              ))}
            </View>
          );
        })}
      </View>
    ),
    [rows, navigate, scopeAccountId, focalWidgetId, density, layout.sectionGap, d.space.item, deferredReady, editing],
  );

  const startEdit = () => {
    setDraft(allRows.map((widget) => ({ ...widget })));
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft(null);
    setConfigWidgetId(null);
  };
  const doneEdit = async () => {
    if (!draft) return;
    const db = getDb();
    for (let index = 0; index < draft.length; index++) {
      const widget = draft[index]!;
      await db
        .update(dashboardWidgets)
        .set({
          position: index,
          isVisible: widget.isVisible,
          width: widget.width,
          height: widget.height,
          configuration: widget.configuration,
        })
        .where(eq(dashboardWidgets.id, widget.id));
    }
    notifyDbChanged(['dashboard']);
    setEditing(false);
    setDraft(null);
    setConfigWidgetId(null);
    toast.success('Dashboard updated');
    refresh();
  };

  const moveDraftBy = (id: string, steps: number) => {
    if (!steps) return;
    setDraft((previous) => {
      if (!previous) return previous;
      const visible = previous.filter((widget) => widget.isVisible);
      const visibleIndex = visible.findIndex((widget) => widget.id === id);
      if (visibleIndex < 0) return previous;
      const targetIndex = Math.max(0, Math.min(visible.length - 1, visibleIndex + steps));
      if (targetIndex === visibleIndex) return previous;
      const target = visible[targetIndex]!;
      const from = previous.findIndex((widget) => widget.id === id);
      const to = previous.findIndex((widget) => widget.id === target.id);
      const next = [...previous];
      const moved = next.splice(from, 1)[0]!;
      next.splice(to, 0, moved);
      return next;
    });
  };

  const moveDraft = (id: string, direction: -1 | 1) => {
    moveDraftBy(id, direction);
  };

  const hideDraft = (id: string) => {
    setDraft((previous) =>
      previous ? previous.map((widget) => (widget.id === id ? { ...widget, isVisible: false } : widget)) : previous,
    );
  };

  const showDraft = (id: string) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const item = previous.find((widget) => widget.id === id);
      if (!item) return previous;
      return [...previous.filter((widget) => widget.id !== id), { ...item, isVisible: true }];
    });
  };

  const configureWidget = configWidgetId ? (draft ?? allRows).find((widget) => widget.id === configWidgetId) ?? null : null;

  const updateConfigured = (patch: Partial<DashboardWidget>) => {
    if (!configWidgetId) return;
    setDraft((previous) =>
      previous ? previous.map((widget) => (widget.id === configWidgetId ? { ...widget, ...patch } : widget)) : previous,
    );
  };

  if (widgets.error) {
    return (
      <ScrollScreen>
        <AppHeader brand showPrivacy showBell />
        <ErrorBlock message={widgets.error.message} onRetry={widgets.refresh} />
      </ScrollScreen>
    );
  }

  const hiddenDraft = editing ? (draft ?? []).filter((widget) => !widget.isVisible) : [];

  return (
    <HeaderScrollScreen
      header={<AppHeader brand showPrivacy showBell reviewCount={reviewCount} sticky />}
      refreshControl={
        <RefreshControl
          refreshing={false}
          onRefresh={() => refresh()}
          tintColor={d.color.primary}
        />
      }>
      {widgets.loading && !widgets.data ? (
        <LoadingBlock label="Opening your ledger…" />
      ) : widgets.data?.isEmpty ? (
        <View style={{ marginTop: d.space.empty }}>
          <EmptyState
            title="Welcome to Wallnut"
            message="Add an account and your first transaction — everything else builds itself from there."
            actionLabel="Add an account"
            onAction={() => navigate('/accounts')}
          />
          <Row justify="center" gap="md" style={{ marginTop: d.space.section }}>
            <Pressable
              onPress={() => navigate('/transaction/new')}
              accessibilityRole="button"
              accessibilityLabel="Add a transaction"
              style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
              <AppText variant="action" tone="accent">
                Add a transaction
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => navigate('/settings/data')}
              accessibilityRole="button"
              accessibilityLabel="Import or restore"
              style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
              <AppText variant="action" tone="accent">
                Import or restore
              </AppText>
            </Pressable>
          </Row>
        </View>
      ) : (
        <View style={{ marginTop: d.space.related }}>
          <AccountScopeRow />

          {editing ? (
            <View style={{ gap: layout.sectionGap, marginTop: d.space.related }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Edit dashboard · reorder with the arrows, hide or configure widgets. Changes apply when you tap Done.
              </AppText>
              {visibleRows.length === 0 ? (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  No widgets shown. Re-enable one from Hidden widgets below.
                </AppText>
              ) : null}
              {visibleRows.map((widget, index) => {
                const definition = getWidgetDefinition(widget.type);
                const title = definition?.title ?? widget.type;
                return (
                  <EditWidgetCard
                    key={widget.id}
                    title={title}
                    index={index}
                    count={visibleRows.length}
                    onMoveBy={(steps) => moveDraftBy(widget.id, steps)}
                    onHide={() => hideDraft(widget.id)}
                    onConfigure={() => setConfigWidgetId(widget.id)}>
                    <View pointerEvents="none">
                      <WidgetBoundary>{renderWidget(widget, () => undefined, scopeAccountId, false)}</WidgetBoundary>
                    </View>
                  </EditWidgetCard>
                );
              })}

              {hiddenDraft.length > 0 ? (
                <View style={{ gap: d.space.related }}>
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    Hidden widgets
                  </AppText>
                  {hiddenDraft.map((widget, index) => {
                    const title = getWidgetDefinition(widget.type)?.title ?? widget.type;
                    return (
                      <View
                        key={widget.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: d.space.related,
                          minHeight: 56,
                          paddingVertical: d.space.related,
                          borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                          borderTopColor: d.color.divider,
                        }}>
                        <AppText variant="row" style={{ color: d.color.ink, flex: 1 }}>
                          {title}
                        </AppText>
                        <IconButton
                          icon="eye-outline"
                          accessibilityLabel={`Show ${title}`}
                          onPress={() => showDraft(widget.id)}
                        />
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <Row gap="sm">
                <Button label="Cancel" variant="secondary" onPress={cancelEdit} style={{ flex: 1 }} />
                <Button label="Done" onPress={() => void doneEdit()} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : visibleRows.length === 0 ? (
            <View style={{ marginTop: d.space.related }}>
              <EmptyState
                title="Your dashboard is empty"
                message="Choose which widgets appear on Home — your data and balances are untouched."
                actionLabel="Choose widgets"
                onAction={() => navigate('/settings/dashboard')}
              />
            </View>
          ) : (
            <View style={{ marginTop: d.space.related }}>
              {widgets.data?.urgent ? (
                <View style={{ marginBottom: layout.sectionGap }}>
                  <InfoBanner
                    tone="negative"
                    title={widgets.data.urgent.title}
                    message={widgets.data.urgent.detail}
                    actionLabel="Review"
                    onAction={() => navigate(widgets.data?.urgent?.href ?? '/review')}
                  />
                </View>
              ) : null}
              {widgetTree}

              <View style={{ marginTop: layout.sectionGap }}>
                <WidgetBoundary>
                  <AiInsightCard />
                </WidgetBoundary>
              </View>

              <Row justify="center" gap="lg" style={{ marginTop: layout.sectionGap, flexWrap: 'wrap' }}>
                <Pressable
                  onPress={startEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Edit dashboard"
                  style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
                  <AppText variant="action" tone="accent">
                    Edit dashboard
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => navigate('/settings/dashboard')}
                  accessibilityRole="button"
                  accessibilityLabel="Dashboard settings"
                  style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
                  <AppText variant="action" tone="muted">
                    Dashboard settings
                  </AppText>
                </Pressable>
              </Row>
            </View>
          )}
        </View>
      )}

      <WidgetConfigSheet
        widget={configureWidget}
        onClose={() => setConfigWidgetId(null)}
        onChange={updateConfigured}
      />
    </HeaderScrollScreen>
  );
}

/** Visible widgets occupy their own row; halves pair up. */
function packWidgets(widgets: DashboardWidget[]): DashboardWidget[][] {
  const rows: DashboardWidget[][] = [];
  let pending: DashboardWidget | null = null;
  for (const widget of widgets) {
    if (widget.width === 'full') {
      if (pending) {
        rows.push([pending]);
        pending = null;
      }
      rows.push([widget]);
    } else if (pending) {
      rows.push([pending, widget]);
      pending = null;
    } else {
      pending = widget;
    }
  }
  if (pending) rows.push([pending]);
  return rows;
}

function parseWidgetConfig(widget: DashboardWidget): Record<string, unknown> & { period?: PeriodPreset } {
  try {
    return JSON.parse(widget.configuration || '{}') as Record<string, unknown> & { period?: PeriodPreset };
  } catch {
    return {};
  }
}

/**
 * Home edit-mode card: drag handle (long-press then drag, reorders by card
 * steps), plus visible Move up/Move down/Configure/Hide alternatives.
 */
function EditWidgetCard({
  title,
  index,
  count,
  onMoveBy,
  onHide,
  onConfigure,
  children,
}: {
  title: string;
  index: number;
  count: number;
  onMoveBy: (steps: number) => void;
  onHide: () => void;
  onConfigure: () => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  const translateY = useSharedValue(0);
  const [dragging, setDragging] = useState(false);

  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(220)
        .onStart(() => {
          runOnJS(setDragging)(true);
        })
        .onUpdate((event) => {
          translateY.value = event.translationY;
        })
        .onEnd((event) => {
          const steps = Math.round(event.translationY / 96);
          if (steps !== 0) runOnJS(onMoveBy)(steps);
          translateY.value = withTiming(0, { duration: theme.motion.reduceMotion ? 0 : 120 });
        })
        .onFinalize(() => {
          runOnJS(setDragging)(false);
        }),
    [onMoveBy, theme.motion.reduceMotion, translateY],
  );
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: dragging ? 0.95 : 1,
    zIndex: dragging ? 10 : 1,
  }));

  return (
    <Animated.View style={cardStyle}>
      <View
        style={{
          gap: d.space.related,
          padding: d.space.item,
          borderRadius: d.shape.panel,
          backgroundColor: dragging ? d.color.mutedSurface : d.color.surface,
          borderWidth: 1,
          borderColor: dragging ? d.color.primary : d.color.divider,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight, flexWrap: 'wrap' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight, flexGrow: 1, minWidth: 100 }}>
            <GestureDetector gesture={pan}>
              <View
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={`Drag ${title}`}
                accessibilityHint="Long-press then drag to reorder. You can also use Move up and Move down."
                style={{
                  width: d.size.touchTarget,
                  height: d.size.touchTarget,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: d.shape.input,
                  backgroundColor: dragging ? d.color.focal : 'transparent',
                }}>
                <Ionicons name="reorder-three-outline" size={d.size.iconToolbar} color={dragging ? d.color.onFocal : d.color.mutedInk} />
              </View>
            </GestureDetector>
            <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink, flexShrink: 1 }}>
              {title}
            </AppText>
          </View>
          <IconButton
            icon="chevron-up-outline"
            accessibilityLabel={`Move ${title} up`}
            onPress={() => onMoveBy(-1)}
            disabled={index === 0}
          />
          <IconButton
            icon="chevron-down-outline"
            accessibilityLabel={`Move ${title} down`}
            onPress={() => onMoveBy(1)}
            disabled={index === count - 1}
          />
          <IconButton icon="options-outline" accessibilityLabel={`Configure ${title}`} onPress={onConfigure} />
          <IconButton icon="eye-off-outline" accessibilityLabel={`Hide ${title}`} onPress={onHide} />
        </View>
        {children}
      </View>
    </Animated.View>
  );
}

/** Draft-only widget configuration: size and per-widget period. */
function WidgetConfigSheet({
  widget,
  onClose,
  onChange,
}: {
  widget: DashboardWidget | null;
  onClose: () => void;
  onChange: (patch: Partial<DashboardWidget>) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const defaultPeriod = useSettingsStore((state) => state.dashboard.defaultPeriod);
  if (!widget) return null;
  const definition = getWidgetDefinition(widget.type);
  const config = parseWidgetConfig(widget);
  const period = config.period;
  const updateConfig = (patch: Record<string, unknown>) => {
    const next: Record<string, unknown> = { ...config, ...patch };
    for (const key of Object.keys(next)) {
      if (next[key] === undefined) delete next[key];
    }
    onChange({ configuration: JSON.stringify(next) });
  };
  const isChartWidget = widget.type === 'spending_trend' || widget.type === 'net_worth_trend';
  return (
    <BottomSheet visible onClose={onClose} title={`Configure ${definition?.title ?? widget.type}`}>
      <View style={{ gap: d.space.section }}>
        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Period
          </AppText>
          <Row gap="sm" wrap>
            <Chip label="Dashboard default" selected={!period} onPress={() => updateConfig({ period: undefined })} />
          </Row>
          <PeriodChips
            value={period ?? defaultPeriod}
            onChange={(next) => updateConfig({ period: next })}
          />
        </View>
        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Width
          </AppText>
          <Row gap="sm">
            <Chip label="Full" selected={widget.width === 'full'} onPress={() => onChange({ width: 'full' })} />
            <Chip label="Half" selected={widget.width === 'half'} onPress={() => onChange({ width: 'half' })} />
          </Row>
        </View>
        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Size
          </AppText>
          <Row gap="sm">
            <Chip label="Small" selected={widget.height === 'compact'} onPress={() => onChange({ height: 'compact' })} />
            <Chip label="Medium" selected={widget.height === 'medium'} onPress={() => onChange({ height: 'medium' })} />
            <Chip label="Large" selected={widget.height === 'tall'} onPress={() => onChange({ height: 'tall' })} />
          </Row>
        </View>
        {isChartWidget ? (
          <>
            <View style={{ gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Chart
              </AppText>
              <Row gap="sm" wrap>
                <Chip label="Global default" selected={config.chart === undefined} onPress={() => updateConfig({ chart: undefined })} />
                <Chip label="Line" selected={config.chart === 'line'} onPress={() => updateConfig({ chart: 'line' })} />
                <Chip label="Area" selected={config.chart === 'area'} onPress={() => updateConfig({ chart: 'area' })} />
                <Chip label="Bars" selected={config.chart === 'bar'} onPress={() => updateConfig({ chart: 'bar' })} />
              </Row>
            </View>
            <View style={{ gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Chart options
              </AppText>
              <Row gap="sm" wrap>
                <Chip label="Average on" selected={config.showAverage === true} onPress={() => updateConfig({ showAverage: true })} />
                <Chip label="Average off" selected={config.showAverage === false} onPress={() => updateConfig({ showAverage: false })} />
                <Chip label="Grid on" selected={config.showGrid !== false} onPress={() => updateConfig({ showGrid: true })} />
                <Chip label="Grid off" selected={config.showGrid === false} onPress={() => updateConfig({ showGrid: false })} />
              </Row>
            </View>
          </>
        ) : null}
        <Button label="Done configuring" onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

/**
 * Route-level crash handler: a render error on the dashboard shows a friendly
 * recovery screen instead of killing the app (the per-widget boundaries catch
 * card-level errors before they reach this).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: d.color.canvas,
        alignItems: 'center',
        justifyContent: 'center',
        gap: d.space.section,
        padding: d.space.section,
      }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: d.shape.panel,
          backgroundColor: d.color.warningSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Ionicons name="warning-outline" size={d.size.iconToolbar} color={d.color.warning} />
      </View>
      <AppText variant="title" style={{ textAlign: 'center', color: d.color.ink }}>
        Home couldn’t load
      </AppText>
      <AppText variant="body" tone="secondary" style={{ textAlign: 'center', maxWidth: 320 }}>
        {error.message}
      </AppText>
      <Button label="Try again" onPress={() => void retry?.()} />
    </View>
  );
}
