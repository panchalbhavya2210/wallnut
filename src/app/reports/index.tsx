import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { LinkRow } from '@/components/ui/controls';
import { AppText } from '@/components/ui/text';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getCashFlowReport, getMonthlyReview, getFinancialHealth } from '@/services/reports.service';
import { getPeriodRange, formatMonthYear } from '@/utils/date';

/**
 * Reports hub — the eight reports grouped by the question each answers
 * (DESIGN.md §08). Every row is a plain text link with a one-sentence
 * explanation and no enclosing card.
 */
export default function ReportsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);

  const query = useQuery(async () => {
    const range = getPeriodRange('thisMonth', { monthStartDay });
    const [cashflow, review, health] = await Promise.all([
      getCashFlowReport(range),
      getMonthlyReview(monthStartDay),
      getFinancialHealth(monthStartDay),
    ]);
    return { cashflow, review, health, range };
  }, [monthStartDay]);

  const data = query.data;

  return (
    <ScrollScreen>
      <ScreenHeader title="Reports" subtitle={data ? formatMonthYear(data.range.start) : 'This month'} />

      <View style={{ gap: layout.sectionGap }}>
        <ListGroup title="How did this month go?">
          <LinkRow
            title="Cash flow"
            subtitle={
              data
                ? `Net ${money.format(data.cashflow.netCashChange, { sign: 'always' })} this month — how income, spending, investments and debt changed your cash.`
                : 'How income, spending, investments and debt changed your cash this month.'
            }
            onPress={() => router.push('/reports/cashflow')}
          />
          <LinkRow
            title="Monthly review"
            subtitle={
              data
                ? `Saved ${money.format(data.review.saved)} · ${money.percent(data.review.savingsRate, 0)} of income — what happened this month.`
                : 'What happened this month: income, spending and savings.'
            }
            onPress={() => router.push('/reports/monthly')}
          />
          <LinkRow
            title="Spending report"
            subtitle="Where your money went, by category, merchant and pace."
            onPress={() => router.push('/reports/spending')}
          />
        </ListGroup>

        <ListGroup title="What's ahead?">
          <LinkRow
            title="Outlook"
            subtitle="Safe to spend, upcoming bills and the month-end forecast."
            onPress={() => router.push('/reports/outlook')}
          />
        </ListGroup>

        <ListGroup title="What do I own and owe?">
          <LinkRow
            title="Balance report"
            subtitle="Assets, liabilities and how net worth moved over the year."
            onPress={() => router.push('/reports/balance')}
          />
          <LinkRow
            title="Credit report"
            subtitle="Card, loan and mortgage balances, utilisation and due dates."
            onPress={() => router.push('/reports/credit')}
          />
          <LinkRow
            title="Assets report"
            subtitle="Cash, investments and money owed to you, with valuation dates."
            onPress={() => router.push('/reports/assets')}
          />
        </ListGroup>

        <ListGroup title="How resilient are my finances?">
          <LinkRow
            title="Financial health"
            subtitle={
              data
                ? money.hidden
                  ? 'Transparent score and six-month view.'
                  : `${data.health.score !== null ? `${data.health.score}/100 score · ` : ''}${data.health.emergencyReserveMonths.toFixed(1)} months of reserve · ${money.format(data.health.monthlyRecurringCommitments)}/month committed.`
                : 'Score, reserves, commitments and budget adherence over six months.'
            }
            onPress={() => router.push('/reports/health')}
          />
        </ListGroup>

        <ListGroup title="Explore">
          <LinkRow
            title="Analytics"
            subtitle="Charts, categories, merchants and pace."
            onPress={() => router.push('/analytics')}
          />
          <LinkRow
            title="Calendar"
            subtitle="Income and spending by day."
            onPress={() => router.push('/calendar')}
          />
          <LinkRow
            title="Review queue"
            subtitle="Rows that need attention."
            onPress={() => router.push('/review')}
          />
        </ListGroup>

        <ListGroup title="Export">
          <LinkRow
            title="Export data"
            subtitle="CSV, backup and restore."
            onPress={() => router.push('/data')}
          />
        </ListGroup>

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Every report is computed from your ledger at the moment you open it — no cached snapshots, no approximated totals.
        </AppText>
      </View>
    </ScrollScreen>
  );
}
