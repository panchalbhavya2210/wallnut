import React, { useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { currencyInfo } from '@/utils/money';
import { useSettingsStore } from '@/stores/settings.store';
import type { MoneyFormat } from '@/hooks/useMoney';
import { AppText } from './ui/text';
import { Chip, SegmentedControl } from './ui/controls';
import { AmountField, FormSheet } from './ui/sheets';
import { TrackSlider } from './ui/track-slider';
import type { IconName } from './ui/layout';
import { createId } from '@/utils/id';
import {
  SANDBOX_EVENT_INFO,
  type SandboxEvent,
  type SandboxEventType,
} from '@/utils/sandbox';

/**
 * Event editor sheet for a Financial Sandbox scenario. One sheet per event;
 * amounts are magnitudes with an explicit direction control for signed effects
 * (raise/cut, costs more/less) so the stored amount is unambiguous.
 */

const EVENT_ORDER: SandboxEventType[] = [
  'salary_change',
  'job_loss',
  'additional_income',
  'new_loan',
  'major_purchase',
  'move_city',
  'living_expense_change',
  'subscription_cancel',
  'investment_contribution',
];

function amountLabel(type: SandboxEventType): string {
  switch (type) {
    case 'salary_change':
      return 'Monthly income change';
    case 'job_loss':
      return 'Monthly income lost';
    case 'additional_income':
      return 'Monthly extra income';
    case 'new_loan':
      return 'Monthly EMI';
    case 'major_purchase':
      return 'Purchase amount';
    case 'move_city':
      return 'Monthly cost change';
    case 'living_expense_change':
      return 'Monthly spending change';
    case 'subscription_cancel':
      return 'Monthly saving';
    case 'investment_contribution':
      return 'Monthly contribution';
    default:
      return 'Amount';
  }
}

function directionLabels(type: SandboxEventType): { up: string; down: string } {
  if (type === 'move_city' || type === 'living_expense_change') {
    return { up: 'Costs more', down: 'Costs less' };
  }
  return { up: 'Increase', down: 'Decrease' };
}

export function SandboxEventEditor({
  visible,
  initial,
  onClose,
  onSave,
}: {
  visible: boolean;
  initial: SandboxEvent | null;
  onClose: () => void;
  onSave: (event: SandboxEvent) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const currency = useSettingsStore((state) => state.general.currency);
  const currencySymbol = currencyInfo(currency).symbol.trim();

  const [type, setType] = useState<SandboxEventType>(initial?.type ?? 'salary_change');
  const [direction, setDirection] = useState<'up' | 'down'>(() =>
    initial && initial.amount < 0 ? 'down' : 'up',
  );
  const [amountMinor, setAmountMinor] = useState(() =>
    initial && initial.type !== 'job_loss' ? Math.abs(initial.amount) : 0,
  );
  const [oneTimeMinor, setOneTimeMinor] = useState(() => Math.max(0, initial?.oneTimeAmount ?? 0));
  const [startMonth, setStartMonth] = useState(() => Math.max(0, initial?.startMonth ?? 0));
  const [ongoing, setOngoing] = useState<boolean>(() => {
    const initialType: SandboxEventType = initial?.type ?? 'salary_change';
    return initial ? initial.durationMonths === null : SANDBOX_EVENT_INFO[initialType].durationDefault === null;
  });
  const [durationMonths, setDurationMonths] = useState(() => {
    const initialType: SandboxEventType = initial?.type ?? 'salary_change';
    if (initial?.durationMonths) return initial.durationMonths;
    return SANDBOX_EVENT_INFO[initialType].durationDefault ?? 6;
  });
  const [error, setError] = useState<string | null>(null);

  const info = SANDBOX_EVENT_INFO[type];
  const signed = info.signed;
  const labels = directionLabels(type);

  const selectType = (next: SandboxEventType) => {
    setType(next);
    setError(null);
    const nextInfo = SANDBOX_EVENT_INFO[next];
    if (nextInfo.signed) setDirection('up');
    if (nextInfo.monthly) {
      if (nextInfo.durationDefault === null) setOngoing(true);
      else {
        setOngoing(false);
        setDurationMonths(nextInfo.durationDefault);
      }
    }
  };

  const submit = () => {
    if (type !== 'job_loss' && amountMinor <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (info.monthly && !ongoing && durationMonths < 1) {
      setError('Duration must be at least one month.');
      return;
    }
    const magnitude = Math.abs(Math.round(amountMinor));
    let amount = magnitude;
    if (type === 'job_loss') amount = 0;
    else if (signed) amount = direction === 'up' ? magnitude : -magnitude;
    const event: SandboxEvent = {
      id: initial?.id ?? createId('sev'),
      type,
      amount,
      startMonth: Math.max(0, Math.round(startMonth)),
      durationMonths: info.monthly ? (ongoing ? null : Math.max(1, Math.round(durationMonths))) : null,
      ...(info.oneTime && oneTimeMinor > 0 ? { oneTimeAmount: Math.round(oneTimeMinor) } : {}),
    };
    onSave(event);
  };

  return (
    <FormSheet
      visible={visible}
      onClose={onClose}
      title={initial ? 'Edit hypothetical event' : 'Add hypothetical event'}
      submitLabel={initial ? 'Save event' : 'Add event'}
      onSubmit={submit}>
      {error ? (
        <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}

      <View style={{ gap: d.space.tight }}>
        <AppText variant="action" style={{ color: d.color.ink }}>
          Event type
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
          {EVENT_ORDER.map((entry) => (
            <Chip
              key={entry}
              label={SANDBOX_EVENT_INFO[entry].label}
              selected={type === entry}
              onPress={() => selectType(entry)}
              size="sm"
            />
          ))}
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {info.hint}
        </AppText>
      </View>

      {signed ? (
        <SegmentedControl
          options={[
            { value: 'up', label: labels.up },
            { value: 'down', label: labels.down },
          ]}
          value={direction}
          onChange={setDirection}
        />
      ) : null}

      {type !== 'job_loss' ? (
        <AmountField
          label={amountLabel(type)}
          valueMinor={amountMinor}
          onChangeMinor={(minor) => {
            setError(null);
            setAmountMinor(Math.max(0, minor));
          }}
          currencySymbol={currencySymbol}
        />
      ) : (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Pauses your baseline monthly income while active — set the period below.
        </AppText>
      )}

      {info.oneTime ? (
        <AmountField
          label="One-time moving cost (optional)"
          valueMinor={oneTimeMinor}
          onChangeMinor={(minor) => setOneTimeMinor(Math.max(0, minor))}
          currencySymbol={currencySymbol}
        />
      ) : null}

      <TrackSlider
        label="Starts"
        value={startMonth}
        min={0}
        max={24}
        step={1}
        onChange={setStartMonth}
        formatValue={(value) => (value === 0 ? 'Now' : `In ${value} month${value === 1 ? '' : 's'}`)}
      />

      {info.monthly ? (
        <View style={{ gap: d.space.related }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            <Chip label="Ongoing" selected={ongoing} onPress={() => setOngoing(true)} size="sm" />
            <Chip
              label="Fixed period"
              selected={!ongoing}
              onPress={() => {
                setOngoing(false);
                if (durationMonths < 1) setDurationMonths(info.durationDefault ?? 6);
              }}
              size="sm"
            />
          </View>
          {!ongoing ? (
            <TrackSlider
              label="Duration"
              value={durationMonths}
              min={1}
              max={60}
              step={1}
              onChange={setDurationMonths}
              formatValue={(value) => `${value} month${value === 1 ? '' : 's'}`}
            />
          ) : null}
        </View>
      ) : null}
    </FormSheet>
  );
}

/* ------------------------------ Format helpers ------------------------------ */

export function sandboxEventIcon(type: SandboxEventType): IconName {
  switch (type) {
    case 'salary_change':
      return 'trending-up-outline';
    case 'job_loss':
      return 'briefcase-outline';
    case 'additional_income':
      return 'cash-outline';
    case 'new_loan':
      return 'card-outline';
    case 'major_purchase':
      return 'cart-outline';
    case 'move_city':
      return 'home-outline';
    case 'living_expense_change':
      return 'swap-vertical-outline';
    case 'subscription_cancel':
      return 'trending-down-outline';
    case 'investment_contribution':
    default:
      return 'trending-up-outline';
  }
}

export function sandboxEventPeriod(event: SandboxEvent): string {
  const parts: string[] = [];
  parts.push(event.startMonth <= 0 ? 'From now' : `From month ${event.startMonth + 1}`);
  if (event.durationMonths !== null && event.durationMonths !== undefined) {
    parts.push(`for ${event.durationMonths} month${event.durationMonths === 1 ? '' : 's'}`);
  } else if (event.type !== 'major_purchase') {
    parts.push('ongoing');
  }
  return parts.join(' · ');
}

/** One-line description used in the wizard and detail event timeline. */
export function sandboxEventSummary(event: SandboxEvent, money: MoneyFormat): string {
  const safe = (value: number) => money.format(Math.abs(Math.round(value)), { sign: 'never' });
  switch (event.type) {
    case 'salary_change':
      return `${event.amount >= 0 ? '+' : '−'}${safe(event.amount)}/month income`;
    case 'job_loss':
      return 'Current monthly income paused';
    case 'additional_income':
      return `+${safe(event.amount)}/month extra income`;
    case 'new_loan':
      return `−${safe(event.amount)}/month EMI`;
    case 'major_purchase':
      return `−${safe(event.amount)} one-time purchase`;
    case 'move_city': {
      const monthlyPart = `${event.amount >= 0 ? '+' : '−'}${safe(event.amount)}/month living costs`;
      const oneTime = event.oneTimeAmount && event.oneTimeAmount > 0 ? ` · −${safe(event.oneTimeAmount)} one-time move` : '';
      return `${monthlyPart}${oneTime}`;
    }
    case 'living_expense_change':
      return `${event.amount >= 0 ? '+' : '−'}${safe(event.amount)}/month spending`;
    case 'subscription_cancel':
      return `+${safe(event.amount)}/month saved`;
    case 'investment_contribution':
      return `${safe(event.amount)}/month to investments`;
    default:
      return safe(event.amount);
  }
}
