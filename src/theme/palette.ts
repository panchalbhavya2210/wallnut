import { accents, type AccentName, type AccentTokens, type ThemeColors } from './colors';
import {
  buildDesignColors,
  hexToRgba,
  mixHex,
  type DesignColorMode,
  type DesignResolvedColors,
} from './design';
import { generateMaterialPalette, hexToHsl, hslToHex } from './material';
import type { M3ColorRoles } from './m3';

export type PaletteChoice = 'wallnut' | 'material';

export { mixHex };

/**
 * Chart tokens. Single-series charts use `series[0]` (the contract primary);
 * multi-category charts use `categorical`, derived from the active accent.
 * Grid, average and semantic roles come straight from the contract palette.
 */
export interface ChartTokens {
  series: string[];
  categorical: string[];
  grid: string;
  average: string;
  positive: string;
  negative: string;
  neutral: string;
}

export interface BuildColorsInput {
  mode: 'light' | 'dark';
  accent: AccentName;
  palette: PaletteChoice;
  /** Wallpaper-derived seed when the device bridge provides one. */
  deviceSeed?: string | null;
  /** Pure-black OLED canvas (dark mode only). */
  amoled?: boolean;
}

/** Rotates a colour's hue to build a harmonious categorical sequence. */
function rotate(hex: string, degrees: number, mode: DesignColorMode): string {
  const { h, s, l } = hexToHsl(hex);
  const clamped = mode === 'dark' ? Math.max(56, Math.min(82, l)) : Math.max(32, Math.min(58, l));
  return hslToHex(h + degrees, Math.max(38, Math.min(72, s)), clamped);
}

/**
 * Gradient tokens are retained for backward compatibility only. DESIGN.md
 * forbids decorative gradients; both helpers return flat colour stops so any
 * legacy consumer renders a solid contract surface. New work uses the focal
 * panel token instead.
 */
export function accentGradient(base: string, _mode: 'light' | 'dark'): [string, string, string] {
  return [base, base, base];
}

export function heroGradient(_base: string, mode: 'light' | 'dark'): [string, string, string] {
  const deep = mode === 'dark' ? '#153D35' : '#103C33';
  return [deep, deep, deep];
}

export function buildChartTokens(
  mode: DesignColorMode,
  accent: AccentName,
  palette: PaletteChoice,
  deviceSeed?: string | null,
  amoled?: boolean,
): ChartTokens {
  const design = buildDesignColors({ mode, accent, palette, deviceSeed, amoled });
  const tonal = generateMaterialPalette(design.primary, mode);
  const seed = design.primary;
  return {
    series: [seed, tonal.secondary, tonal.tertiary],
    categorical: [
      seed,
      rotate(seed, 32, mode),
      rotate(seed, 64, mode),
      rotate(seed, 180, mode),
      rotate(seed, 212, mode),
      rotate(seed, 244, mode),
      rotate(seed, 300, mode),
      rotate(seed, 336, mode),
    ],
    grid: design.divider,
    average: design.mutedInk,
    positive: design.income,
    negative: design.expense,
    neutral: design.outline,
  };
}

/** M3 roles mapped from the contract roles (legacy screens keep working). */
export function m3RolesFromDesign(design: DesignResolvedColors): M3ColorRoles {
  return {
    primary: design.primary,
    onPrimary: design.onPrimary,
    primaryContainer: design.focal,
    onPrimaryContainer: design.onFocal,
    secondary: design.secondary,
    onSecondary: design.onSecondary,
    secondaryContainer: design.secondaryContainer,
    onSecondaryContainer: design.onSecondaryContainer,
    tertiary: design.tertiary,
    onTertiary: design.onTertiary,
    tertiaryContainer: design.tertiaryContainer,
    onTertiaryContainer: design.onTertiaryContainer,
    error: design.expense,
    onError: design.onExpense,
    errorContainer: design.expenseSoft,
    onErrorContainer: design.expense,
    surface: design.canvas,
    onSurface: design.ink,
    surfaceVariant: design.mutedSurface,
    onSurfaceVariant: design.mutedInk,
    surfaceDim: design.canvas,
    surfaceBright: design.surface,
    surfaceContainerLowest: design.canvas,
    surfaceContainerLow: design.surface,
    surfaceContainer: design.surface,
    surfaceContainerHigh: design.surface,
    surfaceContainerHighest: design.mutedSurface,
    inverseSurface: design.ink,
    inverseOnSurface: design.canvas,
    inversePrimary: design.primary,
    outline: design.outline,
    outlineVariant: design.divider,
    scrim: '#000000',
    shadow: '#000000',
    positive: design.income,
    onPositive: design.onIncome,
    positiveContainer: design.incomeSoft,
    onPositiveContainer: design.income,
    warning: design.warning,
    onWarning: design.onWarning,
    warningContainer: design.warningSoft,
    onWarningContainer: design.warning,
  };
}

/**
 * Legacy M3 role builder kept for compatibility. Composes the Material tonal
 * generator with the fixed semantic money roles.
 */
export function buildM3ColorRoles(mode: 'light' | 'dark', seedHex: string, base: ThemeColors): M3ColorRoles {
  const tonal = generateMaterialPalette(seedHex, mode);
  return {
    primary: tonal.primary,
    onPrimary: tonal.onPrimary,
    primaryContainer: tonal.primaryContainer,
    onPrimaryContainer: tonal.onPrimaryContainer,
    secondary: tonal.secondary,
    onSecondary: tonal.onSecondary,
    secondaryContainer: tonal.secondaryContainer,
    onSecondaryContainer: tonal.onSecondaryContainer,
    tertiary: tonal.tertiary,
    onTertiary: tonal.onTertiary,
    tertiaryContainer: tonal.tertiaryContainer,
    onTertiaryContainer: tonal.onTertiaryContainer,
    error: base.negative,
    onError: base.onNegative,
    errorContainer: base.negativeSoft,
    onErrorContainer: base.negative,
    positive: base.positive,
    onPositive: mode === 'dark' ? '#0A140E' : '#FFFFFF',
    positiveContainer: base.positiveSoft,
    onPositiveContainer: base.positive,
    warning: base.warning,
    onWarning: mode === 'dark' ? '#1F1500' : '#FFFFFF',
    warningContainer: base.warningSoft,
    onWarningContainer: base.warning,
    surface: tonal.surface,
    onSurface: tonal.onSurface,
    surfaceVariant: tonal.surfaceVariant,
    onSurfaceVariant: tonal.onSurfaceVariant,
    surfaceDim: tonal.surfaceDim,
    surfaceBright: tonal.surfaceBright,
    surfaceContainerLowest: tonal.surfaceContainerLowest,
    surfaceContainerLow: tonal.surfaceContainerLow,
    surfaceContainer: tonal.surfaceContainer,
    surfaceContainerHigh: tonal.surfaceContainerHigh,
    surfaceContainerHighest: tonal.surfaceContainerHighest,
    inverseSurface: tonal.inverseSurface,
    inverseOnSurface: tonal.inverseOnSurface,
    inversePrimary: tonal.inversePrimary,
    outline: tonal.outline,
    outlineVariant: tonal.outlineVariant,
    scrim: tonal.scrim,
    shadow: tonal.shadow,
  };
}

export interface ResolvedThemeColors extends ThemeColors {
  accent: AccentTokens;
  m3: M3ColorRoles;
  design: DesignResolvedColors;
}

/**
 * Resolves every colour token for the active appearance from the DESIGN.md
 * contract palette. Legacy token names are a compatibility layer over the
 * contract roles; new work reads `theme.design.color`.
 */
export function buildThemeColors(input: BuildColorsInput): ResolvedThemeColors {
  const { mode, accent, palette, deviceSeed, amoled } = input;
  const design = buildDesignColors({ mode, accent, palette, deviceSeed, amoled });
  const colors: ThemeColors = {
    background: design.canvas,
    surface: design.surface,
    surfaceElevated: design.surface,
    surfaceTranslucent: hexToRgba(design.surface, 0.98),
    border: design.divider,
    borderStrong: design.outline,
    text: design.ink,
    textSecondary: design.mutedInk,
    muted: design.mutedInk,
    textInverse: mode === 'dark' ? '#0A140E' : '#FFFFFF',
    positive: design.income,
    positiveSoft: design.incomeSoft,
    negative: design.expense,
    negativeSoft: design.expenseSoft,
    warning: design.warning,
    warningSoft: design.warningSoft,
    neutralSoft: design.mutedSurface,
    onNegative: design.onExpense,
    ripple: design.ripple,
    chartGrid: design.divider,
    overlay: hexToRgba('#000000', mode === 'dark' ? 0.58 : 0.4),
    inputBackground: design.mutedSurface,
    pressed: design.pressed,
  };
  const accentTokens: AccentTokens = {
    base: design.primary,
    soft: design.focal,
    on: design.onPrimary,
  };
  return {
    ...colors,
    accent: accentTokens,
    m3: m3RolesFromDesign(design),
    design,
  };
}

/** Re-exported for convenience in accent-aware components. */
export { accents, type AccentName };
