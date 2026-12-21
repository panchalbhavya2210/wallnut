import React from 'react';
import { router, usePathname } from 'expo-router';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { useUiStore } from '@/stores/ui.store';
import { BOTTOM_NAV_HEIGHT, shouldShowBottomNav } from '@/utils/routes';
import { hexToRgba } from '@/theme/design';
import { AppText, type TextTone } from './text';
import { ScreenHint } from '../ScreenHint';
import { HeaderMenuButton } from '../HeaderMenuButton';

export type IconName = keyof typeof Ionicons.glyphMap;

/* --------------------------------- Screen --------------------------------- */

export interface ScreenProps {
  children: React.ReactNode;
  /** Adds bottom padding so content clears the tab bar/FAB. */
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  edges?: 'top' | 'none';
}

/**
 * Screen shell. Horizontal gutter is owned once here (per measured window
 * width); screens never add another page gutter inside a plain list.
 */
export function Screen({ children, style, padded = true, edges = 'top' }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const layout = useDesignLayout();
  return (
    <View
      style={[
        { flex: 1, backgroundColor: theme.design.color.canvas },
        padded ? { paddingHorizontal: layout.gutter } : null,
        edges === 'top' ? { paddingTop: insets.top } : null,
        style,
      ]}>
      {children}
    </View>
  );
}

/** Centered content wrapper: 640 reading column at 600–839, max 1120 wide. */
function useContentColumn(): ViewStyle {
  const layout = useDesignLayout();
  return {
    width: '100%',
    maxWidth: layout.readingColumn ?? layout.maxContentWidth,
    alignSelf: 'center',
  };
}

export function ScrollScreen({
  children,
  bottomInset = true,
  contentContainerStyle,
  refreshControl,
  ...rest
}: ScreenProps & { contentContainerStyle?: StyleProp<ViewStyle>; refreshControl?: React.ReactElement<RefreshControlProps> }) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const chartScrubbing = useUiStore((state) => state.chartScrubbing);
  const pathname = usePathname();
  const column = useContentColumn();
  const bottomClearance = bottomInset
    ? shouldShowBottomNav(pathname)
      ? BOTTOM_NAV_HEIGHT + d.space.section + Math.max(insets.bottom, 0)
      : d.space.section
    : d.space.section;
  return (
    <Screen padded={false} {...rest}>
      <ScrollView
        style={{ flex: 1 }}
        scrollEnabled={!chartScrubbing}
        contentContainerStyle={[
          {
            paddingHorizontal: layout.gutter,
            paddingTop: d.space.tight,
            paddingBottom: bottomClearance,
          },
          contentContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}>
        <View style={column}>{children}</View>
      </ScrollView>
    </Screen>
  );
}

/**
 * Same as `ScrollScreen`, but the header row stays put while the content
 * scrolls — the menu button, tabs and search never leave the top of the screen.
 */
export function HeaderScrollScreen({
  header,
  children,
  bottomInset = true,
  contentContainerStyle,
  refreshControl,
  ...rest
}: ScreenProps & {
  header: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const chartScrubbing = useUiStore((state) => state.chartScrubbing);
  const pathname = usePathname();
  const column = useContentColumn();
  const bottomClearance = bottomInset
    ? shouldShowBottomNav(pathname)
      ? BOTTOM_NAV_HEIGHT + d.space.section + Math.max(insets.bottom, 0)
      : d.space.section
    : d.space.section;
  return (
    <Screen padded={false} {...rest}>
      <View style={{ paddingHorizontal: layout.gutter }}>
        <View style={column}>{header}</View>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        scrollEnabled={!chartScrubbing}
        contentContainerStyle={[
          {
            paddingHorizontal: layout.gutter,
            paddingTop: d.space.tight,
            paddingBottom: bottomClearance,
          },
          contentContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}>
        <View style={column}>{children}</View>
      </ScrollView>
    </Screen>
  );
}

/* ---------------------------------- Card ---------------------------------- */

/**
 * Independent panel (§05): surface on canvas, radius 16/8, no shadow, no
 * border stack. Focal hero content belongs in `MetricPanel` instead.
 */
export function Card({
  children,
  style,
  padded = true,
  elevation = false,
  variant,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  /** @deprecated elevation is reserved for transient overlays only. */
  elevation?: boolean;
  variant?: 'filled' | 'elevated' | 'outlined';
}) {
  const theme = useTheme();
  const d = theme.design;
  void elevation;
  const outlined = variant === 'outlined';
  return (
    <View
      style={[
        {
          backgroundColor: outlined ? 'transparent' : d.color.surface,
          borderRadius: d.shape.panel,
          borderWidth: outlined ? 1 : 0,
          borderColor: d.color.divider,
        },
        padded ? { padding: d.space.block } : null,
        style,
      ]}>
      {children}
    </View>
  );
}

/* -------------------------------- List group ------------------------------- */

/**
 * Plain grouped rows (§05, §08 Preferences): no enclosing card by default,
 * sentence-case section title, hairline separators that add no vertical margin.
 */
export function ListGroup({
  children,
  title,
  style,
  footer,
}: {
  children: React.ReactNode;
  title?: string;
  style?: StyleProp<ViewStyle>;
  footer?: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={style}>
      {title ? (
        <AppText variant="section" style={{ color: d.color.ink, marginBottom: d.space.related }}>
          {title}
        </AppText>
      ) : null}
      <View>
        {items.map((child, index) => (
          <View key={index}>
            {index > 0 ? (
              <View
                style={{
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: d.color.divider,
                }}
              />
            ) : null}
            {child}
          </View>
        ))}
      </View>
      {footer}
    </View>
  );
}

/* --------------------------------- List row -------------------------------- */

export interface ListRowProps {
  title: string;
  subtitle?: string | null;
  /** Right-side text (usually MoneyText or a value). */
  value?: React.ReactNode;
  icon?: IconName;
  iconColor?: string;
  /** Render the icon in a tinted tile (categories/accounts). */
  iconTile?: boolean;
  iconTint?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Renders a small dot/check to the left of the title. */
  selected?: boolean;
  titleTone?: TextTone;
  compact?: boolean;
}

export function ListRow({
  title,
  subtitle,
  value,
  icon,
  iconColor,
  iconTile = true,
  iconTint,
  right,
  onPress,
  onLongPress,
  chevron,
  danger,
  disabled,
  selected,
  titleTone,
  compact,
}: ListRowProps) {
  const theme = useTheme();
  const d = theme.design;
  const iconInk = danger ? d.color.expense : (iconColor ?? iconTint ?? d.color.primary);
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: compact ? d.space.related : d.space.item,
        minHeight: subtitle ? (compact ? d.size.ledgerRowCompactTwoLine : d.size.ledgerRowTwoLine) : d.size.ledgerRowOneLine,
        opacity: disabled ? 0.38 : 1,
      }}>
      {icon ? (
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: iconTile ? hexToRgba(iconInk, theme.mode === 'dark' ? 0.22 : 0.12) : 'transparent',
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={iconInk} accessible={false} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" tone={titleTone} numberOfLines={2} style={!titleTone ? { color: d.color.ink } : undefined}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" tone="muted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ?? null}
      {right ?? null}
      {selected ? <Ionicons name="checkmark" size={d.size.iconRow} color={d.color.primary} /> : null}
      {chevron ? <Ionicons name="chevron-forward" size={20} color={d.color.mutedInk} accessible={false} /> : null}
    </View>
  );

  const accessibilityLabel = [
    title,
    subtitle,
    typeof value === 'string' || typeof value === 'number' ? String(value) : null,
    selected ? 'selected' : null,
  ]
    .filter(Boolean)
    .join(', ');

  if (!onPress && !onLongPress) return body;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      style={({ pressed }) => (pressed ? { backgroundColor: d.color.pressed } : null)}>
      {body}
    </Pressable>
  );
}

/* ------------------------------ Section header ----------------------------- */

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related, marginBottom: d.space.related },
        style,
      ]}>
      <AppText variant="section" style={{ color: d.color.ink, flex: 1 }}>
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={{ minHeight: d.size.touchTarget, minWidth: d.size.touchTarget, alignItems: 'flex-end', justifyContent: 'center' }}>
          <AppText variant="action" style={{ color: d.color.primary }}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: theme.design.color.divider, marginLeft: inset }, style]} />;
}

export function Row({
  children,
  gap = 'sm',
  align = 'center',
  justify = 'flex-start',
  style,
  wrap,
}: {
  children: React.ReactNode;
  gap?: 'xs' | 'sm' | 'md' | 'lg';
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  style?: StyleProp<ViewStyle>;
  wrap?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const gaps = { xs: d.space.tight, sm: d.space.related, md: d.space.item, lg: d.space.block };
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: align, justifyContent: justify, gap: gaps[gap], flexWrap: wrap ? 'wrap' : 'nowrap' },
        style,
      ]}>
      {children}
    </View>
  );
}

export function KeyValueRow({ label, value, tone }: { label: string; value: React.ReactNode; tone?: TextTone }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: d.space.item,
        paddingVertical: d.space.item,
        minHeight: d.size.touchTarget,
      }}>
      <AppText variant="body" tone="secondary" style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      {typeof value === 'string' ? (
        <AppText variant="money" tone={tone}>
          {value}
        </AppText>
      ) : (
        value
      )}
    </View>
  );
}

export const isWeb = Platform.OS === 'web';

/** Standard screen header: back chevron, title, optional subtitle and actions. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
  showBack = true,
  hint,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  showBack?: boolean;
  /** First-visit explainer under the header (dismissed per id). */
  hint?: { id: string; message: string };
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          minHeight: d.size.appBar,
          paddingBottom: d.space.related,
        }}>
        {showBack ? (
          <Pressable
            onPress={onBack ?? (() => routerBack())}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            android_ripple={{ color: theme.design.color.ripple, borderless: true }}
            style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-back" size={d.size.iconToolbar} color={d.color.ink} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="title" numberOfLines={1} style={{ color: d.color.ink }}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="meta" tone="muted" numberOfLines={1}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {right}
        <HeaderMenuButton compact />
      </View>
      {hint ? <ScreenHint id={hint.id} message={hint.message} /> : null}
    </>
  );
}

/** Deep links (and pages opened directly by URL) have no history entry to pop. */
function routerBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
