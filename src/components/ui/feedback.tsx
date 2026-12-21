import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { useUiStore, type ToastMessage } from '@/stores/ui.store';
import { BOTTOM_NAV_HEIGHT, shouldShowBottomNav } from '@/utils/routes';
import { AppText } from './text';
import { Button } from './controls';
import type { IconName } from './layout';

/* ------------------------------- Empty state ------------------------------- */

/**
 * True empty state (§11): one short heading, one useful sentence, one action.
 * No decorative icon tile; 48 dp top breathing room.
 */
export function EmptyState({
  icon: _icon = 'sparkles-outline',
  title,
  message,
  actionLabel,
  onAction,
  compact,
}: {
  /** @deprecated decorative empty-state icons are not used in the contract. */
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  void _icon;
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: compact ? d.space.section : d.space.empty,
        paddingBottom: d.space.section,
        gap: d.space.related,
      }}>
      <AppText variant="section" style={{ textAlign: 'center', color: d.color.ink }}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="body" style={{ textAlign: 'center', maxWidth: 320, color: d.color.mutedInk }}>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="primary" style={{ marginTop: d.space.related }} />
      ) : null}
    </View>
  );
}

/* ------------------------------- Loading block ------------------------------ */

/**
 * Initial local load placeholder (§11): static geometry-matching blocks, never
 * an animated spinner or a flashing ₹0. Callers show this after the 200 ms
 * initial-load threshold.
 */
export function LoadingBlock({ label }: { label?: string }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
      style={{ paddingVertical: d.space.section, gap: d.space.item }}>
      <View style={{ height: 72, borderRadius: d.shape.panel, backgroundColor: d.color.mutedSurface }} />
      <View style={{ height: 56, borderRadius: d.shape.input, backgroundColor: d.color.mutedSurface }} />
      <View style={{ height: 56, borderRadius: d.shape.input, backgroundColor: d.color.mutedSurface }} />
      {label ? (
        <AppText variant="meta" tone="muted">
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

/* -------------------------------- Error block ------------------------------- */

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      accessibilityRole="alert"
      style={{
        padding: d.space.block,
        borderRadius: d.shape.panel,
        backgroundColor: d.color.expenseSoft,
        gap: d.space.related,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <Ionicons name="alert-circle-outline" size={d.size.iconRow} color={d.color.expense} accessible={false} />
        <AppText variant="row" style={{ color: d.color.expense, flex: 1 }}>
          Couldn’t load this
        </AppText>
      </View>
      <AppText variant="body" style={{ color: d.color.ink }}>
        {message}
      </AppText>
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

/* --------------------------------- Banner ---------------------------------- */

export function InfoBanner({
  icon = 'information-circle-outline',
  title,
  message,
  tone = 'accent',
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title?: string;
  message: string;
  tone?: 'accent' | 'warning' | 'negative';
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const color = tone === 'warning' ? d.color.warning : tone === 'negative' ? d.color.expense : d.color.primary;
  const bg = tone === 'warning' ? d.color.warningSoft : tone === 'negative' ? d.color.expenseSoft : d.color.focal;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: d.space.item,
        padding: d.space.block,
        borderRadius: d.shape.panel,
        backgroundColor: bg,
        alignItems: 'flex-start',
      }}>
      <Ionicons name={icon} size={d.size.iconRow} color={tone === 'accent' ? d.color.onFocal : color} style={{ marginTop: 1 }} accessible={false} />
      <View style={{ flex: 1, gap: d.space.tight }}>
        {title ? (
          <AppText variant="row" style={{ color: tone === 'accent' ? d.color.onFocal : color }}>
            {title}
          </AppText>
        ) : null}
        <AppText variant="body" style={{ color: tone === 'accent' ? d.color.onFocal : d.color.ink }}>
          {message}
        </AppText>
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            style={{ minHeight: d.size.touchTarget, justifyContent: 'center', alignSelf: 'flex-start' }}>
            <AppText variant="action" style={{ color: tone === 'accent' ? d.color.onFocal : color }}>
              {actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* ---------------------------------- Toast ---------------------------------- */

/**
 * Single visible snackbar (§07, §11) above the bottom obstruction. No stacked
 * cards, no spring overshoot; Undo only when the operation is reversible.
 */
export function ToastHost() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  const current = toasts[toasts.length - 1];
  const navVisible = shouldShowBottomNav(pathname);
  const bottom = (navVisible ? BOTTOM_NAV_HEIGHT + d.space.section : d.space.section) + insets.bottom;

  if (!current) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: 'flex-end',
          paddingHorizontal: layout.gutter,
          paddingBottom: bottom,
        },
      ]}>
      <ToastCard key={current.id} toast={current} onDismiss={() => dismissToast(current.id)} />
    </View>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const reduceMotion = theme.design.motion.reduced || theme.motion.reduceMotion;
  const icon =
    toast.tone === 'positive' ? 'checkmark-circle' : toast.tone === 'negative' ? 'alert-circle' : 'information-circle';

  const [barWidth, setBarWidth] = useState(0);
  const progress = useSharedValue(1);
  useEffect(() => {
    progress.value = 1;
    progress.value = withTiming(0, { duration: toast.durationMs, easing: Easing.linear });
  }, [progress, toast.durationMs, toast.id]);
  const barStyle = useAnimatedStyle(() => ({ width: Math.max(0, barWidth * progress.value) }));

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(d.motion.disclosure)}
      exiting={FadeOut.duration(d.motion.state)}>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.item,
          backgroundColor: d.color.ink,
          borderRadius: d.shape.input,
          paddingHorizontal: d.space.block,
          paddingVertical: d.space.item,
          minHeight: 56,
          overflow: 'hidden',
        }}>
        <Ionicons name={icon} size={d.size.iconRow} color={d.color.canvas} accessible={false} />

        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          {toast.title ? (
            <>
              <AppText variant="row" style={{ color: d.color.canvas }} numberOfLines={1}>
                {toast.title}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.canvas }} numberOfLines={2}>
                {toast.text}
              </AppText>
            </>
          ) : (
            <AppText variant="body" style={{ color: d.color.canvas }} numberOfLines={2}>
              {toast.text}
            </AppText>
          )}
        </View>

        {toast.actionLabel ? (
          <Pressable
            onPress={() => {
              onDismiss();
              toast.onAction?.();
            }}
            accessibilityRole="button"
            accessibilityLabel={toast.actionLabel}
            style={({ pressed }) => ({
              minHeight: d.size.touchTarget,
              paddingHorizontal: d.space.item,
              borderRadius: d.shape.chip,
              backgroundColor: d.color.focal,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.75 : 1,
            })}>
            <AppText variant="action" style={{ color: d.color.onFocal }}>
              {toast.actionLabel}
            </AppText>
          </Pressable>
        ) : null}

        {!reduceMotion ? (
          <View
            pointerEvents="none"
            onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2 }}>
            <Animated.View style={[{ height: 2, backgroundColor: d.color.canvas, opacity: 0.5 }, barStyle]} />
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/* ------------------------------ Fade-in helper ----------------------------- */

export function Appear({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: object;
}) {
  const theme = useTheme();
  if (theme.motion.reduceMotion) return <View style={style}>{children}</View>;
  return (
    <Animated.View entering={FadeIn.delay(delay).duration(theme.design.motion.disclosure)} style={style}>
      {children}
    </Animated.View>
  );
}
