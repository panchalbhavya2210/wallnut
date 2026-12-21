import React from 'react';
import { ActivityIndicator, Easing, Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Switch as PaperSwitch } from 'react-native-paper';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/theme';
import { AppText } from './text';
import type { IconName } from './layout';

/* ------------------------------- Action button ------------------------------ */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Overrides the accessible name when several buttons share a label. */
  accessibilityLabel?: string;
}

/**
 * Action button (§07): one filled commit button per active task (52 dp min,
 * 20 dp horizontal padding, explicit verb), tonal/outlined secondary actions
 * (48 dp min, 16 dp padding). Shape uses the contract input radius 12/8 —
 * never a pill. Paper supplies the Material state layer/ripple.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  loading,
  fullWidth,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const theme = useTheme();
  const d = theme.design;
  const { background, foreground, border } = buttonColors(variant, theme);
  const filled = variant === 'primary' || variant === 'danger' || variant === 'success';
  const height = filled ? d.size.buttonPrimary : d.size.buttonSecondary;
  const horizontal = filled ? d.size.buttonPaddingPrimary : d.size.buttonPaddingSecondary;
  void size;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      android_ripple={{ color: d.color.ripple }}
      style={({ pressed }) => [
        {
          minHeight: height,
          height,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: d.space.related,
          paddingHorizontal: horizontal,
          borderRadius: d.shape.input,
          backgroundColor: background,
          borderWidth: border ? 1 : 0,
          borderColor: border || undefined,
          opacity: disabled ? 0.38 : loading ? 0.75 : pressed ? 0.82 : 1,
        },
        fullWidth ? { alignSelf: 'stretch' } : null,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={foreground} />
      ) : null}
      <AppText variant="action" numberOfLines={1} style={{ color: foreground }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Contract role alias for Button. */
export const ActionButton = Button;
export type ActionButtonProps = ButtonProps;

function buttonColors(variant: ButtonVariant, theme: ReturnType<typeof useTheme>) {
  const c = theme.design.color;
  switch (variant) {
    case 'secondary':
      // Tonal secondary action on the neutral surface.
      return { background: c.mutedSurface, foreground: c.ink, border: '' };
    case 'ghost':
      return { background: 'transparent', foreground: c.primary, border: '' };
    case 'danger':
      return { background: c.expense, foreground: c.onExpense, border: '' };
    case 'success':
      return { background: c.income, foreground: c.onIncome, border: '' };
    case 'primary':
    default:
      return { background: c.primary, foreground: c.onPrimary, border: '' };
  }
}

/* ------------------------------- Icon button ------------------------------- */

export function IconButton({
  icon,
  onPress,
  size,
  color,
  background,
  accessibilityLabel,
  disabled,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  background?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const dimension = Math.max(size ?? d.size.touchTarget, d.size.touchTarget);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? icon.replace(/-outline$/, '').replace(/-/g, ' ')}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => ({
        width: dimension,
        height: dimension,
        borderRadius: d.shape.dialog,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? d.color.pressed : (background ?? 'transparent'),
        opacity: disabled ? 0.38 : 1,
      })}>
      <Ionicons
        name={icon}
        size={dimension >= 48 ? d.size.iconToolbar : d.size.iconRow}
        color={color ?? d.color.mutedInk}
        accessible={false}
      />
    </Pressable>
  );
}

/* ---------------------------------- Chip ----------------------------------- */

/**
 * Filter chip (§07): 32 dp visual height inside a 48 dp interaction slot,
 * 8 dp gap between chips (owned by parent), selected state adds a check icon
 * and the primary/focal cue — never uses an account colour behind text.
 */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  color,
  size = 'md',
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  color?: string;
  size?: 'sm' | 'md';
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const visualHeight = size === 'sm' ? 28 : d.size.chipVisualHeight;
  const foreground = selected ? d.color.onFocal : d.color.ink;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: Boolean(selected) }}
      style={({ pressed }) => ({
        minHeight: d.size.chipSlotHeight,
        justifyContent: 'center',
        alignSelf: 'flex-start',
        opacity: pressed ? 0.78 : 1,
      })}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          paddingHorizontal: d.space.item,
          height: visualHeight,
          borderRadius: color ? d.shape.chip : d.shape.chip,
          backgroundColor: selected ? d.color.focal : 'transparent',
          borderWidth: 1,
          borderColor: selected ? d.color.primary : d.color.outline,
        }}>
        {color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
        {selected ? (
          <Ionicons name="checkmark" size={d.size.iconInline} color={foreground} accessible={false} />
        ) : icon ? (
          <Ionicons name={icon} size={d.size.iconInline} color={d.color.mutedInk} accessible={false} />
        ) : null}
        <AppText variant="action" style={{ color: foreground }}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

/* --------------------------- Segmented control ---------------------------- */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Segmented control (§07): 48 dp minimum, equal cells, visible selected state.
 * Use for 2–3 short options. Selection indicator transitions in 120 ms
 * (instant under reduced motion).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentOption<T>[];
  /** `null` renders with no segment highlighted (active value lives outside the set). */
  value: T | null;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const d = theme.design;
  const index = options.findIndex((option) => option.value === value);
  const selected = index >= 0;
  const width = useSharedValue(0);
  const animatedIndex = useSharedValue(Math.max(0, index));
  const duration = theme.motion.reduceMotion ? d.motion.reduced : d.motion.state;

  React.useEffect(() => {
    animatedIndex.value = withTiming(Math.max(0, index), {
      duration,
      easing: Easing.out(Easing.cubic),
    });
  }, [index, animatedIndex, duration]);

  const indicatorStyle = useAnimatedStyle(() => {
    const segment = width.value / Math.max(1, options.length);
    return {
      opacity: selected ? 1 : 0,
      transform: [{ translateX: animatedIndex.value * segment }],
      width: segment,
    };
  }, [options.length, selected]);

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          backgroundColor: d.color.mutedSurface,
          borderRadius: d.shape.chip,
          padding: 2,
          borderWidth: 1,
          borderColor: d.color.outline,
          overflow: 'hidden',
          minHeight: d.size.segmentHeight + 4,
        },
        style,
      ]}>
      <View
        style={{ flex: 1, flexDirection: 'row', height: d.size.segmentHeight }}
        onLayout={(event) => {
          width.value = event.nativeEvent.layout.width;
        }}>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              borderRadius: d.shape.chip,
              backgroundColor: d.color.surface,
            },
            indicatorStyle,
          ]}
        />
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active }}
              style={[
                { flex: 1, height: d.size.segmentHeight, alignItems: 'center', justifyContent: 'center' },
                Platform.OS === 'web' ? ({ outlineWidth: 0, outlineColor: 'transparent' } as ViewStyle) : null,
              ]}>
              <AppText variant="action" style={{ color: active ? d.color.ink : d.color.mutedInk }}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/* ------------------------------- Progress bar ------------------------------ */

export function ProgressBar({
  progress,
  color,
  height,
  trackColor,
  style,
}: {
  /** 0–100+ (values above 100 clamp visually). */
  progress: number;
  color?: string;
  height?: number;
  trackColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const d = theme.design;
  const barHeight = height ?? d.size.progressTrack;
  const target = Math.min(100, Math.max(0, progress));
  const value = useSharedValue(0);
  const duration = theme.motion.reduceMotion ? d.motion.reduced : d.motion.disclosure;

  React.useEffect(() => {
    value.value = withTiming(target, { duration, easing: Easing.out(Easing.cubic) });
  }, [target, duration, value]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${value.value}%` }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(target) }}
      style={[
        {
          height: barHeight,
          borderRadius: Math.min(d.shape.track, barHeight / 2),
          backgroundColor: trackColor ?? d.color.mutedSurface,
          overflow: 'hidden',
        },
        style,
      ]}>
      <Animated.View
        style={[
          {
            height: '100%',
            borderRadius: Math.min(d.shape.track, barHeight / 2),
            backgroundColor: color ?? d.color.primary,
          },
          fillStyle,
        ]}
      />
    </View>
  );
}

/* --------------------------------- Switch ---------------------------------- */

/**
 * Switch visual + 48 dp touch target. `SettingSwitch` owns the row press; this
 * standalone form is for isolated toggles (still toggles exactly once).
 */
export function M3Switch({
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={() => {
        if (!disabled) onValueChange(!value);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? (value ? 'On' : 'Off')}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      style={{
        width: 56,
        height: d.size.touchTarget,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.38 : 1,
      }}>
      <View pointerEvents="none">
        <PaperSwitch value={value} onValueChange={() => undefined} disabled={disabled} color={d.color.primary} />
      </View>
    </Pressable>
  );
}

/**
 * Immediate independent setting (§07): the whole row is one switch target and
 * toggles exactly once on row press; no chevron.
 */
export function SettingSwitch({
  title,
  subtitle,
  value,
  onValueChange,
  icon,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  icon?: IconName;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityState={{ checked: value }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        minHeight: 56,
        paddingVertical: d.space.item,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
        opacity: 1,
      })}>
      {icon ? (
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            backgroundColor: d.color.focal,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={d.color.onFocal} accessible={false} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" style={{ color: d.color.ink }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <M3Switch value={value} onValueChange={onValueChange} />
      </View>
    </Pressable>
  );
}

/* --------------------------------- Link row -------------------------------- */

/** Navigation/preference row with 48 dp target, trailing value and chevron. */
export function LinkRow({
  title,
  subtitle,
  value,
  icon,
  onPress,
  tone = 'primary',
  chevron = true,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  icon?: IconName;
  onPress?: () => void;
  tone?: 'primary' | 'negative' | 'accent';
  chevron?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const titleColor = tone === 'negative' ? d.color.expense : tone === 'accent' ? d.color.primary : d.color.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        paddingVertical: d.space.item,
        minHeight: 56,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      {icon ? (
        <Ionicons
          name={icon}
          size={d.size.iconRow}
          color={tone === 'negative' ? d.color.expense : d.color.mutedInk}
          accessible={false}
        />
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" style={{ color: titleColor }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {value}
        </AppText>
      ) : null}
      {chevron ? <Ionicons name="chevron-forward" size={20} color={d.color.mutedInk} accessible={false} /> : null}
    </Pressable>
  );
}
