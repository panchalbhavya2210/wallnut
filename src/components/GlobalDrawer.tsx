import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, usePathname } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useUiStore, consumeDrawerOpenIntent } from '@/stores/ui.store';
import { DrawerMenu, type DrawerDestination } from './DrawerContent';
import { perf } from '@/utils/perf';

/** Routes that live inside the drawer shell (not pushed on the root stack). */
const DRAWER_SHELL_ROUTES = new Set(['/', '/transactions', '/budgets', '/analytics']);

/**
 * Root-level drawer overlay (DESIGN.md §06).
 *
 * Width min(360, available width − 56). It mirrors the native drawer without
 * dismissing the stack, so opening the menu never loses the screen you were
 * on. Close immediately on destination selection; backdrop/X/back animate out
 * over the 200 ms sheet-out timing (0 under reduced motion).
 */
export function GlobalDrawer() {
  const theme = useTheme();
  const d = theme.design;
  const { width } = useWindowDimensions();
  const open = useUiStore((state) => state.drawerOpen);
  const closeDrawer = useUiStore((state) => state.closeDrawer);
  const pathname = usePathname();
  const lastPathname = useRef(pathname);
  const [progress] = useState(() => new Animated.Value(0));
  const [containerWidth, setContainerWidth] = useState(0);
  const closing = useRef(false);

  const availableWidth = containerWidth || width;
  const panelWidth = Math.max(240, Math.min(360, availableWidth - 56));
  const openDuration = theme.motion.reduceMotion ? d.motion.reduced : d.motion.sheetIn;
  const closeDuration = theme.motion.reduceMotion ? d.motion.reduced : d.motion.sheetOut;

  useEffect(() => {
    if (!open) return;
    closing.current = false;
    const intent = consumeDrawerOpenIntent();
    if (intent !== null) requestAnimationFrame(() => perf.record('drawer.firstFrame', perf.now() - intent, 'drawer'));
    progress.setValue(theme.motion.reduceMotion ? 1 : 0);
    Animated.timing(progress, {
      toValue: 1,
      duration: openDuration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    // `progress` is a stable Animated.Value; only opening should replay the
    // entrance, so `open` is the meaningful dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openDuration, theme.motion.reduceMotion]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const closeStart = perf.now();
    Animated.timing(progress, {
      toValue: 0,
      duration: closeDuration,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      closing.current = false;
      perf.record('drawer.closeDuration', perf.now() - closeStart, 'drawer');
      closeDrawer();
    });
    // `progress` and `closeDrawer` are stable for the overlay's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeDuration, closeDrawer]);

  // Route changes always win: if anything navigates while the overlay is open
  // (a deep link, a programmatic push, a modal), close immediately so stale
  // state can never survive a route change.
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (open) {
      closing.current = false;
      closeDrawer();
    }
  }, [pathname, open, closeDrawer]);

  const go = useCallback(
    (destination: DrawerDestination) => {
      if (!destination.href) return;
      // Selection closes immediately (no lingering scrim over the new screen).
      closing.current = false;
      closeDrawer();
      if (destination.href === pathname) return;
      if (DRAWER_SHELL_ROUTES.has(destination.href)) {
        router.dismissTo(destination.href as never);
        return;
      }
      // Pushed page: keep the current screen below it so Android back works.
      router.navigate(destination.href as never);
    },
    [closeDrawer, pathname],
  );

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-panelWidth - 32, 0] });
  const backdropOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  // The overlay is a plain root-level view (not a native window), so Android's
  // back button needs to be wired manually.
  useEffect(() => {
    if (!open || Platform.OS === 'web') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [open, close]);

  if (!open) return null;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: d.color.scrim, opacity: backdropOpacity }]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close menu" />
      <Animated.View
        accessibilityViewIsModal
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: panelWidth,
          transform: [{ translateX }],
          backgroundColor: d.color.surface,
          ...theme.shadow('lg'),
        }}>
        <DrawerMenu active onNavigate={go} onClose={close} />
      </Animated.View>
    </View>
  );
}
