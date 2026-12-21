import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, IconName, ListGroup, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, SegmentedControl } from '@/components/ui/controls';
import { LedgerRow, MetricPanel, PrivacyBoundary, StatusLabel } from '@/components/ui/primitives';
import { ChartFrame } from '@/components/ui/chart-frame';
import { BarChart, ChartLegend, Sparkline } from '@/components/charts';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { MonthCyclePicker } from '@/components/MonthCyclePicker';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { useUiStore } from '@/stores/ui.store';
import { getCategoryMonthlyTrends, type CategoryMonthlyRow } from '@/services/analytics.service';
import { addMonths, toISODate } from '@/utils/date';
import { shortCategoryLabel as formatShortCategoryLabel } from '@/utils/format';

/**
 * Category trends — month-on-month spending per category (DESIGN.md §08).
 *
 * The period strip picks a cycle (any of the last two years, defaulting to the
 * current one) and a 6-month or 12-month window. The focal summary compares the
 * selected cycle with the one before it, one primary grouped-bar chart follows,
 * then "What changed" movers and ranked category rows with sparklines.
 */
export default function CategoryTrendsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const scopeAccountId = useUiStore((state) => state.accountScopeId);
  const [window, setWindow] = useState<'6m' | '12m'>('6m');
  // 0 = the current cycle; >0 anchors the window on a past cycle.
  const [cycleOffset, setCycleOffset] = useState(0);

  const months = window === '6m' ? 6 : 12;

  const anchor = useMemo(
    () => (cycleOffset === 0 ? undefined : addMonths(new Date(), -cycleOffset)),
    [cycleOffset],
  );

  const query = useQuery(
    () =>
      getCategoryMonthlyTrends({
        months,
        monthStartDay,
        anchor,
        accountIds: scopeAccountId ? [scopeAccountId] : undefined,
      }),
    [months, monthStartDay, scopeAccountId, cycleOffset],
  );

  const data = query.data;
  const buckets = data?.months ?? [];
  const current = buckets[buckets.length - 1] ?? null;
  const previous = buckets[buckets.length - 2] ?? null;
  const rows = useMemo(() => data?.rows ?? [], [data]);

  const currentTotal = useMemo(() => rows.reduce((sum, row) => sum + row.current, 0), [rows]);
  const previousTotal = useMemo(() => rows.reduce((sum, row) => sum + row.previous, 0), [rows]);
  const change = previousTotal > 0 ? ((currentTotal - previousTotal) / previousTotal) * 100 : null;

  const chartRows = useMemo(() => rows.filter((row) => row.current > 0 || row.previous > 0).slice(0, 8), [rows]);
  const movers = useMemo(
    () =>
      rows
        .filter((row) => row.change !== null && Math.abs(row.change) >= 10 && (row.current > 0 || row.previous > 0))
        .sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0))
        .slice(0, 4),
    [rows],
  );

  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  if (query.loading && !data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Category trends" />
        <LoadingBlock label="Crunching your categories…" />
      </ScrollScreen>
    );
  }

  if (query.error) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Category trends" />
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const cycleCaption =
    buckets.length > 0
      ? `${current ? current.fullLabel : 'This cycle'}${
          previous ? ` compared with ${previous.fullLabel}` : ''
        } · ${buckets.length} month${buckets.length === 1 ? '' : 's'} · ${window === '6m' ? '6-month' : '12-month'} window`
      : 'Pick a cycle to compare month on month';

  const diff = currentTotal - previousTotal;
  let comparisonText: string | null = null;
  if (change !== null && previousTotal > 0) {
    if (money.hidden) {
      comparisonText = 'Amounts hidden';
    } else {
      const target = previous?.fullLabel ?? 'the previous cycle';
      comparisonText =
        diff === 0
          ? `Level with ${target} · ${money.percent(0, 0)} change`
          : `${money.format(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${target} · ${money.percent(
              Math.abs(change),
              0,
            )} ${diff > 0 ? 'higher' : 'lower'}`;
    }
  }

  return (
    <ScrollScreen>
      <ScreenHeader title="Category trends" subtitle="Month-on-month spending by category" />

      <View style={{ gap: d.space.block, marginBottom: layout.sectionGap }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: d.space.item,
          }}>
          <MonthCyclePicker
            monthStartDay={monthStartDay}
            value={cycleOffset}
            onChange={setCycleOffset}
            label={current ? current.fullLabel : 'This cycle'}
          />
          <SegmentedControl
            options={[
              { value: '6m', label: '6M' },
              { value: '12m', label: '1Y' },
            ]}
            value={window}
            onChange={setWindow}
            style={{ width: 128 }}
          />
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {cycleCaption}
        </AppText>
      </View>

      {rows.length === 0 ? (
        <EmptyState
          title={cycleOffset > 0 && current ? `Nothing in ${current.fullLabel}` : 'No spending to compare'}
          message={
            cycleOffset > 0
              ? 'That cycle has no expenses in this window. Pick another month, or jump back to the current one.'
              : 'Once you have expenses in two months, this screen shows which categories are growing and which are calming down.'
          }
          actionLabel={cycleOffset > 0 ? 'Back to this cycle' : 'Add a transaction'}
          onAction={() => (cycleOffset > 0 ? setCycleOffset(0) : router.push('/transaction/new'))}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label={current ? `Spent · ${current.fullLabel}` : 'Spent'}
            value={
              <MoneyText
                amount={currentTotal}
                variant="display"
                tone="neutral"
                showSign={false}
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={`${rows.length} categor${rows.length === 1 ? 'y' : 'ies'} tracked · ${
              window === '6m' ? '6 months' : '12 months'
            }`}
            supporting={
              <View style={{ gap: d.space.item }}>
                <View style={{ gap: d.space.tight }}>
                  {comparisonText ? (
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
                      {change !== null && !money.hidden && diff !== 0 ? (
                        <Ionicons
                          name={diff > 0 ? 'arrow-up' : 'arrow-down'}
                          size={d.size.iconInline}
                          color={d.color.onFocal}
                          accessible={false}
                          style={{ marginTop: d.space.micro }}
                        />
                      ) : null}
                      <AppText variant="body" style={{ flex: 1, color: d.color.onFocal }}>
                        {comparisonText}
                      </AppText>
                    </View>
                  ) : (
                    <AppText variant="body" style={{ color: d.color.onFocal }}>
                      No previous cycle to compare
                    </AppText>
                  )}
                </View>
                <FocalStatRow
                  label={previous ? `Previous · ${previous.fullLabel}` : 'Previous cycle'}
                  value={
                    <MoneyText
                      amount={previousTotal}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  }
                />
                <FocalStatRow
                  label="Average per month"
                  value={
                    <MoneyText
                      amount={Math.round((currentTotal + previousTotal) / 2)}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  }
                />
                <FocalStatRow
                  label="Categories tracked"
                  value={
                    <AppText variant="money" style={{ color: d.color.onFocal }}>
                      {String(rows.length)}
                    </AppText>
                  }
                />
              </View>
            }
          />

          {chartRows.length > 0 ? (
            <Card>
              <ChartFrame
                title={
                  current && previous
                    ? `${current.fullLabel} vs ${previous.fullLabel}`
                    : 'This cycle vs last cycle'
                }
                height={chartHeight}
                accessibilityLabel={`Category spending comparison for ${current?.fullLabel ?? 'this cycle'}`}
                legend={
                  <ChartLegend
                    items={[
                      { label: current?.fullLabel ?? 'This cycle', color: d.color.primary, dot: true },
                      { label: previous?.fullLabel ?? 'Previous cycle', color: d.color.mutedInk, dot: true },
                    ]}
                  />
                }>
                <BarChart
                  points={chartRows.map((row) => ({
                    key: row.categoryId ?? row.name,
                    label: formatShortCategoryLabel(row.name),
                    fullLabel: `${row.name} · ${current?.fullLabel ?? ''}`,
                    value: row.current,
                  }))}
                  secondary={chartRows.map((row) => ({
                    key: `${row.categoryId ?? row.name}-prev`,
                    label: formatShortCategoryLabel(row.name),
                    fullLabel: `${row.name} · ${previous?.fullLabel ?? ''}`,
                    value: row.previous,
                  }))}
                  height={chartHeight}
                  color={d.color.primary}
                  secondaryColor={d.color.mutedInk}
                  compactLabels
                  onBarPress={(point) => {
                    const row = chartRows.find((entry) => (entry.categoryId ?? entry.name) === point.key);
                    if (row?.categoryId) router.push(`/category/${row.categoryId}` as never);
                  }}
                />
              </ChartFrame>
            </Card>
          ) : null}

          {movers.length > 0 ? (
            <ListGroup title="What changed">
              {movers.map((row) => (
                <MoverRow
                  key={`mover-${row.categoryId ?? row.name}`}
                  row={row}
                  previousLabel={previous?.fullLabel}
                  previousShortLabel={previous?.label}
                  onPress={row.categoryId ? () => router.push(`/category/${row.categoryId}` as never) : undefined}
                />
              ))}
            </ListGroup>
          ) : null}

          <ListGroup title="Categories">
            {rows.map((row) => (
              <CategoryTrendRow
                key={row.categoryId ?? row.name}
                row={row}
                months={buckets.map((bucket) => bucket.label)}
                color={row.color}
                onPress={row.categoryId ? () => router.push(`/category/${row.categoryId}` as never) : undefined}
              />
            ))}
          </ListGroup>

          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Refunds net against the month they landed in. Cycles follow your month-start day from Settings → Finance.
          </AppText>

          {current && !scopeAccountId ? (
            <Button
              label="Open transactions for this cycle"
              variant="secondary"
              icon="receipt-outline"
              onPress={() =>
                router.push(`/transactions?from=${toISODate(current.start)}&to=${toISODate(current.end)}` as never)
              }
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
      )}
    </ScrollScreen>
  );
}

/* ------------------------------ Supporting rows ---------------------------- */

function FocalStatRow({ label, value }: { label: string; value: React.ReactNode }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: d.space.item,
        minHeight: 32,
        paddingVertical: d.space.tight,
      }}>
      <AppText variant="body" style={{ flex: 1, color: d.color.onFocal }}>
        {label}
      </AppText>
      {value}
    </View>
  );
}

function CategoryTrendRow({
  row,
  months,
  color,
  onPress,
}: {
  row: CategoryMonthlyRow;
  months: string[];
  color: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const status =
    row.change !== null ? (
      <ChangePill change={row.change} invert since={months[months.length - 2]} />
    ) : money.hidden ? undefined : (
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        New this cycle
      </AppText>
    );
  return (
    <View style={{ paddingBottom: row.totals.length > 1 ? d.space.related : 0 }}>
      <LedgerRow
        title={row.name}
        subtitle={`avg ${money.format(row.average)}/mo · ${row.count} transaction${row.count === 1 ? '' : 's'}`}
        amountMinor={row.current}
        amountTone="neutral"
        showSign={false}
        icon={row.icon ? (row.icon as IconName) : 'pricetag-outline'}
        iconColor={color}
        status={status}
        onPress={onPress}
        accessibilityHint={onPress ? 'Opens category detail' : undefined}
      />
      {row.totals.length > 1 ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.item,
            paddingLeft: d.size.ledgerIcon + d.size.ledgerRowGap,
            paddingTop: d.space.tight,
          }}>
          <PrivacyBoundary
            label={`${row.name} monthly trend hidden`}
            fallback={
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Amounts hidden
              </AppText>
            }>
            <Sparkline values={row.totals} width={80} height={d.size.sparklineHeight} color={d.color.primary} />
          </PrivacyBoundary>
          <AppText variant="meta" style={{ flex: 1, color: d.color.mutedInk }}>
            Last {row.totals.length} months
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function MoverRow({
  row,
  previousLabel,
  previousShortLabel,
  onPress,
}: {
  row: CategoryMonthlyRow;
  previousLabel?: string;
  previousShortLabel?: string;
  onPress?: () => void;
}) {
  const money = useMoney();
  return (
    <LedgerRow
      title={row.name}
      subtitle={`${money.format(row.previous)} in ${previousLabel ?? 'the previous cycle'}`}
      amountMinor={row.current}
      amountTone="neutral"
      showSign={false}
      icon={row.icon ? (row.icon as IconName) : 'pricetag-outline'}
      iconColor={row.color}
      status={<ChangePill change={row.change ?? 0} invert since={previousShortLabel} />}
      onPress={onPress}
      accessibilityHint={onPress ? 'Opens category detail' : undefined}
    />
  );
}

/** "+12% higher vs Oct" with an arrow, in the semantic colour. `invert` = growth is bad. */
export function ChangePill({ change, invert, since }: { change: number; invert?: boolean; since?: string }) {
  const money = useMoney();
  if (money.hidden) return null;
  const up = change > 0;
  const bad = invert ? up : !up;
  const tone: 'neutral' | 'positive' | 'negative' = change === 0 ? 'neutral' : bad ? 'negative' : 'positive';
  const label =
    change === 0
      ? 'No change'
      : `${up ? '+' : '−'}${money.percent(Math.abs(change), 0)} ${up ? 'higher' : 'lower'}${
          since ? ` vs ${since}` : ''
        }`;
  return (
    <StatusLabel label={label} tone={tone} icon={change === 0 ? undefined : up ? 'arrow-up' : 'arrow-down'} />
  );
}

/** First word, capped — the chart axis has room for about eight characters. */
export const shortCategoryLabel = formatShortCategoryLabel;

/** Quick access chips for the categories that changed the most. */
export function TopMovers({ rows, onPress }: { rows: CategoryMonthlyRow[]; onPress: (row: CategoryMonthlyRow) => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const movers = useMemo(
    () =>
      rows
        .filter((row) => row.change !== null && Math.abs(row.change) >= 10 && (row.current > 0 || row.previous > 0))
        .sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0))
        .slice(0, 4),
    [rows],
  );
  if (movers.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
      {movers.map((row) => {
        const up = (row.change ?? 0) > 0;
        return (
          <Chip
            key={row.categoryId ?? row.name}
            label={
              money.hidden
                ? row.name
                : `${row.name} ${up ? '+' : '−'}${money.percent(Math.abs(row.change ?? 0), 0)} ${up ? 'higher' : 'lower'}`
            }
            onPress={() => onPress(row)}
          />
        );
      })}
    </View>
  );
}
