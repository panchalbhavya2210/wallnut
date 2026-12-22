import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { Card, KeyValueRow, Row, SectionHeader } from './ui/layout';
import { AppText, MoneyText } from './ui/text';
import { InfoBanner } from './ui/feedback';
import { useMoney } from '@/hooks/useMoney';
import { formatDayMonth, fromISODate } from '@/utils/date';
import type { ForecastTimelinePoint, ForecastWarning } from '@/utils/forecast';
import type { Forecast } from '@/services/reports.service';

/**
 * The deterministic month-end projection, shared by the cash-flow report and
 * the Outlook report so both always show the same numbers (DESIGN.md §08/§09).
 * Every line is labelled an estimate and carries its basis; projections are
 * never presented as facts or current balances. Warnings are calm and
 * date-anchored — a projected shortfall or a dip below the emergency reserve.
 */
export function ForecastCard({ forecast }: { forecast: Forecast }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();

  const warningMessage = (warning: ForecastWarning): string => {
    const first = formatDayMonth(fromISODate(warning.date) ?? new Date(warning.date));
    const low = formatDayMonth(fromISODate(warning.lowestDate) ?? new Date(warning.lowestDate));
    if (money.hidden) {
      return warning.kind === 'shortfall'
        ? `Projected balance falls below zero around ${first}. Amounts are hidden while privacy mode is on.`
        : `Projected balance falls below your emergency reserve around ${first}. Amounts are hidden while privacy mode is on.`;
    }
    if (warning.kind === 'shortfall') {
      const lowest =
        warning.lowestDate === warning.date
          ? ''
          : `, reaching about ${money.format(warning.lowest)} on ${low}`;
      return `Projected balance falls below zero around ${first}${lowest} — about ${money.format(
        warning.amount,
      )} short by month end if the current pace holds.`;
    }
    const lowest =
      warning.lowestDate === warning.date
        ? ''
        : ` · lowest about ${money.format(warning.lowest)} on ${low}`;
    return `Projected balance falls below your ${money.format(warning.reserve)} emergency reserve around ${first}${lowest}.`;
  };

  const timeline = forecast.timeline ?? [];
  const keyPoints = timeline.filter(
    (point, index) => index === 0 || index === timeline.length - 1 || point.scheduled !== 0,
  );

  const pointLabel = (point: ForecastTimelinePoint, index: number): string => {
    const day = formatDayMonth(fromISODate(point.date) ?? new Date(point.date));
    if (index === 0) return `${day} · today`;
    if (point === keyPoints[keyPoints.length - 1] && point.date === timeline[timeline.length - 1]?.date) {
      return point.scheduled !== 0 ? `${day} · scheduled + estimate` : `${day} · month end estimate`;
    }
    return `${day} · scheduled`;
  };

  return (
    <View style={{ gap: d.space.related }}>
      {(forecast.warnings ?? []).map((warning) => (
        <InfoBanner
          key={`${warning.kind}-${warning.date}`}
          tone="warning"
          title={warning.kind === 'shortfall' ? 'Projected balance dips below zero' : 'Projected balance dips below reserve'}
          message={warningMessage(warning)}
        />
      ))}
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
              label={
                line.detail
                  ? `${line.label} · ${line.detail}`
                  : line.kind === 'estimated'
                    ? `${line.label} · estimate`
                    : line.label
              }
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
        {keyPoints.length > 0 ? (
          <View style={{ marginTop: d.space.item }}>
            <AppText variant="action" style={{ color: d.color.ink, marginBottom: d.space.tight }}>
              Balance outlook
            </AppText>
            {keyPoints.map((point, index) => (
              <KeyValueRow
                key={point.date}
                label={pointLabel(point, index)}
                value={
                  <MoneyText
                    amount={point.balance}
                    variant="money"
                    tone={point.balance < 0 ? 'negative' : 'neutral'}
                  />
                }
              />
            ))}
          </View>
        ) : null}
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
    </View>
  );
}
