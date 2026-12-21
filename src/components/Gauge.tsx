import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';

import { useTheme } from '@/theme/theme';
import { AppText, MoneyText } from './ui/text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Gauge — a single focused circular indicator (DESIGN.md §08: kept only for a
 * single focused figure, never a stack of rings). Sweeps in with the contract
 * state/disclosure timing and is instant under reduced motion; no spring
 * overshoot.
 */

export type GaugeTone = 'accent' | 'positive' | 'warning' | 'negative' | 'custom';

export interface GaugeProps {
  /** 0–100+ (values above 100 fill the ring and are reported in the label). */
  progress: number;
  size?: number;
  thickness?: number;
  tone?: GaugeTone;
  color?: string;
  /** Big centre content. Pass a formatted string, or use `amount` for money. */
  label?: string;
  amount?: number;
  /** Small text under the centre label. */
  caption?: string;
  /** Renders the percentage in the centre when no label is given. */
  showPercent?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Gauge({
  progress,
  size = 132,
  thickness = 12,
  tone = 'accent',
  color,
  label,
  amount,
  caption,
  showPercent = true,
  style,
}: GaugeProps) {
  const theme = useTheme();
  const d = theme.design;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, progress));

  const sweep = useSharedValue(0);
  useEffect(() => {
    const duration = theme.motion.reduceMotion ? d.motion.reduced : d.motion.disclosure;
    sweep.value = withTiming(clamped, { duration, easing: Easing.out(Easing.cubic) });
  }, [clamped, sweep, theme.motion.reduceMotion, d.motion.reduced, d.motion.disclosure]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - sweep.value / 100),
  }));

  const strokeColor =
    color ??
    (tone === 'positive'
      ? d.color.income
      : tone === 'warning'
        ? d.color.warning
        : tone === 'negative'
          ? d.color.expense
          : d.color.primary);

  const over = progress > 100;

  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={d.color.mutedSurface}
            strokeWidth={thickness}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={strokeColor}
            strokeWidth={thickness}
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center', gap: d.space.micro, maxWidth: size - thickness * 2 }}>
        {amount !== undefined ? (
          <MoneyText amount={amount} variant={size >= 150 ? 'metric' : 'money'} tone="neutral" showSign={false} />
        ) : label ? (
          <AppText variant={size >= 150 ? 'metric' : 'section'} style={{ color: d.color.ink }}>
            {label}
          </AppText>
        ) : showPercent ? (
          <AppText variant={size >= 150 ? 'metric' : 'section'} style={{ color: d.color.ink }}>
            {`${Math.round(progress)}%`}
          </AppText>
        ) : null}
        {caption ? (
          <AppText variant="meta" style={{ textAlign: 'center', color: over ? d.color.expense : d.color.mutedInk }}>
            {caption}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/* ----------------------------- Animated numbers ---------------------------- */

/**
 * Kept as a hook for API compatibility. DESIGN.md §10 forbids number rolling,
 * so it simply returns the current value; no animation replay.
 */
export function useCountUp(value: number, _duration = 700): number {
  return value;
}

/** Money text for hero figures — no count-up, no pop; respects privacy via MoneyText. */
export function AnimatedMoney({
  amount,
  variant = 'metric',
  tone = 'neutral',
  style,
  showSign = false,
}: {
  amount: number;
  variant?: React.ComponentProps<typeof MoneyText>['variant'];
  tone?: React.ComponentProps<typeof MoneyText>['tone'];
  style?: React.ComponentProps<typeof MoneyText>['style'];
  showSign?: boolean;
}) {
  return <MoneyText amount={amount} variant={variant} tone={tone} style={style} showSign={showSign} />;
}

export const gaugeStyles = StyleSheet.create({
  hidden: { display: 'none' },
});
