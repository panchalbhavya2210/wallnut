import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { Card, KeyValueRow, Row, SectionHeader } from './ui/layout';
import { AppText, MoneyText } from './ui/text';
import { useMoney } from '@/hooks/useMoney';
import type { Forecast } from '@/services/reports.service';

/**
 * The deterministic month-end projection, shared by the cash-flow report and
 * the Outlook report so both always show the same numbers (DESIGN.md §08/§09).
 * Every line is labelled an estimate and carries its basis; projections are
 * never presented as facts or current balances.
 */
export function ForecastCard({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();

  return (
    <Card>
      <SectionHeader title="Forecast to month end" />
      <AppText
        variant="metric"
        style={{ color: forecast.projectedEndBalance >= forecast.startingBalance ? d.color.income : d.color.expense }}>
        {money.format(forecast.projectedEndBalance)}
      </AppText>
      <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.tight }}>
        Estimate projected from today’s {money.format(forecast.startingBalance)} with {forecast.daysRemaining} day
        {forecast.daysRemaining === 1 ? '' : 's'} left.
      </AppText>
      <View style={{ marginTop: d.space.item }}>
        <KeyValueRow
          label="Current balance"
          value={<MoneyText amount={forecast.startingBalance} variant="money" tone="neutral" showSign={false} />}
        />
        {forecast.lines.map((line) => (
          <KeyValueRow
            key={line.label}
            label={line.detail ? `${line.label} · ${line.detail}` : line.label}
            value={
              <MoneyText
                amount={line.amount}
                variant="money"
                tone={line.amount >= 0 ? 'positive' : 'neutral'}
                showSign
              />
            }
          />
        ))}
      </View>
      <View
        style={{
          marginTop: d.space.item,
          paddingTop: d.space.item,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: d.color.divider,
        }}>
        <Row justify="space-between">
          <AppText variant="row" style={{ color: d.color.ink }}>
            Projected balance
          </AppText>
          <MoneyText amount={forecast.projectedEndBalance} variant="money" tone="positive-negative" showSign />
        </Row>
      </View>
      <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
        An estimate, never a transaction — based on {forecast.basis.length > 0 ? forecast.basis.join(', ') : 'no scheduled items yet'}.
      </AppText>
    </Card>
  );
}
