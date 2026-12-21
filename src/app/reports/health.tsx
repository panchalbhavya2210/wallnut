import React from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { KeyValueRow, ListGroup, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar } from '@/components/ui/controls';
import { ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getFinancialHealth } from '@/services/reports.service';

/**
 * Financial health — Analysis template with transparent descriptive metrics
 * only. No scores, no advice, no predictions dressed up as certainty.
 */
export default function FinancialHealthScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const query = useQuery(() => getFinancialHealth(monthStartDay), [monthStartDay]);
  const health = query.data;

  const signedPercent = (value: number, digits: number) => {
    if (money.hidden) return money.percent(value, digits);
    if (value > 0) return `+${money.percent(value, digits)}`;
    if (value < 0) return `−${money.percent(Math.abs(value), digits)}`;
    return money.percent(0, digits);
  };

  return (
    <ScrollScreen>
      <ScreenHeader title="Financial health" subtitle="Six-month view of the numbers that matter" />

      {query.error && !health ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !health ? (
        <LoadingBlock label="Measuring…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Savings rate"
            value={money.percent(health.savingsRate, 0)}
            qualifier="Share of income kept over the last six months."
            supporting={
              money.hidden ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Amounts hidden while privacy mode is on.
                </AppText>
              ) : (
                <ProgressBar
                  progress={Math.max(0, Math.min(100, health.savingsRate))}
                  height={d.size.progressTrack}
                  color={d.color.primary}
                  trackColor={hexToRgba(d.color.onFocal, 0.16)}
                />
              )
            }
          />

          <Section title="Reserves and commitments">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                <KeyValueRow
                  label="Emergency reserve"
                  value={
                    <AppText variant="money" style={{ color: d.color.ink }}>
                      {`${health.emergencyReserveMonths.toFixed(1)} months`}
                    </AppText>
                  }
                />
                <KeyValueRow
                  label="Recurring commitments"
                  value={
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                      <MoneyText amount={health.monthlyRecurringCommitments} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        /month
                      </AppText>
                    </View>
                  }
                />
                <KeyValueRow
                  label="Subscriptions"
                  value={
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                      <MoneyText amount={health.subscriptionAnnualCost} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        /year
                      </AppText>
                    </View>
                  }
                />
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Reserve = spendable balances ÷ your average monthly spending.
              </AppText>
            </View>
          </Section>

          <Section title="Debt and receivables">
            <ListGroup>
              <KeyValueRow
                label="Money you owe"
                value={<MoneyText amount={-health.totalDebt} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Money owed to you"
                value={<MoneyText amount={health.receivables} variant="money" tone="positive" />}
              />
            </ListGroup>
          </Section>

          <Section title="Wealth">
            <ListGroup>
              <KeyValueRow
                label="Net worth"
                value={<MoneyText amount={health.netWorth} variant="money" tone="neutral" />}
              />
              <KeyValueRow
                label="Net worth growth (1 year)"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.netWorthGrowthPercent === null ? '—' : signedPercent(health.netWorthGrowthPercent, 1)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Investment value"
                value={<MoneyText amount={health.investmentValue} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Investment gain"
                value={<MoneyText amount={health.investmentGain} variant="money" tone="positive-negative" showSign />}
              />
            </ListGroup>
          </Section>

          <Section title="Budgets and goals">
            <ListGroup>
              <KeyValueRow
                label="Budget adherence"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.budgetAdherencePercent === null ? 'No budgets' : money.percent(health.budgetAdherencePercent, 0)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Budgets over limit"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {String(health.budgetsOverCount)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Goal progress"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.goalProgressPercent === null ? 'No goals' : money.percent(health.goalProgressPercent, 0)}
                  </AppText>
                }
              />
            </ListGroup>
          </Section>

          <InfoBanner message="These are descriptions of your own data, not advice. Wallnut has no opinion about how you should spend — it just makes the numbers legible." />
        </View>
      )}
    </ScrollScreen>
  );
}
