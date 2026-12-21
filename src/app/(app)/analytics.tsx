import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { PRIVACY_MASK, useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { useSettingsStore } from '@/stores/settings.store';
import { useTheme } from '@/theme/theme';
import { canUseMetricPair, fontScaleFactor, hexToRgba } from '@/theme/design';
import { Card, Divider, HeaderScrollScreen, IconName, KeyValueRow } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar, SegmentedControl } from '@/components/ui/controls';
import { EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, PrivacyBoundary, Section, StatusLabel } from '@/components/ui/primitives';
import { ChartFrame } from '@/components/ui/chart-frame';
import { AppHeader, TopTabs } from '@/components/AppHeader';
import { SwipePager } from '@/components/ui/SwipePager';
import { BarChart, ChartLegend, DonutChart, LineChart, MiniBars } from '@/components/charts';
import { CustomRangeSheet, PeriodPill, shortPeriodLabel } from '@/components/PeriodPicker';
import {
  getAccountBreakdown,
  getCategoryBreakdown,
  getDailySpendingStats,
  getMerchantOverview,
  getNetWorthChanges,
  getNetWorthRangeChange,
  getNetWorthTrend,
  getPeriodSummary,
  getSpendingVelocity,
  getTrend,
  getWeekdaySpending,
  type CategoryBreakdownRow,
  type MerchantRow,
} from '@/services/analytics.service';
import { getBudgetProgressList, type BudgetProgress } from '@/services/budgets.service';
import { getSubscriptionSummary } from '@/services/recurring.service';
import {
  daysInRange,
  formatDayMonth,
  getPeriodRange,
  pickTrendGranularity,
  previousRange,
  toISODate,
  type DateRange,
  type PeriodPreset,
} from '@/utils/date';
import { percentageChange } from '@/utils/money';

/**
 * Insights — Analysis template (DESIGN.md §06, §08, §09):
 *  Overview   → what changed, the primary totals, the spending plot, net worth, budgets
 *  Categories → where the money went, with ranked legend rows and budget context
 *  Trends     → spending over time compared with the previous period and ranked evidence
 *  Merchants  → which businesses received the money
 *
 * Every number on the screen comes from the same selected range and the same
 * SQL aggregation rules: transfers excluded, refunds netting against spending,
 * adjustments/debt movements never treated as income or expense.
 */

type InsightTab = 'overview' | 'categories' | 'trends' | 'merchants';
type CategoryKind = 'expense' | 'income';

const INSIGHT_TABS: { value: InsightTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'categories', label: 'Categories' },
  { value: 'trends', label: 'Trends' },
  { value: 'merchants', label: 'Merchants' },
];

const INSIGHT_PERIODS: PeriodPreset[] = ['thisWeek', 'thisMonth', 'lastMonth', '3m', '6m', '1y', 'custom'];

const WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function InsightsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const fontScale = useSettingsStore((state) => state.appearance.fontScale);
  const [tab, setTab] = useState<InsightTab>('overview');
  const tabIndex = INSIGHT_TABS.findIndex((entry) => entry.value === tab);
  const [period, setPeriod] = useState<PeriodPreset>('thisMonth');
  const [customRange, setCustomRange] = useState<DateRange | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense');
  const [merchantSearch, setMerchantSearch] = useState('');

  const range = useMemo(
    () => (period === 'custom' && customRange ? customRange : getPeriodRange(period, { monthStartDay })),
    [period, customRange, monthStartDay],
  );
  const previous = useMemo(() => previousRange(range), [range]);

  const query = useQuery(
    async () => {
      const [
        summary,
        categories,
        incomeCategories,
        merchantOverview,
        trend,
        previousTrend,
        velocity,
        daily,
        weekday,
        budgets,
        netWorthChanges,
        netWorthRange,
        netWorthTrend,
        accountsBreakdown,
        subscriptions,
      ] = await Promise.all([
        getPeriodSummary({ range }),
        getCategoryBreakdown({ range }, { kind: 'expense' }),
        getCategoryBreakdown({ range }, { kind: 'income' }),
        getMerchantOverview({ range }, 100),
        getTrend({ range }),
        getTrend({ range: previous }),
        getSpendingVelocity({ range }),
        getDailySpendingStats({ range }),
        getWeekdaySpending({ range }),
        getBudgetProgressList(),
        getNetWorthChanges(monthStartDay),
        getNetWorthRangeChange(range),
        getNetWorthTrend(range, pickTrendGranularity(range)),
        getAccountBreakdown({ range }),
        getSubscriptionSummary(),
      ]);
      return {
        summary,
        categories,
        incomeCategories,
        merchantOverview,
        trend,
        previousTrend,
        velocity,
        daily,
        weekday,
        budgets,
        netWorthChanges,
        netWorthRange,
        netWorthTrend,
        accountsBreakdown,
        subscriptions,
      };
    },
    [range.start.getTime(), range.end.getTime(), monthStartDay],
  );

  const data = query.data;
  const spendingChange = data ? percentageChange(data.summary.totals.netExpense, data.summary.previous.netExpense) : null;
  const incomeChange = data ? percentageChange(data.summary.totals.income, data.summary.previous.income) : null;
  const netCashFlowChange = data ? percentageChange(data.summary.totals.savings, data.summary.previous.savings) : null;
  const netWorthRangeChange = data ? data.netWorthRange.change : null;

  const insight = useMemo(() => {
    if (!data) return null;
    if (money.hidden) return 'Amounts are hidden. Turn off Privacy Mode to see the comparison for this period.';
    const rows = data.categories.rows;
    if (rows.length === 0) {
      return 'No spending is recorded in this period. Record a transaction and this view will explain where it went.';
    }
    const driver = [...rows].sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0))[0];
    const difference = Math.abs(data.summary.totals.netExpense - data.summary.previous.netExpense);
    if (spendingChange === null) {
      return `Spending was ${money.format(data.summary.totals.netExpense)}. There is no previous period with spending to compare against yet.`;
    }
    if (Math.abs(spendingChange) < 2) {
      return `Spending is broadly steady versus the previous ${shortPeriodLabel(period).toLowerCase()}. Biggest category: ${rows[0]!.name} at ${money.format(rows[0]!.total)}.`;
    }
    if (spendingChange > 0) {
      return driver?.change !== null && driver?.change !== undefined && driver.change > 0
        ? `Spending is up ${money.percent(spendingChange, 0)} (${money.format(difference)} more) versus the previous period, led by ${driver.name} (${money.percent(driver.change, 0)} higher).`
        : `Spending is up ${money.percent(spendingChange, 0)} (${money.format(difference)} more) versus the previous period.`;
    }
    return `Spending is down ${money.percent(Math.abs(spendingChange), 0)} (${money.format(difference)} less) versus the previous period. Biggest category: ${rows[0]!.name} at ${money.format(rows[0]!.total)}.`;
  }, [data, money, period, spendingChange]);

  const categoryBudget = useMemo(() => {
    const map = new Map<string, (typeof data extends null ? never : NonNullable<typeof data>['budgets'][number])>();
    for (const budget of data?.budgets ?? []) {
      if (budget.budget.categoryId) map.set(budget.budget.categoryId, budget);
    }
    return map;
  }, [data?.budgets]);

  const visibleMerchants = useMemo(() => {
    const needle = merchantSearch.trim().toLowerCase();
    const rows = data?.merchantOverview.rows ?? [];
    return needle ? rows.filter((row) => row.name.toLowerCase().includes(needle)) : rows;
  }, [data?.merchantOverview.rows, merchantSearch]);

  const notableChanges = useMemo(
    () =>
      (data?.categories.rows ?? [])
        .filter((row) => row.change !== null && Math.abs(row.change) >= 3)
        .sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0))
        .slice(0, 6),
    [data?.categories.rows],
  );

  const visibleAccounts = useMemo(
    () =>
      [...(data?.accountsBreakdown.rows ?? [])]
        .filter((row) => row.spent > 0)
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 6),
    [data?.accountsBreakdown.rows],
  );

  const overviewEmpty = data ? data.summary.totals.transactionCount === 0 && data.summary.totals.income === 0 : false;

  const contentWidth = Math.min(layout.width - layout.gutter * 2, layout.readingColumn ?? layout.maxContentWidth);
  const pairFits = canUseMetricPair(layout, contentWidth, fontScaleFactor(fontScale));
  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const netWorthChangeWords =
    netWorthRangeChange === null
      ? null
      : money.hidden
        ? 'Change hidden'
        : `${money.format(Math.abs(netWorthRangeChange))} ${netWorthRangeChange >= 0 ? 'higher' : 'lower'} in this period`;
  const netWorthChangeColor = money.hidden
    ? d.color.mutedInk
    : (netWorthRangeChange ?? 0) >= 0
      ? d.color.income
      : d.color.expense;

  return (
    <HeaderScrollScreen
      header={
        <>
          <AppHeader
            title="Insights"
            subtitle={`${formatDayMonth(range.start)} - ${formatDayMonth(range.end)}`}
            onSearch={() => router.push('/transactions?search=1' as never)}
            showBell
          />
          <TopTabs
            tabs={INSIGHT_TABS}
            value={tab}
            onChange={setTab}
          />
        </>
      }>
      <View style={{ gap: d.space.tight, marginTop: d.space.related, marginBottom: layout.sectionGap }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: d.space.related,
          }}>
          <PeriodPill
            value={period}
            onChange={(next) => {
              if (next === 'custom') {
                setCustomOpen(true);
                return;
              }
              setPeriod(next);
            }}
            options={INSIGHT_PERIODS}
            monthStartDay={monthStartDay}
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {daysInRange(range)} days · both dates included
          </AppText>
        </View>
        {period === 'custom' && customRange ? (
          <Pressable
            onPress={() => setCustomOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Edit custom range from ${formatDayMonth(customRange.start)} to ${formatDayMonth(customRange.end)}. Both dates are included`}
            style={({ pressed }) => ({
              alignSelf: 'flex-start',
              minHeight: d.size.touchTarget,
              justifyContent: 'center',
              gap: d.space.micro,
              opacity: pressed ? 0.7 : 1,
            })}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              {formatDayMonth(customRange.start)} → {formatDayMonth(customRange.end)} · edit
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Both the start and end dates are included.
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {query.loading && !data ? (
        <LoadingBlock label="Loading insights…" />
      ) : !data ? (
        <EmptyState title="No data yet" message="Add transactions to unlock insights." />
      ) : overviewEmpty ? (
        <EmptyState
          title="Nothing recorded in this period"
          message="Choose a wider date range, or add your first transaction. Insights will build themselves from the ledger."
          actionLabel="Add transaction"
          onAction={() => router.push('/transaction/new' as never)}
        />
      ) : (
        <SwipePager
          index={tabIndex < 0 ? 0 : tabIndex}
          count={INSIGHT_TABS.length}
          onIndexChange={(next) => setTab(INSIGHT_TABS[next]?.value ?? 'overview')}>
          <View style={{ gap: layout.sectionGap }}>
            {tab === 'overview' ? (
              <>
                {insight ? (
                  <MetricPanel
                    variant="focal"
                    label="What changed"
                    supporting={<AppText variant="body" style={{ color: d.color.onFocal }}>{insight}</AppText>}
                  />
                ) : null}

                <View style={{ gap: d.space.block }}>
                  <View style={{ flexDirection: pairFits ? 'row' : 'column', gap: d.space.block }}>
                    <View style={{ flex: pairFits ? 1 : undefined, minWidth: 0 }}>
                      <MetricPanel
                        variant="bare"
                        label="Total spending"
                        value={
                          <MoneyText
                            amount={-data.summary.totals.netExpense}
                            variant="metric"
                            tone="negative"
                            showSign={data.summary.totals.netExpense !== 0}
                          />
                        }
                        qualifier={changeWords(spendingChange, money)}
                      />
                    </View>
                    <View style={{ flex: pairFits ? 1 : undefined, minWidth: 0 }}>
                      <MetricPanel
                        variant="bare"
                        label="Total income"
                        value={
                          <MoneyText
                            amount={data.summary.totals.income}
                            variant="metric"
                            tone="positive"
                            showSign={data.summary.totals.income !== 0}
                          />
                        }
                        qualifier={changeWords(incomeChange, money)}
                      />
                    </View>
                  </View>
                  <Divider />
                  <MetricPanel
                    variant="bare"
                    label="Net cash flow"
                    value={
                      <MoneyText
                        amount={data.summary.totals.savings}
                        variant="metric"
                        tone="positive-negative"
                        showSign={data.summary.totals.savings !== 0}
                      />
                    }
                    qualifier={changeWords(netCashFlowChange, money)}
                    supporting={
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        Income minus spending in this period · savings rate{' '}
                        {money.percent(data.summary.totals.savingsRate, 0)}
                      </AppText>
                    }
                  />
                </View>

                <Section title="Spending trend">
                  <Card>
                    {data.trend.points.some((point) => point.net > 0) ? (
                      <ChartFrame
                        height={chartHeight}
                        title={`${granularityLabel(data.trend.granularity)} spending`}
                        comparison={<ChangePill change={spendingChange} invert />}
                        readout={`Highest ${money.format(data.trend.max, { compact: true })}`}
                        accessibilityLabel={`Spending trend by ${data.trend.granularity} from ${formatDayMonth(range.start)} to ${formatDayMonth(range.end)}`}>
                        <View
                          accessible
                          accessibilityLabel={`Spending trend by ${data.trend.granularity} from ${formatDayMonth(range.start)} to ${formatDayMonth(range.end)}`}>
                          <BarChart
                            points={data.trend.points.map((point) => ({
                              key: point.key,
                              label: point.label,
                              fullLabel: point.fullLabel,
                              value: point.net,
                            }))}
                            height={chartHeight}
                            color={d.color.primary}
                            compactLabels
                          />
                        </View>
                      </ChartFrame>
                    ) : (
                      <EmptyState compact title="No spending yet" message="No expenses were recorded in this range." />
                    )}
                  </Card>
                </Section>

                <Section title="Net worth" actionLabel="Health report" onAction={() => router.push('/reports/health' as never)}>
                  <Card>
                    {data.netWorthTrend.length > 1 ? (
                      <ChartFrame
                        height={chartHeight}
                        title="Current net worth"
                        value={
                          <MoneyText
                            amount={data.netWorthChanges.current}
                            variant="metric"
                            tone="neutral"
                            showSign={false}
                          />
                        }
                        readout={
                          netWorthChangeWords ? (
                            <AppText variant="meta" style={{ color: netWorthChangeColor }}>
                              {netWorthChangeWords}
                            </AppText>
                          ) : undefined
                        }
                        accessibilityLabel="Net worth trend for the selected period">
                        <View accessible accessibilityLabel="Net worth trend for the selected period">
                          <LineChart
                            points={data.netWorthTrend.map((point) => ({
                              key: point.key,
                              label: point.label,
                              fullLabel: point.fullLabel,
                              value: point.value,
                            }))}
                            height={chartHeight}
                            baseline="auto"
                            showArea
                            color={d.color.primary}
                          />
                        </View>
                      </ChartFrame>
                    ) : (
                      <View style={{ gap: d.space.tight }}>
                        <AppText variant="action" style={{ color: d.color.mutedInk }}>
                          Current net worth
                        </AppText>
                        <MoneyText
                          amount={data.netWorthChanges.current}
                          variant="metric"
                          tone="neutral"
                          showSign={false}
                        />
                        {netWorthChangeWords ? (
                          <AppText variant="meta" style={{ color: netWorthChangeColor }}>
                            {netWorthChangeWords}
                          </AppText>
                        ) : null}
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          Add another account or transaction to see the trend.
                        </AppText>
                      </View>
                    )}
                  </Card>
                </Section>

                <Section title="Budgets in focus" actionLabel="All budgets" onAction={() => router.push('/budgets' as never)}>
                  {data.budgets.length === 0 ? (
                    <EmptyState
                      compact
                      title="No budgets yet"
                      message="Set a category limit to see progress and remaining money here."
                      actionLabel="Create a budget"
                      onAction={() => router.push('/budgets' as never)}
                    />
                  ) : (
                    <View>
                      {[...data.budgets]
                        .sort((a, b) => b.percent - a.percent)
                        .slice(0, 4)
                        .map((budget, index) => (
                          <React.Fragment key={budget.budget.id}>
                            {index > 0 ? <Divider /> : null}
                            <BudgetFocusRow
                              budget={budget}
                              onPress={() => router.push(`/budget/${budget.budget.id}` as never)}
                            />
                          </React.Fragment>
                        ))}
                    </View>
                  )}
                </Section>

                {data.subscriptions.activeCount > 0 ? (
                  <Section
                    title="Subscriptions"
                    actionLabel="All recurring"
                    onAction={() => router.push('/recurring' as never)}>
                    <View>
                      <KeyValueRow
                        label="Monthly total"
                        value={
                          <MoneyText
                            amount={data.subscriptions.monthlyTotal}
                            variant="money"
                            tone="neutral"
                            showSign={false}
                          />
                        }
                      />
                      <Divider />
                      <KeyValueRow
                        label="Annualised estimate"
                        value={
                          <MoneyText
                            amount={data.subscriptions.annualTotal}
                            variant="money"
                            tone="neutral"
                            showSign={false}
                          />
                        }
                      />
                    </View>
                  </Section>
                ) : null}
              </>
            ) : null}

            {tab === 'categories' ? (
              <>
                <SegmentedControl
                  options={[
                    { value: 'expense', label: 'Spending' },
                    { value: 'income', label: 'Income' },
                  ]}
                  value={categoryKind}
                  onChange={setCategoryKind}
                />

                {(() => {
                  const breakdown = categoryKind === 'expense' ? data.categories : data.incomeCategories;
                  const rows = breakdown.rows;
                  if (rows.length === 0) {
                    return (
                      <EmptyState
                        title={categoryKind === 'expense' ? 'No spending yet' : 'No income yet'}
                        message={
                          categoryKind === 'expense'
                            ? 'Expense categories appear here once you record spending in this period.'
                            : 'Income categories appear here once you record income in this period.'
                        }
                        actionLabel="Add transaction"
                        onAction={() => router.push('/transaction/new' as never)}
                      />
                    );
                  }
                  const top = rows.slice(0, 6);
                  const otherTotal = rows.slice(6).reduce((sum, row) => sum + row.total, 0);
                  const othersRow: CategoryBreakdownRow | null =
                    otherTotal > 0
                      ? {
                          categoryId: null,
                          name: 'Others',
                          color: d.color.mutedInk,
                          icon: 'ellipsis-horizontal',
                          total: otherTotal,
                          share: breakdown.total > 0 ? (otherTotal / breakdown.total) * 100 : 0,
                          count: 0,
                          gross: otherTotal,
                          refunds: 0,
                          previousTotal: 0,
                          change: null,
                          children: [],
                        }
                      : null;
                  const slices = [
                    ...top.map((row) => ({
                      id: row.categoryId ?? 'uncategorised',
                      label: row.name,
                      value: row.total,
                      color: row.color,
                    })),
                    ...(otherTotal > 0
                      ? [{ id: 'others', label: 'Others', value: otherTotal, color: d.color.mutedInk }]
                      : []),
                  ];
                  const legendRows: CategoryBreakdownRow[] = [...top, ...(othersRow ? [othersRow] : [])];

                  return (
                    <>
                      <View style={{ gap: d.space.tight }}>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {categoryKind === 'expense' ? 'Total spending' : 'Total income'}
                        </AppText>
                        <MoneyText
                          amount={breakdown.total}
                          variant="metric"
                          tone={categoryKind === 'expense' ? 'neutral' : 'positive'}
                          showSign={false}
                        />
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {rows.length} {categoryKind === 'expense' ? 'spending' : 'income'} categor
                          {rows.length === 1 ? 'y' : 'ies'} · 100% reconciled with the transactions in this range
                        </AppText>
                      </View>

                      <Card>
                        <View style={{ gap: d.space.block }}>
                          <PrivacyBoundary
                            style={{ alignItems: 'center' }}
                            label="Category breakdown hidden while amounts are masked"
                            fallback={
                              <View
                                style={{
                                  alignSelf: 'stretch',
                                  height: 168,
                                  borderRadius: d.shape.panel,
                                  backgroundColor: d.color.mutedSurface,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}>
                                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                  Amounts hidden
                                </AppText>
                              </View>
                            }>
                            <DonutChart
                              size={168}
                              thickness={22}
                              slices={slices}
                              centerTop="Total"
                              centerBottom={money.format(breakdown.total, { compact: true })}
                            />
                          </PrivacyBoundary>

                          <View>
                            {legendRows.map((row, index) => {
                              const isOthers = othersRow !== null && row === othersRow;
                              return (
                                <React.Fragment key={row.categoryId ?? row.name}>
                                  {index > 0 ? <Divider /> : null}
                                  <CategoryLegendRow
                                    row={row}
                                    onPress={isOthers ? undefined : () => openCategory(row, categoryKind, range)}
                                  />
                                </React.Fragment>
                              );
                            })}
                          </View>
                        </View>
                      </Card>

                      <View>
                        {rows.map((row, index) => {
                          const budget =
                            categoryKind === 'expense' && row.categoryId
                              ? categoryBudget.get(row.categoryId)
                              : undefined;
                          return (
                            <React.Fragment key={row.categoryId ?? 'uncategorised'}>
                              {index > 0 ? <Divider /> : null}
                              <CategoryRow
                                row={row}
                                kind={categoryKind}
                                budget={budget}
                                onPress={() => openCategory(row, categoryKind, range)}
                              />
                            </React.Fragment>
                          );
                        })}
                      </View>

                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        Percentages use total {categoryKind === 'expense' ? 'spending' : 'income'} for this period.
                        Refunds reduce the category they belong to; transfers are excluded.
                      </AppText>
                    </>
                  );
                })()}
              </>
            ) : null}

            {tab === 'trends' ? (
              <>
                <Section title="Spending over time">
                  <Card>
                    {data.trend.points.some(
                      (point) => point.net > 0 || (data.previousTrend.points ?? []).some((p) => p.net > 0),
                    ) ? (
                      <ChartFrame
                        height={chartHeight}
                        title={`${granularityLabel(data.trend.granularity)} spending`}
                        value={
                          <MoneyText
                            amount={data.summary.totals.netExpense}
                            variant="metric"
                            tone="neutral"
                            showSign={false}
                          />
                        }
                        comparison={<ChangePill change={spendingChange} invert />}
                        accessibilityLabel={`Spending this period compared with the previous period, by ${data.trend.granularity}`}
                        legend={
                          <ChartLegend
                            items={[
                              { color: d.color.primary, label: 'This period' },
                              { color: d.color.mutedInk, label: 'Previous period', dashed: true },
                            ]}
                          />
                        }>
                        <View
                          accessible
                          accessibilityLabel={`Spending this period compared with the previous period, by ${data.trend.granularity}`}>
                          <LineChart
                            points={data.trend.points.map((point) => ({
                              key: point.key,
                              label: point.label,
                              fullLabel: point.fullLabel,
                              value: point.net,
                            }))}
                            comparison={data.previousTrend.points.map((point, index) => ({
                              key: `previous-${point.key}`,
                              label: data.trend.points[index]?.label ?? point.label,
                              fullLabel: point.fullLabel,
                              value: point.net,
                            }))}
                            height={chartHeight}
                            showAverage
                            color={d.color.primary}
                          />
                        </View>
                      </ChartFrame>
                    ) : (
                      <EmptyState
                        compact
                        title="No trend yet"
                        message="There is no spending in either this period or the previous one."
                      />
                    )}
                  </Card>
                </Section>

                <Section title="What changed">
                  {notableChanges.length === 0 ? (
                    <EmptyState
                      compact
                      title="No notable changes"
                      message="Category changes of 3% or more will appear here once a previous period has activity."
                    />
                  ) : (
                    <View>
                      {notableChanges.map((row, index) => (
                        <React.Fragment key={row.categoryId ?? row.name}>
                          {index > 0 ? <Divider /> : null}
                          <Pressable
                            onPress={() => openCategory(row, 'expense', range)}
                            accessibilityRole="button"
                            accessibilityLabel={
                              money.hidden
                                ? `${row.name}, amount hidden`
                                : `${row.name}, ${money.format(row.total)}, was ${money.format(row.previousTotal)}`
                            }
                            style={({ pressed }) => ({
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: d.space.item,
                              minHeight: d.size.ledgerRowTwoLine,
                              paddingVertical: d.space.item,
                              backgroundColor: pressed ? d.color.pressed : 'transparent',
                            })}>
                            <View
                              style={{
                                width: d.space.related,
                                height: d.space.related,
                                borderRadius: d.shape.chip,
                                backgroundColor: row.color,
                              }}
                            />
                            <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                              <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                                {row.name}
                              </AppText>
                              <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
                                Was {money.format(row.previousTotal, { compact: true })}
                              </AppText>
                            </View>
                            <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                              <MoneyText
                                amount={row.total}
                                variant="money"
                                tone="neutral"
                                showSign={false}
                              />
                              <ChangePill change={row.change} invert />
                            </View>
                          </Pressable>
                        </React.Fragment>
                      ))}
                    </View>
                  )}
                </Section>

                <Section title="Pace & daily">
                  <Card>
                    <View style={{ gap: d.space.block }}>
                      <View style={{ gap: d.space.related }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'baseline',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: d.space.related,
                          }}>
                          <AppText variant="body" style={{ color: d.color.mutedInk }}>
                            Spending pace
                          </AppText>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                            <MoneyText
                              amount={data.velocity.currentPerDay}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                              /day
                            </AppText>
                          </View>
                        </View>
                        <ProgressBar
                          progress={
                            money.hidden
                              ? 0
                              : data.velocity.previousPerDay > 0
                                ? Math.min(200, (data.velocity.currentPerDay / data.velocity.previousPerDay) * 100) / 2
                                : 50
                          }
                          height={d.size.progressTrack}
                          color={
                            money.hidden
                              ? d.color.primary
                              : data.velocity.change !== null && data.velocity.change > 0
                                ? d.color.expense
                                : d.color.income
                          }
                        />
                      </View>

                      <View>
                        <KeyValueRow
                          label="Previous pace"
                          value={
                            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                              <MoneyText
                                amount={data.velocity.previousPerDay}
                                variant="money"
                                tone="neutral"
                                showSign={false}
                              />
                              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                /day
                              </AppText>
                            </View>
                          }
                        />
                        <Divider />
                        <KeyValueRow
                          label="Projected by period end"
                          value={
                            <MoneyText
                              amount={data.velocity.projectedTotal}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                        <Divider />
                        <KeyValueRow
                          label="Today"
                          value={
                            <MoneyText
                              amount={data.daily.today}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                        <Divider />
                        <KeyValueRow
                          label="7-day average"
                          value={
                            <MoneyText
                              amount={data.daily.average7}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                        <Divider />
                        <KeyValueRow
                          label="30-day average"
                          value={
                            <MoneyText
                              amount={data.daily.average30}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                        <Divider />
                        <KeyValueRow
                          label="Heaviest day"
                          value={
                            <AppText variant="money" style={{ color: d.color.ink }}>
                              {data.daily.highest
                                ? `${money.format(data.daily.highest.amount)} · ${formatDayMonth(new Date(data.daily.highest.date))}`
                                : '—'}
                            </AppText>
                          }
                        />
                      </View>

                      <ChartFrame
                        height={chartHeight}
                        title="Day of week"
                        accessibilityLabel="Spending by day of week">
                        <View accessible accessibilityLabel="Spending by day of week">
                          <MiniBars
                            height={chartHeight}
                            points={data.weekday.map((day, index) => ({
                              key: String(day.weekday),
                              label: WEEKDAY_SHORT[index] ?? '',
                              value: day.total,
                            }))}
                            color={d.color.primary}
                          />
                        </View>
                      </ChartFrame>
                    </View>
                  </Card>
                </Section>

                <Section
                  title="Spending by account"
                  actionLabel="Accounts"
                  onAction={() => router.push('/accounts' as never)}>
                  {visibleAccounts.length === 0 ? (
                    <EmptyState
                      compact
                      title="No account activity"
                      message="Record spending to see which account it came from."
                    />
                  ) : (
                    <View>
                      {visibleAccounts.map((row, index) => (
                        <React.Fragment key={row.accountId}>
                          {index > 0 ? <Divider /> : null}
                          <Pressable
                            onPress={() => router.push(`/account/${row.accountId}` as never)}
                            accessibilityRole="button"
                            accessibilityLabel={
                              money.hidden
                                ? `${row.name}, amount hidden`
                                : `${row.name}, ${money.format(row.spent)}, ${money.percent(row.share, 0)} of spending`
                            }
                            style={({ pressed }) => ({
                              flexDirection: 'row',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: d.space.related,
                              minHeight: d.size.ledgerRowOneLine,
                              paddingVertical: d.space.item,
                              backgroundColor: pressed ? d.color.pressed : 'transparent',
                            })}>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: d.space.related,
                                flexGrow: 1,
                                flexShrink: 1,
                                flexBasis: d.size.ledgerLabelMinWidth,
                                minWidth: 0,
                              }}>
                              <View
                                style={{
                                  width: d.space.related,
                                  height: d.space.related,
                                  borderRadius: d.shape.chip,
                                  backgroundColor: row.color ?? d.color.primary,
                                }}
                              />
                              <AppText variant="row" numberOfLines={2} style={{ flex: 1, minWidth: 0, color: d.color.ink }}>
                                {row.name}
                              </AppText>
                            </View>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'baseline',
                                gap: d.space.related,
                                marginLeft: 'auto',
                              }}>
                              <MoneyText
                                amount={row.spent}
                                variant="money"
                                tone="neutral"
                                showSign={false}
                              />
                              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                {money.percent(row.share, 0)}
                              </AppText>
                            </View>
                          </Pressable>
                        </React.Fragment>
                      ))}
                    </View>
                  )}
                </Section>
              </>
            ) : null}

            {tab === 'merchants' ? (
              <>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: d.space.related,
                    backgroundColor: d.color.mutedSurface,
                    borderRadius: d.shape.input,
                    borderWidth: 1,
                    borderColor: d.color.outline,
                    paddingLeft: d.size.fieldHorizontalInset,
                    paddingRight: d.space.tight,
                    minHeight: d.size.field,
                  }}>
                  <Ionicons name="search-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                  <TextInput
                    value={merchantSearch}
                    onChangeText={setMerchantSearch}
                    placeholder="Search merchants"
                    placeholderTextColor={d.color.mutedInk}
                    accessibilityLabel="Search merchants"
                    autoCorrect={false}
                    style={{
                      flex: 1,
                      paddingVertical: 0,
                      color: d.color.ink,
                      ...d.type.body,
                    }}
                  />
                  {merchantSearch ? (
                    <Pressable
                      onPress={() => setMerchantSearch('')}
                      accessibilityRole="button"
                      accessibilityLabel="Clear merchant search"
                      style={{
                        width: d.size.touchTarget,
                        height: d.size.touchTarget,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                    </Pressable>
                  ) : null}
                </View>

                <View style={{ gap: d.space.related }}>
                  <View style={{ flexDirection: pairFits ? 'row' : 'column', gap: d.space.block }}>
                    <View style={{ flex: pairFits ? 1 : undefined, minWidth: 0 }}>
                      <MetricPanel
                        variant="bare"
                        label="Merchant spending"
                        value={
                          <MoneyText
                            amount={data.merchantOverview.attributedSpending}
                            variant="metric"
                            tone="neutral"
                            showSign={false}
                          />
                        }
                      />
                    </View>
                    <View style={{ flex: pairFits ? 1 : undefined, minWidth: 0 }}>
                      <MetricPanel
                        variant="bare"
                        label="Merchants"
                        value={
                          <AppText variant="metric" style={{ color: d.color.ink }}>
                            {data.merchantOverview.merchantCount}
                          </AppText>
                        }
                      />
                    </View>
                  </View>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    A merchant is where you spent (Amazon); a category is what you bought (shopping). Shares use all
                    spending in this period.
                  </AppText>
                </View>

                {visibleMerchants.length === 0 ? (
                  <EmptyState
                    title={merchantSearch ? 'No matching merchants' : 'No merchant data yet'}
                    message={
                      merchantSearch
                        ? 'Try a different name or clear the search.'
                        : 'Add a merchant when recording a transaction to see where your money goes.'
                    }
                    actionLabel={merchantSearch ? 'Clear search' : 'Add transaction'}
                    onAction={
                      merchantSearch
                        ? () => setMerchantSearch('')
                        : () => router.push('/transaction/new' as never)
                    }
                  />
                ) : (
                  <View>
                    {visibleMerchants.map((merchant, index) => (
                      <React.Fragment key={merchant.name}>
                        {index > 0 ? <Divider /> : null}
                        <MerchantListRow merchant={merchant} rank={index + 1} range={range} />
                      </React.Fragment>
                    ))}
                  </View>
                )}

                {data.merchantOverview.unattributedSpending > 0 ? (
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {money.format(data.merchantOverview.unattributedSpending)} of spending has no merchant name. Those
                    transactions still count in every total; they simply cannot be ranked here.
                  </AppText>
                ) : null}

                <Button
                  label="Merchant names & aliases"
                  variant="secondary"
                  onPress={() => router.push('/merchants' as never)}
                  style={{ alignSelf: 'flex-start' }}
                />
              </>
            ) : null}
          </View>
        </SwipePager>
      )}

      <CustomRangeSheet
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        value={customRange}
        onApply={(next) => {
          setCustomRange(next);
          setPeriod('custom');
        }}
      />
    </HeaderScrollScreen>
  );
}

/* ------------------------------- Components -------------------------------- */

function openCategory(row: CategoryBreakdownRow, kind: CategoryKind, range: DateRange) {
  const rangeQuery = `period=custom&from=${toISODate(range.start)}&to=${toISODate(range.end)}`;
  if (!row.categoryId) {
    router.push(`/transactions?uncategorised=1&${rangeQuery}` as never);
    return;
  }
  if (kind === 'income') {
    router.push(
      `/transactions?categoryId=${encodeURIComponent(row.categoryId)}&categoryName=${encodeURIComponent(row.name)}&${rangeQuery}` as never,
    );
    return;
  }
  router.push(`/category/${row.categoryId}?${rangeQuery}` as never);
}

function granularityLabel(granularity: 'day' | 'week' | 'month'): string {
  return granularity === 'day' ? 'Daily' : granularity === 'week' ? 'Weekly' : 'Monthly';
}

function changeWords(change: number | null, money: ReturnType<typeof useMoney>): string {
  if (money.hidden) return 'Comparison hidden';
  if (change === null) return 'No previous period to compare';
  const pct = money.percent(Math.abs(change), 0);
  return change >= 0 ? `${pct} more than previous period` : `${pct} less than previous period`;
}

function ChangePill({ change, invert = false }: { change: number | null; invert?: boolean }) {
  const money = useMoney();
  if (change === null) {
    return <StatusLabel label="No prior period" tone="neutral" />;
  }
  if (money.hidden) {
    return <StatusLabel label={PRIVACY_MASK} tone="neutral" />;
  }
  const up = change >= 0;
  const good = invert ? !up : up;
  return (
    <StatusLabel
      label={money.percent(Math.abs(change), Math.abs(change) < 10 ? 1 : 0)}
      tone={good ? 'positive' : 'negative'}
      icon={up ? 'arrow-up' : 'arrow-down'}
    />
  );
}

function BudgetFocusRow({ budget, onPress }: { budget: BudgetProgress; onPress: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const name = budget.categoryName ?? budget.budget.name ?? 'Budget';
  const remainingWords =
    budget.remaining >= 0
      ? `${money.format(budget.remaining)} left · ${money.format(budget.safeToSpendPerDay)}/day safe`
      : `${money.format(Math.abs(budget.remaining))} over budget`;
  const label = money.hidden
    ? `${name}, amount hidden`
    : `${name}, ${money.format(budget.spent)} of ${money.format(budget.budget.amount)}, ${remainingWords}`;
  const barColor = money.hidden
    ? d.color.primary
    : budget.percent >= 100
      ? d.color.expense
      : budget.percent >= 85
        ? d.color.warning
        : d.color.primary;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: d.size.ledgerRowTwoLine,
        paddingVertical: d.space.item,
        gap: d.space.tight,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: d.space.related }}>
        <AppText
          variant="row"
          numberOfLines={2}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: d.size.ledgerLabelMinWidth,
            color: d.color.ink,
          }}>
          {name}
        </AppText>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: d.space.tight,
            marginLeft: 'auto',
            flexShrink: 0,
          }}>
          <MoneyText amount={budget.spent} variant="money" tone="neutral" showSign={false} />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            /
          </AppText>
          <MoneyText amount={budget.budget.amount} variant="meta" tone="muted" showSign={false} />
        </View>
      </View>
      <ProgressBar progress={money.hidden ? 0 : budget.percent} height={d.size.progressTrack} color={barColor} />
      <AppText
        variant="meta"
        style={{
          color: !money.hidden && budget.remaining < 0 ? d.color.expense : d.color.mutedInk,
        }}>
        {remainingWords}
      </AppText>
    </Pressable>
  );
}

function CategoryLegendRow({ row, onPress }: { row: CategoryBreakdownRow; onPress?: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const label = money.hidden
    ? `${row.name}, amount hidden`
    : `${row.name}, ${money.format(row.total)}, ${money.percent(row.share, 0)} of total`;
  const content = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: d.space.related,
        minHeight: d.size.touchTarget,
        paddingVertical: d.space.item,
      }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: d.size.ledgerLabelMinWidth,
          minWidth: 0,
        }}>
        <View
          style={{
            width: d.space.related,
            height: d.space.related,
            borderRadius: d.shape.chip,
            backgroundColor: row.color,
          }}
        />
        <AppText variant="row" numberOfLines={2} style={{ flex: 1, minWidth: 0, color: d.color.ink }}>
          {row.name}
        </AppText>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: d.space.related,
          marginLeft: 'auto',
        }}>
        <MoneyText amount={row.total} variant="money" tone="neutral" showSign={false} />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {money.percent(row.share, 0)}
        </AppText>
      </View>
    </View>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ backgroundColor: pressed ? d.color.pressed : 'transparent' })}>
      {content}
    </Pressable>
  );
}

function CategoryRow({
  row,
  kind,
  budget,
  onPress,
}: {
  row: CategoryBreakdownRow;
  kind: CategoryKind;
  budget?: BudgetProgress;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const kindLabel = kind === 'expense' ? 'spending' : 'income';
  const label = money.hidden
    ? `${row.name}, amount hidden`
    : `${row.name}, ${money.format(row.total)}, ${money.percent(row.share, 1)} of ${kindLabel}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: hexToRgba(row.color, 0.16),
        }}>
        <Ionicons
          name={(row.icon as IconName) ?? 'pricetag-outline'}
          size={d.size.iconRow}
          color={row.color}
          accessible={false}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: d.space.related }}>
          <View
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: d.size.ledgerLabelMinWidth,
              minWidth: 0,
              gap: d.space.micro,
            }}>
            <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
              {row.name}
            </AppText>
            <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
              {row.count} transaction{row.count === 1 ? '' : 's'} · {money.percent(row.share, 1)} of {kindLabel}
            </AppText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: d.space.micro, marginLeft: 'auto' }}>
            <MoneyText amount={row.total} variant="money" tone="neutral" showSign={false} />
            <ChangePill change={row.change} invert={kind === 'expense'} />
          </View>
        </View>
        <ProgressBar
          progress={money.hidden ? 0 : row.share}
          height={d.size.progressTrack}
          color={row.color}
        />
        {budget ? (
          <AppText
            variant="meta"
            style={{
              color: !money.hidden && budget.remaining < 0 ? d.color.expense : d.color.mutedInk,
            }}>
            Budget {money.percent(budget.percent, 0)} used ·{' '}
            {budget.remaining >= 0
              ? `${money.format(budget.remaining)} left`
              : `${money.format(Math.abs(budget.remaining))} over`}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

function MerchantListRow({ merchant, rank, range }: { merchant: MerchantRow; rank: number; range: DateRange }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const label = money.hidden
    ? `${merchant.name}, amount hidden`
    : `${merchant.name}, ${money.format(merchant.total)}, ${merchant.count} transactions, ${money.percent(merchant.share, 1)} of spending`;

  return (
    <Pressable
      onPress={() =>
        router.push(
          `/merchant/${encodeURIComponent(merchant.name)}?period=custom&from=${toISODate(range.start)}&to=${toISODate(range.end)}` as never,
        )
      }
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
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
        <AppText variant="caption" style={{ color: d.color.onFocal }}>
          {rank}
        </AppText>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: d.space.related }}>
          <View
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: d.size.ledgerLabelMinWidth,
              minWidth: 0,
              gap: d.space.micro,
            }}>
            <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
              {merchant.name}
            </AppText>
            <AppText variant="meta" numberOfLines={2} style={{ color: d.color.mutedInk }}>
              {merchant.count}× · avg {money.format(merchant.average)} · {money.percent(merchant.share, 1)} of
              spending
            </AppText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: d.space.micro, marginLeft: 'auto' }}>
            <MoneyText amount={merchant.total} variant="money" tone="neutral" showSign={false} />
            <ChangePill change={merchant.change} invert />
          </View>
        </View>
        <ProgressBar
          progress={money.hidden ? 0 : merchant.share}
          height={d.size.progressTrack}
          color={d.color.primary}
        />
      </View>
      <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
    </Pressable>
  );
}
