import React, { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';

import { useTheme } from '@/theme/theme';
import { AppText } from './text';
import { IconButton } from './controls';

/**
 * Compact tokenised slider used by scenario editors (amount/duration/month).
 * - 48 dp row with labelled minus/plus buttons for precise steps and full
 *   keyboard/TalkBack support (`accessibilityRole="adjustable"` with
 *   increment/decrement actions)
 * - the track itself is pressable: tapping a position jumps to the nearest step
 * - value display sits above the track through the shared type roles
 */
export function TrackSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [trackWidth, setTrackWidth] = useState(0);
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  const safeStep = Math.max(1, step);
  const clamped = Math.max(safeMin, Math.min(safeMax, value));
  const ratio = safeMax > safeMin ? (clamped - safeMin) / (safeMax - safeMin) : 0;
  const displayValue = formatValue ? formatValue(clamped) : String(clamped);

  const commit = (next: number) => {
    const stepped = Math.round((next - safeMin) / safeStep) * safeStep + safeMin;
    onChange(Math.max(safeMin, Math.min(safeMax, stepped)));
  };

  const onTrackLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  const onTrackPress = (locationX: number) => {
    if (disabled || trackWidth <= 0) return;
    const nextRatio = Math.max(0, Math.min(1, locationX / trackWidth));
    commit(safeMin + nextRatio * (safeMax - safeMin));
  };

  return (
    <View style={{ gap: d.space.tight }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: d.space.related }}>
        <AppText variant="action" style={{ color: d.color.ink, flex: 1 }}>
          {label}
        </AppText>
        <AppText variant="money" style={{ color: d.color.ink }}>
          {displayValue}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <IconButton
          icon="remove"
          onPress={() => commit(clamped - safeStep)}
          accessibilityLabel={`Decrease ${label}`}
          disabled={disabled || clamped <= safeMin}
        />
        <Pressable
          onLayout={onTrackLayout}
          onPress={(event) => onTrackPress(event.nativeEvent.locationX)}
          disabled={disabled}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: safeMin, max: safeMax, now: clamped, text: displayValue }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            if (disabled) return;
            if (event.nativeEvent.actionName === 'increment') commit(clamped + safeStep);
            if (event.nativeEvent.actionName === 'decrement') commit(clamped - safeStep);
          }}
          style={{
            flex: 1,
            height: d.size.touchTarget,
            justifyContent: 'center',
            opacity: disabled ? 0.38 : 1,
          }}>
          <View
            style={{
              height: d.size.progressTrack,
              borderRadius: d.shape.track,
              backgroundColor: d.color.mutedSurface,
              overflow: 'visible',
            }}>
            <View
              style={{
                width: `${Math.max(0, Math.min(100, ratio * 100))}%`,
                height: d.size.progressTrack,
                borderRadius: d.shape.track,
                backgroundColor: d.color.primary,
              }}
            />
            <View
              style={{
                position: 'absolute',
                left: `${Math.max(0, Math.min(100, ratio * 100))}%`,
                top: (d.size.progressTrack - d.size.iconInline) / 2,
                marginLeft: -(d.size.iconInline / 2),
                width: d.size.iconInline,
                height: d.size.iconInline,
                borderRadius: d.size.iconInline / 2,
                backgroundColor: d.color.primary,
                borderWidth: 2,
                borderColor: d.color.surface,
              }}
            />
          </View>
        </Pressable>
        <IconButton
          icon="add"
          onPress={() => commit(clamped + safeStep)}
          accessibilityLabel={`Increase ${label}`}
          disabled={disabled || clamped >= safeMax}
        />
      </View>
    </View>
  );
}
