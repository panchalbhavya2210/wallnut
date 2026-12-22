import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, KeyValueRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, PrivacyBoundary, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { FlowBars } from '@/components/charts';
import { ForecastCard } from '@/components/ForecastCard';
import { PeriodChips } from '@/components/PeriodPicker';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getCashFlowReport, getForecast } from '@/services/reports.service';
import { getCategoryBreakdown } from '@/services/analytics.service';
import { formatDayMonth, getPeriodRange, type PeriodPreset } from '@/utils/date';

/**
 * Cash flow statement — Analysis template (DESIGN.md §06/§08):
 * period → focal net cash change → comparison/statement rows → forecast →
 * money-flow evidence. Transfers between own spendable accounts are excluded.
 */
export default function CashFlowReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const emergencyReserve = useSettingsStore((state) => state.finance.emergencyReserve);
  const [period, setPeriod] = useState<PeriodPreset>('thisMonth');

  const range = useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay]);

  const query = useQuery(async () => {
    const [report, categories] = await Promise.all([getCashFlowReport(range), getCategoryBreakdown({ range }, { limit: 8 })]);
    return { report, categories };
  }, [range.start.getTime(), range.end.getTime()]);

  const forecastQuery = useQuery(
    () => getForecast(monthStartDay, emergencyReserve),
    [monthStartDay, emergencyReserve],
  );

  const report = query.data?.report;
  const forecast = forecastQuery.data;

  const answer = report
    ? money.hidden
      ? 'Amounts hidden while privacy mode is on.'
      : report.netCashChange > 0
        ? 'Income and inflows covered every outflow, leaving money in your spendable accounts.'
        : report.netCashChange < 0
          ? 'Outflows exceeded income, so spendable cash fell over this period.'
          : 'Income and outflows balanced over this period.'
    : '';

  return (
    <ScrollScreen>
      <ScreenHeader title="Cash flow" subtitle="Where money actually went" />

      <PeriodChips
        value={period}
        onChange={setPeriod}
        options={['thisMonth', 'lastMonth', '30d', '3m', '6m', '1y']}
        style={{ marginBottom: d.space.block }}
      />

      {query.error && !report ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !report ? (
        <LoadingBlock label="Building the statement…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Net cash change"
            value={<MoneyText amount={report.netCashChange} variant="display" tone="neutral" style={{ color: d.color.onFocal }} />}
            qualifier={`${range.label} · ${formatDayMonth(range.start)} – ${formatDayMonth(range.end)}`}
            supporting={
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                {answer}
              </AppText>
            }
          />

          <Section title="Statement">
            <View>
              <KeyValueRow label="Income" value={<MoneyText amount={report.income} variant="money" tone="positive" />} />
              <Divider />
              <KeyValueRow label="Spending (net of refunds)" value={<MoneyText amount={-report.expenses} variant="money" tone="negative" />} />
              {report.refunds > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Of which refunded" value={<MoneyText amount={report.refunds} variant="money" tone="muted" />} />
                </>
              ) : null}
              <Divider />
              <KeyValueRow label="Investments" value={<MoneyText amount={-report.investments} variant="money" tone="muted" />} />
              {report.cardAndLoanPayments > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow
                    label="Card & loan payments"
                    value={<MoneyText amount={-report.cardAndLoanPayments} variant="money" tone="muted" />}
                  />
                </>
              ) : null}
              {report.insurance > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Insurance premiums" value={<MoneyText amount={-report.insurance} variant="money" tone="muted" />} />
                </>
              ) : null}
              {report.savingsTransfers > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Savings transfers" value={<MoneyText amount={-report.savingsTransfers} variant="money" tone="muted" />} />
                </>
              ) : null}
              {report.lentOut > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Lent to others" value={<MoneyText amount={-report.lentOut} variant="money" tone="muted" />} />
                </>
              ) : null}
              {report.borrowedIn > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Borrowed" value={<MoneyText amount={report.borrowedIn} variant="money" tone="muted" />} />
                </>
              ) : null}
              {report.debtCollected > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Repayments received" value={<MoneyText amount={report.debtCollected} variant="money" tone="muted" />} />
                </>
              ) : null}
              {report.debtRepaid > 0 ? (
                <>
                  <Divider />
                  <KeyValueRow label="Repayments made" value={<MoneyText amount={-report.debtRepaid} variant="money" tone="muted" />} />
                </>
              ) : null}
              <Divider />
              <KeyValueRow
                label="Net cash change"
                value={<MoneyText amount={report.netCashChange} variant="money" tone="positive-negative" showSign />}
              />
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Transfers between your own spendable accounts never appear here — moving money is not spending.
            </AppText>
          </Section>

          {forecast ? <ForecastCard forecast={forecast} /> : null}

          {query.data && query.data.categories.rows.length > 0 ? (
            <Section title="Money flow">
              <PrivacyBoundary fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                <FlowBars
                  totalLabel="Outflow by category"
                  totalValue={query.data.categories.total}
                  items={query.data.categories.rows.map((row) => ({
                    id: row.categoryId ?? 'none',
                    label: row.name,
                    value: row.total,
                    color: row.color,
                  }))}
                />
              </PrivacyBoundary>
            </Section>
          ) : null}
        </View>
      )}
    </ScrollScreen>
  );
}
