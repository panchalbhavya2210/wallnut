import React, { useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney } from '@/hooks/useMoney';
import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { hexToRgba, type DesignSpaceToken } from '@/theme/design';
import { AppText, MoneyText } from './text';
import type { IconName } from './layout';

/* --------------------------------- App bar --------------------------------- */

export function AppBarAction({
  icon,
  onPress,
  accessibilityLabel,
  disabled,
  selected,
}: {
  icon: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  disabled?: boolean;
  selected?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(selected) }}
      hitSlop={0}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: d.shape.dialog,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
        opacity: disabled ? 0.38 : 1,
      })}>
      <Ionicons name={icon} size={d.size.iconToolbar} color={d.color.ink} />
    </Pressable>
  );
}

/**
 * Top app bar (§06): minimum 56 dp plus system inset, 48 dp leading action,
 * flexing title and at most two trailing actions of 48 dp.
 */
export function AppBar({
  title,
  subtitle,
  brand,
  leading,
  actions,
  style,
  testID,
  includeSystemInset = false,
}: {
  title?: string;
  subtitle?: string;
  /** Custom brand/title node (e.g. the Wallnut mark + wordmark). */
  brand?: React.ReactNode;
  leading?: React.ReactNode;
  /** Maximum two trailing action nodes (48 dp each). */
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Includes the status-bar inset locally; keep false when Screen owns it. */
  includeSystemInset?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const insets = useSafeAreaInsets();
  const trailing = React.Children.toArray(actions).filter(Boolean).slice(0, 2);

  return (
    <View testID={testID} style={[{ paddingTop: includeSystemInset ? insets.top : 0, backgroundColor: d.color.canvas }, style]}>
      <View
        style={{
          minHeight: d.size.appBar,
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
        }}>
        {leading ? (
          <View style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
            {leading}
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {brand ?? (
            <>
              <AppText variant="title" numberOfLines={1} style={{ color: d.color.ink }}>
                {title}
              </AppText>
              {subtitle ? (
                <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
                  {subtitle}
                </AppText>
              ) : null}
            </>
          )}
        </View>
        {trailing.map((action, index) => (
          <View key={index} style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
            {action}
          </View>
        ))}
      </View>
    </View>
  );
}

/* --------------------------------- Section --------------------------------- */

export function Section({
  title,
  actionLabel,
  onAction,
  children,
  style,
  gap = 'related',
}: {
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: DesignSpaceToken;
}) {
  const theme = useTheme();
  const d = theme.design;
  const space = d.space[gap];
  return (
    <View style={[{ gap: space }, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related, minHeight: actionLabel && onAction ? d.size.touchTarget : undefined }}>
          <AppText variant="section" style={{ color: d.color.ink, flex: 1 }}>
            {title}
          </AppText>
          {actionLabel && onAction ? (
            <Pressable
              onPress={onAction}
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              hitSlop={0}
              style={({ pressed }) => ({
                minHeight: d.size.touchTarget,
                minWidth: d.size.touchTarget,
                paddingLeft: d.space.item,
                alignItems: 'flex-end',
                justifyContent: 'center',
                opacity: pressed ? 0.7 : 1,
              })}>
              <AppText variant="action" style={{ color: d.color.primary }}>
                {actionLabel}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/* ------------------------------- Metric panel ------------------------------- */

export interface MetricPanelProps {
  variant?: 'focal' | 'panel' | 'bare';
  label?: string;
  /** Display value; strings/numbers render in the contract role. */
  value?: React.ReactNode;
  /** Time basis or qualifier directly below the amount. */
  qualifier?: string;
  /** Supporting details after the focal signature rule. */
  supporting?: React.ReactNode;
  linkLabel?: string;
  onLink?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One focal answer per page (§02, §08). Focal panels are a flat mint/deep
 * petrol tint with radius 24/12, no border, no shadow and no gradient; the
 * short horizontal rule above supporting details is the signature detail.
 */
export function MetricPanel({
  variant = 'focal',
  label,
  value,
  qualifier,
  supporting,
  linkLabel,
  onLink,
  children,
  style,
  accessibilityLabel,
  testID,
}: MetricPanelProps) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const focal = variant === 'focal';
  const foreground = focal ? d.color.onFocal : d.color.ink;
  const muted = focal ? d.color.onFocal : d.color.mutedInk;
  const padding = focal ? layout.focalPadding : variant === 'panel' ? d.space.block : 0;
  const padded = variant !== 'bare';

  return (
    <View
      testID={testID}
      accessible={accessibilityLabel ? true : undefined}
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          backgroundColor: focal ? d.color.focal : variant === 'panel' ? d.color.surface : 'transparent',
          borderRadius: focal ? d.shape.focalPanel : variant === 'panel' ? d.shape.panel : 0,
          padding: padded ? padding : 0,
          gap: d.space.tight,
        },
        style,
      ]}>
      {label ? (
        <AppText variant="action" style={{ color: muted }}>
          {label}
        </AppText>
      ) : null}
      {typeof value === 'string' || typeof value === 'number' ? (
        <AppText
          variant={focal ? 'display' : 'metric'}
          style={{ color: foreground }}
          accessibilityLabel={typeof value === 'number' ? String(value) : undefined}>
          {value}
        </AppText>
      ) : (
        value
      )}
      {qualifier ? (
        <AppText variant="meta" style={{ color: muted }}>
          {qualifier}
        </AppText>
      ) : null}
      {focal && supporting ? (
        <View style={{ width: 24, height: 1.5, backgroundColor: foreground, opacity: 0.4, marginVertical: d.space.tight }} />
      ) : null}
      {supporting ? (
        typeof supporting === 'string' ? (
          <AppText variant="body" style={{ color: foreground }}>
            {supporting}
          </AppText>
        ) : (
          supporting
        )
      ) : null}
      {children}
      {linkLabel && onLink ? (
        <Pressable
          onPress={onLink}
          accessibilityRole="button"
          accessibilityLabel={linkLabel}
          style={({ pressed }) => ({
            minHeight: d.size.touchTarget,
            alignSelf: 'flex-start',
            justifyContent: 'center',
            opacity: pressed ? 0.7 : 1,
          })}>
          <AppText variant="action" style={{ color: d.color.primary }}>
            {linkLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------- Status label ------------------------------- */

export type StatusTone = 'neutral' | 'positive' | 'negative' | 'warning' | 'primary';

/**
 * Status label: always words (and optionally a symbol) — never colour alone.
 * Shape follows the chip radius (pill round / 8 boxy).
 */
export function StatusLabel({
  label,
  tone = 'neutral',
  icon,
  style,
}: {
  label: string;
  tone?: StatusTone;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const d = theme.design;
  const palette: Record<StatusTone, { bg: string; fg: string }> = {
    neutral: { bg: d.color.mutedSurface, fg: d.color.mutedInk },
    positive: { bg: d.color.incomeSoft, fg: d.color.income },
    negative: { bg: d.color.expenseSoft, fg: d.color.expense },
    warning: { bg: d.color.warningSoft, fg: d.color.warning },
    primary: { bg: d.color.focal, fg: d.color.onFocal },
  };
  const pair = palette[tone];
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.tight,
          paddingHorizontal: d.space.related,
          paddingVertical: d.space.micro,
          borderRadius: d.shape.chip,
          backgroundColor: pair.bg,
          alignSelf: 'flex-start',
        },
        style,
      ]}>
      {icon ? <Ionicons name={icon} size={d.size.iconInline} color={pair.fg} accessibilityElementsHidden importantForAccessibility="no" /> : null}
      <AppText variant="action" style={{ color: pair.fg }}>
        {label}
      </AppText>
    </View>
  );
}

/* ---------------------------------- Field ---------------------------------- */

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  helper?: string;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
}

/**
 * Labelled field (§07): persistent 14/20 label above the control with 4 gap,
 * 52 dp minimum control, 16 horizontal inset, inline helper/error 4 below,
 * 12/8 input radius, 16 between complete field groups (owned by the parent).
 */
export const Field = React.forwardRef<TextInput, FieldProps>(function Field(
  {
    label,
    helper,
    error,
    containerStyle,
    inputStyle,
    prefix,
    suffix,
    multiline,
    editable = true,
    onFocus,
    onBlur,
    accessibilityLabel,
    ...rest
  },
  ref,
) {
  const theme = useTheme();
  const d = theme.design;
  const [focused, setFocused] = useState(false);
  const message = error ?? helper;
  const invalid = Boolean(error);

  return (
    <View style={[{ gap: d.space.tight }, containerStyle]}>
      <AppText variant="action" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      <View
        style={{
          minHeight: multiline ? 96 : d.size.field,
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          gap: d.space.related,
          paddingHorizontal: (focused ? d.size.fieldHorizontalInset - 1 : d.size.fieldHorizontalInset),
          paddingVertical: multiline ? d.space.item : 0,
          backgroundColor: d.color.mutedSurface,
          borderRadius: d.shape.input,
          borderWidth: focused ? 2 : 1,
          borderColor: invalid ? d.color.expense : focused ? d.color.primary : d.color.outline,
          opacity: editable ? 1 : 0.38,
        }}>
        {prefix}
        <TextInput
          ref={ref}
          {...rest}
          multiline={multiline}
          editable={editable}
          placeholderTextColor={rest.placeholderTextColor ?? d.color.mutedInk}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={message}
          accessibilityState={{ disabled: !editable }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            {
              flex: 1,
              paddingVertical: 0,
              paddingHorizontal: 0,
              margin: 0,
              color: d.color.ink,
              ...d.type.body,
            },
            multiline ? { textAlignVertical: 'top' as const, paddingTop: 0 } : null,
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null,
            inputStyle,
          ]}
        />
        {suffix}
      </View>
      {message ? (
        <AppText
          variant="meta"
          style={{ color: invalid ? d.color.expense : d.color.mutedInk }}
          accessibilityLiveRegion={invalid ? 'polite' : undefined}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
});

/* -------------------------------- Ledger row -------------------------------- */

export type LedgerAmountTone = 'auto' | 'positive-negative' | 'neutral' | 'muted' | 'secondary' | 'positive' | 'negative';

export interface LedgerRowProps {
  /** Optional leading slot (e.g. selection checkbox); keeps the row anatomy. */
  leading?: React.ReactNode;
  /** Merchant/payee first, per §07. */
  title: string;
  /** Category and account supporting line. */
  subtitle?: string | null;
  /** Minor-unit amount rendered with MoneyText (privacy-safe). */
  amountMinor?: number;
  /** Optional prebuilt amount node (e.g. a custom MoneyText). */
  amountNode?: React.ReactNode;
  amountTone?: LedgerAmountTone;
  showSign?: boolean;
  /** At most one status on the trailing side. */
  status?: React.ReactNode;
  icon?: IconName;
  iconColor?: string;
  iconBackground?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
  /** Overrides the dashboard density preference when provided. */
  density?: 'comfortable' | 'compact';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * LedgerRow (§07): 40 icon + 12 gap + flexible label + 12 gap + intrinsic
 * trailing amount (moved below the label when less than 96 dp would remain).
 * One-line minimum 56, two-line 68 (compact 60), vertical padding 12 (8).
 * No reserved chevron slot; amount colour is never the only direction cue.
 */
export function LedgerRow({
  leading,
  title,
  subtitle,
  amountMinor,
  amountNode,
  amountTone = 'auto',
  showSign,
  status,
  icon,
  iconColor,
  iconBackground,
  onPress,
  onLongPress,
  selected,
  disabled,
  density,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: LedgerRowProps) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const settingsDensity = useSettingsStore((state) => state.dashboard.density);
  const compact = (density ?? settingsDensity) === 'compact';
  const [rowWidth, setRowWidth] = useState(0);
  const [amountWidth, setAmountWidth] = useState(0);
  const [stacked, setStacked] = useState(false);

  const iconSlot = icon ? d.size.ledgerIcon + d.size.ledgerRowGap : 0;
  const decideStack = useCallback(
    (nextRowWidth: number, nextAmountWidth: number, current: boolean): boolean => {
      if (nextRowWidth <= 0 || nextAmountWidth <= 0) return false;
      const available = nextRowWidth - iconSlot - nextAmountWidth - d.size.ledgerRowGap;
      if (!current && available < d.size.ledgerLabelMinWidth) return true;
      if (current && available >= d.size.ledgerLabelMinWidth + d.space.related) return false;
      return current;
    },
    [iconSlot, d.size.ledgerRowGap, d.size.ledgerLabelMinWidth, d.space.related],
  );
  const onRowLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      setRowWidth(nextWidth);
      setStacked((current) => decideStack(nextWidth, amountWidth, current));
    },
    [amountWidth, decideStack],
  );
  const onAmountLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      setAmountWidth(nextWidth);
      setStacked((current) => decideStack(rowWidth, nextWidth, current));
    },
    [rowWidth, decideStack],
  );

  const twoLine = Boolean(subtitle);
  const minHeight = twoLine ? (compact ? d.size.ledgerRowCompactTwoLine : d.size.ledgerRowTwoLine) : d.size.ledgerRowOneLine;
  const paddingVertical = compact ? d.space.related : d.space.item;

  const resolvedAmount =
    amountMinor !== undefined ? (
      <MoneyText
        amount={amountMinor}
        variant="money"
        tone={amountTone === 'neutral' ? 'neutral' : amountTone}
        showSign={showSign ?? amountMinor !== 0}
      />
    ) : (
      amountNode
    );

  const spokenAmount =
    accessibilityLabel ??
    [
      title,
      subtitle,
      amountMinor !== undefined
        ? money.hidden
          ? 'Amount hidden'
          : `${amountMinor > 0 ? 'plus' : amountMinor < 0 ? 'minus' : 'zero'} ${money.format(Math.abs(amountMinor), { sign: 'never' })}`
        : null,
      selected ? 'selected' : null,
    ]
      .filter(Boolean)
      .join(', ');

  const content = (
    <View
      onLayout={onRowLayout}
      style={[
        {
          flexDirection: 'row',
          alignItems: stacked ? 'flex-start' : 'center',
          gap: d.size.ledgerRowGap,
          paddingVertical,
          minHeight,
          opacity: disabled ? 0.38 : 1,
        },
        style,
      ]}>
      {leading ? <View style={{ minWidth: d.size.ledgerRowGap * 2, alignItems: 'center', justifyContent: 'center' }}>{leading}</View> : null}
      {icon ? (
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              iconBackground ?? hexToRgba(iconColor ?? d.color.primary, theme.mode === 'dark' ? 0.22 : 0.12),
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={iconColor ?? d.color.primary} accessible={false} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
            {subtitle}
          </AppText>
        ) : null}
        {stacked && resolvedAmount ? (
          <View style={{ marginTop: d.space.tight, alignItems: 'flex-end', gap: d.space.micro }}>
            {resolvedAmount}
            {status}
          </View>
        ) : null}
      </View>
      {!stacked && resolvedAmount ? (
        <View onLayout={onAmountLayout} style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          {resolvedAmount}
          {status}
        </View>
      ) : null}
    </View>
  );

  if (!onPress && !onLongPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={spokenAmount} accessibilityHint={accessibilityHint}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={spokenAmount}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      style={({ pressed }) => ({
        backgroundColor: selected ? d.color.mutedSurface : pressed ? d.color.pressed : 'transparent',
      })}>
      {content}
    </Pressable>
  );
}

/* ------------------------------ Privacy boundary ---------------------------- */

/**
 * Masks amount-derived content while Privacy Mode is on (§11, §12).
 * Use for charts, widget figures and composite money regions; MoneyText
 * already masks itself at the formatter chokepoint.
 */
export function PrivacyBoundary({
  children,
  fallback,
  style,
  label = 'Amount hidden',
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  label?: string;
}) {
  const hidden = useSettingsStore((state) => state.security.hideAmounts);
  const theme = useTheme();
  if (!hidden) return <>{children}</>;
  return (
    <View style={style} accessible accessibilityLabel={label}>
      {fallback ?? (
        <AppText variant="metric" style={{ color: theme.design.color.mutedInk }}>
          ••••
        </AppText>
      )}
    </View>
  );
}

/* ------------------------------- Static loader ------------------------------ */

/**
 * Static placeholder with geometry matching final content (§11). Shown after
 * the 200 ms initial-load threshold; never flashes ₹0 and never animates when
 * reduce-motion is on.
 */
export function SkeletonBlock({
  width,
  height,
  radius,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: width ?? '100%',
          height,
          borderRadius: radius ?? d.shape.input,
          backgroundColor: d.color.mutedSurface,
        },
        style,
      ]}
    />
  );
}
