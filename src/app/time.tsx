import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { PRIVACY_MASK, useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import {
  KeyValueRow,
  ListGroup,
  ListRow,
  Row,
  ScrollScreen,
  ScreenHeader,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar, SegmentedControl } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { getTimeCurrencyReport, type TimeCurrencyCategoryItem } from '@/services/time-currency.service';
import { formatDayMonth, fromISODate } from '@/utils/date';
import { formatWorkDuration } from '@/utils/time-currency';

/**
 * Time & money — Analysis template (DESIGN.md §06/§08): what this cycle's
 * spending costs in hours of work at the effective hourly rate. Category list
 * has a Money / Working time toggle, biggest purchases open transaction detail,
 * and every working-time figure is masked with amounts in Privacy Mode.
 */

const SOURCE_LABELS: Record<string, string> = {
  salary: 'Detected salary',
  history: 'Recent income average',
  manual: 'Manual income',
  none: 'No income found',
};

function dateLabel(iso: string): string {
  return formatDayMonth(fromISODate(iso) ?? new Date(iso));
}

export default function TimeMoneyScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [listMode, setListMode] = useState<'time' | 'money'>('time');

  const query = useQuery(() => getTimeCurrencyReport(), [], {
    scopes: ['transactions', 'categories', 'settings'],
    name: 'timeCurrency.report',
  });

  const report = query.data;
  const config = report?.config ?? null;

  const hoursCompact = (minutes: number) => (money.hidden ? PRIVACY_MASK : formatWorkDuration(minutes, 'compact'));

  const decisions =
    query.loading && !report ? (
      <LoadingBlock label="Calculating working time…" />
    ) : query.error && !report ? (
      <ErrorBlock message={query.error.message} onRetry={query.refresh} />
    ) : !report || !config ? null : !config.enabled ? (
      <EmptyState
        title="Working time is turned off"
        message="Turn on working time to see purchases in hours of work and track monthly work time by category."
        actionLabel="Open settings"
        onAction={() => router.push('/settings/time' as never)}
      />
    ) : !config.canCalculate ? (
      <EmptyState
        title="Add income and work hours"
        message="Enter take-home income or use salary detection, plus your working days and hours, to calculate an effective hourly rate."
        actionLabel="Open settings"
        onAction={() => router.push('/settings/time' as never)}
      />
    ) : (
      <View style={{ gap: layout.sectionGap }}>
        <MetricPanel
          variant="focal"
          label="Working time this cycle"
          value={
            <AppText variant="display" style={{ color: d.color.onFocal }}>
              {money.hidden ? PRIVACY_MASK : report.totalWorkCompact}
            </AppText>
          }
          qualifier={`At ${money.format(Math.round(config.effectiveHourlyRate))}/hour · ${config.monthlyWorkHours} hours a month`}
          supporting={
            money.hidden ? (
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                Amounts and working time are hidden while privacy mode is on.
              </AppText>
            ) : (
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                Spending {money.format(report.totalSpending)} this cycle ({report.range.label}) equals{' '}
                {report.totalWorkLong} of work.
              </AppText>
            )
          }
          testID="time-money-focal"
        />

        <Section title="Show category values as">
          <SegmentedControl
            options={[
              { value: 'time', label: 'Working time' },
              { value: 'money', label: 'Money' },
            ]}
            value={listMode}
            onChange={setListMode}
          />
        </Section>

        <Section title="Working time by category">
          {report.categories.length === 0 ? (
            <EmptyState
              compact
              title="No spending this cycle"
              message="Once you record expenses this cycle, their working-time cost appears here by category."
            />
          ) : (
            <View>
              {report.categories.map((category, index) => (
                <CategoryTimeRow
                  key={category.categoryId ?? category.name}
                  item={category}
                  mode={listMode}
                  money={money}
                  showDivider={index > 0}
                />
              ))}
            </View>
          )}
        </Section>

        {report.topPurchases.length > 0 ? (
          <Section title="Biggest purchases in work time">
            <ListGroup>
              {report.topPurchases.map((purchase) => (
                <ListRow
                  key={purchase.id}
                  title={purchase.title}
                  subtitle={`${dateLabel(purchase.date)}${purchase.categoryName ? ` · ${purchase.categoryName}` : ''}`}
                  icon="cart-outline"
                  chevron
                  onPress={() => router.push(`/transaction/${purchase.id}` as never)}
                  value={
                    <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                      <AppText variant="money" style={{ color: d.color.ink }}>
                        {hoursCompact(purchase.workMinutes)}
                      </AppText>
                      <MoneyText amount={purchase.amount} variant="meta" tone="muted" showSign={false} />
                    </View>
                  }
                />
              ))}
            </ListGroup>
          </Section>
        ) : null}

        <Section title="How this is calculated">
          <View style={{ gap: d.space.related }}>
            <ListGroup>
              <KeyValueRow
                label="Income used"
                value={
                  <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                    <MoneyText amount={config.resolvedIncome} variant="money" tone="neutral" showSign={false} />
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {SOURCE_LABELS[config.incomeSource] ?? SOURCE_LABELS.none}
                    </AppText>
                  </View>
                }
              />
              <KeyValueRow
                label="Monthly work hours"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {money.hidden ? PRIVACY_MASK : `${config.monthlyWorkHours} hours`}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Effective hourly rate"
                value={
                  <MoneyText
                    amount={Math.round(config.effectiveHourlyRate)}
                    variant="money"
                    tone="neutral"
                    showSign={false}
                  />
                }
              />
              <KeyValueRow
                label="Work-related expenses"
                value={
                  <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                    <MoneyText amount={config.workRelatedExpenses} variant="money" tone="neutral" showSign={false} />
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      /month
                    </AppText>
                  </View>
                }
              />
            </ListGroup>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Effective hourly rate = (take-home income − work-related expenses) ÷ (working days × (daily hours +
              commuting hours)). Working time scales each amount by that rate.
            </AppText>
            <Button
              label="Edit working time settings"
              variant="secondary"
              onPress={() => router.push('/settings/time' as never)}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        </Section>

        <InfoBanner message="Working time is an estimate from your saved income and work hours — not a judgment about how you should spend. Privacy Mode hides it together with amounts." />
      </View>
    );

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Time & money"
        subtitle="Purchases in working hours"
        hint={{
          id: 'timeCurrency',
          message:
            'See what spending costs in hours of work at your effective hourly rate. Configure income, work days, hours, commute and work expenses in Settings → Time-based currency; turn it off there at any time.',
        }}
        right={
          <Button
            label="Edit"
            variant="ghost"
            onPress={() => router.push('/settings/time' as never)}
            accessibilityLabel="Edit working time settings"
          />
        }
      />
      {decisions}
    </ScrollScreen>
  );
}

function CategoryTimeRow({
  item,
  mode,
  money,
  showDivider,
}: {
  item: TimeCurrencyCategoryItem;
  mode: 'time' | 'money';
  money: ReturnType<typeof useMoney>;
  showDivider: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const timeText = money.hidden ? PRIVACY_MASK : formatWorkDuration(item.workMinutes, 'compact');
  return (
    <View>
      {showDivider ? (
        <View style={{ height: 1, backgroundColor: d.color.divider }} />
      ) : null}
      <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
        <Row justify="space-between" align="center" gap="md">
          <Row gap="sm" align="center" style={{ flex: 1, minWidth: 0 }}>
            <View
              style={{
                width: d.space.related,
                height: d.space.related,
                borderRadius: d.shape.chip,
                backgroundColor: item.color || d.color.primary,
              }}
            />
            <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink, flexShrink: 1 }}>
              {item.name}
            </AppText>
          </Row>
          <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
            {mode === 'time' ? (
              <>
                <AppText variant="money" style={{ color: d.color.ink }}>
                  {timeText}
                </AppText>
                <MoneyText amount={item.spending} variant="meta" tone="muted" showSign={false} />
              </>
            ) : (
              <>
                <MoneyText amount={item.spending} variant="money" tone="neutral" showSign={false} />
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {timeText}
                </AppText>
              </>
            )}
          </View>
        </Row>
        {!money.hidden ? (
          <ProgressBar
            progress={Math.max(0, Math.min(100, item.sharePercent))}
            height={d.size.progressTrack}
            color={d.color.primary}
            trackColor={d.color.mutedSurface}
          />
        ) : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {money.percent(item.sharePercent, 0)} of this cycle’s spending
        </AppText>
      </View>
    </View>
  );
}
