import React, { useMemo } from 'react';
import { MD3DarkTheme, MD3LightTheme, PaperProvider, type MD3Theme } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { useTheme, type Theme } from '@/theme/theme';


/**
 * React Native Paper bridge.
 *
 * Wallnut keeps its own M3 token layer (`theme/m3.ts`) as the source of truth
 * for color roles, shape, type and motion. Paper supplies the standard Material
 * *behaviour* (ripple, state layers, accessibility, snackbars, text fields),
 * so its theme is derived from ours rather than configured separately.
 *
 * Rule: screens keep importing `@/components/ui/*`; only this file and the
 * wrapper internals may import from `react-native-paper`.
 */
function buildPaperTheme(theme: Theme): MD3Theme {
  const base = theme.mode === 'dark' ? MD3DarkTheme : MD3LightTheme;
  const d = theme.design.color;
  return {
    ...base,
    roundness: theme.design.shape.input,
    colors: {
      ...base.colors,
      primary: d.primary,
      onPrimary: d.onPrimary,
      primaryContainer: d.focal,
      onPrimaryContainer: d.onFocal,
      secondary: d.secondary,
      onSecondary: d.onSecondary,
      secondaryContainer: d.secondaryContainer,
      onSecondaryContainer: d.onSecondaryContainer,
      tertiary: d.tertiary,
      onTertiary: d.onTertiary,
      tertiaryContainer: d.tertiaryContainer,
      onTertiaryContainer: d.onTertiaryContainer,
      error: d.expense,
      onError: d.onExpense,
      errorContainer: d.expenseSoft,
      onErrorContainer: d.expense,
      background: d.canvas,
      onBackground: d.ink,
      surface: d.surface,
      onSurface: d.ink,
      surfaceVariant: d.mutedSurface,
      onSurfaceVariant: d.mutedInk,
      surfaceDisabled: d.mutedSurface,
      onSurfaceDisabled: d.mutedInk,
      outline: d.outline,
      outlineVariant: d.divider,
      inverseSurface: d.ink,
      inverseOnSurface: d.canvas,
      inversePrimary: d.primary,
      backdrop: d.scrim,
      elevation: {
        ...base.colors.elevation,
        level0: 'transparent',
        level1: d.surface,
        level2: d.surface,
        level3: d.surface,
        level4: d.surface,
        level5: d.surface,
      },
    },
  };
}

export function PaperThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const paperTheme = useMemo(() => buildPaperTheme(theme), [theme]);

  return (
    <PaperProvider
      theme={paperTheme}
      settings={{
        rippleEffectEnabled: true,
        icon: (props) => (
          <MaterialCommunityIcons
            name={props.name as never}
            color={props.color}
            size={props.size}
            direction={props.direction as never}
          />
        ),
      }}>
      {children}
    </PaperProvider>
  );
}
