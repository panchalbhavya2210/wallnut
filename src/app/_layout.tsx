import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { Stack, router, usePathname } from 'expo-router';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { useFonts } from 'expo-font';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';

import { bootstrapApp, scheduleDeferredMaintenance } from '@/db/bootstrap';
import { ThemeProvider, useTheme } from '@/theme/theme';
import { PaperThemeProvider } from '@/components/ui/paper';
import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { ConfirmHost } from '@/components/ui/confirm';
import { GlobalDrawer } from '@/components/GlobalDrawer';
import { NotificationPanel } from '@/components/NotificationPanel';
import { AndroidBackTrap } from '@/components/AndroidBackTrap';
import { PhonePreviewFrame } from '@/components/PhonePreviewFrame';
import { BottomNav } from '@/components/BottomNav';
import { prefetchDrawerSummary } from '@/components/DrawerContent';
import { shouldShowBottomNav } from '@/utils/routes';
import { ToastHost } from '@/components/ui/feedback';
import { useDbStore } from '@/stores/db.store';
import { LockScreen } from '@/security/LockScreen';
import { canUnlock } from '@/security/pin';
import { useLockStore } from '@/stores/lock.store';
import { useSettingsStore } from '@/stores/settings.store';
import { useUiStore } from '@/stores/ui.store';
import { useWidgetAutoRefresh } from '@/widgets/useWidgetAutoRefresh';
import { usePerfRender } from '@/hooks/usePerf';
import { perf } from '@/utils/perf';
import { PerfRouteTracker } from '@/components/PerfRouteTracker';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  usePerfRender('RootLayout');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  useEffect(() => {
    let cancelled = false;
    bootstrapApp()
      .then(() => {
        if (!cancelled) {
          // Apply app-lock gating BEFORE the first ready render so no private
          // financial screen paints underneath the lock overlay.
          const security = useSettingsStore.getState().security;
          if (security.appLock && canUnlock(security, Platform.OS === 'web' ? 'web' : 'native')) {
            useLockStore.getState().lock();
          }
          perf.mark('boot:ui-ready');
          setReady(true);
          scheduleDeferredMaintenance();
        }
      })
      .catch((bootError: unknown) => {
        if (!cancelled) {
          setError(bootError instanceof Error ? bootError : new Error(String(bootError)));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if ((ready || error) && (fontsLoaded || fontError)) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [ready, error, fontsLoaded, fontError]);

  // Tapping a reminder notification opens the relevant screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const href = response.notification.request.content.data?.href;
      if (typeof href === 'string' && href.length > 0) {
        router.push(href as never);
      }
    });
    return () => subscription.remove();
  }, []);

  const showApp = ready && (fontsLoaded || Boolean(fontError));
  const locked = useLockStore((state) => state.locked);
  const appState = useRef(AppState.currentState);
  const backgroundedAt = useRef<number | null>(null);

  // Keep Android home-screen widgets in sync with every ledger/setting change.
  useWidgetAutoRefresh(ready);

  // Dev-only synthetic benchmark tools (never loaded in production builds).
  useEffect(() => {
    if (!perf.enabled) return;
    void import('@/services/perf-benchmark.service')
      .then((module) => module.registerPerfBenchmarkTools())
      .catch(() => undefined);
  }, []);

  // Auto-lock after time in the background (0 minutes = immediately).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const previous = appState.current;
      appState.current = next;
      if (next === 'background' || next === 'inactive') {
        if (previous === 'active') backgroundedAt.current = Date.now();
        return;
      }
      if (next === 'active' && (previous === 'background' || previous === 'inactive')) {
        const security = useSettingsStore.getState().security;
        const away = backgroundedAt.current ? (Date.now() - backgroundedAt.current) / 60_000 : Number.POSITIVE_INFINITY;
        backgroundedAt.current = null;
        if (security.appLock && away >= security.lockAfterMinutes) {
          useLockStore.getState().lock();
        }
      }
    });
    return () => subscription.remove();
  }, []);

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ThemeProvider>
          <PaperThemeProvider>
            <PhonePreviewFrame>
              <BottomSheetModalProvider>
                <ThemedStatusBar />
                {error ? (
                  <BootError error={error} onRetry={() => setError(null)} />
                ) : showApp ? (
                  <>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        animation: 'slide_from_right',
                        animationDuration: 220,
                        gestureEnabled: true,
                      }}>
                      <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
                      <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
                      <Stack.Screen
                        name="transaction/new"
                        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
                      />
                      <Stack.Screen name="transaction/[id]" options={{ animation: 'slide_from_right' }} />
                      <Stack.Screen
                        name="quick-entry"
                        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
                      />
                      <Stack.Screen name="data" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
                      <Stack.Screen name="import/[batchId]" options={{ animation: 'slide_from_right' }} />
                    </Stack>
                    {locked ? <LockScreen /> : null}
                    <AndroidBackTrap />
                    {locked ? null : <RootBottomNav />}
                    <ToastHost />
                    <ConfirmHost />
                    {perf.enabled ? <PerfRouteTracker /> : null}
                    {locked ? null : <RootNotificationPanel />}
                    {locked ? null : <GlobalDrawer />}
                    {locked ? null : <DrawerSummaryPrefetcher />}
                  </>
                ) : (
                  <BootScreen />
                )}
              </BottomSheetModalProvider>
            </PhonePreviewFrame>
          </PaperThemeProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function ThemedStatusBar() {
  const theme = useTheme();
  return <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />;
}

/** Global bottom navigation: preserved on pushed screens; full-screen tasks cover it. */
function RootBottomNav() {
  const pathname = usePathname();
  if (!shouldShowBottomNav(pathname)) return null;
  return <BottomNav />;
}

/** Keeps the drawer's net-worth snapshot warm while the drawer is closed. */
function DrawerSummaryPrefetcher() {
  const revision = useDbStore((state) => state.revision);
  const drawerOpen = useUiStore((state) => state.drawerOpen);
  useEffect(() => {
    if (drawerOpen) return;
    const timer = setTimeout(() => {
      prefetchDrawerSummary();
    }, 800);
    return () => clearTimeout(timer);
  }, [revision, drawerOpen]);
  return null;
}

/** One notification sheet for the whole app, opened by any header bell. */
function RootNotificationPanel() {
  const open = useUiStore((state) => state.notificationsOpen);
  const close = useUiStore((state) => state.closeNotifications);
  return <NotificationPanel visible={open} onClose={close} />;
}

/** Branded loading screen shown while SQLite opens and settings hydrate. */
function BootScreen() {
  const theme = useTheme();
  const d = theme.design;
  const mark = theme.mode === 'dark' ? require('../../assets/images/logo-mark-dark.png') : require('../../assets/images/logo-mark-light.png');
  return (
    <View style={[styles.centered, { backgroundColor: d.color.canvas }]}>
      <Image source={mark} style={{ width: 72, height: 72 }} resizeMode="contain" />
      <AppText variant="action" style={{ color: d.color.mutedInk }}>
        Wallnut
      </AppText>
    </View>
  );
}

function BootError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={[styles.centered, { backgroundColor: d.color.canvas, gap: d.space.block }]}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: d.shape.panel,
          backgroundColor: d.color.expenseSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <AppText variant="metric" style={{ color: d.color.expense }}>
          !
        </AppText>
      </View>
      <AppText variant="title" style={{ textAlign: 'center', color: d.color.ink }}>
        Wallnut couldn’t start
      </AppText>
      <AppText variant="body" style={{ textAlign: 'center', maxWidth: 300, color: d.color.mutedInk }}>
        {error.message}
      </AppText>
      <Button label="Try again" onPress={onRetry} style={{ alignSelf: 'center', minWidth: 160 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    padding: 24,
  },
  bootMark: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
