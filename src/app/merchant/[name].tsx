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
  ListGroup,
  ScrollScreen,
  ScreenHeader,
  SectionHeader,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, ProgressBar } from '@/components/ui/controls';
import { LedgerRow, MetricPanel } from '@/components/ui/primitives';
import { ChartFrame } from '@/components/ui/chart-frame';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { LineChart } from '@/components/charts';
import { PeriodChips, CustomRangeSheet } from '@/components/PeriodPicker';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getMerchantDetail, type MerchantCategoryRow } from '@/services/analytics.service';
import { listTransactions } from '@/services/transactions.service';
import {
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
 * Merchant detail — Detail template (DESIGN.md §08):
 * identity → exact net figure and comparison → explanation → category mix and
 * monthly trend → refund-aware transactions.
 *
 * A merchant is the shop/recipient; categories say what the purchase was for.
 * Totals are net of refunds, the share denominator is all spending in the
 * period, and the transaction list uses the same date range as the summary.
 */
export default function MerchantDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const { name, from, to } = useLocalSearchParams<{ name: string; from?: string; to?: string }>();
  const merchantName = name ? decodeURIComponent(name) : '';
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

  const range = useMemo(
    () => (period === 'custom' && customRange ? customRange : getPeriodRange(period, { monthStartDay })),
    [period, customRange, monthStartDay],
  );

  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const query = useQuery(async () => {
    if (!merchantName) return null;
    const fromDate = toISODate(range.start);
    const toDate = toISODate(range.end);
    const [detail, transactions] = await Promise.all([
      getMerchantDetail({ range }, merchantName),
      listTransactions({
        merchantCanonical: merchantName,
        from: fromDate,
        to: toDate,
        limit: 200,
        includeRefunds: true,
        sort: 'date_desc',
      }),
    ]);
    return { detail, transactions };
  }, [merchantName, range.start.getTime(), range.end.getTime()]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <ScreenHeader title={merchantName || 'Merchant'} />
        <LoadingBlock label="Loading merchant…" />
      </ScrollScreen>
    );
  }
  if (query.error) {
    return (
      <ScrollScreen>
        <ScreenHeader title={merchantName || 'Merchant'} />
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const data = query.data;
  const detail = data?.detail ?? null;
  const isEmpty = !data || (data.detail.count === 0 && data.detail.refundCount === 0);
  const headerTitle = detail && !isEmpty ? detail.name : merchantName || 'Merchant';

  const previousWindow = previousRange(range);
  const comparisonTarget =
    period === 'thisMonth' || period === 'lastMonth' ? formatMonthYear(previousWindow.start) : 'the previous period';

  const difference = detail ? detail.total - detail.previousTotal : 0;
  let comparisonText: string | null = null;
  if (detail && detail.change !== null && detail.previousTotal > 0) {
    if (money.hidden) {
      comparisonText = 'Amounts hidden';
    } else if (difference === 0) {
      comparisonText = `Level with ${comparisonTarget} · ${money.percent(0, 1)} change`;
    } else {
      comparisonText = `${money.format(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than ${comparisonTarget} · ${money.percent(
        Math.abs(detail.change),
        1,
      )} ${difference > 0 ? 'higher' : 'lower'}`;
    }
  }

  const ledgerHref = detail
    ? `/transactions?merchantCanonical=${encodeURIComponent(detail.name)}&merchantName=${encodeURIComponent(
        detail.name,
      )}&from=${toISODate(range.start)}&to=${toISODate(range.end)}`
    : `/transactions?merchantCanonical=${encodeURIComponent(merchantName)}&merchantName=${encodeURIComponent(
        merchantName,
      )}&from=${toISODate(range.start)}&to=${toISODate(range.end)}`;

  return (
    <ScrollScreen>
      <ScreenHeader
        title={headerTitle}
        subtitle="Merchant · where you spent"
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
            <Ionicons name="storefront-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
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
          options={['thisMonth', 'lastMonth', '30d', '3m', '6m', '1y', 'all', 'custom']}
        />
        {period === 'custom' && customRange ? (
          <View style={{ alignItems: 'flex-start' }}>
            <Chip
              label={`${formatDayMonth(customRange.start)} → ${formatDayMonth(customRange.end)} · Edit range`}
              icon="calendar-outline"
              onPress={() => setCustomOpen(true)}
              accessibilityLabel={`Custom range from ${formatDayMonth(customRange.start)} to ${formatDayMonth(
                customRange.end,
              )}. Edit range`}
            />
          </View>
        ) : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {formatDayMonth(range.start)} – {formatDayMonth(range.end)}
        </AppText>
      </View>

      {data && detail && !isEmpty ? (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label={`Spent · ${formatDayMonth(range.start)} – ${formatDayMonth(range.end)}`}
            value={
              <MoneyText
                amount={detail.total}
                variant="display"
                tone="neutral"
                showSign={false}
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={`${detail.count} transaction${detail.count === 1 ? '' : 's'} · ${money.percent(
              detail.share,
              1,
            )} of all spending this period`}
            supporting={
              <View style={{ gap: d.space.item }}>
                <View style={{ gap: d.space.tight }}>
                  {comparisonText ? (
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
                      {detail.change !== null && !money.hidden && difference !== 0 ? (
                        <Ionicons
                          name={difference > 0 ? 'arrow-up' : 'arrow-down'}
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
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  {detail.refunds > 0
                    ? `Merchant totals are net of ${money.format(detail.refunds)} in refunds across ${detail.refundCount} refund${
                        detail.refundCount === 1 ? '' : 's'
                      }.`
                    : 'Merchant totals are net of refunds; none were recorded in this period.'}
                </AppText>
                <View>
                  <FocalStatRow
                    label="Transactions"
                    value={
                      <AppText variant="money" style={{ color: d.color.onFocal }}>
                        {String(detail.count)}
                      </AppText>
                    }
                  />
                  <FocalStatRow
                    label="Average"
                    value={
                      <MoneyText
                        amount={detail.average}
                        variant="money"
                        tone="neutral"
                        showSign={false}
                        style={{ color: d.color.onFocal }}
                      />
                    }
                  />
                  <FocalStatRow
                    label="Largest"
                    value={
                      <MoneyText
                        amount={detail.largest}
                        variant="money"
                        tone="neutral"
                        showSign={false}
                        style={{ color: d.color.onFocal }}
                      />
                    }
                  />
                  <FocalStatRow
                    label="Last used"
                    value={
                      <AppText variant="money" style={{ color: d.color.onFocal }}>
                        {detail.lastUsed ? formatDayMonth(new Date(detail.lastUsed)) : '—'}
                      </AppText>
                    }
                  />
                </View>
              </View>
            }
          />

          {detail.categories.length > 0 ? (
            <ListGroup title="What you bought here">
              {detail.categories.map((category) => (
                <CategoryMixRow
                  key={category.categoryId ?? category.name}
                  category={category}
                  onPress={
                    category.categoryId
                      ? () => router.push(`/category/${category.categoryId}` as never)
                      : undefined
                  }
                />
              ))}
            </ListGroup>
          ) : null}

          {detail.trend.some((point) => point.value > 0) ? (
            <Card>
              <AppText variant="section" style={{ color: d.color.ink, marginBottom: d.space.related }}>
                Monthly trend
              </AppText>
              {detail.trend.filter((point) => point.value > 0).length > 1 ? (
                <ChartFrame height={chartHeight} accessibilityLabel={`Monthly spending trend for ${detail.name}`}>
                  <LineChart
                    points={detail.trend}
                    height={chartHeight}
                    color={d.color.primary}
                    showAverage
                  />
                </ChartFrame>
              ) : (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  There is only one month of activity in this range, so there is no trend line to compare yet.
                </AppText>
              )}
            </Card>
          ) : null}

          <View>
            <SectionHeader
              title={`Transactions (${data.transactions.length})`}
              actionLabel="Open ledger"
              onAction={() => router.push(ledgerHref as never)}
            />
            {data.transactions.length === 0 ? (
              <EmptyState
                title="No rows in this range"
                message="The summary and the transaction list always use the same date range."
                actionLabel="Try last 3 months"
                onAction={() => setPeriod('3m')}
              />
            ) : (
              <View>
                {data.transactions.slice(0, 60).map((row, index) => (
                  <React.Fragment key={row.id}>
                    {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                    <LedgerRow
                      title={row.merchant || row.description || 'Transaction'}
                      subtitle={`${formatDayMonth(new Date(row.date))} · ${row.categoryName ?? 'Uncategorised'} · ${
                        row.accountName
                      }${row.type === 'refund' ? ' · Refund' : ''}`}
                      amountMinor={row.amount}
                      amountTone="auto"
                      showSign
                      icon={row.categoryIcon ? (row.categoryIcon as IconName) : 'pricetag-outline'}
                      iconColor={row.categoryColor ?? d.color.primary}
                      onPress={() => router.push(`/transaction/${row.id}` as never)}
                    />
                  </React.Fragment>
                ))}
              </View>
            )}
            {data.transactions.length > 60 ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related, textAlign: 'center' }}>
                Showing 60 of {data.transactions.length}. Open the ledger for the full list.
              </AppText>
            ) : null}
          </View>

          <Button
            label="Open all transactions"
            variant="secondary"
            icon="receipt-outline"
            fullWidth
            onPress={() => router.push(ledgerHref as never)}
          />
        </View>
      ) : (
        <EmptyState
          title="No activity here"
          message={`No expenses from ${merchantName || 'this merchant'} in the selected period. Try a wider date range.`}
          actionLabel="Try last 3 months"
          onAction={() => setPeriod('3m')}
        />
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

function CategoryMixRow({
  category,
  onPress,
}: {
  category: MerchantCategoryRow;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  return (
    <View style={{ paddingBottom: money.hidden ? 0 : d.space.item }}>
      <LedgerRow
        title={category.name}
        subtitle={`${money.percent(category.share, 0)} of spending here${
          category.count > 0 ? ` · ${category.count} transaction${category.count === 1 ? '' : 's'}` : ''
        }`}
        amountMinor={category.total}
        amountTone="neutral"
        showSign={false}
        icon={category.icon ? (category.icon as IconName) : 'pricetag-outline'}
        iconColor={category.color}
        onPress={onPress}
        accessibilityHint={onPress ? 'Opens category detail' : undefined}
      />
      {!money.hidden ? (
        <ProgressBar
          progress={category.share}
          height={d.size.progressTrack}
          style={{ marginLeft: d.size.ledgerIcon + d.size.ledgerRowGap }}
        />
      ) : null}
    </View>
  );
}
