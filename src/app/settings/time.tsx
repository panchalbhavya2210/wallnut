import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, KeyValueRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, SettingSwitch } from '@/components/ui/controls';
import { AmountField } from '@/components/ui/sheets';
import { TrackSlider } from '@/components/ui/track-slider';
import { InfoBanner } from '@/components/ui/feedback';
import { MetricPanel } from '@/components/ui/primitives';
import { PRIVACY_MASK, useMoney } from '@/hooks/useMoney';
import { useTimeCurrency } from '@/hooks/useTimeCurrency';
import { useSettingsStore } from '@/stores/settings.store';
import { currencyInfo } from '@/utils/money';
import { workTimeForAmount } from '@/utils/time-currency';

const SOURCE_LABELS: Record<string, string> = {
  salary: 'Detected salary',
  history: 'Recent income average',
  manual: 'Manual income',
  none: 'No income found',
};

/**
 * Time-based currency settings (DESIGN.md Preferences template): master
 * switch, income source, working hours, optional commute and work expenses,
 * with a live effective hourly rate preview. Values persist through the
 * `timeCurrency` settings group.
 */
export default function TimeCurrencySettingsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const settings = useSettingsStore((state) => state.timeCurrency);
  const currency = useSettingsStore((state) => state.general.currency);
  const update = useSettingsStore((state) => state.update);
  const config = useTimeCurrency();
  const currencySymbol = currencyInfo(currency).symbol.trim();

  const patch = (value: Partial<typeof settings>) => update('timeCurrency', value);

  const rate = config?.effectiveHourlyRate ?? 0;
  const exampleMinor = 1000_00;
  const exampleWork = rate > 0 ? workTimeForAmount(exampleMinor, rate) : null;
  const source = config?.incomeSource ?? 'none';

  return (
    <ScrollScreen>
      <ScreenHeader title="Time-based currency" subtitle="Working time settings" />

      <View style={{ gap: layout.sectionGap }}>
        <ListGroup title="Working time">
          <SettingSwitch
            title="Show working time"
            subtitle="Adds hours-of-work estimates below transaction amounts and opens Time & money. Turn off to hide it completely."
            value={settings.enabled}
            onValueChange={(value) => patch({ enabled: value })}
          />
        </ListGroup>

        <ListGroup title="Income">
          <SettingSwitch
            title="Calculate from salary transactions"
            subtitle="Uses your detected monthly salary; falls back to recent income history."
            value={settings.autoIncome}
            onValueChange={(value) => patch({ autoIncome: value })}
          />
          {!settings.autoIncome ? (
            <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
              <AmountField
                label="Monthly take-home income"
                valueMinor={settings.monthlyIncome}
                onChangeMinor={(minor) => patch({ monthlyIncome: Math.max(0, minor) })}
                currencySymbol={currencySymbol}
              />
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Enter the amount that actually reaches your bank each month after tax.
              </AppText>
            </View>
          ) : null}
          <KeyValueRow
            label="Income used"
            value={
              <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                <MoneyText
                  amount={config?.resolvedIncome ?? 0}
                  variant="money"
                  tone="neutral"
                  showSign={false}
                />
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {SOURCE_LABELS[source] ?? SOURCE_LABELS.none}
                </AppText>
              </View>
            }
          />
        </ListGroup>

        {settings.autoIncome && source === 'none' ? (
          <InfoBanner message="No income history found yet. Add salary transactions or turn off automatic income to enter take-home income manually." />
        ) : null}

        <ListGroup title="Work hours">
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <TrackSlider
              label="Working days per month"
              value={settings.workingDaysPerMonth}
              min={5}
              max={31}
              step={1}
              onChange={(value) => patch({ workingDaysPerMonth: value })}
              formatValue={(value) => `${value} days`}
            />
            <TrackSlider
              label="Working hours per day"
              value={settings.workingHoursPerDay}
              min={1}
              max={16}
              step={1}
              onChange={(value) => patch({ workingHoursPerDay: value })}
              formatValue={(value) => `${value} h`}
            />
            <TrackSlider
              label="Commuting hours per day"
              value={settings.commutingHoursPerDay}
              min={0}
              max={5}
              step={1}
              onChange={(value) => patch({ commutingHoursPerDay: value })}
              formatValue={(value) => `${value} h`}
            />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Commuting time is optional and added to the hours you give to work when working out your effective hourly rate.
            </AppText>
          </View>
        </ListGroup>

        <ListGroup title="Work-related expenses">
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <AmountField
              label="Monthly work-related expenses"
              valueMinor={settings.workRelatedExpenses}
              onChangeMinor={(minor) => patch({ workRelatedExpenses: Math.max(0, minor) })}
              currencySymbol={currencySymbol}
            />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Optional costs of working — travel, meals, tools — deducted from income before the hourly rate.
            </AppText>
          </View>
        </ListGroup>

        <MetricPanel
          variant="panel"
          label="Effective hourly rate"
          value={
            rate > 0 ? (
              <MoneyText
                amount={Math.round(rate)}
                variant="metric"
                tone="neutral"
                showSign={false}
              />
            ) : (
              <AppText variant="metric" style={{ color: d.color.ink }}>
                —
              </AppText>
            )
          }
          qualifier={`${config?.monthlyWorkHours ?? 0} hours a month`}
          supporting={
            <View style={{ gap: d.space.tight }}>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                (Take-home income − work-related expenses) ÷ (working days × (daily hours + commuting hours)).
              </AppText>
              {money.hidden ? (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Amounts and working time are hidden while privacy mode is on.
                </AppText>
              ) : exampleWork ? (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  At this rate, a {money.format(exampleMinor, { sign: 'never' })} purchase equals about{' '}
                  {exampleWork.long} of work.
                </AppText>
              ) : (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Add income and working hours to calculate your rate.
                </AppText>
              )}
              {money.hidden && exampleWork ? (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Example working time: {PRIVACY_MASK}
                </AppText>
              ) : null}
            </View>
          }
          testID="time-currency-preview"
        />

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {config?.canCalculate
            ? 'Working time is on — estimates below transaction amounts follow this hourly rate.'
            : settings.enabled
              ? 'Working time is on, but a positive income and work hours are needed before it can calculate.'
              : 'Working time is off — nothing is shown on transactions or widgets.'}
        </AppText>

        <Button
          label="Open Time & money"
          variant="secondary"
          onPress={() => router.push('/time' as never)}
          accessibilityLabel="Open Time and money"
        />
      </View>
    </ScrollScreen>
  );
}
