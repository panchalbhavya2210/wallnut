import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { ForecastCard } from '@/components/ForecastCard';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getForecast } from '@/services/reports.service';
import { getSafeToSpend } from '@/services/safe-to-spend.service';
import { getUpcoming } from '@/services/recurring.service';
import { listAccounts } from '@/services/accounts.service';
import { formatDayMonth } from '@/utils/date';

/**
 * Outlook — the forward-looking report (DESIGN.md §06/§08): safe to spend as
 * the focal answer, a single labelled linear track for its share of available
 * cash, the deterministic ForecastCard, and upcoming scheduled items.
 */
export default function OutlookReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const emergencyReserve = useSettingsStore((state) => state.finance.emergencyReserve);

  const query = useQuery(async () => {
    const [safe, forecast, upcoming, accounts] = await Promise.all([
      getSafeToSpend(monthStartDay, emergencyReserve),
      getForecast(monthStartDay, emergencyReserve),
      getUpcoming(14),
      listAccounts(),
    ]);
    return { safe, forecast, upcoming, accounts };
  }, [monthStartDay, emergencyReserve]);

  const data = query.data;

  const horizon = data
    ? data.safe.nextIncomeDate
      ? `Until ${data.safe.nextIncomeLabel ?? 'your next income'} on ${formatDayMonth(new Date(data.safe.nextIncomeDate))}`
      : `${data.safe.days} day${data.safe.days === 1 ? '' : 's'} to the end of this cycle`
    : '';

  const safeShare = data && data.safe.available > 0 ? (data.safe.safe / Math.max(1, data.safe.available)) * 100 : 0;

  return (
    <ScrollScreen>
      <ScreenHeader title="Outlook" subtitle="What's coming and what's safe to spend" />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !data ? (
        <LoadingBlock label="Looking ahead…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Safe to spend"
            value={
              <MoneyText
                amount={data.safe.safe}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={horizon}
            supporting={
              <View style={{ gap: d.space.item }}>
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  {money.hidden
                    ? 'Amounts hidden while privacy mode is on.'
                    : `That works out to ${money.format(data.safe.perDay)}/day after your reserve, upcoming bills, card dues, planned savings and budgets.`}
                </AppText>
                {!money.hidden && data.safe.available > 0 ? (
                  <View style={{ gap: d.space.tight }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: d.space.related,
                      }}>
                      <AppText variant="meta" style={{ color: d.color.onFocal }}>
                        Share of available cash
                      </AppText>
                      <AppText variant="meta" style={{ color: d.color.onFocal }}>
                        {money.percent(safeShare, 0)}
                      </AppText>
                    </View>
                    <ProgressBar
                      progress={Math.max(0, Math.min(100, safeShare))}
                      height={d.size.progressTrack}
                      color={d.color.primary}
                      trackColor={hexToRgba(d.color.onFocal, 0.16)}
                    />
                  </View>
                ) : null}
              </View>
            }
          />

          {!money.hidden && data.safe.safe <= 0 ? (
            <InfoBanner
              tone="warning"
              message="Available cash is fully set aside for your emergency reserve and commitments until the next income."
            />
          ) : null}

          <Section title="How it adds up">
            <ListGroup>
              <KeyValueRow
                label="Available cash"
                value={<MoneyText amount={data.safe.available} variant="money" tone="neutral" showSign={false} />}
              />
              {data.safe.expectedIncome > 0 ? (
                <KeyValueRow
                  label="Confirmed expected income"
                  value={<MoneyText amount={data.safe.expectedIncome} variant="money" tone="positive" showSign />}
                />
              ) : null}
              <KeyValueRow
                label="Emergency reserve"
                value={<MoneyText amount={-data.safe.emergencyReserve} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Upcoming bills"
                value={<MoneyText amount={-data.safe.upcomingBills} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Credit-card payments due"
                value={<MoneyText amount={-data.safe.creditCardObligations} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Planned goal savings"
                value={<MoneyText amount={-data.safe.plannedSavings} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Remaining budget commitments"
                value={<MoneyText amount={-data.safe.budgetCommitments} variant="money" tone="negative" />}
              />
            </ListGroup>
          </Section>

          <ForecastCard forecast={data.forecast} />

          <Section
            title="Upcoming obligations"
            actionLabel="Recurring"
            onAction={() => router.push('/recurring')}>
            <View style={{ gap: d.space.related }}>
              {data.upcoming.length === 0 ? (
                <EmptyState
                  compact
                  title="Nothing scheduled yet"
                  message="Add recurring payments to see upcoming obligations here."
                />
              ) : (
                <View style={{ gap: d.space.related }}>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Next {data.upcoming.length} scheduled item{data.upcoming.length === 1 ? '' : 's'}, in due-date order.
                  </AppText>
                  <ListGroup>
                    {data.upcoming.map((entry) => (
                      <ListRow
                        key={`${entry.recurring.id}-${entry.recurring.nextDate}`}
                        title={entry.recurring.merchant}
                        subtitle={`${entry.overdue ? 'Due now · ' : ''}${formatDayMonth(entry.nextDate)}${
                          entry.recurring.isSubscription ? ' · subscription' : ''
                        }`}
                        icon={entry.recurring.type === 'income' ? 'arrow-down-outline' : 'arrow-up-outline'}
                        iconColor={entry.recurring.type === 'income' ? d.color.income : d.color.expense}
                        value={
                          <MoneyText
                            amount={entry.recurring.type === 'income' ? entry.recurring.amount : -entry.recurring.amount}
                            variant="money"
                            tone={entry.recurring.type === 'income' ? 'positive' : 'neutral'}
                            showSign
                          />
                        }
                        chevron
                        onPress={() => router.push('/recurring')}
                      />
                    ))}
                  </ListGroup>
                </View>
              )}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Scheduled items are plans, not transactions — they only move money when posted.
              </AppText>
            </View>
          </Section>
        </View>
      )}
    </ScrollScreen>
  );
}
