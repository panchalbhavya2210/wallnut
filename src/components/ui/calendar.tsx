import React from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Calendar, type CalendarProps, type DateData } from 'react-native-calendars';

import { useTheme, type Theme } from '@/theme/theme';
import { AppText } from './text';

/**
 * One calendar everywhere: the maintained `react-native-calendars` month grid,
 * skinned with Wallnut's tokens. Date pickers, the cash-flow calendar and any
 * future date control all render through these components so the app never
 * grows a second hand-rolled calendar.
 */

export type CalendarDayState = 'inactive' | 'today' | 'selected' | 'disabled' | '';

/**
 * Props the library hands to a custom `dayComponent`. `date` is the DateData
 * object at runtime; the library's own type intersects it with `string`, so it
 * stays optional here and the cells guard against it.
 */
export interface CalendarDayComponentProps {
  date?: DateData;
  state?: CalendarDayState;
  marking?: { selected?: boolean; marked?: boolean; dotColor?: string };
  onPress?: (date?: DateData) => void;
  onLongPress?: (date?: DateData) => void;
  children?: React.ReactNode;
}

export function calendarTheme(theme: Theme): NonNullable<CalendarProps['theme']> {
  const { design } = theme;
  const c = design.color;
  return {
    backgroundColor: c.surface,
    calendarBackground: c.surface,
    textSectionTitleColor: c.mutedInk,
    textSectionTitleDisabledColor: c.outline,
    selectedDayBackgroundColor: c.primary,
    selectedDayTextColor: c.onPrimary,
    todayTextColor: c.primary,
    todayBackgroundColor: 'transparent',
    dayTextColor: c.ink,
    textDisabledColor: c.outline,
    textInactiveColor: c.outline,
    monthTextColor: c.ink,
    textMonthFontFamily: design.type.title.fontFamily,
    textMonthFontSize: design.type.title.fontSize,
    textMonthFontWeight: '700',
    textDayFontFamily: design.type.body.fontFamily,
    textDayHeaderFontFamily: design.type.caption.fontFamily,
    textDayFontSize: design.type.body.fontSize,
    textDayHeaderFontSize: design.type.caption.fontSize,
    arrowColor: c.primary,
    disabledArrowColor: c.outline,
    dotColor: c.primary,
    selectedDotColor: c.onPrimary,
  };
}

/** Themed month grid. Swipe between months and tap a day — nothing else. */
export function AppCalendar({ style, firstDay = 1, theme: overrides, ...props }: CalendarProps) {
  const theme = useTheme();
  return (
    <Calendar
      firstDay={firstDay}
      enableSwipeMonths
      hideExtraDays
      theme={{ ...calendarTheme(theme), ...overrides }}
      style={[
        { borderRadius: theme.design.shape.panel, overflow: 'hidden' },
        style,
      ] as StyleProp<ViewStyle>}
      {...props}
    />
  );
}

/**
 * Circular day cell used by every date picker sheet: accent-filled selection,
 * hairline ring for today, muted out-of-month days.
 */
export function PickerDayCell({ date, state, marking, onPress, onLongPress }: CalendarDayComponentProps) {
  const theme = useTheme();
  if (!date) return <View style={{ flex: 1 }} />;
  const d = theme.design;
  const c = d.color;
  const selected = Boolean(marking?.selected) || state === 'selected';
  const today = state === 'today';
  const disabled = state === 'disabled';
  const inactive = state === 'inactive';
  const textColor = selected
    ? c.onPrimary
    : disabled || inactive
      ? c.outline
      : today
        ? c.primary
        : c.ink;

  return (
    <Pressable
      onPress={() => onPress?.(date)}
      onLongPress={() => onLongPress?.(date)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={date.dateString}
      accessibilityState={{ selected, disabled }}
      style={[
        { flex: 1, minHeight: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' },
        Platform.OS === 'web' ? ({ outlineWidth: 0, outlineColor: 'transparent' } as ViewStyle) : null,
      ]}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: d.shape.chip,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? c.primary : 'transparent',
          borderWidth: today && !selected ? 1 : 0,
          borderColor: c.primary,
        }}>
        <AppText variant="body" style={{ color: textColor }}>
          {date.day}
        </AppText>
      </View>
    </Pressable>
  );
}

export interface LedgerDayCellProps extends CalendarDayComponentProps {
  /**
   * Up to three activity dots, one per activity type (income, spending,
   * scheduled). Amounts are never squeezed into date cells (§08).
   */
  dots?: { color: string; label?: string }[];
}

/** Day cell for the cash-flow calendar: selected/today ring plus up to 3 dots. */
export function LedgerDayCell({
  date,
  state,
  marking,
  onPress,
  onLongPress,
  dots = [],
}: LedgerDayCellProps) {
  const theme = useTheme();
  if (!date) return <View style={{ flex: 1 }} />;
  const d = theme.design;
  const c = d.color;
  const selected = Boolean(marking?.selected) || state === 'selected';
  const today = state === 'today';
  const inactive = state === 'inactive' || state === 'disabled';
  const visibleDots = dots.slice(0, 3);

  return (
    <Pressable
      onPress={() => onPress?.(date)}
      onLongPress={() => onLongPress?.(date)}
      accessibilityRole="button"
      accessibilityLabel={
        visibleDots.length > 0
          ? `${date.dateString}, ${visibleDots.map((dot) => dot.label).filter(Boolean).join(', ')}`
          : date.dateString
      }
      accessibilityState={{ selected }}
      style={[
        { flex: 1, minHeight: d.size.touchTarget, alignItems: 'center', justifyContent: 'center', paddingVertical: d.space.tight },
        Platform.OS === 'web' ? ({ outlineWidth: 0, outlineColor: 'transparent' } as ViewStyle) : null,
      ]}>
      <View
        style={{
          minWidth: 34,
          minHeight: 34,
          paddingHorizontal: 4,
          paddingVertical: 2,
          borderRadius: d.shape.chip,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? c.primary : 'transparent',
          borderWidth: today && !selected ? 1 : 0,
          borderColor: c.primary,
          opacity: inactive ? 0.38 : 1,
        }}>
        <AppText
          variant="action"
          style={{ color: selected ? c.onPrimary : today ? c.primary : c.ink }}>
          {date.day}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 6, marginTop: d.space.micro }}>
        {visibleDots.map((dot, index) => (
          <View
            key={index}
            style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: dot.color }}
          />
        ))}
      </View>
    </Pressable>
  );
}

/** Month chevron button with a 48 dp touch target. */
export function CalendarArrow({ direction, onPress, color }: { direction: 'left' | 'right'; onPress?: () => void; color?: string }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={direction === 'left' ? 'Previous month' : 'Next month'}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name={direction === 'left' ? 'chevron-back' : 'chevron-forward'} size={d.size.iconToolbar} color={color ?? d.color.ink} />
    </Pressable>
  );
}

export type { DateData };
