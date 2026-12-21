import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { IconName, KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { ChartFrame } from '@/components/ui/chart-frame';
import { MetricPanel, PrivacyBoundary, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { DonutChart, LineChart } from '@/components/charts';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { ACCOUNT_TYPE_LABELS, getAccountGroupsSummary, isLiability } from '@/services/accounts.service';
import { getNetWorthChanges, getNetWorthSummary, getNetWorthTrend } from '@/services/analytics.service';
import { getPeriodRange } from '@/utils/date';

/**
 * Balance report — Analysis template (DESIGN.md §06/§08): canonical net worth,
 * how it moved, the 12-month trend, then asset and liability breakdowns.
 */
export default function BalanceReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);

  const query = useQuery(async () => {
    const [summary, changes, trend, groups] = await Promise.all([
      getNetWorthSummary(),
      getNetWorthChanges(monthStartDay),
      getNetWorthTrend(getPeriodRange('1y', { monthStartDay }), 'month'),
      getAccountGroupsSummary(),
    ]);
    return { summary, changes, trend, groups };
  }, [monthStartDay]);

  const data = query.data;

  const assetAccounts = (data?.groups.groups.flatMap((group) => group.accounts) ?? [])
    .concat(data?.groups.ungrouped?.accounts ?? [])
    .filter((account) => account.includeInNetWorth && !isLiability(account.type));
  const liabilityAccounts = (data?.groups.groups.flatMap((group) => group.accounts) ?? [])
    .concat(data?.groups.ungrouped?.accounts ?? [])
    .filter((account) => account.includeInNetWorth && isLiability(account.type));

  const totalAssets = data?.summary.assetsTotal ?? 0;
  const totalLiabilities = Math.abs(data?.summary.liabilitiesTotal ?? 0);

  const slices = [
    ...assetAccounts.map((account) => ({
      id: account.id,
      label: account.name,
      value: Math.max(0, account.currentBalance),
      color: account.color ?? d.color.primary,
    })),
    ...(data && data.summary.receivables > 0
      ? [{ id: '__receivables__', label: 'Money owed to you', value: data.summary.receivables, color: d.color.income }]
      : []),
  ]
    .filter((slice) => slice.value > 0)
    .sort((a, b) => b.value - a.value);

  const chartHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const yearAgoPercent =
    data && data.changes.yearAgoValue !== 0
      ? ((data.summary.netWorth - data.changes.yearAgoValue) / Math.abs(data.changes.yearAgoValue)) * 100
      : null;

  const comparison = data
    ? money.hidden
      ? 'Amounts hidden while privacy mode is on.'
      : data.changes.changeThisMonth > 0
        ? `Net worth rose ${money.format(data.changes.changeThisMonth)} this month.`
        : data.changes.changeThisMonth < 0
          ? `Net worth fell ${money.format(Math.abs(data.changes.changeThisMonth))} this month.`
          : 'Net worth was unchanged this month.'
    : '';

  return (
    <ScrollScreen>
      <ScreenHeader title="Balance report" subtitle="Assets, liabilities and net worth" />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !data ? (
        <LoadingBlock label="Adding it all up…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Net worth"
            value={
              <MoneyText
                amount={data.summary.netWorth}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier="Assets minus liabilities, including money owed to you."
            supporting={
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                {comparison}
              </AppText>
            }
          />

          <Section title="How net worth moved">
            <ListGroup>
              <KeyValueRow
                label="This month"
                value={<MoneyText amount={data.changes.changeThisMonth} variant="money" tone="positive-negative" showSign />}
              />
              <KeyValueRow
                label="This year"
                value={<MoneyText amount={data.changes.changeThisYear} variant="money" tone="positive-negative" showSign />}
              />
              <KeyValueRow
                label="Vs last year"
                value={
                  <AppText
                    variant="money"
                    style={{
                      color: money.hidden
                        ? d.color.mutedInk
                        : yearAgoPercent !== null && yearAgoPercent >= 0
                          ? d.color.income
                          : d.color.expense,
                    }}>
                    {yearAgoPercent === null ? '—' : money.percent(yearAgoPercent, 1)}
                  </AppText>
                }
              />
            </ListGroup>
          </Section>

          <Section title="Net worth trend">
            <ChartFrame>
              <LineChart
                points={data.trend.map((point) => ({
                  key: point.key,
                  label: point.label,
                  fullLabel: point.fullLabel,
                  value: point.value,
                }))}
                height={chartHeight}
                showArea
                baseline="auto"
                color={d.color.primary}
              />
            </ChartFrame>
          </Section>

          <Section title="Assets" actionLabel="Open accounts" onAction={() => router.push('/accounts' as never)}>
            <View style={{ gap: d.space.block }}>
              {slices.length > 0 ? (
                <PrivacyBoundary fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                  <View style={{ alignItems: 'center' }}>
                    <DonutChart
                      size={150}
                      thickness={20}
                      slices={slices.slice(0, 7)}
                      centerTop="Assets"
                      centerBottom={money.format(totalAssets, { compact: true })}
                    />
                  </View>
                </PrivacyBoundary>
              ) : null}
              <View>
                <ListGroup>
                  {assetAccounts.map((account) => (
                    <ListRow
                      key={account.id}
                      title={account.name}
                      subtitle={`${ACCOUNT_TYPE_LABELS[account.type]}${account.institution ? ` · ${account.institution}` : ''}`}
                      icon={(account.icon as IconName | null) ?? 'wallet-outline'}
                      iconColor={account.color ?? d.color.primary}
                      value={<MoneyText amount={account.currentBalance} variant="money" tone="neutral" showSign={false} />}
                      chevron
                      onPress={() => router.push(`/account/${account.id}` as never)}
                    />
                  ))}
                  {data.summary.receivables > 0 ? (
                    <ListRow
                      title="Money owed to you"
                      subtitle="Open receivables"
                      icon="people-outline"
                      iconColor={d.color.income}
                      value={<MoneyText amount={data.summary.receivables} variant="money" tone="positive" showSign={false} />}
                    />
                  ) : null}
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
                  Accounts with “Count in net worth” switched off are excluded, as are archived-only entries you unticked.
                </AppText>
              </View>
            </View>
          </Section>

          <Section title="Liabilities">
            <ListGroup>
              {liabilityAccounts.map((account) => (
                <ListRow
                  key={account.id}
                  title={account.name}
                  subtitle={`${ACCOUNT_TYPE_LABELS[account.type]}${account.institution ? ` · ${account.institution}` : ''}`}
                  icon={(account.icon as IconName | null) ?? 'card-outline'}
                  iconColor={account.color ?? d.color.expense}
                  value={<MoneyText amount={account.currentBalance} variant="money" tone="negative" />}
                  chevron
                  onPress={() => router.push(`/account/${account.id}` as never)}
                />
              ))}
              {data.summary.payables > 0 ? (
                <ListRow
                  title="Money you owe"
                  subtitle="Open payables"
                  icon="people-outline"
                  iconColor={d.color.warning}
                  value={<MoneyText amount={-data.summary.payables} variant="money" tone="negative" />}
                />
              ) : null}
              {liabilityAccounts.length === 0 && data.summary.payables === 0 ? (
                <AppText variant="body" style={{ color: d.color.mutedInk, paddingVertical: d.space.item }}>
                  No liabilities — nothing owed on cards, loans or mortgages.
                </AppText>
              ) : null}
            </ListGroup>
          </Section>

          <Section title="Summary">
            <ListGroup>
              <KeyValueRow
                label="Assets"
                value={<MoneyText amount={totalAssets} variant="money" tone="positive" showSign={false} />}
              />
              <KeyValueRow
                label="Liabilities"
                value={<MoneyText amount={-totalLiabilities} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Net worth"
                value={<MoneyText amount={data.summary.netWorth} variant="money" tone="positive-negative" showSign />}
              />
              <KeyValueRow
                label="Money owed to you"
                value={<MoneyText amount={data.summary.receivables} variant="money" tone="positive" showSign={false} />}
              />
              <KeyValueRow
                label="Money you owe"
                value={<MoneyText amount={-data.summary.payables} variant="money" tone="negative" />}
              />
            </ListGroup>
          </Section>
        </View>
      )}
    </ScrollScreen>
  );
}
