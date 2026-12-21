import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Redirect } from 'expo-router';
import { Drawer, type DrawerContentComponentProps } from 'expo-router/drawer';

import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { useBootstrapStore } from '@/stores/bootstrap.store';
import { toast } from '@/stores/ui.store';
import { WallnutDrawerContent } from '@/components/DrawerContent';

/**
 * Top-level shell: a one-handed bottom navigation bar for the primary
 * destinations (with the create action in the centre), plus the full searchable
 * drawer behind "More" and the header menu. Detail screens are pushed on the
 * root stack above this shell; their header menu opens the root-level drawer
 * overlay without dismissing them.
 */
export default function AppLayout() {
  const onboarded = useSettingsStore((state) => state.general.onboarded);
  const theme = useTheme();
  const d = theme.design;
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(360, Math.max(240, width - 56));

  // Tell the user when the app posted scheduled payments on launch — the local
  // equivalent of a “payment processed” notification.
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const { postedRecurring, postedInstallments, recurringTotal, notified, markNotified } = useBootstrapStore.getState();
      if (notified || (postedRecurring === 0 && postedInstallments === 0)) return;
      markNotified();
      const parts: string[] = [];
      if (postedRecurring > 0) {
        parts.push(
          `${postedRecurring} recurring payment${postedRecurring === 1 ? '' : 's'} posted · ₹${(recurringTotal / 100).toLocaleString('en-IN')}`,
        );
      }
      if (postedInstallments > 0) parts.push(`${postedInstallments} installment${postedInstallments === 1 ? '' : 's'} posted`);
      toast.show(parts.join(' · '));
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  /**
   * Drawer performance: the navigator re-renders on every open (its open state
   * lives in navigation state). Stable identities here stop that re-render from
   * cascading — the options object, the content renderer and the scene layout
   * are all recreated only when the theme actually changes. `freezeOnBlur`
   * keeps the two background scenes from re-rendering while the drawer slides.
   */
  const drawerContent = React.useCallback(
    (props: DrawerContentComponentProps) => <WallnutDrawerContent {...props} />,
    [],
  );
  const screenLayout = React.useCallback(
    ({ children }: { children: React.ReactNode }) => (
      <View style={{ flex: 1 }}>
        {children}
      </View>
    ),
    [],
  );
  const screenOptions = React.useMemo(
    () => ({
      headerShown: false,
      drawerType: 'front' as const,
      // One drawer only: the root overlay handles every open/toggle. Edge-swipe
      // on the native drawer is deliberately off.
      swipeEnabled: false,
      freezeOnBlur: true,
      overlayColor: d.color.scrim,
      drawerStyle: { width: drawerWidth, backgroundColor: d.color.surface },
      sceneStyle: { backgroundColor: d.color.canvas },
    }),
    [d.color.scrim, d.color.surface, d.color.canvas, drawerWidth],
  );

  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <Drawer drawerContent={drawerContent} screenLayout={screenLayout} screenOptions={screenOptions}>
      <Drawer.Screen name="index" options={{ title: 'Home' }} />
      <Drawer.Screen name="transactions" options={{ title: 'Transactions' }} />
      <Drawer.Screen name="analytics" options={{ title: 'Insights' }} />
      <Drawer.Screen name="budgets" options={{ title: 'Budgets' }} />
    </Drawer>
  );
}
