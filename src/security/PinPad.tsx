import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText } from '@/components/ui/text';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Shared numeric pad for PIN entry (lock screen + PIN setup). Deliberately
 * minimal: no amount formatting, no decimal key. Three equal columns, 8 dp
 * gaps, 52 dp minimum keys and a labelled delete key (DESIGN.md §08).
 */
export function PinPad({
  onDigit,
  onBackspace,
  disabled,
}: {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const keyStyle = {
    flex: 1,
    minHeight: 52,
    borderRadius: d.shape.input,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: d.color.mutedSurface,
  };

  return (
    <View style={{ gap: d.space.related, width: '100%', maxWidth: 300, alignSelf: 'center' }}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: d.space.related }}>
          {KEYS.slice(row * 3, row * 3 + 3).map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`PIN key ${key}`}
              disabled={disabled}
              onPress={() => onDigit(key)}
              android_ripple={{ color: d.color.ripple }}
              style={({ pressed }) => [
                keyStyle,
                { backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface, opacity: disabled ? 0.38 : 1 },
              ]}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                {key}
              </AppText>
            </Pressable>
          ))}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: d.space.related }}>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="PIN key 0"
          disabled={disabled}
          onPress={() => onDigit('0')}
          android_ripple={{ color: d.color.ripple }}
          style={({ pressed }) => [
            keyStyle,
            { backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface, opacity: disabled ? 0.38 : 1 },
          ]}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            0
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete last digit"
          disabled={disabled}
          onPress={onBackspace}
          android_ripple={{ color: d.color.ripple }}
          style={({ pressed }) => [
            keyStyle,
            { backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface, opacity: disabled ? 0.38 : 1 },
          ]}>
          <Ionicons name="backspace-outline" size={d.size.iconRow} color={d.color.ink} />
        </Pressable>
      </View>
    </View>
  );
}
