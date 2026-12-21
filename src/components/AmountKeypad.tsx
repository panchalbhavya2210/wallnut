import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { AppText } from './ui/text';

/**
 * Numeric keypad for the quick-add flow (DESIGN.md §08): three equal columns,
 * 8 dp gaps, 52 dp minimum key height, a labeled delete key and one numeric
 * input surface at a time. Digits append to a string parsed into integer minor
 * units by the caller.
 */

export interface AmountKeypadProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  hapticsEnabled?: boolean;
}

const ROWS: (string | 'backspace')[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'backspace'],
];

function tapFeedback(enabled: boolean) {
  if (!enabled) return;
  Haptics.selectionAsync().catch(() => undefined);
}

export function AmountKeypad({ value, onChange, onSubmit, hapticsEnabled = true }: AmountKeypadProps) {
  const theme = useTheme();
  const d = theme.design;

  const press = (key: string | 'backspace') => {
    void tapFeedback(hapticsEnabled && !theme.motion.reduceMotion);
    if (key === 'backspace') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (value.includes('.')) return;
      onChange(value.length === 0 ? '0.' : `${value}.`);
      return;
    }
    // Prevent more than two decimals and leading zeros like "007".
    const [, decimals] = value.split('.');
    if (decimals && decimals.length >= 2) return;
    const next = value === '0' ? key : value + key;
    if (next.replace('.', '').length > 10) return;
    onChange(next);
  };

  return (
    <View style={{ gap: d.space.related }}>
      {ROWS.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: 'row', gap: d.space.related }}>
          {row.map((key) => {
            const isDelete = key === 'backspace';
            return (
              <Pressable
                key={key}
                onPress={() => press(key)}
                onLongPress={isDelete ? () => onChange('') : undefined}
                accessibilityRole="button"
                accessibilityLabel={isDelete ? 'Delete last digit' : key}
                accessibilityHint={isDelete ? 'Long press to clear the amount' : undefined}
                android_ripple={{ color: d.color.ripple }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 52,
                  borderRadius: d.shape.input,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
                })}>
                {isDelete ? (
                  <Ionicons name="backspace-outline" size={d.size.iconRow} color={d.color.ink} />
                ) : (
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    {key}
                  </AppText>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Renders "450.5" as the large, centered amount entry display for the composer. */
export function AmountDisplay({
  value,
  currencySymbol,
  tone = 'primary',
  size = 'large',
  onPress,
}: {
  value: string;
  currencySymbol: string;
  tone?: 'primary' | 'positive' | 'negative';
  size?: 'large' | 'medium';
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const grouping = useSettingsStore((state) => state.general.numberGrouping);
  const color = tone === 'negative' ? d.color.expense : tone === 'positive' ? d.color.income : d.color.ink;
  const [whole, decimals] = (value || '0').split('.');
  // Group digits as they are typed (1,23,456.78) — the string stays clean for
  // the parser; only the display is formatted.
  const groupedWhole = React.useMemo(() => {
    if (!whole) return '0';
    const numeric = Number(whole);
    if (!Number.isFinite(numeric)) return whole;
    return numeric.toLocaleString(grouping === 'indian' ? 'en-IN' : 'en-US', { maximumFractionDigits: 0 });
  }, [whole, grouping]);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${tone === 'negative' ? 'Minus ' : tone === 'positive' ? 'Plus ' : ''}${currencySymbol}${value || '0'}`}
      style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', minHeight: size === 'large' ? 48 : 36 }}>
      <AppText variant="metric" style={{ color, marginRight: d.space.micro }}>
        {currencySymbol}
      </AppText>
      <AppText variant={size === 'large' ? 'amountEntry' : 'metric'} style={{ color }}>
        {groupedWhole}
      </AppText>
      {value.includes('.') ? (
        <AppText variant={size === 'large' ? 'amountEntry' : 'metric'} style={{ color }}>
          .{decimals ?? ''}
        </AppText>
      ) : null}
    </Pressable>
  );
}
