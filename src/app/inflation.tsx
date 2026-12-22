import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney, type MoneyFormat } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import {
  Divider,
  KeyValueRow,
  ListGroup,
  ListRow,
  ScrollScreen,
  ScreenHeader,
  type IconName,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section, StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { ChartFrame, ChartLegendRow } from '@/components/ui/chart-frame';
import { LineChart } from '@/components/charts';
import { BottomSheet } from '@/components/ui/sheets';
import { getPersonalInflation } from '@/services/inflation.service';
import { formatDayMonth, fromISODate } from '@/utils/date';
import {
  inflationConfidenceLabel,
  type InflationConfidence,
  type InflationItemResult,
} from '@/utils/inflation';

/**
 * Personal inflation — Analysis template (DESIGN.md §06/§08).
 * Focal personal inflation percentage → how it is measured & confidence →
 * monthly cost of the baseline basket chart → category breakdown → biggest
 * price increases / item price history → frequency vs average-cost spending
 * growth. Falls back to explicitly labelled spending growth when no item
 * prices exist. Privacy Mode masks every amount, percentage and chart.
 */

const CONFIDENCE_TONES: Record<InflationConfidence, StatusTone> = {
  high: 'positive',
  medium: 'primary',
  low: 'warning',
};

function impactColor(money: MoneyFormat, value: number, theme: ReturnType<typeof useTheme>): string {
  if (money.hidden) return theme.design.color.mutedInk;
  if (value > 0) return theme.design.color.warning;
  if (value < 0) return theme.design.color.income;
  return theme.design.color.ink;
}

function dateLabel(iso: string): string {
  return formatDayMonth(fromISODate(iso) ?? new Date(iso));
}

export default function PersonalInflationScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const query = useQuery(() => getPersonalInflation(), [], {
    scopes: ['prices', 'transactions', 'recurring', 'categories', 'settings'],
    name: 'inflation',
  });

  const report = query.data;
  const inflation = report?.inflation ?? null;
  const spending = report?.spending ?? null;
  const selectedItem = useMemo(
    () => (selectedKey && inflation ? inflation.items.find((item) => item.key === selectedKey) ?? null : null),
    [selectedKey, inflation],
  );

  const priceItems = useMemo(
    () => (inflation ? inflation.items : []),
    [inflation],
  );
  const increases = useMemo(
    () => priceItems.filter((item) => item.monthlyImpact > 0).slice(0, 3),
    [priceItems],
  );

  const confidence = inflation?.confidence ?? 'low';
  const basis = inflation?.basis ?? 'none';
  const spendingGrowthPercent = spending?.changePercent ?? null;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Personal inflation"
        subtitle="What keeping your lifestyle costs now"
        hint={{
          id: 'inflation',
          message:
            'Wallnut prices your own baseline basket from shopping-list and receipt prices plus recurring subscription changes. No external price feeds — when unit prices are missing it shows spending growth instead, clearly labelled.',
        }}
      />

      {query.loading && !report ? (
        <LoadingBlock label="Pricing your basket…" />
      ) : query.error && !report ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : !inflation || !report || basis === 'none' ? (
        <EmptyState
          title="No price history yet"
          message="Record a shopping list or receipts with item prices to build your personal inflation basket. Until then, Wallnut can only measure spending totals."
          actionLabel="Open shopping lists"
          onAction={() => router.push('/shopping' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label={basis === 'prices' ? 'Personal inflation' : 'Spending growth'}
            value={
              <AppText variant="display" style={{ color: d.color.onFocal }}>
                {money.percent(inflation.inflationPercent ?? 0, 1)}
              </AppText>
            }
            qualifier={
              basis === 'prices'
                ? `Baseline basket ${money.format(inflation.baselineMonthlyCost)} → ${money.format(
                    inflation.currentMonthlyCost,
                  )} a month`
                : 'Latest completed cycle vs 3-month average · spending totals'
            }
            supporting={
              money.hidden ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Amounts hidden while privacy mode is on.
                </AppText>
              ) : basis === 'prices' ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Keeping your previous lifestyle costs about {money.format(Math.abs(inflation.monthlyImpact))}{' '}
                  {inflation.monthlyImpact >= 0 ? 'more' : 'less'} a month.
                </AppText>
              ) : (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Transaction totals changed by {money.format(Math.abs(inflation.monthlyImpact))} a month vs the
                  3-month average — spending growth, not a unit-price measure.
                </AppText>
              )
            }
            testID="personal-inflation-focal"
          />

          <Section title="How this is measured">
            <View style={{ gap: d.space.related }}>
              <StatusLabel
                label={inflationConfidenceLabel(confidence)}
                tone={CONFIDENCE_TONES[confidence]}
              />
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                {basis === 'prices'
                  ? `Weighted basket of ${inflation.itemCount} tracked price${
                      inflation.itemCount === 1 ? '' : 's'
                    } — ${inflation.comparableItemCount} item price${
                      inflation.comparableItemCount === 1 ? '' : 's'
                    } from shopping lists/receipts and ${inflation.subscriptionCount} recurring bill${
                      inflation.subscriptionCount === 1 ? '' : 's'
                    } — across ${inflation.monthsTracked} month${inflation.monthsTracked === 1 ? '' : 's'}. Quantities stay at your baseline so the change reflects prices, not buying more.`
                  : 'No comparable item prices yet, so this is spending growth from your latest completed cycle against the 3-month average. Add priced items in shopping lists or keep receipts to unlock a true unit-price basket.'}
              </AppText>
              {basis === 'spending' ? (
                <Button
                  label="Open shopping lists"
                  variant="secondary"
                  onPress={() => router.push('/shopping' as never)}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
            </View>
          </Section>

          {basis === 'prices' && inflation.trend.length > 0 ? (
            <Section title="Cost of your baseline basket">
              <ChartFrame
                value={
                  <MoneyText
                    amount={inflation.currentMonthlyCost}
                    variant="metric"
                    tone="neutral"
                    showSign={false}
                  />
                }
                comparison={
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Baseline {money.format(inflation.baselineMonthlyCost)}
                  </AppText>
                }
                legend={
                  <ChartLegendRow
                    color={d.color.primary}
                    name="Monthly cost of the same basket"
                  />
                }
                dataList={
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {inflation.trend[0]!.fullLabel}: {money.format(inflation.trend[0]!.monthlyCost)} ·{' '}
                    {inflation.trend[inflation.trend.length - 1]!.fullLabel}:{' '}
                    {money.format(inflation.trend[inflation.trend.length - 1]!.monthlyCost)}.
                  </AppText>
                }
                accessibilityLabel="Monthly cost of your baseline basket">
                <LineChart
                  points={inflation.trend.map((point) => ({
                    key: point.key,
                    label: point.label,
                    fullLabel: point.fullLabel,
                    value: point.monthlyCost,
                  }))}
                  height={layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone}
                  showArea
                  baseline="auto"
                  color={d.color.primary}
                />
              </ChartFrame>
            </Section>
          ) : null}

          {inflation.categories.length > 0 ? (
            <Section title="By category">
              <ListGroup>
                {inflation.categories.map((category) => (
                  <ListRow
                    key={category.categoryId ?? category.name}
                    title={category.name}
                    subtitle={
                      basis === 'prices'
                        ? `${category.itemCount} tracked item${category.itemCount === 1 ? '' : 's'} · ${money.percent(
                            category.changePercent,
                            1,
                          )}`
                        : `${category.itemCount} transaction${category.itemCount === 1 ? '' : 's'} · ${money.percent(
                            category.changePercent,
                            1,
                          )}`
                    }
                    icon="pricetag-outline"
                    value={
                      <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                        <AppText
                          variant="money"
                          style={{ color: impactColor(money, category.monthlyImpact, theme) }}>
                          {money.format(category.monthlyImpact, { sign: 'always' })}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          /month
                        </AppText>
                      </View>
                    }
                  />
                ))}
              </ListGroup>
            </Section>
          ) : null}

          {basis === 'prices' && increases.length > 0 ? (
            <Section title="Biggest price increases">
              <ListGroup>
                {increases.map((item) => (
                  <PriceItemRow
                    key={`increase-${item.key}`}
                    item={item}
                    money={money}
                    onPress={() => setSelectedKey(item.key)}
                  />
                ))}
              </ListGroup>
            </Section>
          ) : null}

          {basis === 'prices' && priceItems.length > 0 ? (
            <Section title="Item price history">
              <View style={{ gap: d.space.related }}>
                <ListGroup>
                  {priceItems.map((item) => (
                    <PriceItemRow
                      key={item.key}
                      item={item}
                      money={money}
                      onPress={() => setSelectedKey(item.key)}
                    />
                  ))}
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Tap an item to see its recorded price history. Item prices come from shopping lists and receipts;
                  subscription prices come from the amounts charged in your ledger.
                </AppText>
              </View>
            </Section>
          ) : null}

          {spending ? (
            <Section title={`Spending: frequency vs average cost (${spending.periodLabel})`}>
              <View style={{ gap: d.space.related }}>
                <ListGroup>
                  <SpendingChangeRow
                    label="Spending change vs 3-month average"
                    amount={spending.changeAmount}
                    percent={spendingGrowthPercent}
                    money={money}
                  />
                  <SpendingChangeRow
                    label={spending.frequencyEffect >= 0 ? 'From buying more often' : 'From buying less often'}
                    amount={spending.frequencyEffect}
                    money={money}
                  />
                  <SpendingChangeRow
                    label={spending.ticketEffect >= 0 ? 'From higher average cost' : 'From lower average cost'}
                    amount={spending.ticketEffect}
                    money={money}
                  />
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Separates how often you bought from how much each purchase cost using transaction totals
                  {basis === 'spending'
                    ? ' — there are no unit prices yet, so this is spending growth rather than a price index.'
                    : '; it complements the unit-price basket above.'}{' '}
                  Compared with {spending.baselineLabels.join(', ')}.
                </AppText>
              </View>
            </Section>
          ) : null}

          {basis === 'prices' ? (
            <InfoBanner message="Personal inflation is calculated on this device from your own receipts and recurring charges. A rising basket can mean higher prices, a plan change or a different shop — tap any item to check its history." />
          ) : null}
        </View>
      )}

      <BottomSheet
        visible={Boolean(selectedItem)}
        onClose={() => setSelectedKey(null)}
        title={selectedItem?.name}>
        {selectedItem ? <PriceHistorySheet item={selectedItem} money={money} /> : null}
      </BottomSheet>
    </ScrollScreen>
  );
}

/* ------------------------------ Item rows ---------------------------------- */

function PriceItemRow({
  item,
  money,
  onPress,
}: {
  item: InflationItemResult;
  money: MoneyFormat;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const icon: IconName = item.kind === 'subscription' ? 'repeat-outline' : 'pricetag-outline';
  return (
    <ListRow
      title={item.name}
      subtitle={`${money.format(item.baselinePrice)} → ${money.format(item.currentPrice)} · ${money.percent(
        item.changePercent,
        1,
      )}${item.kind === 'subscription' ? ' · subscription' : item.categoryName ? ` · ${item.categoryName}` : ''}`}
      icon={icon}
      chevron={Boolean(onPress)}
      onPress={onPress}
      value={
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <AppText variant="money" style={{ color: impactColor(money, item.monthlyImpact, theme) }}>
            {money.format(item.monthlyImpact, { sign: 'always' })}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            /month
          </AppText>
        </View>
      }
    />
  );
}

function SpendingChangeRow({
  label,
  amount,
  percent,
  money,
}: {
  label: string;
  amount: number;
  percent?: number | null;
  money: MoneyFormat;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <KeyValueRow
      label={label}
      value={
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <AppText variant="money" style={{ color: impactColor(money, amount, theme) }}>
            {money.format(amount, { sign: 'always' })}
          </AppText>
          {percent !== undefined && percent !== null ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {money.percent(percent, 1)}
            </AppText>
          ) : null}
        </View>
      }
    />
  );
}

/* ---------------------------- Price history sheet --------------------------- */

function PriceHistorySheet({ item, money }: { item: InflationItemResult; money: MoneyFormat }) {
  const theme = useTheme();
  const d = theme.design;
  const isSubscription = item.kind === 'subscription';
  return (
    <View style={{ gap: d.space.block, paddingBottom: d.space.section }}>
      <View>
        <KeyValueRow
          label={isSubscription ? 'Current monthly price' : 'Current price'}
          value={<MoneyText amount={item.currentPrice} variant="money" tone="neutral" showSign={false} />}
        />
        <KeyValueRow
          label={isSubscription ? 'Earlier monthly price' : 'Earlier price'}
          value={<MoneyText amount={item.baselinePrice} variant="money" tone="neutral" showSign={false} />}
        />
        <KeyValueRow
          label="Change"
          value={
            <AppText variant="money" style={{ color: impactColor(money, item.monthlyImpact, theme) }}>
              {money.percent(item.changePercent, 1)}
            </AppText>
          }
        />
        <KeyValueRow
          label={isSubscription ? 'Monthly impact' : 'Monthly quantity'}
          value={
            isSubscription ? (
              <AppText variant="money" style={{ color: impactColor(money, item.monthlyImpact, theme) }}>
                {money.format(item.monthlyImpact, { sign: 'always' })}
              </AppText>
            ) : (
              <AppText variant="money" style={{ color: d.color.ink }}>
                {Number.isInteger(item.monthlyQuantity)
                  ? item.monthlyQuantity
                  : item.monthlyQuantity.toFixed(1)}
                /month
              </AppText>
            )
          }
        />
        {!isSubscription ? (
          <KeyValueRow
            label="Monthly cost impact"
            value={
              <AppText variant="money" style={{ color: impactColor(money, item.monthlyImpact, theme) }}>
                {money.format(item.monthlyImpact, { sign: 'always' })}
              </AppText>
            }
          />
        ) : null}
      </View>

      <View style={{ gap: d.space.related }}>
        <AppText variant="action" style={{ color: d.color.ink }}>
          Price history
        </AppText>
        <View>
          {item.points.map((point, index) => {
            const previous = index > 0 ? item.points[index - 1]!.price : null;
            const delta = previous !== null ? point.price - previous : null;
            return (
              <React.Fragment key={`${point.date}-${point.price}`}>
                {index > 0 ? <Divider /> : null}
                <KeyValueRow
                  label={dateLabel(point.date)}
                  value={
                    <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                      <MoneyText amount={point.price} variant="money" tone="neutral" showSign={false} />
                      {delta !== null && delta !== 0 && !money.hidden ? (
                        <AppText
                          variant="meta"
                          style={{ color: delta > 0 ? d.color.warning : d.color.income }}>
                          {money.format(delta, { sign: 'always' })}
                        </AppText>
                      ) : null}
                    </View>
                  }
                />
              </React.Fragment>
            );
          })}
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {isSubscription
            ? `Based on ${item.observations} matching charge${item.observations === 1 ? '' : 's'} in your ledger.`
            : `Based on ${item.observations} recorded purchase${item.observations === 1 ? '' : 's'} from shopping lists and receipts.`}
        </AppText>
      </View>
    </View>
  );
}
