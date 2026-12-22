import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { KeyValueRow } from './ui/layout';
import { AppText, MoneyText, type MoneyTextProps } from './ui/text';
import { InfoBanner } from './ui/feedback';
import { IconButton } from './ui/controls';
import type { MoneyFormat } from '@/hooks/useMoney';
import {
  SANDBOX_EVENT_INFO,
  type SandboxEvent,
  type SandboxWarning,
} from '@/utils/sandbox';
import { sandboxEventIcon, sandboxEventPeriod, sandboxEventSummary } from './SandboxEventEditor';

/** Warning banners shared by the wizard preview and the scenario detail screen. */
export function SandboxWarningBanners({ warnings, money }: { warnings: SandboxWarning[]; money: MoneyFormat }) {
  const d = useTheme().design;
  if (warnings.length === 0) return null;
  return (
    <View style={{ gap: d.space.related }}>
      {warnings.map((warning) => {
        let title = 'Projected warning';
        let message = '';
        if (warning.kind === 'cash_negative') {
          title = 'Projected cash falls below zero';
          message = money.hidden
            ? `Around month ${warning.month}. Amounts are hidden while privacy mode is on.`
            : `Projected cash falls below zero around month ${warning.month} — about ${money.format(
                warning.amount,
              )} short at the lowest point.`;
        } else if (warning.kind === 'below_reserve') {
          title = 'Projected cash dips below your reserve';
          message = money.hidden
            ? `Around month ${warning.month}. Amounts are hidden while privacy mode is on.`
            : `Falls below your ${money.format(warning.reserve ?? 0)} emergency reserve around month ${
                warning.month
              } — lowest gap about ${money.format(warning.amount)}.`;
        } else {
          title = 'Spending exceeds income';
          message = money.hidden
            ? `In month ${warning.month}. Amounts are hidden while privacy mode is on.`
            : `Outflows exceed income in month ${warning.month} by about ${money.format(warning.amount)}.`;
        }
        return (
          <InfoBanner
            key={`${warning.kind}-${warning.month}`}
            tone="warning"
            title={title}
            message={message}
          />
        );
      })}
    </View>
  );
}

/** Scenario value vs the current path, stacked so long amounts never clip. */
export function SandboxCompareRow({
  label,
  simulated,
  baseline,
  money,
  tone = 'positive-negative',
  baselineLabel = 'Current path',
}: {
  label: string;
  simulated: number;
  baseline: number;
  money: MoneyFormat;
  tone?: MoneyTextProps['tone'];
  baselineLabel?: string;
}) {
  const d = useTheme().design;
  return (
    <KeyValueRow
      label={label}
      value={
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <MoneyText amount={simulated} variant="money" tone={tone} />
          <AppText variant="meta" tone="muted">
            {baselineLabel} {money.format(baseline)}
          </AppText>
        </View>
      }
    />
  );
}

/** Event row with optional edit/remove affordances. */
export function SandboxEventRow({
  event,
  money,
  onPress,
  onRemove,
  removeLabel,
}: {
  event: SandboxEvent;
  money: MoneyFormat;
  onPress?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const info = SANDBOX_EVENT_INFO[event.type];
  const textBlock = (
    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
      <AppText variant="row" style={{ color: d.color.ink }}>
        {info.label}
      </AppText>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {sandboxEventSummary(event, money)}
      </AppText>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {sandboxEventPeriod(event)}
      </AppText>
    </View>
  );

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
      }}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: hexToRgba(d.color.primary, theme.mode === 'dark' ? 0.22 : 0.12),
        }}>
        <Ionicons name={sandboxEventIcon(event.type)} size={d.size.iconRow} color={d.color.primary} accessible={false} />
      </View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${info.label}`}
          accessibilityHint="Opens this hypothetical event for editing"
          style={({ pressed }) => ({ flex: 1, minWidth: 0, opacity: pressed ? 0.7 : 1 })}>
          {textBlock}
        </Pressable>
      ) : (
        textBlock
      )}
      {onRemove ? (
        <IconButton
          icon="trash-outline"
          accessibilityLabel={removeLabel ?? `Remove ${info.label}`}
          onPress={onRemove}
        />
      ) : null}
    </View>
  );
}
