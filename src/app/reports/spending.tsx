import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { IconName, KeyValueRow, ListGroup, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { ChartFrame } from '@/components/ui/chart-frame';
import { LedgerRow, MetricPanel, PrivacyBoundary, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { DonutChart, LineChart } from '@/components/charts';
import { PeriodChips } from '@/components/PeriodPicker';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useChartColors } from '@/hooks/useChartColors';
import { useSettingsStore } from '@/stores/settings.store';
import {
  getCategoryBreakdown,
  getDailySpendingStats,
  getPeriodSummary,
  getSpendingVelocity,
  getTopMerchants,
  getTrend,
  getWeekdaySpending,
  type MerchantRow,
} from '@/services/analytics.service';
import { formatDayMonth, getPeriodRange, previousRange, type PeriodPreset } from '@/utils/date';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Spending report — Analysis template (DESIGN.md §06/§08/§09):
 * period → focal total and plain-language comparison → summary → trend plot →
 * pace and weekday rhythm → ranked category and merchant rows. Charts are
 * masked in Privacy Mode with an "Amounts hidden" fallback.
 */
export default function SpendingReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const chart = useChartColors();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const [period, setPeriod] = useState<PeriodPreset>('thisMonth');

  const range = useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay]);
  const previous = useMemo(() => previousRange(range), [range]);

  const query = useQuery(
    async () => {
      const [summary, previousSummary, categories, merchants, trend, velocity, daily, weekday] = await Promise.all([
        getPeriodSummary({ range }),
        getPeriodSummary({ range: previous }),
        getCategoryBreakdown({ range }),
        getTopMerchants({ range }, 15),
        getTrend({ range }),
        getSpendingVelocity({ range }),
        getDailySpendingStats({ range }),
        getWeekdaySpending({ range }),
      ]);
      return { summary, previousSummary, categories, merchants, trend, velocity, daily, weekday };
    },
    [range.start.getTime(), range.end.getTime()],
  );

  const data = query.data;
  const weekdayMax = Math.max(...(data?.weekday.map((day) => day.total) ?? [1]), 1);
  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const signedPercent = (value: number, digits: number) => {
    if (money.hidden) return money.percent(value, digits);
    if (value > 0) return `+${money.percent(value, digits)}`;
    if (value < 0) return `−${money.percent(Math.abs(value), digits)}`;
    return money.percent(0, digits);
  };

  const totals = data?.summary.totals;
  const previousTotals = data?.previousSummary.totals;
  const difference = totals && previousTotals ? totals.netExpense - previousTotals.netExpense : 0;
  const comparison =
    money.hidden
      ? 'Amounts hidden while privacy mode is on.'
      : difference > 0
        ? `Spent ${money.format(difference)} more than the previous period.`
        : difference < 0
          ? `Spent ${money.format(Math.abs(difference))} less than the previous period.`
          : 'Spent the same as the previous period.';

  return (
    <ScrollScreen>
      <ScreenHeader title="Spending report" subtitle="Where every rupee went" />
      <PeriodChips
        value={period}
        onChange={setPeriod}
        options={['thisMonth', 'lastMonth', '7d', '30d', '3m', '6m', '1y']}
        style={{ marginBottom: d.space.block }}
      />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !data || !totals ? (
        <LoadingBlock label="Reading your spending…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Total spending, net of refunds"
            value={
              <MoneyText
                amount={totals.netExpense}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
                showSign={false}
              />
            }
            qualifier={`${range.label} · ${formatDayMonth(range.start)} – ${formatDayMonth(range.end)}`}
            supporting={
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                {comparison}
              </AppText>
            }
          />

          <Section title="Summary">
            <ListGroup>
              <KeyValueRow
                label="Income"
                value={<MoneyText amount={totals.income} variant="money" tone="positive" />}
              />
              <KeyValueRow
                label="Gross expenses"
                value={<MoneyText amount={-totals.expenses} variant="money" tone="negative" />}
              />
              {totals.refunds > 0 ? (
                <KeyValueRow
                  label="Refunds"
                  value={<MoneyText amount={totals.refunds} variant="money" tone="positive" />}
                />
              ) : null}
              <KeyValueRow
                label="Saved"
                value={<MoneyText amount={totals.savings} variant="money" tone="positive-negative" showSign />}
              />
              <KeyValueRow
                label="Transactions"
                value={<AppText variant="money" style={{ color: d.color.ink }}>{String(totals.transactionCount)}</AppText>}
              />
            </ListGroup>
          </Section>

          <Section title="Spending trend">
            <ChartFrame>
              <LineChart
                points={data.trend.points.map((point) => ({
                  key: point.key,
                  label: point.label,
                  fullLabel: point.fullLabel,
                  value: point.net,
                }))}
                height={chartHeight}
                showArea
                color={d.color.primary}
              />
            </ChartFrame>
          </Section>

          <Section title="Pace and daily rhythm">
            <View style={{ gap: d.space.block }}>
              <View style={{ gap: d.space.tight }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: d.space.related,
                  }}>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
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
                {!money.hidden ? (
                  <ProgressBar
                    progress={
                      data.velocity.previousPerDay > 0
                        ? Math.min(200, (data.velocity.currentPerDay / data.velocity.previousPerDay) * 100) / 2
                        : 50
                    }
                    height={d.size.progressTrack}
                    color={
                      data.velocity.change !== null && data.velocity.change > 0
                        ? d.color.expense
                        : d.color.income
                    }
                  />
                ) : null}
              </View>

              <ListGroup>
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
                <KeyValueRow
                  label="Projection by period end"
                  value={
                    <MoneyText
                      amount={data.velocity.projectedTotal}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                    />
                  }
                />
                <KeyValueRow
                  label="Today"
                  value={<MoneyText amount={data.daily.today} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="7-day average"
                  value={<MoneyText amount={data.daily.average7} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="30-day average"
                  value={<MoneyText amount={data.daily.average30} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Heaviest day"
                  value={
                    data.daily.highest ? (
                      <AppText variant="money" style={{ color: d.color.ink }}>
                        {`${money.format(data.daily.highest.amount)} · ${formatDayMonth(new Date(data.daily.highest.date))}`}
                      </AppText>
                    ) : (
                      <AppText variant="money" style={{ color: d.color.mutedInk }}>
                        —
                      </AppText>
                    )
                  }
                />
                <KeyValueRow
                  label="Active days"
                  value={<AppText variant="money" style={{ color: d.color.ink }}>{String(data.daily.activeDays)}</AppText>}
                />
                <KeyValueRow
                  label="Average per active day"
                  value={
                    <MoneyText
                      amount={data.daily.averagePerActiveDay}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                    />
                  }
                />
              </ListGroup>

              <View style={{ gap: d.space.related }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Spending by weekday
                </AppText>
                <PrivacyBoundary
                  fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: d.space.related }}>
                    {data.weekday.map((day) => (
                      <View
                        key={day.weekday}
                        style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: d.space.tight }}>
                        <View
                          style={{
                            width: '100%',
                            height: Math.max(3, (day.total / weekdayMax) * 48),
                            borderRadius: d.shape.track,
                            backgroundColor: d.color.primary,
                            opacity: 0.85,
                          }}
                        />
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {WEEKDAY_LABELS[day.weekday]}
                        </AppText>
                      </View>
                    ))}
                  </View>
                </PrivacyBoundary>
              </View>
            </View>
          </Section>

          <Section title="Categories">
            {data.categories.rows.length === 0 ? (
              <EmptyState
                compact
                title="No spending in this period"
                message="Categorised expenses and refunds will appear here."
              />
            ) : (
              <View style={{ gap: d.space.block }}>
                <PrivacyBoundary
                  fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                  <View style={{ alignItems: 'center' }}>
                    <DonutChart
                      size={150}
                      thickness={20}
                      slices={data.categories.rows.slice(0, 6).map((row, index) => ({
                        id: row.categoryId ?? 'none',
                        label: row.name,
                        value: row.total,
                        color: chart.slice(index, row.color),
                      }))}
                      centerTop="Total"
                      centerBottom={money.format(data.categories.total, { compact: true })}
                      onSlicePress={(slice) => {
                        if (slice.id !== 'none') router.push(`/category/${slice.id}` as never);
                      }}
                    />
                  </View>
                </PrivacyBoundary>

                <ListGroup>
                  {data.categories.rows.map((row) => (
                    <LedgerRow
                      key={row.categoryId ?? 'none'}
                      title={row.name}
                      subtitle={`${row.count} transaction${row.count === 1 ? '' : 's'} · ${money.percent(
                        row.share,
                        1,
                      )} of spending${
                        row.children.length > 0
                          ? ` · ${row.children.length} subcategor${row.children.length === 1 ? 'y' : 'ies'}`
                          : ''
                      }`}
                      amountNode={<MoneyText amount={row.total} variant="money" tone="neutral" showSign={false} />}
                      status={
                        !money.hidden && row.change !== null ? (
                          <AppText
                            variant="meta"
                            style={{ color: row.change > 0 ? d.color.expense : d.color.income }}>
                            {signedPercent(row.change, 0)} vs prev
                          </AppText>
                        ) : null
                      }
                      icon={(row.icon as IconName | null) ?? 'pricetag-outline'}
                      iconColor={row.color}
                      onPress={
                        row.categoryId
                          ? () => router.push(`/category/${row.categoryId}` as never)
                          : undefined
                      }
                      accessibilityLabel={
                        money.hidden
                          ? `${row.name}, amount hidden`
                          : `${row.name}, ${row.count} transaction${row.count === 1 ? '' : 's'}, ${money.percent(
                              row.share,
                              1,
                            )} of spending${
                              row.change !== null ? `, ${signedPercent(row.change, 0)} versus previous period` : ', new'
                            }`
                      }
                    />
                  ))}
                </ListGroup>
              </View>
            )}
          </Section>

          <Section title="Merchants">
            {data.merchants.length === 0 ? (
              <EmptyState
                compact
                title="No merchant data in this period"
                message="Merchants on categorised spending will appear here."
              />
            ) : (
              <ListGroup>
                {data.merchants.map((merchant) => (
                  <MerchantRow key={merchant.name} merchant={merchant} />
                ))}
              </ListGroup>
            )}
          </Section>
        </View>
      )}
    </ScrollScreen>
  );
}

function MerchantRow({ merchant }: { merchant: MerchantRow }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();

  const label = money.hidden
    ? `${merchant.name}, amount hidden`
    : `${merchant.name}, ${money.format(merchant.total)}, ${money.percent(
        merchant.share,
        0,
      )} of spending, ${merchant.count} transaction${merchant.count === 1 ? '' : 's'}, average ${money.format(
        merchant.average,
      )}, largest ${money.format(merchant.largest)}${
        merchant.change !== null
          ? `, ${merchant.change > 0 ? 'up' : merchant.change < 0 ? 'down' : 'unchanged'} ${money.percent(
              Math.abs(merchant.change),
              0,
            )} versus previous period`
          : ''
      }`;

  return (
    <Pressable
      onPress={() => router.push(`/merchant/${encodeURIComponent(merchant.name)}` as never)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        paddingVertical: d.space.item,
        gap: d.space.tight,
        minHeight: d.size.ledgerRowTwoLine,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {merchant.name}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {money.percent(merchant.share, 1)} of spending · {merchant.count} transaction
            {merchant.count === 1 ? '' : 's'}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <MoneyText amount={merchant.total} variant="money" tone="neutral" showSign={false} />
          {merchant.change !== null && !money.hidden ? (
            <AppText
              variant="meta"
              style={{ color: merchant.change > 0 ? d.color.expense : d.color.income }}>
              {merchant.change > 0 ? '+' : merchant.change < 0 ? '−' : ''}
              {money.percent(Math.abs(merchant.change), 0)} vs prev
            </AppText>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </View>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        Avg {money.format(merchant.average)} · largest {money.format(merchant.largest)}
      </AppText>
    </Pressable>
  );
}
