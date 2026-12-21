import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, ListGroup, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel } from '@/components/ui/primitives';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { investmentSummary, investmentTypeLabel, listInvestmentAccounts, type InvestmentSummary } from '@/services/accounts.service';
import { LineChart } from '@/components/charts';
import { getNetWorthTrend, getNetWorthChanges } from '@/services/analytics.service';
import { formatDayMonth, fromISODate, getPeriodRange } from '@/utils/date';

/** Investments — portfolio value, invested capital, gains and allocation. */
export default function InvestmentsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const query = useQuery(async () => {
    const [accounts, changes, trend] = await Promise.all([
      listInvestmentAccounts(),
      getNetWorthChanges(1),
      getNetWorthTrend(getPeriodRange('1y', {}), 'month'),
    ]);
    return { accounts, changes, trend };
  }, []);

  const accounts = query.data?.accounts ?? [];
  const summaries = accounts.map(investmentSummary);
  const value = summaries.reduce((sum, item) => sum + item.value, 0);
  const invested = summaries.reduce((sum, item) => sum + item.invested, 0);
  const gain = value - invested;
  const gainPercent = invested > 0 ? (gain / invested) * 100 : null;

  const allocation = new Map<string, number>();
  for (const item of summaries) {
    const key = item.investmentType ?? 'other';
    allocation.set(key, (allocation.get(key) ?? 0) + item.value);
  }

  const header = (
    <ScreenHeader
      title="Investments"
      subtitle="Manual valuations, no market feeds or credentials"
      hint={{ id: 'investments', message: 'Investments are valued manually — update the current value any time. Wallnut tracks cost basis and gains on top of your ledger.' }}
      right={<Button label="Add" variant="secondary" onPress={() => router.push('/accounts' as never)} accessibilityLabel="Add investment" />}
    />
  );

  if (query.loading && !query.data) {
    return (
      <ScrollScreen>
        {header}
        <LoadingBlock label="Loading portfolio…" />
      </ScrollScreen>
    );
  }

  if (query.error && !query.data) {
    return (
      <ScrollScreen>
        {header}
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const gainWord = gain >= 0 ? 'gain' : 'loss';
  const percentLabel = gainPercent !== null && !money.hidden ? `${money.percent(Math.abs(gainPercent), 1)} ${gainWord}` : null;

  return (
    <ScrollScreen>
      {header}

      {accounts.length === 0 ? (
        <EmptyState
          title="No investment accounts"
          message="Add an investment account to track portfolio value, invested capital and gains."
          actionLabel="Add investment account"
          onAction={() => router.push('/accounts' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Portfolio value"
            value={<MoneyText amount={value} variant="display" tone="neutral" showSign={false} style={{ color: d.color.onFocal }} />}
            qualifier="Manual valuations · not live"
            supporting={
              <View style={{ gap: d.space.related }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    Invested
                  </AppText>
                  <MoneyText amount={invested} variant="money" tone="neutral" showSign={false} style={{ color: d.color.onFocal }} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    Gain / loss
                  </AppText>
                  <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                    <MoneyText amount={gain} variant="money" tone="positive-negative" showSign />
                    {percentLabel ? (
                      <AppText variant="meta" style={{ color: gain >= 0 ? d.color.income : d.color.expense }}>
                        {percentLabel}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              </View>
            }
          />

          <ListGroup title="Holdings">
            {summaries.map((item) => (
              <HoldingRow key={item.accountId} item={item} />
            ))}
          </ListGroup>

          {query.data?.trend && query.data.trend.length > 1 && !money.hidden ? (
            <Card>
              <AppText variant="section" style={{ color: d.color.ink, marginBottom: d.space.related }}>
                Net worth, last 12 months
              </AppText>
              <View style={{ marginHorizontal: -d.space.related }}>
                <LineChart
                  points={query.data.trend.map((point) => ({ key: point.key, label: point.label, fullLabel: point.fullLabel, value: point.value }))}
                  height={d.size.chartHeightPhone}
                  showArea
                  baseline="auto"
                />
              </View>
            </Card>
          ) : null}

          {allocation.size > 1 && !money.hidden ? (
            <Card>
              <AppText variant="section" style={{ color: d.color.ink, marginBottom: d.space.related }}>
                Allocation
              </AppText>
              <View style={{ gap: d.space.item }}>
                {Array.from(allocation.entries())
                  .sort((a, b) => b[1] - a[1])
                  .map(([key, total]) => {
                    const share = value > 0 ? (total / value) * 100 : 0;
                    return (
                      <View key={key} style={{ gap: d.space.related }}>
                        <Row justify="space-between" align="center" gap="sm">
                          <AppText variant="body" tone="secondary">
                            {investmentTypeLabel(key as never)}
                          </AppText>
                          <AppText variant="meta" tone="muted">
                            {money.percent(share, 0)}
                          </AppText>
                        </Row>
                        <ProgressBar progress={share} height={d.size.progressTrack} />
                      </View>
                    );
                  })}
              </View>
            </Card>
          ) : null}

          <InfoBanner message="Valuations are yours to enter. Updating a value writes an adjustment transaction, so your history stays auditable instead of being silently rewritten." />
        </View>
      )}
    </ScrollScreen>
  );
}

/* -------------------------------- Holding ----------------------------------- */

function formatValuationDate(iso: string): string {
  const parsed = fromISODate(iso);
  return parsed ? formatDayMonth(parsed) : iso;
}

function HoldingRow({ item }: { item: InvestmentSummary }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const valuation = item.lastValuationDate ? `Valued on ${formatValuationDate(item.lastValuationDate)} · not live` : 'Not valued yet';
  const percentLabel = item.gainPercent !== null && !money.hidden ? `${money.percent(Math.abs(item.gainPercent), 1)} ${item.gain >= 0 ? 'gain' : 'loss'}` : null;
  const valueLabel = money.hidden ? 'Amount hidden' : money.format(item.value);

  return (
    <Pressable
      onPress={() => router.push(`/account/${item.accountId}` as never)}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${investmentTypeLabel(item.investmentType)}, ${valueLabel}, ${valuation}`}
      accessibilityHint="Opens account details"
      style={({ pressed }) => ({
        backgroundColor: pressed ? d.color.pressed : 'transparent',
        paddingVertical: d.space.item,
        gap: d.space.related,
        minHeight: d.size.ledgerRowTwoLine,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {item.name}
          </AppText>
          <AppText variant="meta" tone="muted" numberOfLines={1}>
            {investmentTypeLabel(item.investmentType)}
          </AppText>
        </View>
        <MoneyText amount={item.value} variant="money" tone="neutral" showSign={false} />
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </View>
      <AppText variant="meta" tone="muted">
        {valuation}
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related, flexWrap: 'wrap' }}>
        <Row gap="xs" align="baseline">
          <AppText variant="meta" tone="muted">
            Invested
          </AppText>
          <MoneyText amount={item.invested} variant="meta" tone="muted" showSign={false} />
        </Row>
        <Row gap="xs" align="baseline">
          <MoneyText amount={item.gain} variant="money" tone="positive-negative" showSign />
          {percentLabel ? (
            <AppText variant="meta" style={{ color: item.gain >= 0 ? d.color.income : d.color.expense }}>
              {percentLabel}
            </AppText>
          ) : null}
        </Row>
      </View>
    </Pressable>
  );
}
