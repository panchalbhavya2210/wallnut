import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet';
import { ReduceMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettingsStore } from '@/stores/settings.store';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { AppText } from './text';
import { Button, Chip } from './controls';
import { Divider } from './layout';
import { EmptyState } from './feedback';
import { AppCalendar, PickerDayCell } from './calendar';
import { addDays, fromISODate, toISODate } from '@/utils/date';
import type { IconName } from './layout';

/* ------------------------------- Bottom sheet ------------------------------ */

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Fraction of window height the sheet may occupy. */
  maxHeightRatio?: number;
  footer?: React.ReactNode;
  /** Removes inner padding for full-bleed content. */
  bare?: boolean;
}

/**
 * App-wide bottom sheet.
 *
 * Backed by `@gorhom/bottom-sheet` — a portal rendered once at the app root —
 * instead of React Native's native `Modal`. This is deliberate: on Android the
 * new architecture corrupts `Modal` windows that contain Reanimated styles
 * (sheets open squashed, invisible, or not at all), and two `Modal`s cannot be
 * reliably shown at the same time (filter → picker → date). The portal engine
 * has no native window, stacks sheets correctly, handles the Android back
 * button and the keyboard, and keeps the same API for every caller.
 */
export function BottomSheet({ visible, onClose, title, children, maxHeightRatio = 0.85, footer, bare }: BottomSheetProps) {
  const theme = useTheme();
  const d = theme.design;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sheetRef = useRef<BottomSheetModal>(null);
  const visibleRef = useRef(visible);
  const firstRender = useRef(true);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    visibleRef.current = visible;
    onCloseRef.current = onClose;
  });

  // §07: cap at 85% of usable height, then scroll the body with fixed actions.
  const maxHeight = Math.max(280, Math.min(height * maxHeightRatio, height - insets.top - d.space.section));

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      // Some callers mount the sheet already open (e.g. the filter sheet).
      // Give the portal one frame to attach before presenting.
      if (visible) {
        const frame = requestAnimationFrame(() => sheetRef.current?.present());
        return () => cancelAnimationFrame(frame);
      }
      return;
    }
    if (visible) sheetRef.current?.present();
    else sheetRef.current?.dismiss();
  }, [visible]);

  // The portal-based sheet is not a native window, so it does not get Android's
  // back button for free (React Native's Modal did). Register while open; the
  // most recently opened sheet runs first, which matches the visual stack.
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  // Closing from the backdrop/swipe is completed by the sheet itself; mirror it
  // back into the caller's state. A caller-driven close never loops because
  // `visible` is already false by the time this runs.
  const handleDismiss = useCallback(() => {
    if (visibleRef.current) onCloseRef.current();
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
      />
    ),
    [],
  );

  const renderHandle = useCallback(
    () => (
      <View
        style={{
          paddingTop: d.size.sheetHandleTopGap,
          paddingBottom: d.size.sheetHandleBottomGap,
          paddingHorizontal: d.size.sheetContentPadding,
        }}>
        <View
          style={{
            width: d.size.sheetHandleWidth,
            height: d.size.sheetHandleHeight,
            borderRadius: d.size.sheetHandleHeight / 2,
            backgroundColor: d.color.outline,
            alignSelf: 'center',
          }}
        />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: d.size.touchTarget,
            gap: d.space.related,
          }}>
          {title ? (
            <AppText variant="title" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
              {title}
            </AppText>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <Pressable
            onPress={() => onCloseRef.current()}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => ({
              width: d.size.touchTarget,
              height: d.size.touchTarget,
              borderRadius: d.shape.dialog,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? d.color.pressed : 'transparent',
            })}>
            <Ionicons name="close" size={d.size.iconToolbar} color={d.color.ink} />
          </Pressable>
        </View>
      </View>
    ),
    // `onClose` is read through a ref so typing in a field never remounts the
    // handle (which would interrupt an in-flight drag).
    [d, title],
  );

  const renderFooter = useCallback(
    ({ animatedFooterPosition }: BottomSheetFooterProps) => (
      <BottomSheetFooter animatedFooterPosition={animatedFooterPosition} bottomInset={0}>
        <View
          style={{
            paddingHorizontal: d.size.sheetContentPadding,
            paddingTop: d.space.item,
            paddingBottom: d.space.item + insets.bottom,
            backgroundColor: d.color.surface,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: d.color.divider,
          }}>
          {footer}
        </View>
      </BottomSheetFooter>
    ),
    [footer, insets.bottom, d],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      // Keep the parent sheet open underneath instead of minimizing/restoring
      // it. The filter → picker → date stack is then a pure render-order stack
      // with no restore animation to race against (Android was flaky there).
      stackBehavior="push"
      enableDynamicSizing
      maxDynamicContentSize={maxHeight}
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      footerComponent={footer ? renderFooter : undefined}
      handleComponent={renderHandle}
      onDismiss={handleDismiss}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      overrideReduceMotion={theme.motion.reduceMotion ? ReduceMotion.Always : ReduceMotion.System}
      accessible
      accessibilityLabel={title}
      backgroundStyle={{
        backgroundColor: d.color.surface,
        borderTopLeftRadius: d.shape.sheetTop,
        borderTopRightRadius: d.shape.sheetTop,
      }}>
      <BottomSheetScrollView
        contentContainerStyle={{
          paddingHorizontal: bare ? 0 : d.size.sheetContentPadding,
          paddingBottom: footer ? 0 : Math.max(insets.bottom, d.space.block),
        }}
        enableFooterMarginAdjustment={Boolean(footer)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
        showsVerticalScrollIndicator={false}>
        {children}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

/** Contract role alias for the single bottom-sheet engine. */
export const Sheet = BottomSheet;

/* -------------------------------- Picker sheet ------------------------------ */

export interface PickerItem {
  id: string;
  label: string;
  subtitle?: string | null;
  icon?: IconName;
  color?: string;
  /** Optional grouping label. */
  section?: string;
  keywords?: string;
}

export function PickerSheet({
  visible,
  onClose,
  title,
  items,
  selectedId,
  selectedIds,
  onSelect,
  searchPlaceholder = 'Search…',
  emptyTitle = 'Nothing here yet',
  emptyMessage,
  createLabel,
  onCreate,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  items: PickerItem[];
  selectedId?: string | null;
  /** Multi-select mode: every id in this list renders as selected. */
  selectedIds?: string[];
  onSelect: (item: PickerItem) => void;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyMessage?: string;
  createLabel?: string;
  onCreate?: () => void;
  footer?: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!visible) setSearch('');
  }, [visible]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(query) ||
        (item.subtitle ?? '').toLowerCase().includes(query) ||
        (item.keywords ?? '').toLowerCase().includes(query),
    );
  }, [items, search]);

  const sections = useMemo(() => {
    const map = new Map<string, PickerItem[]>();
    for (const item of filtered) {
      const key = item.section ?? '';
      const bucket = map.get(key) ?? [];
      bucket.push(item);
      map.set(key, bucket);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} footer={footer}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          backgroundColor: d.color.mutedSurface,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
          paddingHorizontal: d.size.fieldHorizontalInset,
          minHeight: d.size.field,
          marginBottom: d.space.item,
        }}>
        <Ionicons name="search-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={searchPlaceholder}
          placeholderTextColor={d.color.mutedInk}
          accessibilityLabel="Search options"
          style={{ flex: 1, color: d.color.ink, ...d.type.body, paddingVertical: 0 }}
          autoCorrect={false}
        />
        {search ? (
          <Pressable
            onPress={() => setSearch('')}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} />
          </Pressable>
        ) : null}
      </View>

      {createLabel && onCreate ? (
        <Pressable
          onPress={onCreate}
          accessibilityRole="button"
          accessibilityLabel={createLabel}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.item,
            minHeight: 56,
            paddingVertical: d.space.item,
            backgroundColor: pressed ? d.color.pressed : 'transparent',
          })}>
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              backgroundColor: d.color.focal,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name="add" size={d.size.iconRow} color={d.color.onFocal} />
          </View>
          <AppText variant="row" style={{ color: d.color.primary, flex: 1 }}>
            {createLabel}
          </AppText>
        </Pressable>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState title={emptyTitle} message={emptyMessage} compact />
      ) : (
        sections.map(([section, sectionItems]) => (
          <View key={section || 'all'} style={{ marginTop: section ? d.space.item : 0 }}>
            {section ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk, marginBottom: d.space.tight }}>
                {section}
              </AppText>
            ) : null}
            {sectionItems.map((item, index) => {
              const selected = selectedIds ? selectedIds.includes(item.id) : item.id === selectedId;
              const tint = item.color ?? d.color.primary;
              return (
                <React.Fragment key={item.id}>
                  {index > 0 ? <Divider /> : null}
                  <Pressable
                    onPress={() => onSelect(item)}
                    accessibilityRole="button"
                    accessibilityLabel={[item.label, item.subtitle].filter(Boolean).join(', ')}
                    accessibilityState={{ selected }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: d.size.ledgerRowGap,
                      minHeight: d.size.ledgerRowTwoLine,
                      paddingVertical: d.space.item,
                      paddingHorizontal: d.space.related,
                      marginHorizontal: -d.space.related,
                      borderRadius: d.shape.input,
                      backgroundColor: pressed ? d.color.pressed : 'transparent',
                    })}>
                    {item.icon ? (
                      <View
                        style={{
                          width: d.size.ledgerIcon,
                          height: d.size.ledgerIcon,
                          borderRadius: d.shape.categoryTile,
                          backgroundColor: hexToRgba(tint, theme.mode === 'dark' ? 0.22 : 0.12),
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Ionicons name={item.icon} size={d.size.iconRow} color={tint} />
                      </View>
                    ) : (
                      <View style={{ width: d.size.ledgerIcon, height: d.size.ledgerIcon }} />
                    )}
                    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                        {item.label}
                      </AppText>
                      {item.subtitle ? (
                        <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
                          {item.subtitle}
                        </AppText>
                      ) : null}
                    </View>
                    {selected ? (
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: d.color.focal,
                        }}>
                        <Ionicons name="checkmark" size={d.size.iconInline} color={d.color.onFocal} />
                      </View>
                    ) : null}
                  </Pressable>
                </React.Fragment>
              );
            })}
          </View>
        ))
      )}
    </BottomSheet>
  );
}

/* ------------------------------ Date picker sheet --------------------------- */

/**
 * Every date picker in the app opens this sheet — now backed by the maintained
 * `react-native-calendars` grid (month navigation, swipe, accessibility) with
 * Wallnut's theming instead of a hand-rolled month view.
 */
export function DatePickerSheet({
  visible,
  onClose,
  value,
  onSelect,
  title = 'Choose date',
  minDate,
  maxDate,
}: {
  visible: boolean;
  onClose: () => void;
  value: Date;
  onSelect: (date: Date) => void;
  title?: string;
  /** YYYY-MM-DD bounds (greyed out and not selectable). */
  minDate?: string;
  maxDate?: string;
}) {
  const theme = useTheme();
  const d = theme.design;

  const today = new Date();
  const quick = [
    { label: 'Today', date: today },
    { label: 'Yesterday', date: addDays(today, -1) },
    { label: 'Tomorrow', date: addDays(today, 1) },
  ].filter((entry) => {
    const iso = toISODate(entry.date);
    if (minDate && iso < minDate) return false;
    if (maxDate && iso > maxDate) return false;
    return true;
  });

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} maxHeightRatio={0.86}>
      <View style={{ flexDirection: 'row', gap: d.space.related, marginBottom: d.space.item }}>
        {quick.map((entry) => (
          <Chip
            key={entry.label}
            size="sm"
            label={entry.label}
            selected={toISODate(entry.date) === toISODate(value)}
            onPress={() => {
              onSelect(entry.date);
              onClose();
            }}
          />
        ))}
      </View>

      <AppCalendar
        initialDate={toISODate(value)}
        minDate={minDate}
        maxDate={maxDate}
        dayComponent={PickerDayCell}
        onDayPress={(day) => {
          const parsed = fromISODate(day.dateString);
          if (!parsed) return;
          onSelect(parsed);
          onClose();
        }}
      />
    </BottomSheet>
  );
}

/* -------------------------------- Form sheet -------------------------------- */

/** Reusable sheet for small forms (budget, goal, debt) with a submit button. */
export function FormSheet({
  visible,
  onClose,
  title,
  children,
  submitLabel = 'Save',
  onSubmit,
  submitDisabled,
  destructive,
  onDelete,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  submitLabel?: string;
  onSubmit: () => void;
  submitDisabled?: boolean;
  destructive?: boolean;
  onDelete?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <View style={{ flexDirection: 'row', gap: d.space.related }}>
          {destructive && onDelete ? (
            <Button label="Delete" variant="danger" onPress={onDelete} style={{ flex: 1 }} />
          ) : null}
          <Button
            label={submitLabel}
            onPress={onSubmit}
            disabled={submitDisabled}
            style={{ flex: 1 }}
          />
        </View>
      }>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>{children}</View>
    </BottomSheet>
  );
}

/* ------------------------------ Text field ---------------------------------- */

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline,
  autoFocus,
  prefix,
  suffix,
  style,
  money,
  error,
}: {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'email-address';
  multiline?: boolean;
  autoFocus?: boolean;
  prefix?: string;
  suffix?: string;
  style?: StyleProp<ViewStyle>;
  /** Formats digits as they are typed (1,23,456.78) and returns the raw string. */
  money?: boolean;
  /** Inline validation message (§07: 4 dp below the control). */
  error?: string | null;
}) {
  const theme = useTheme();
  const d = theme.design;
  const grouping = useSettingsStore((state) => state.general.numberGrouping);
  const displayValue = money ? formatAmountInput(value, grouping) : value;
  const [focused, setFocused] = React.useState(false);
  const invalid = Boolean(error);
  return (
    <View style={[{ gap: d.space.tight }, style]}>
      {label ? (
        <AppText variant="action" style={{ color: d.color.ink }}>
          {label}
        </AppText>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          gap: d.space.related,
          backgroundColor: d.color.mutedSurface,
          borderRadius: d.shape.input,
          borderWidth: focused ? 2 : 1,
          borderColor: invalid ? d.color.expense : focused ? d.color.primary : d.color.outline,
          paddingHorizontal: focused ? d.size.fieldHorizontalInset - 1 : d.size.fieldHorizontalInset,
          paddingVertical: multiline ? d.space.item : 0,
          minHeight: multiline ? 96 : d.size.field,
        }}>
        {prefix ? (
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          value={displayValue}
          onChangeText={(next) => onChangeText(money ? normalizeAmountInput(next) : next)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={d.color.mutedInk}
          keyboardType={keyboardType}
          multiline={multiline}
          autoFocus={autoFocus}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          style={{
            flex: 1,
            minWidth: 0,
            color: d.color.ink,
            ...d.type.body,
            paddingVertical: 0,
            textAlignVertical: multiline ? 'top' : 'center',
            ...(Platform.OS === 'web' ? { outlineStyle: 'none' as unknown as TextStyle['outlineStyle'] } : null),
          }}
        />
        {suffix ? (
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            {suffix}
          </AppText>
        ) : null}
      </View>
      {error ? (
        <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

/** Strips grouping and non-numeric characters, caps at two decimals, and returns a parseable string. */
export function normalizeAmountInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const [whole = '', ...rest] = cleaned.split('.');
  const decimals = rest.join('').slice(0, 2);
  const trimmedWhole = whole.replace(/^0+(?=\d)/, '');
  return rest.length > 0 ? `${trimmedWhole || '0'}.${decimals}` : trimmedWhole;
}

/** Groups the integer part for display without touching the stored value. */
export function formatAmountInput(raw: string, grouping: 'indian' | 'western'): string {
  if (!/^[0-9]*(\.[0-9]*)?$/.test(raw)) return raw;
  const [whole = '', decimals] = raw.split('.');
  const grouped = whole ? Number(whole).toLocaleString(grouping === 'indian' ? 'en-IN' : 'en-US', { maximumFractionDigits: 0 }) : whole;
  return raw.includes('.') ? `${grouped}.${decimals ?? ''}` : grouped;
}

/* ------------------------------ Amount field -------------------------------- */

/**
 * Text-based amount input that keeps money in integer minor units via the
 * money parser. Used inside forms; the quick-add flow uses the keypad instead.
 */
export function AmountField({
  label,
  valueMinor,
  onChangeMinor,
  currencySymbol,
  autoFocus,
}: {
  label?: string;
  valueMinor: number;
  onChangeMinor: (minor: number) => void;
  currencySymbol: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(() => (valueMinor ? (valueMinor / 100).toFixed(2).replace(/\.00$/, '') : ''));

  useEffect(() => {
    const next = valueMinor ? (valueMinor / 100).toFixed(2).replace(/\.00$/, '') : '';
    setText((current) => {
      const parsed = Number(current.replace(/,/g, ''));
      return Number.isFinite(parsed) && Math.round(parsed * 100) === valueMinor ? current : next;
    });
  }, [valueMinor]);

  return (
    <Field
      label={label}
      value={text}
      onChangeText={(next) => {
        setText(next);
        const cleaned = Number(next.replace(/,/g, ''));
        onChangeMinor(Number.isFinite(cleaned) ? Math.round(cleaned * 100) : 0);
      }}
      placeholder="0"
      keyboardType="decimal-pad"
      prefix={currencySymbol}
      money
      autoFocus={autoFocus}
    />
  );
}
