import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme, type Theme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney, type MoneyFormat } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { useSettingsStore } from '@/stores/settings.store';
import {
  ListGroup,
  ListRow,
  Row,
  ScrollScreen,
  ScreenHeader,
  type IconName,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { SegmentedControl } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section, StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { ChartFrame, ChartLegendRow } from '@/components/ui/chart-frame';
import { WaterfallChart } from '@/components/WaterfallChart';
import { MonthCyclePicker } from '@/components/MonthCyclePicker';
import {
  getFinancialAutopsy,
  type AutopsyTransactionItem,
  type FinancialAutopsyReport,
} from '@/services/autopsy.service';
import { formatDayMonth, fromISODate, monthCycleBuckets } from '@/utils/date';
import type {
  AutopsyBaselineMode,
  AutopsyBucketKey,
  AutopsyFactor,
  AutopsySuggestion,
} from '@/utils/autopsy';

/**
 * Financial Autopsy — Analysis template (DESIGN.md §06/§08).
 * Month selector + baseline mode → focal savings change → monthly summary →
 * suggested next steps → savings waterfall → spending buckets → frequency
 * drivers → expandable factor cards with transaction drill-down → top merchant
 * changes. Deterministic and reconciled exactly to the savings difference;
 * every amount/percent is formatted through `money` so Privacy Mode masks it.
 */

const BUCKET_LABELS: Record<AutopsyBucketKey, string> = {
  recurring: 'Recurring bills & EMIs',
  exceptional: 'Large one-offs',
  discretionary: 'Discretionary spending',
  essential: 'Everyday essentials',
};

const BUCKET_SHORT: Record<AutopsyBucketKey, string> = {
  recurring: 'Recurring',
  exceptional: 'One-off',
  discretionary: 'Discretionary',
  essential: 'Essentials',
};

const BUCKET_ICONS: Record<AutopsyBucketKey, IconName> = {
  recurring: 'repeat-outline',
  exceptional: 'alert-circle-outline',
  discretionary: 'bag-handle-outline',
  essential: 'cart-outline',
};

function countLabel(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function deltaColor(theme: Theme, money: MoneyFormat, amount: number, positiveIsGood: boolean): string {
  if (money.hidden || amount === 0) return theme.design.color.ink;
  const good = positiveIsGood ? amount > 0 : amount < 0;
  return good ? theme.design.color.income : theme.design.color.expense;
}

function dateLabel(iso: string): string {
  return formatDayMonth(fromISODate(iso) ?? new Date(iso));
}

export default function FinancialAutopsyScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const [offset, setOffset] = useState(1);
  const [baselineMode, setBaselineMode] = useState<AutopsyBaselineMode>('average3');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const query = useQuery(
    () => getFinancialAutopsy({ offset, baselineMode }),
    [offset, baselineMode],
    {
      scopes: ['transactions', 'categories', 'recurring', 'settings', 'accounts'],
      name: 'autopsy',
    },
  );

  const report = query.data;
  const selectedStep = useMemo(
    () => (report && selectedKey ? report.waterfall.find((step) => step.key === selectedKey) ?? null : null),
    [report, selectedKey],
  );

  const selectedLabel = useMemo(() => {
    const buckets = monthCycleBuckets(new Date(), offset + 1, monthStartDay);
    return buckets[0]?.fullLabel ?? 'This cycle';
  }, [offset, monthStartDay]);

  const toggleFactor = (key: string) => {
    setSelectedKey((current) => (current === key ? null : key));
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Financial autopsy"
        subtitle="Why your savings moved"
        hint={{
          id: 'autopsy',
          message:
            'Pick a month and Wallnut breaks the change in savings into income and category effects, separates recurring, one-off and discretionary spending, and links every factor to the transactions behind it. All accounts are included.',
        }}
      />

      {query.loading && !report ? (
        <LoadingBlock label="Investigating your month…" />
      ) : query.error && !report ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : !report ? null : (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.item }}>
            <Row gap="sm" wrap>
              <MonthCyclePicker
                monthStartDay={monthStartDay}
                value={offset}
                onChange={(next) => {
                  setOffset(next);
                  setSelectedKey(null);
                }}
                label={report.selected.fullLabel || selectedLabel}
              />
            </Row>
            <SegmentedControl<AutopsyBaselineMode>
              options={[
                { value: 'previous', label: 'Previous month' },
                { value: 'average3', label: '3-month average' },
              ]}
              value={baselineMode}
              onChange={(next) => {
                setBaselineMode(next);
                setSelectedKey(null);
              }}
            />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              All accounts · {report.selected.fullLabel} ({dateLabel(report.selected.start)} – {dateLabel(report.selected.end)}) compared with{' '}
              {report.baseline.labels.join(', ')}.
            </AppText>
          </View>

          <MetricPanel
            variant="focal"
            label="Savings change vs usual"
            value={
              <AppText variant="display" style={{ color: d.color.onFocal }}>
                {money.format(report.summary.savingsChange, { sign: 'always' })}
              </AppText>
            }
            qualifier={
              report.summary.savingsChange < 0
                ? 'You saved less than usual'
                : report.summary.savingsChange > 0
                  ? 'You saved more than usual'
                  : 'Same as usual'
            }
            supporting={
              money.hidden ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Amounts hidden while privacy mode is on.
                </AppText>
              ) : (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Saved {money.format(report.summary.currentSavings)} this cycle vs {money.format(report.summary.baselineSavings)}{' '}
                  usual. {report.reconciles ? 'Factors below add up exactly to the change.' : ''}
                </AppText>
              )
            }
            testID="autopsy-focal"
          />

          <Section title="Monthly summary">
            <ListGroup>
              <SummaryRow
                label="Income"
                current={report.summary.currentIncome}
                baseline={report.summary.baselineIncome}
                baselineLabel="Usual"
                delta={report.summary.incomeChange}
                positiveIsGood
                note={`${report.summary.currentIncomeCount} deposit${report.summary.currentIncomeCount === 1 ? '' : 's'} vs ${countLabel(report.summary.baselineIncomeCount)} usual`}
                money={money}
              />
              <SummaryRow
                label="Spending"
                current={report.summary.currentSpending}
                baseline={report.summary.baselineSpending}
                baselineLabel="Usual"
                delta={report.summary.spendingChange}
                positiveIsGood={false}
                note={`${report.summary.currentSpendingCount} purchase${report.summary.currentSpendingCount === 1 ? '' : 's'} vs ${countLabel(report.summary.baselineSpendingCount)} usual`}
                money={money}
              />
              <SummaryRow
                label="Savings"
                current={report.summary.currentSavings}
                baseline={report.summary.baselineSavings}
                baselineLabel="Usual"
                delta={report.summary.savingsChange}
                positiveIsGood
                note={
                  report.summary.savingsChangePercent !== null
                    ? `${money.percent(Math.abs(report.summary.savingsChangePercent), 1)} ${report.summary.savingsChange >= 0 ? 'higher' : 'lower'} than usual`
                    : 'Baseline savings were zero or negative'
                }
                money={money}
              />
            </ListGroup>
          </Section>

          <Section title="Suggested next steps">
            <ListGroup>
              {report.suggestions.map((suggestion, index) => (
                <SuggestionRow
                  key={`${suggestion.kind}-${suggestion.factorKey ?? index}`}
                  suggestion={suggestion}
                  report={report}
                  money={money}
                />
              ))}
            </ListGroup>
          </Section>

          {report.waterfall.length > 0 ? (
            <Section title="Savings waterfall">
              <ChartFrame
                readout={
                  selectedStep
                    ? `${selectedStep.label}: ${
                        selectedStep.kind === 'factor' || selectedStep.kind === 'other'
                          ? money.format(selectedStep.impact, { sign: 'always' })
                          : money.format(selectedStep.endValue)
                      }`
                    : `Usual ${money.format(report.summary.baselineSavings)} → this cycle ${money.format(report.summary.currentSavings)}`
                }
                legend={
                  <View>
                    <ChartLegendRow
                      color={d.color.primary}
                      name="Savings total"
                      amount={
                        <MoneyText
                          amount={report.summary.currentSavings}
                          variant="money"
                          tone="neutral"
                          showSign={false}
                        />
                      }
                    />
                    <ChartLegendRow color={d.color.income} name="Adds to savings" />
                    <ChartLegendRow color={d.color.expense} name="Reduces savings" />
                  </View>
                }
                dataList={
                  <View accessible accessibilityLabel="Waterfall data list">
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      Usual savings {money.format(report.summary.baselineSavings)}.
                    </AppText>
                    {report.factors.map((factor) => (
                      <AppText key={factor.key} variant="meta" style={{ color: d.color.mutedInk }}>
                        {factor.label}: {money.format(factor.impact, { sign: 'always' })} to savings.
                      </AppText>
                    ))}
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      This cycle savings {money.format(report.summary.currentSavings)}.
                    </AppText>
                  </View>
                }
                accessibilityLabel="Savings waterfall">
                <WaterfallChart
                  steps={report.waterfall}
                  height={layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone}
                  selectedKey={selectedKey}
                  onSelect={(key) => setSelectedKey((current) => (current === key ? null : key))}
                />
              </ChartFrame>
            </Section>
          ) : null}

          <Section title="Where spending changed">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                {report.buckets.map((bucket) => (
                  <ListRow
                    key={bucket.bucket}
                    title={BUCKET_LABELS[bucket.bucket]}
                    subtitle={`Usual ${money.format(bucket.baseline)} · ${money.format(bucket.current)} now`}
                    icon={BUCKET_ICONS[bucket.bucket]}
                    value={
                      <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                        <AppText
                          variant="money"
                          style={{ color: deltaColor(theme, money, bucket.delta, false) }}>
                          {money.format(bucket.delta, { sign: 'always' })}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          vs usual
                        </AppText>
                      </View>
                    }
                  />
                ))}
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Recurring = schedules, EMIs and subscription-linked charges. Large one-offs are non-recurring purchases of{' '}
                {money.format(report.exceptionalThreshold)} or more. Groceries and essential bills stay in everyday
                essentials.
              </AppText>
            </View>
          </Section>

          {report.frequencyDrivers.length > 0 ? (
            <Section title="More purchases than usual">
              <ListGroup>
                {report.frequencyDrivers.slice(0, 5).map((factor) => (
                  <ListRow
                    key={factor.key}
                    title={factor.label}
                    subtitle={`${countLabel(factor.currentCount)} purchases now vs ${countLabel(factor.baselineCount)} usual`}
                    icon="repeat-outline"
                    value={
                      <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                        <AppText variant="money" style={{ color: d.color.ink }}>
                          +{countLabel(factor.countDelta)}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          more purchases
                        </AppText>
                      </View>
                    }
                  />
                ))}
              </ListGroup>
            </Section>
          ) : null}

          <Section title="Contributing factors">
            {report.factors.length === 0 ? (
              <EmptyState
                compact
                title="Nothing notable changed"
                message="Income and spending were in line with your usual pattern. Pick another month or switch the baseline to compare differently."
              />
            ) : (
              <View style={{ gap: d.space.related }}>
                {report.factors.map((factor) => (
                  <FactorCard
                    key={factor.key}
                    factor={factor}
                    expanded={selectedKey === factor.key}
                    onToggle={() => toggleFactor(factor.key)}
                    transactions={report.transactionsByFactor[factor.key] ?? []}
                    money={money}
                  />
                ))}
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Tap a factor to expand its explanation and largest transactions. Tap a transaction to open it.
                </AppText>
              </View>
            )}
          </Section>

          {report.merchantFactors.length > 0 ? (
            <Section title="Top merchant changes">
              <ListGroup>
                {report.merchantFactors.slice(0, 5).map((merchant) => {
                  const canOpen = merchant.name !== 'No merchant';
                  return (
                    <ListRow
                      key={merchant.name}
                      title={merchant.name}
                      subtitle={`${countLabel(merchant.currentCount)} purchases now vs ${countLabel(merchant.baselineCount)} usual`}
                      icon="storefront-outline"
                      chevron={canOpen}
                      onPress={
                        canOpen
                          ? () => router.push(`/merchant/${encodeURIComponent(merchant.name)}` as never)
                          : undefined
                      }
                      value={
                        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                          <AppText variant="money" style={{ color: d.color.ink }}>
                            {money.format(merchant.current)}
                          </AppText>
                          <AppText
                            variant="meta"
                            style={{ color: deltaColor(theme, money, merchant.delta, false) }}>
                            {money.format(merchant.delta, { sign: 'always' })} vs usual
                          </AppText>
                        </View>
                      }
                    />
                  );
                })}
              </ListGroup>
            </Section>
          ) : null}

          <InfoBanner message="This autopsy is a deterministic explanation of your own ledger totals. Income and category effects add up exactly to the change in savings. It describes what happened — not why you made each choice." />
        </View>
      )}
    </ScrollScreen>
  );
}

/* ------------------------------ Summary row --------------------------------- */

function SummaryRow({
  label,
  current,
  baseline,
  baselineLabel,
  delta,
  positiveIsGood,
  note,
  money,
}: {
  label: string;
  current: number;
  baseline: number;
  baselineLabel: string;
  delta: number;
  positiveIsGood: boolean;
  note: string;
  money: MoneyFormat;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item, paddingVertical: d.space.item, minHeight: d.size.ledgerRowTwoLine }}>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" style={{ color: d.color.ink }}>
          {label}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {note}
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-end', gap: d.space.micro, flexShrink: 1 }}>
        <MoneyText amount={current} variant="money" tone="neutral" showSign={false} />
        <AppText variant="meta" style={{ color: deltaColor(theme, money, delta, positiveIsGood) }}>
          {money.format(delta, { sign: 'always' })} vs {baselineLabel.toLowerCase()} {money.format(baseline)}
        </AppText>
      </View>
    </View>
  );
}

/* ------------------------------ Suggestion row ------------------------------ */

function suggestionCopy(
  suggestion: AutopsySuggestion,
  report: FinancialAutopsyReport,
  money: MoneyFormat,
): { title: string; detail: string } {
  const factor = suggestion.factorKey ? report.factors.find((entry) => entry.key === suggestion.factorKey) ?? null : null;
  const label = factor?.label ?? 'this category';
  switch (suggestion.kind) {
    case 'reduce_category': {
      const extra =
        suggestion.countDelta && suggestion.countDelta >= 1
          ? ` Purchases rose by about ${countLabel(suggestion.countDelta)} — check whether convenience or a changing routine is behind it.`
          : '';
      return {
        title: `Look at ${label}`,
        detail: `${label} spending is ${money.format(suggestion.amount)} above usual. A weekly limit or planning ahead could bring it closer to your typical month.${extra}`,
      };
    }
    case 'review_recurring':
      return {
        title: suggestion.factorKey ? `Review ${label}` : 'Review recurring commitments',
        detail: `Recurring spending is ${money.format(suggestion.amount)} above usual — check subscriptions and bills for price increases or plans you no longer use.`,
      };
    case 'one_off':
      return {
        title: suggestion.factorKey ? `Treat ${label} as a one-off` : 'Separate one-off expenses',
        detail: `A ${money.format(suggestion.amount)} large one-off drove much of the change. Leaving it out shows how your regular spending compares.`,
      };
    case 'income_change':
      return {
        title: 'Income was lower than usual',
        detail: `Income was ${money.format(suggestion.amount)} below usual this cycle. If that was a one-off, the savings dip may reverse next month.`,
      };
    case 'save_surplus':
      return {
        title: 'Put the surplus to work',
        detail: `You saved ${money.format(suggestion.amount)} more than usual this cycle. Moving it to a goal or investment could lock in the progress.`,
      };
    default:
      return {
        title: 'Nothing unusual this cycle',
        detail: 'Income and spending were close to your usual pattern. Keep recording to make next month’s autopsy sharper.',
      };
  }
}

function suggestionIcon(kind: AutopsySuggestion['kind']): IconName {
  switch (kind) {
    case 'save_surplus':
      return 'trending-up-outline';
    case 'income_change':
      return 'arrow-down-circle-outline';
    case 'one_off':
      return 'alert-circle-outline';
    case 'review_recurring':
      return 'repeat-outline';
    case 'reduce_category':
      return 'pie-chart-outline';
    default:
      return 'sparkles-outline';
  }
}

function SuggestionRow({
  suggestion,
  report,
  money,
}: {
  suggestion: AutopsySuggestion;
  report: FinancialAutopsyReport;
  money: MoneyFormat;
}) {
  const theme = useTheme();
  const d = theme.design;
  const copy = suggestionCopy(suggestion, report, money);
  const tone: StatusTone =
    suggestion.kind === 'save_surplus'
      ? 'positive'
      : suggestion.kind === 'steady'
        ? 'primary'
        : suggestion.kind === 'one_off' || suggestion.kind === 'income_change'
          ? 'warning'
          : 'neutral';
  const color =
    tone === 'positive'
      ? d.color.income
      : tone === 'warning'
        ? d.color.warning
        : d.color.primary;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item, paddingVertical: d.space.item }}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: hexToRgba(color, theme.mode === 'dark' ? 0.22 : 0.12),
        }}>
        <Ionicons name={suggestionIcon(suggestion.kind)} size={d.size.iconRow} color={color} accessible={false} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
        <AppText variant="row" style={{ color: d.color.ink }}>
          {copy.title}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {copy.detail}
        </AppText>
        <StatusLabel
          label={
            suggestion.kind === 'steady'
              ? 'Steady'
              : suggestion.kind === 'save_surplus'
                ? 'Positive'
                : 'Suggested'
          }
          tone={tone}
        />
      </View>
    </View>
  );
}

/* ------------------------------- Factor card -------------------------------- */

function factorExplanation(factor: AutopsyFactor, money: MoneyFormat): string {
  if (factor.kind === 'income') {
    if (factor.delta === 0) return 'Income matched your usual pattern.';
    const direction = factor.delta > 0 ? 'higher' : 'lower';
    return `Income was ${money.format(Math.abs(factor.delta))} ${direction} than usual across ${factor.currentCount} deposit${
      factor.currentCount === 1 ? '' : 's'
    } (${countLabel(factor.baselineCount)} usual).`;
  }
  const direction = factor.delta > 0 ? 'more' : 'less';
  let sentence = `You spent ${money.format(Math.abs(factor.delta))} ${direction} on ${factor.label} than usual (${money.format(
    factor.current,
  )} vs ${money.format(factor.baseline)} usual`;
  if (factor.changePercent !== null && factor.baseline > 0) {
    sentence += `, ${money.percent(Math.abs(factor.changePercent), 1)} ${factor.delta > 0 ? 'higher' : 'lower'}`;
  }
  sentence += ').';
  if (Math.abs(factor.countDelta) >= 0.5) {
    sentence += ` Purchases: ${factor.currentCount} now vs ${countLabel(factor.baselineCount)} usual (${factor.countDelta > 0 ? '+' : ''}${countLabel(
      factor.countDelta,
    )}).`;
  }
  if (factor.bucket) sentence += ` Bucket: ${BUCKET_SHORT[factor.bucket].toLowerCase()}.`;
  return sentence;
}

function FactorCard({
  factor,
  expanded,
  onToggle,
  transactions,
  money,
}: {
  factor: AutopsyFactor;
  expanded: boolean;
  onToggle: () => void;
  transactions: AutopsyTransactionItem[];
  money: MoneyFormat;
}) {
  const theme = useTheme();
  const d = theme.design;
  const positive = factor.impact >= 0;
  const impactColor = money.hidden ? d.color.ink : positive ? d.color.income : d.color.expense;
  const accent = factor.kind === 'income' ? d.color.primary : factor.color ?? d.color.primary;
  const bucketLabel = factor.kind === 'income' ? 'Income' : factor.bucket ? BUCKET_SHORT[factor.bucket] : 'Spending';

  return (
    <View style={{ borderRadius: d.shape.panel, backgroundColor: d.color.surface, overflow: 'hidden' }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${factor.label}, ${bucketLabel}, impact ${
          money.hidden ? 'amount hidden' : money.format(factor.impact, { sign: 'always' })
        }`}
        accessibilityState={{ expanded }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.item,
          padding: d.space.item,
          minHeight: d.size.ledgerRowTwoLine,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <View
          style={{
            width: d.space.related,
            height: d.space.related,
            borderRadius: d.shape.chip,
            backgroundColor: accent,
          }}
        />
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {factor.label}
          </AppText>
          <AppText variant="meta" numberOfLines={2} style={{ color: d.color.mutedInk }}>
            {bucketLabel} · {money.format(factor.current)} vs {money.format(factor.baseline)} usual
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <AppText variant="money" style={{ color: impactColor }}>
            {money.format(factor.impact, { sign: 'always' })}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            to savings
          </AppText>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={d.size.iconRow}
          color={d.color.mutedInk}
          accessible={false}
        />
      </Pressable>

      {expanded ? (
        <View style={{ paddingHorizontal: d.space.item, paddingBottom: d.space.item, gap: d.space.related }}>
          <View
            style={{
              height: 1,
              backgroundColor: d.color.divider,
              marginBottom: d.space.tight,
            }}
          />
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            {factorExplanation(factor, money)}
          </AppText>
          {transactions.length > 0 ? (
            <View>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Largest transactions this cycle
              </AppText>
              {transactions.map((transaction, index) => (
                <React.Fragment key={`${transaction.id}-${index}`}>
                  {index > 0 ? (
                    <View style={{ height: 1, backgroundColor: d.color.divider }} />
                  ) : null}
                  <Pressable
                    onPress={() => router.push(`/transaction/${transaction.id}` as never)}
                    accessibilityRole="button"
                    accessibilityLabel={`${transaction.merchant}, ${dateLabel(transaction.date)}, open transaction`}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: d.space.item,
                      minHeight: d.size.ledgerRowOneLine,
                      paddingVertical: d.space.related,
                      backgroundColor: pressed ? d.color.pressed : 'transparent',
                    })}>
                    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                        {transaction.merchant}
                      </AppText>
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        {dateLabel(transaction.date)}
                        {transaction.type === 'refund' ? ' · refund' : ''}
                      </AppText>
                    </View>
                    <MoneyText amount={transaction.amount} variant="money" tone="auto" />
                    <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          ) : (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              No matching transactions in this cycle.
            </AppText>
          )}
        </View>
      ) : null}
    </View>
  );
}
