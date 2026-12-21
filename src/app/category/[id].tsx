import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import {
  Card,
  Divider,
  IconName,
  KeyValueRow,
  ListGroup,
  ScrollScreen,
  ScreenHeader,
  SectionHeader,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, ProgressBar } from '@/components/ui/controls';
import { LedgerRow, MetricPanel, PrivacyBoundary, StatusLabel } from '@/components/ui/primitives';
import { ChartFrame } from '@/components/ui/chart-frame';
import { BarChart, LineChart } from '@/components/charts';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { CustomRangeSheet, PeriodChips } from '@/components/PeriodPicker';
import { MonthCyclePicker } from '@/components/MonthCyclePicker';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import {
  getCategoryBreakdown,
  getCategoryMonthlyTrends,
  getCategoryStats,
  getTopMerchants,
  getTrend,
  type CategoryBreakdownRow,
  type MerchantRow,
} from '@/services/analytics.service';
import { listTransactions } from '@/services/transactions.service';
import { getCategory } from '@/services/categories.service';
import { getBudgetProgressList } from '@/services/budgets.service';
import {
  addMonths,
  formatDayMonth,
  formatMonthYear,
  fromISODate,
  getPeriodRange,
  previousRange,
  toISODate,
  type DateRange,
  type PeriodPreset,
} from '@/utils/date';

/**
 * Category detail — Analysis template (DESIGN.md §08):
 * period → focal summary → trend plot → month-on-month card → ranked
 * subcategories and merchants → refund-aware transactions.
 *
 * Every parent rolls up its children; a child aggregates only itself. Totals
 * are net of refunds, and a custom From/To range overrides the preset until
 * another chip is picked. The month-on-month card keeps its own cycle picker.
 */
export default function CategoryDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const { id, from, to } = useLocalSearchParams<{ id: string; from?: string; to?: string }>();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const incomingRange = useMemo<DateRange | null>(() => {
    if (!from || !to) return null;
    const start = fromISODate(String(from));
    const end = fromISODate(String(to));
    if (!start || !end || start > end) return null;
    return { start, end, label: 'Custom' };
  }, [from, to]);
  const [period, setPeriod] = useState<PeriodPreset>(incomingRange ? 'custom' : 'thisMonth');
  const [customRange, setCustomRange] = useState<DateRange | null>(incomingRange);
  const [customOpen, setCustomOpen] = useState(false);
  // 0 = the current cycle; >0 anchors the month-on-month card on a past cycle.
  const [cycleOffset, setCycleOffset] = useState(0);

  // A custom From/To range (from the "Custom" chip) overrides the preset until
  // another chip is picked — same contract as Analytics. The month-on-month
  // card keeps its own cycle picker and is unaffected.
  const range = useMemo(
    () => (period === 'custom' && customRange ? customRange : getPeriodRange(period, { monthStartDay })),
    [period, customRange, monthStartDay],
  );

  const anchor = useMemo(
    () => (cycleOffset === 0 ? undefined : addMonths(new Date(), -cycleOffset)),
    [cycleOffset],
  );

  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const query = useQuery(async () => {
    if (!id) return null;
    // Resolve the category first: a child's page must aggregate only that child,
    // while a parent rolls its children up. Doing this in one query used to
    // show the parent total on a child's page.
    const category = await getCategory(id);
    if (!category) return null;
    const grouping = category.parentId ? ('exact' as const) : ('root' as const);
    const [parent, breakdown, stats, merchants, trend, transactions, monthly, budgets] = await Promise.all([
      category.parentId ? getCategory(category.parentId) : Promise.resolve(null),
      getCategoryBreakdown({ range, categoryIds: [id] }, { grouping }),
      getCategoryStats({ range, categoryIds: [id] }),
      getTopMerchants({ range, categoryIds: [id] }, 6),
      getTrend({ range, categoryIds: [id] }, undefined, ['expense', 'refund']),
      listTransactions({
        categoryIds: [id],
        from: toISODate(range.start),
        to: toISODate(range.end),
        limit: 200,
        includeRefunds: true,
        sort: 'date_desc',
      }),
      // Month-on-month history is deliberately wider than the selected period.
      getCategoryMonthlyTrends({ months: 12, monthStartDay, categoryIds: [id], anchor, grouping }),
      getBudgetProgressList(),
    ]);
    return {
      category,
      parent,
      breakdown,
      stats,
      merchants,
      trend,
      transactions,
      monthly,
      budget: budgets.find((entry) => entry.budget.categoryId === id) ?? null,
    };
  }, [id, range.start.getTime(), range.end.getTime(), monthStartDay, cycleOffset]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <LoadingBlock label="Loading category…" />
      </ScrollScreen>
    );
  }
  if (query.error || !query.data?.category) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Category" />
        <ErrorBlock message={query.error?.message ?? 'That category no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { category, parent, breakdown, stats, merchants, trend, transactions, monthly, budget } = query.data;

  const monthlyRow = monthly.rows[0] ?? null;
  const currentCycle = monthly.months[monthly.months.length - 1] ?? null;
  const previousCycle = monthly.months[monthly.months.length - 2] ?? null;

  const periodTransactions = transactions.filter((row) => row.date >= toISODate(range.start) && row.date <= toISODate(range.end));

  const previousWindow = previousRange(range);
  const comparisonTarget =
    period === 'thisMonth' || period === 'lastMonth' ? formatMonthYear(previousWindow.start) : 'the previous period';
  const diff = stats.total - stats.previousTotal;
  const hasComparison = stats.change !== null && stats.previousTotal > 0;
  let comparisonText: string | null = null;
  if (hasComparison) {
    if (money.hidden) {
      comparisonText = 'Amounts hidden';
    } else if (diff === 0) {
      comparisonText = `Level with ${comparisonTarget} · ${money.percent(0, 1)} change`;
    } else {
      comparisonText = `${money.format(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${comparisonTarget} · ${money.percent(
        Math.abs(stats.change ?? 0),
        1,
      )} ${diff > 0 ? 'higher' : 'lower'}`;
    }
  }

  const monthlyPreviousLabel = previousCycle?.fullLabel ?? 'last cycle';
  const monthlyChangeNode =
    monthlyRow?.change !== null && monthlyRow?.change !== undefined ? (
      money.hidden ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Amounts hidden
        </AppText>
      ) : (
        <StatusLabel
          label={
            monthlyRow.change === 0
              ? `Level with ${monthlyPreviousLabel}`
              : `${monthlyRow.change > 0 ? '+' : '−'}${money.percent(Math.abs(monthlyRow.change), 0)} ${
                  monthlyRow.change > 0 ? 'higher' : 'lower'
                } than ${monthlyPreviousLabel}`
          }
          tone={monthlyRow.change > 0 ? 'negative' : monthlyRow.change < 0 ? 'positive' : 'neutral'}
          icon={monthlyRow.change === 0 ? undefined : monthlyRow.change > 0 ? 'arrow-up' : 'arrow-down'}
        />
      )
    ) : (
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        No previous cycle
      </AppText>
    );

  const drillDownHref = `/transactions?categoryId=${encodeURIComponent(id ?? '')}&categoryName=${encodeURIComponent(
    category.name,
  )}&from=${toISODate(range.start)}&to=${toISODate(range.end)}`;

  return (
    <ScrollScreen>
      <ScreenHeader
        title={category.name}
        subtitle={parent ? `${parent.name} · Subcategory` : 'Category'}
        right={
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              backgroundColor: d.color.mutedSurface,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name={category.icon as IconName} size={d.size.iconRow} color={category.color} accessible={false} />
          </View>
        }
      />

      <View style={{ gap: d.space.block, marginBottom: layout.sectionGap }}>
        <PeriodChips
          value={period}
          onChange={(next) => {
            if (next === 'custom') {
              setCustomOpen(true);
              return;
            }
            setPeriod(next);
          }}
          options={['7d', '30d', '3m', '6m', '1y', 'thisMonth', 'lastMonth', 'custom']}
        />
        {period === 'custom' && customRange ? (
          <View style={{ alignItems: 'flex-start' }}>
            <Chip
              label={`${formatDayMonth(customRange.start)} – ${formatDayMonth(customRange.end)} · Edit range`}
              icon="calendar-outline"
              onPress={() => setCustomOpen(true)}
              accessibilityLabel={`Custom range from ${formatDayMonth(customRange.start)} to ${formatDayMonth(customRange.end)}. Edit range`}
            />
          </View>
        ) : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {formatDayMonth(range.start)} – {formatDayMonth(range.end)}
        </AppText>
      </View>

      <View style={{ gap: layout.sectionGap }}>
        <MetricPanel
          variant="focal"
          label="Spent"
          value={
            <MoneyText
              amount={stats.total}
              variant="display"
              tone="neutral"
              showSign={false}
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier={`${stats.count} transaction${stats.count === 1 ? '' : 's'} · ${formatDayMonth(range.start)} – ${formatDayMonth(range.end)}`}
          supporting={
            <View style={{ gap: d.space.item }}>
              <View style={{ gap: d.space.tight }}>
                {comparisonText ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
                    {hasComparison && !money.hidden && diff !== 0 ? (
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
                    No previous data for comparison
                  </AppText>
                )}
              </View>
              <View>
                <FocalStatRow
                  label="Average per day"
                  value={
                    <MoneyText
                      amount={stats.averagePerDay}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  }
                />
                <FocalStatRow
                  label="Average transaction"
                  value={
                    <MoneyText
                      amount={stats.average}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  }
                />
                <FocalStatRow
                  label="Transactions"
                  value={
                    <AppText variant="money" style={{ color: d.color.onFocal }}>
                      {String(stats.count)}
                    </AppText>
                  }
                />
                <FocalStatRow
                  label="Largest"
                  value={
                    <MoneyText
                      amount={stats.largest}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  }
                />
                <FocalStatRow
                  label="Most recent"
                  value={
                    <AppText variant="money" style={{ color: d.color.onFocal }}>
                      {stats.lastDate ? formatDayMonth(new Date(stats.lastDate)) : '—'}
                    </AppText>
                  }
                />
              </View>
            </View>
          }
        />

        {budget ? (
          <Card>
            <View style={{ gap: d.space.related }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: d.space.related,
                }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  Budget this period
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: d.space.tight }}>
                  <MoneyText
                    amount={budget.spent}
                    variant="money"
                    tone={budget.remaining >= 0 ? 'neutral' : 'negative'}
                    showSign={false}
                  />
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    of
                  </AppText>
                  <MoneyText amount={budget.budget.amount} variant="money" tone="neutral" showSign={false} />
                </View>
              </View>
              <PrivacyBoundary
                label="Budget progress hidden"
                fallback={
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Amounts hidden
                  </AppText>
                }>
                <ProgressBar
                  progress={budget.percent}
                  height={d.size.progressTrack}
                  color={
                    budget.percent >= 100 ? d.color.expense : budget.percent >= 85 ? d.color.warning : d.color.income
                  }
                />
              </PrivacyBoundary>
              <AppText variant="meta" style={{ color: budget.remaining >= 0 ? d.color.mutedInk : d.color.expense }}>
                {budget.remaining >= 0
                  ? `${money.format(budget.remaining)} left · ${money.format(budget.safeToSpendPerDay)}/day safe to spend`
                  : `${money.format(Math.abs(budget.remaining))} over budget`}
              </AppText>
            </View>
          </Card>
        ) : null}

        {trend.points.some((point) => point.net > 0) ? (
          <Card>
            <AppText variant="section" style={{ color: d.color.ink, marginBottom: d.space.related }}>
              Trend
            </AppText>
            <ChartFrame height={chartHeight} accessibilityLabel={`Spending trend for ${category.name}`}>
              <LineChart
                points={trend.points.map((point) => ({
                  key: point.key,
                  label: point.label,
                  fullLabel: point.fullLabel,
                  value: point.net,
                }))}
                height={chartHeight}
                color={d.color.primary}
                showAverage
              />
            </ChartFrame>
          </Card>
        ) : null}

        {monthlyRow && monthlyRow.total > 0 ? (
          <Card>
            <SectionHeader
              title="Month on month"
              actionLabel="All categories"
              onAction={() => router.push('/category-trends' as never)}
            />
            <View style={{ gap: d.space.item }}>
              <MonthCyclePicker
                monthStartDay={monthStartDay}
                value={cycleOffset}
                onChange={setCycleOffset}
                label={currentCycle?.fullLabel ?? 'This cycle'}
              />
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  gap: d.space.item,
                }}>
                <MoneyText amount={monthlyRow.current} variant="metric" tone="neutral" showSign={false} />
                {monthlyChangeNode}
              </View>
              <ChartFrame height={chartHeight} accessibilityLabel={`Monthly spending for ${category.name}`}>
                <BarChart
                  points={monthly.months.map((bucket, index) => ({
                    key: bucket.key,
                    label: bucket.label,
                    fullLabel: bucket.fullLabel,
                    value: monthlyRow.totals[index] ?? 0,
                  }))}
                  height={chartHeight}
                  color={d.color.primary}
                  compactLabels
                />
              </ChartFrame>
              <View>
                <KeyValueRow
                  label={previousCycle ? `Previous · ${previousCycle.fullLabel}` : 'Previous cycle'}
                  value={<MoneyText amount={monthlyRow.previous} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Average per month"
                  value={<MoneyText amount={monthlyRow.average} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Transactions (12 months)"
                  value={
                    <AppText variant="money" style={{ color: d.color.ink }}>
                      {String(monthlyRow.count)}
                    </AppText>
                  }
                />
              </View>
            </View>
          </Card>
        ) : null}

        {breakdown.rows[0]?.children.length ? (
          <ListGroup title="Subcategories">
            {breakdown.rows[0].children.map((child) => (
              <SubcategoryRow
                key={child.categoryId ?? child.name}
                child={child}
                onPress={child.categoryId ? () => router.push(`/category/${child.categoryId}` as never) : undefined}
              />
            ))}
          </ListGroup>
        ) : null}

        {merchants.length > 0 ? (
          <ListGroup title="Merchants">
            {merchants.map((merchant) => (
              <MerchantRankRow
                key={merchant.name}
                merchant={merchant}
                onPress={() => router.push(`/merchant/${encodeURIComponent(merchant.name)}` as never)}
              />
            ))}
          </ListGroup>
        ) : null}

        <View>
          <SectionHeader title="Transactions" />
          {periodTransactions.length === 0 ? (
            <EmptyState
              title="Nothing here yet"
              message="No transactions in this category for the selected period."
              actionLabel="Add transaction"
              onAction={() => router.push('/transaction/new')}
            />
          ) : (
            <View>
              {periodTransactions.map((row, index) => (
                <React.Fragment key={row.id}>
                  {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                  <LedgerRow
                    title={row.merchant || row.description || 'Transaction'}
                    subtitle={`${formatDayMonth(new Date(row.date))} · ${row.accountName}${
                      row.type === 'refund' ? ' · Refund' : ''
                    }`}
                    amountMinor={row.amount}
                    amountTone="auto"
                    showSign
                    icon={row.categoryIcon ? (row.categoryIcon as IconName) : 'pricetag-outline'}
                    iconColor={row.categoryColor ?? category.color}
                    onPress={() => router.push(`/transaction/${row.id}` as never)}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
          <Button
            label="View all in Transactions"
            accessibilityLabel={`Open all ${category.name} transactions`}
            variant="secondary"
            icon="receipt-outline"
            fullWidth
            onPress={() => router.push(drillDownHref as never)}
            style={{ marginTop: d.space.block }}
          />
        </View>
      </View>

      <CustomRangeSheet
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        value={customRange}
        onApply={(next) => {
          setCustomRange(next);
          setPeriod('custom');
        }}
      />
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

function ChangePill({ change, invert }: { change: number; invert?: boolean }) {
  const money = useMoney();
  if (money.hidden) return null;
  const up = change > 0;
  const bad = invert ? up : !up;
  const tone: 'neutral' | 'positive' | 'negative' = change === 0 ? 'neutral' : bad ? 'negative' : 'positive';
  const label =
    change === 0
      ? 'No change'
      : `${up ? '+' : '−'}${money.percent(Math.abs(change), 0)} ${up ? 'higher' : 'lower'}`;
  return (
    <StatusLabel label={label} tone={tone} icon={change === 0 ? undefined : up ? 'arrow-up' : 'arrow-down'} />
  );
}

function SubcategoryRow({
  child,
  onPress,
}: {
  child: CategoryBreakdownRow;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const status =
    child.change !== null ? (
      <ChangePill change={child.change} invert />
    ) : money.hidden ? undefined : (
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        New this period
      </AppText>
    );
  return (
    <View style={{ paddingBottom: money.hidden ? 0 : d.space.item }}>
      <LedgerRow
        title={child.name}
        subtitle={`${money.percent(child.share, 0)} of spending${
          child.count > 0 ? ` · ${child.count} transaction${child.count === 1 ? '' : 's'}` : ''
        }`}
        amountMinor={child.total}
        amountTone="neutral"
        showSign={false}
        icon={child.icon ? (child.icon as IconName) : 'pricetag-outline'}
        iconColor={child.color}
        status={status}
        onPress={onPress}
        accessibilityHint={onPress ? 'Opens subcategory' : undefined}
      />
      {!money.hidden ? (
        <ProgressBar
          progress={child.share}
          height={d.size.progressTrack}
          style={{ marginLeft: d.size.ledgerIcon + d.size.ledgerRowGap }}
        />
      ) : null}
    </View>
  );
}

function MerchantRankRow({ merchant, onPress }: { merchant: MerchantRow; onPress: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  return (
    <LedgerRow
      title={merchant.name}
      subtitle={`${merchant.count} transaction${merchant.count === 1 ? '' : 's'} · average ${money.format(merchant.average)}`}
      amountMinor={merchant.total}
      amountTone="neutral"
      showSign={false}
      icon="storefront-outline"
      iconColor={d.color.primary}
      onPress={onPress}
      accessibilityHint="Opens merchant detail"
    />
  );
}
