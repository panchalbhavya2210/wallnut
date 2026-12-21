import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText } from './ui/text';
import { BottomSheet, DatePickerSheet } from './ui/sheets';
import { Button, Chip } from './ui/controls';
import { Row } from './ui/layout';
import {
  PERIOD_LABELS,
  eachDayInRange,
  formatDayMonth,
  formatMonthYear,
  getPeriodRange,
  subDays,
  toISODate,
  type DateRange,
  type PeriodPreset,
} from '@/utils/date';
import {
  RECORDS_GROUPING_LABELS,
  resolveRecordsGrouping,
  type RecordsGrouping,
} from '@/utils/records';

/** Period presets offered across the app (widgets, analytics, reports). */
export const PERIOD_OPTIONS: PeriodPreset[] = ['7d', '30d', '3m', '6m', '1y', 'thisMonth', 'lastMonth', 'thisYear', 'all'];

export function usePeriodRange(preset: PeriodPreset, monthStartDay: number): DateRange {
  return useMemo(() => getPeriodRange(preset, { monthStartDay }), [preset, monthStartDay]);
}

/** Compact segmented period selector: scrollable chips. */
export function PeriodChips({
  value,
  onChange,
  options = ['7d', '30d', '3m', '6m', '1y'],
  compact,
  style,
}: {
  value: PeriodPreset;
  onChange: (preset: PeriodPreset) => void;
  options?: PeriodPreset[];
  compact?: boolean;
  style?: object;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={{ gap: d.size.chipGap }}>
      {options.map((option) => (
        <Chip
          key={option}
          size={compact ? 'sm' : 'md'}
          label={shortPeriodLabel(option)}
          selected={option === value}
          onPress={() => onChange(option)}
        />
      ))}
    </ScrollView>
  );
}

export function shortPeriodLabel(preset: PeriodPreset): string {
  switch (preset) {
    case '7d':
      return '7D';
    case '30d':
      return '30D';
    case '12w':
      return '12W';
    case '3m':
      return '3M';
    case '6m':
      return '6M';
    case '1y':
      return '1Y';
    case 'thisMonth':
      return 'This month';
    case 'lastMonth':
      return 'Last month';
    case 'thisWeek':
      return 'This week';
    case 'thisYear':
      return 'This year';
    case 'all':
      return 'All time';
    case 'custom':
      return 'Custom';
    default:
      return preset;
  }
}

/** Full period picker sheet with a range summary. */
export function PeriodSheet({
  visible,
  onClose,
  value,
  onChange,
  monthStartDay,
  allowCustom,
}: {
  visible: boolean;
  onClose: () => void;
  value: PeriodPreset;
  onChange: (preset: PeriodPreset) => void;
  monthStartDay: number;
  allowCustom?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [customFrom, setCustomFrom] = useState(() => new Date());
  const [customTo, setCustomTo] = useState(() => new Date());
  const options = allowCustom ? [...PERIOD_OPTIONS, 'custom' as PeriodPreset] : PERIOD_OPTIONS;

  const preview = useMemo(() => {
    if (value === 'custom') {
      return { start: customFrom, end: customTo, label: 'Custom' };
    }
    return getPeriodRange(value, { monthStartDay });
  }, [value, monthStartDay, customFrom, customTo]);

  const dayCount = useMemo(() => eachDayInRange(preview).length, [preview]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Period">
      <View style={{ gap: d.space.section }}>
        {options.map((option) => {
          const range = option === 'custom' ? null : getPeriodRange(option, { monthStartDay });
          const selected = option === value;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={PERIOD_LABELS[option]}
              accessibilityState={{ selected }}
              onPress={() => {
                onChange(option);
                if (option !== 'custom') onClose();
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                minHeight: d.size.touchTarget,
                paddingVertical: d.space.item,
                paddingHorizontal: d.space.related,
                borderRadius: d.shape.input,
                backgroundColor: selected ? d.color.focal : pressed ? d.color.pressed : 'transparent',
              })}>
              <View style={{ gap: d.space.micro }}>
                <AppText variant="row" style={selected ? { color: d.color.onFocal } : { color: d.color.ink }}>
                  {PERIOD_LABELS[option]}
                </AppText>
                {range ? (
                  <AppText variant="meta" style={{ color: selected ? d.color.onFocal : d.color.mutedInk }}>
                    {formatMonthYear(range.start)} – {formatMonthYear(range.end)}
                  </AppText>
                ) : null}
              </View>
              {selected ? <Ionicons name="checkmark" size={d.size.iconRow} color={d.color.onFocal} /> : null}
            </Pressable>
          );
        })}
        {value === 'custom' ? (
          <View style={{ gap: d.space.related }}>
            <AppText variant="meta" tone="muted">
              Custom ranges use the filters in Transactions for precision. Showing the last {dayCount} days for now.
            </AppText>
            <AppText variant="meta" tone="secondary">
              {toISODate(preview.start)} → {toISODate(preview.end)}
            </AppText>
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}

/** The five thumb-sized presets the Records screen shows first. */
export const RECORDS_PERIOD_OPTIONS: PeriodPreset[] = ['7d', '30d', '12w', '6m', '1y'];
/** Everything else the statement view can be asked for. */
export const RECORDS_EXTRA_PERIODS: PeriodPreset[] = ['3m', 'thisMonth', 'lastMonth', 'thisYear', 'all'];

/**
 * Statement-style period sheet: a segmented control for the common windows plus
 * chips for the rest, a live range preview, and the grouping switch. Used by the
 * Records (transactions) screen.
 */
export function CompactPeriodSheet({
  visible,
  onClose,
  value,
  onChange,
  monthStartDay,
  grouping,
  onGroupingChange,
}: {
  visible: boolean;
  onClose: () => void;
  value: PeriodPreset;
  onChange: (preset: PeriodPreset) => void;
  monthStartDay: number;
  grouping: RecordsGrouping;
  onGroupingChange: (grouping: RecordsGrouping) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const range = useMemo(() => getPeriodRange(value, { monthStartDay }), [value, monthStartDay]);
  const days = useMemo(() => eachDayInRange(range).length, [range]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Records">
      <View style={{ gap: d.space.section }}>
        <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
          {RECORDS_PERIOD_OPTIONS.map((preset) => (
            <Chip
              key={preset}
              label={shortPeriodLabel(preset)}
              selected={value === preset}
              onPress={() => {
                onChange(preset);
                onClose();
              }}
            />
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
          {RECORDS_EXTRA_PERIODS.map((preset) => (
            <Chip
              key={preset}
              label={shortPeriodLabel(preset)}
              selected={value === preset}
              onPress={() => {
                onChange(preset);
                onClose();
              }}
            />
          ))}
        </View>

        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingVertical: d.space.item,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: d.color.divider,
          }}>
          <View style={{ gap: d.space.micro, flex: 1 }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              {PERIOD_LABELS[value]}
            </AppText>
            <AppText variant="meta" tone="muted">
              {formatDayMonth(range.start)} – {formatDayMonth(range.end)} · {days} day{days === 1 ? '' : 's'}
            </AppText>
          </View>
          <AppText variant="meta" tone="muted">
            {groupingLabel(resolveRecordsGrouping(value, grouping))}
          </AppText>
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Group by
          </AppText>
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            {(['auto', 'day', 'week', 'month'] as RecordsGrouping[]).map((option) => (
              <Chip
                key={option}
                label={RECORDS_GROUPING_LABELS[option]}
                selected={grouping === option}
                onPress={() => onGroupingChange(option)}
              />
            ))}
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

function groupingLabel(grouping: 'day' | 'week' | 'month'): string {
  return grouping === 'day' ? 'Grouped by day' : grouping === 'week' ? 'Grouped by week' : 'Grouped by month';
}

/**
 * From/To range picker. Analytics and reports treat the result as the active
 * period until another preset is chosen, so every chart follows one range.
 */export function CustomRangeSheet({
  visible,
  onClose,
  value,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  value: DateRange | null;
  onApply: (range: DateRange) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [from, setFrom] = useState<Date>(() => value?.start ?? subDays(new Date(), 29));
  const [to, setTo] = useState<Date>(() => value?.end ?? new Date());
  const [picker, setPicker] = useState<'none' | 'from' | 'to'>('none');

  useEffect(() => {
    if (!visible) return;
    setFrom(value?.start ?? subDays(new Date(), 29));
    setTo(value?.end ?? new Date());
    setPicker('none');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const invalid = from.getTime() > to.getTime();
  const days = invalid ? 0 : eachDayInRange({ start: from, end: to, label: 'Custom' }).length;

  const quick = [
    { label: 'Last 7 days', days: 7 },
    { label: 'Last 30 days', days: 30 },
    { label: 'Last 90 days', days: 90 },
    { label: 'This year', days: 0 },
  ];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Custom range"
      footer={
        <Button
          label={invalid ? 'Pick a valid range' : `Apply · ${days} days`}
          fullWidth
          disabled={invalid}
          onPress={() => {
            if (invalid) return;
            onApply({ start: from, end: to, label: 'Custom' });
            onClose();
          }}
        />
      }>
      <View style={{ gap: d.space.section }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: d.size.chipGap }}>
          {quick.map((entry) => (
            <Chip
              key={entry.label}
              label={entry.label}
              onPress={() => {
                const end = new Date();
                setTo(end);
                setFrom(entry.days > 0 ? subDays(end, entry.days - 1) : new Date(end.getFullYear(), 0, 1));
              }}
            />
          ))}
        </ScrollView>

        <Row gap="sm">
          {([
            { label: 'From', date: from, open: () => setPicker('from') },
            { label: 'To', date: to, open: () => setPicker('to') },
          ] as const).map((entry) => (
            <Pressable
              key={entry.label}
              onPress={entry.open}
              accessibilityRole="button"
              accessibilityLabel={`${entry.label}: ${toISODate(entry.date)}`}
              style={({ pressed }) => ({
                flex: 1,
                gap: d.space.micro,
                minHeight: d.size.field,
                justifyContent: 'center',
                paddingHorizontal: d.size.fieldHorizontalInset,
                paddingVertical: d.space.item,
                borderRadius: d.shape.input,
                borderWidth: 1,
                borderColor: d.color.outline,
                backgroundColor: d.color.mutedSurface,
                opacity: pressed ? 0.8 : 1,
              })}>
              <AppText variant="meta" tone="muted">
                {entry.label}
              </AppText>
              <AppText variant="row" style={{ color: d.color.ink }}>
                {toISODate(entry.date)}
              </AppText>
            </Pressable>
          ))}
        </Row>

        {invalid ? (
          <AppText variant="meta" tone="negative">
            The start date must be on or before the end date.
          </AppText>
        ) : null}

        <AppText variant="meta" tone="muted">
          Charts, categories and totals on this screen follow the range until you pick another period.
        </AppText>
      </View>

      <DatePickerSheet visible={picker === 'from'} onClose={() => setPicker('none')} value={from} onSelect={setFrom} title="From" />
      <DatePickerSheet visible={picker === 'to'} onClose={() => setPicker('none')} value={to} onSelect={setTo} title="To" />
    </BottomSheet>
  );
}

/**
 * The inline period control used on hero cards and screen toolbars: a pill that
 * names the active period and opens a sheet of presets. Mirrors the reference
 * apps' "This month ⌄" affordance.
 */
export function PeriodPill({
  value,
  onChange,
  onRequestOpen,
  options = ['7d', '30d', 'thisMonth', 'lastMonth', '3m', '1y'],
  monthStartDay = 1,
  appearance = 'surface',
}: {
  value: PeriodPreset;
  /** Called by the built-in preset sheet. Unused when `onRequestOpen` is set. */
  onChange?: (preset: PeriodPreset) => void;
  /**
   * Delegate opening to the parent (screens with a richer sheet, like the
   * statement view's preset + grouping control).
   */
  onRequestOpen?: () => void;
  options?: PeriodPreset[];
  monthStartDay?: number;
  /** `onDark` renders for a dark hero card. */
  appearance?: 'surface' | 'onDark';
}) {
  const theme = useTheme();
  const d = theme.design;
  const [open, setOpen] = useState(false);
  const onDark = appearance === 'onDark';
  return (
    <>
      <Pressable
        onPress={() => (onRequestOpen ? onRequestOpen() : setOpen(true))}
        accessibilityRole="button"
        accessibilityLabel={`Period: ${PERIOD_LABELS[value]}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.tight,
          paddingHorizontal: d.space.item,
          minHeight: d.size.touchTarget,
          borderRadius: d.shape.chip,
          borderWidth: 1,
          borderColor: onDark ? 'rgba(255, 255, 255, 0.35)' : d.color.outline,
          backgroundColor: onDark ? 'rgba(255, 255, 255, 0.14)' : d.color.surface,
          opacity: pressed ? 0.75 : 1,
        })}>
        <AppText variant="action" style={onDark ? { color: '#FFFFFF' } : { color: d.color.ink }}>
          {PERIOD_LABELS[value]}
        </AppText>
        <Ionicons name="chevron-down" size={d.size.iconInline} color={onDark ? 'rgba(255, 255, 255, 0.9)' : d.color.mutedInk} />
      </Pressable>

      <BottomSheet visible={open} onClose={() => setOpen(false)} title="Period">
        <View style={{ gap: d.space.tight }}>
          {options.map((option) => {
            const range = getPeriodRange(option, { monthStartDay });
            const selected = option === value;
            return (
              <Pressable
                key={option}
                onPress={() => {
                  onChange?.(option);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={PERIOD_LABELS[option]}
                accessibilityState={{ selected }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: d.size.touchTarget,
                  paddingVertical: d.space.item,
                  paddingHorizontal: d.space.related,
                  borderRadius: d.shape.input,
                  backgroundColor: selected ? d.color.focal : pressed ? d.color.pressed : 'transparent',
                })}>
                <View style={{ gap: d.space.micro }}>
                  <AppText
                    variant="row"
                    style={selected ? { color: d.color.onFocal } : { color: d.color.ink }}>
                    {PERIOD_LABELS[option]}
                  </AppText>
                  <AppText variant="meta" style={{ color: selected ? d.color.onFocal : d.color.mutedInk }}>
                    {formatDayMonth(range.start)} – {formatDayMonth(range.end)}
                  </AppText>
                </View>
                {selected ? <Ionicons name="checkmark" size={d.size.iconRow} color={d.color.onFocal} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </>
  );
}

/** Header used inside widget cards: title, optional subtitle, actions. */export function WidgetHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
  right,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        marginBottom: d.space.item,
        gap: d.space.item,
      }}>
      <View style={{ flex: 1, gap: d.space.micro }}>
        <AppText variant="action" style={{ color: d.color.mutedInk }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" tone="secondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} style={{ minHeight: 48, justifyContent: 'center' }}>
          <AppText variant="action" tone="accent">
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export const widgetCardStyle = StyleSheet.create({
  base: { borderRadius: 16 },
});
