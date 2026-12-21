import React from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { canUseMetricPair, fontScaleFactor, hexToRgba } from '@/theme/design';
import { KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, PrivacyBoundary, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AiMonthlyReview } from '@/components/AiMonthlyReview';
import { DonutChart } from '@/components/charts';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getMonthlyReview } from '@/services/reports.service';
import { formatMonthYear, formatDayMonth } from '@/utils/date';

/**
 * Monthly review — Analysis template (DESIGN.md §06/§08):
 * month header → engine-calculated summary (saved, income vs spent) → AI
 * interpretation → highlights, comparison and where the money went. The AI
 * block has its own card; the rest is plain rows and sections.
 */
export default function MonthlyReviewScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const fontScale = useSettingsStore((state) => state.appearance.fontScale);
  const query = useQuery(() => getMonthlyReview(monthStartDay), [monthStartDay]);
  const review = query.data;

  const contentWidth = Math.min(layout.width - layout.gutter * 2, layout.readingColumn ?? layout.maxContentWidth);
  const pairFits = canUseMetricPair(layout, contentWidth, fontScaleFactor(fontScale));

  const signedPercent = (value: number, digits: number) => {
    if (money.hidden) return money.percent(value, digits);
    if (value > 0) return `+${money.percent(value, digits)}`;
    if (value < 0) return `−${money.percent(Math.abs(value), digits)}`;
    return money.percent(0, digits);
  };

  const savingsComparison = review
    ? money.hidden
      ? 'Amounts hidden while privacy mode is on.'
      : review.savingsChangePercent === null
        ? 'No prior month to compare.'
        : review.savingsChangePercent > 0
          ? `Saved ${money.percent(Math.abs(review.savingsChangePercent), 0)} more than last month.`
          : review.savingsChangePercent < 0
            ? `Saved ${money.percent(Math.abs(review.savingsChangePercent), 0)} less than last month.`
            : 'Saved the same as last month.'
    : '';

  return (
    <ScrollScreen>
      <ScreenHeader title="Monthly review" subtitle={review ? formatMonthYear(review.range.start) : 'This month'} />

      {query.error && !review ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !review ? (
        <LoadingBlock label="Reviewing the month…" />
      ) : review.income === 0 && review.expenses === 0 ? (
        <EmptyState
          title="Nothing to review yet"
          message="Once you record income and spending this month, Wallnut writes a review from your actual numbers."
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Saved this month"
            value={<MoneyText amount={review.saved} variant="display" tone="neutral" style={{ color: d.color.onFocal }} />}
            qualifier={`${formatMonthYear(review.range.start)} · savings rate ${money.percent(review.savingsRate, 1)}`}
            supporting={
              <View style={{ gap: d.space.item }}>
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  {savingsComparison}
                </AppText>
                <View style={{ gap: d.space.tight }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: d.space.related }}>
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      Savings rate
                    </AppText>
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      {money.percent(review.savingsRate, 1)}
                    </AppText>
                  </View>
                  {!money.hidden ? (
                    <ProgressBar
                      progress={Math.max(0, Math.min(100, review.savingsRate))}
                      height={d.size.progressTrack}
                      color={d.color.primary}
                      trackColor={hexToRgba(d.color.onFocal, 0.16)}
                    />
                  ) : null}
                </View>
              </View>
            }
          />

          <View style={{ flexDirection: pairFits ? 'row' : 'column', gap: d.space.item }}>
            <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Income
              </AppText>
              <MoneyText amount={review.income} variant="metric" tone="positive" />
            </View>
            <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Spent
              </AppText>
              <MoneyText amount={-review.expenses} variant="metric" tone="negative" />
            </View>
          </View>

          <AiMonthlyReview range={review.range} />

          <Section title="Highlights">
            <ListGroup>
              {review.biggestCategory ? (
                <ListRow
                  title={review.biggestCategory.name}
                  subtitle="Biggest category"
                  value={<MoneyText amount={review.biggestCategory.total} variant="money" tone="neutral" showSign={false} />}
                />
              ) : null}
              {review.biggestMerchant ? (
                <ListRow
                  title={review.biggestMerchant.name}
                  subtitle="Biggest merchant"
                  value={<MoneyText amount={review.biggestMerchant.total} variant="money" tone="neutral" showSign={false} />}
                />
              ) : null}
              {review.largestExpense ? (
                <ListRow
                  title={review.largestExpense.merchant ?? review.largestExpense.description ?? 'Expense'}
                  subtitle={`Largest expense · ${formatDayMonth(new Date(review.largestExpense.date))}`}
                  value={<MoneyText amount={review.largestExpense.amount} variant="money" tone="neutral" showSign={false} />}
                />
              ) : null}
              <KeyValueRow
                label="Transactions"
                value={<AppText variant="money" style={{ color: d.color.ink }}>{String(review.transactionCount)}</AppText>}
              />
              {review.refunds > 0 ? (
                <KeyValueRow
                  label="Refunded"
                  value={<MoneyText amount={review.refunds} variant="money" tone="neutral" showSign={false} />}
                />
              ) : null}
            </ListGroup>
          </Section>

          <Section title={`Compared with ${formatMonthYear(review.previousRange.start)}`}>
            <ListGroup>
              <KeyValueRow
                label="Spending"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {review.spendingChangePercent === null ? '—' : signedPercent(review.spendingChangePercent, 1)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Savings"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {review.savingsChangePercent === null ? '—' : signedPercent(review.savingsChangePercent, 1)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Net worth"
                value={<MoneyText amount={review.netWorthChange} variant="money" tone="positive-negative" showSign />}
              />
            </ListGroup>
          </Section>

          {review.topCategories.length > 0 ? (
            <Section title="Where it went">
              <PrivacyBoundary fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                <View style={{ gap: d.space.block }}>
                  <View style={{ alignItems: 'center' }}>
                    <DonutChart
                      size={150}
                      thickness={20}
                      slices={review.topCategories.map((category) => ({
                        id: category.name,
                        label: category.name,
                        value: category.total,
                        color: category.color,
                      }))}
                      centerTop="Spent"
                      centerBottom={money.format(review.expenses, { compact: true })}
                    />
                  </View>
                  <ListGroup>
                    {review.topCategories.map((category) => (
                      <View
                        key={category.name}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: d.space.related,
                          paddingVertical: d.space.item,
                          minHeight: d.size.touchTarget,
                        }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: category.color }} />
                        <AppText variant="row" numberOfLines={2} style={{ flex: 1, color: d.color.ink }}>
                          {category.name}
                        </AppText>
                        {category.change !== null ? (
                          <AppText
                            variant="meta"
                            style={{ color: category.change > 0 ? d.color.expense : d.color.income }}>
                            {signedPercent(category.change, 0)}
                          </AppText>
                        ) : null}
                        <MoneyText amount={category.total} variant="money" tone="neutral" showSign={false} />
                      </View>
                    ))}
                  </ListGroup>
                </View>
              </PrivacyBoundary>
            </Section>
          ) : null}
        </View>
      )}
    </ScrollScreen>
  );
}
