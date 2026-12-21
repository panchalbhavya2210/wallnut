import type { TextStyle } from 'react-native';

import { accents, type AccentName } from './colors';
import type { FontFamilies } from './fonts';
import { generateMaterialPalette, hexToHsl, hslToHex } from './material';

/**
 * Wallnut interface contract tokens (DESIGN.md v1.0).
 *
 * This module is the single source of truth for colour roles, typography
 * roles, spacing, shape, motion, component sizes and responsive layout
 * metrics. Screens and shared primitives consume these tokens — never raw
 * hex values, arbitrary gaps or ad-hoc type sizes.
 *
 * The fallback palette in DESIGN.md §05 is the contract palette. Existing
 * accents and wallpaper palettes map into the same roles (primary/focal and
 * tonal secondary/tertiary), while surfaces, ink and semantic money colours
 * stay stable so an overdue bill is always recognisable.
 */

/* ------------------------------- Colour roles ------------------------------ */

export type DesignColorMode = 'light' | 'dark';

/** The exact DESIGN.md §05 role set. */
export interface DesignColorRoles {
  canvas: string;
  surface: string;
  mutedSurface: string;
  ink: string;
  mutedInk: string;
  divider: string;
  outline: string;
  primary: string;
  onPrimary: string;
  focal: string;
  onFocal: string;
  income: string;
  expense: string;
  warning: string;
}

export interface DesignFallbackPalette extends DesignColorRoles {
  mode: DesignColorMode;
}

/** DESIGN.md §05 fallback palette (light). */
export const DESIGN_LIGHT_COLORS: DesignFallbackPalette = {
  mode: 'light',
  canvas: '#F7F8F5',
  surface: '#FFFFFF',
  mutedSurface: '#EBEFEB',
  ink: '#17201D',
  mutedInk: '#52605A',
  divider: '#DCE3DE',
  outline: '#68766F',
  primary: '#00675B',
  onPrimary: '#FFFFFF',
  focal: '#D5F3EA',
  onFocal: '#103C33',
  income: '#14653A',
  expense: '#A33230',
  warning: '#805000',
};

/** DESIGN.md §05 fallback palette (dark). */
export const DESIGN_DARK_COLORS: DesignFallbackPalette = {
  mode: 'dark',
  canvas: '#101413',
  surface: '#191E1C',
  mutedSurface: '#242B28',
  ink: '#F0F4F1',
  mutedInk: '#B6C2BB',
  divider: '#343D39',
  outline: '#92A099',
  primary: '#86DCCA',
  onPrimary: '#00382F',
  focal: '#153D35',
  onFocal: '#D7FFF3',
  income: '#83DCA3',
  expense: '#FFAAA3',
  warning: '#F4C475',
};

/** AMOLED overrides: true black canvas, near-black surface. */
export const DESIGN_AMOLED_OVERRIDES = {
  canvas: '#000000',
  surface: '#121614',
} as const;

export function fallbackColors(mode: DesignColorMode, amoled = false): DesignFallbackPalette {
  const base = mode === 'dark' ? DESIGN_DARK_COLORS : DESIGN_LIGHT_COLORS;
  if (mode === 'dark' && amoled) return { ...base, ...DESIGN_AMOLED_OVERRIDES };
  return base;
}

/** Resolved role set with derived tonal/semantic aliases for shared components. */
export interface DesignResolvedColors extends DesignColorRoles {
  mode: DesignColorMode;
  amoled: boolean;
  onIncome: string;
  onExpense: string;
  onWarning: string;
  incomeSoft: string;
  expenseSoft: string;
  warningSoft: string;
  pressed: string;
  ripple: string;
  scrim: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
}

/* ------------------------------ Colour maths ------------------------------- */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((char) => char + char).join('') : clean.slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/** Mixes `foreground` into `background` by `amount` (0–1 strength of fg). */
export function mixHex(foreground: string, background: string, amount: number): string {
  const [r1, g1, b1] = hexToRgb(foreground);
  const [r2, g2, b2] = hexToRgb(background);
  const t = clamp(amount, 0, 1);
  const mix = (a: number, b: number) => Math.round(a * t + b * (1 - t));
  const hex = (value: number) => clamp(value, 0, 255).toString(16).padStart(2, '0');
  return `#${hex(mix(r1, r2))}${hex(mix(g1, g2))}${hex(mix(b1, b2))}`.toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

/** WCAG relative luminance for a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_GRAPHIC_CONTRAST = 3;

/**
 * Validates a foreground/background role pair. When the generated pair fails
 * contrast, both roles fall back together to the contract pair (never one
 * half on its own).
 */
export function ensureAccessiblePair(
  fg: string,
  bg: string,
  fallback: { fg: string; bg: string },
  minimum = MIN_TEXT_CONTRAST,
): { fg: string; bg: string } {
  return contrastRatio(fg, bg) >= minimum ? { fg, bg } : fallback;
}

export interface BuildDesignColorsInput {
  mode: DesignColorMode;
  accent: AccentName;
  palette?: 'wallnut' | 'material';
  deviceSeed?: string | null;
  amoled?: boolean;
}

/**
 * Resolves the contract colour roles for the active appearance.
 *
 * - Canvas/surface/ink/divider/outline and semantic money colours always come
 *   from the contract fallback palette (AMOLED swaps the dark canvas/surface).
 * - The selected accent (or Material/wallpaper seed) maps into primary /
 *   onPrimary and the single focal surface. Pairs are contrast-validated and
 *   fall back together to the contract pair when they fail.
 */
export function buildDesignColors(input: BuildDesignColorsInput): DesignResolvedColors {
  const { mode, palette = 'wallnut', deviceSeed, amoled = false } = input;
  const accent: AccentName = accents[input.accent] ? input.accent : 'botanical';
  const base = fallbackColors(mode, amoled);
  const accentTokens = mode === 'dark' ? accents[accent].dark : accents[accent].light;
  const seed = deviceSeed ?? accentTokens.base;
  const tonal = generateMaterialPalette(seed, mode);

  let primary: string;
  let onPrimary: string;
  if (palette === 'material' || deviceSeed) {
    primary = tonal.primary;
    onPrimary = tonal.onPrimary;
  } else if (accent === 'botanical') {
    primary = base.primary;
    onPrimary = base.onPrimary;
  } else {
    primary = accentTokens.base;
    onPrimary = accentTokens.on;
  }

  const primaryPair = ensureAccessiblePair(onPrimary, primary, {
    fg: base.onPrimary,
    bg: base.primary,
  });
  primary = primaryPair.bg;
  onPrimary = primaryPair.fg;

  let focal: string;
  let onFocal: string;
  if (palette !== 'material' && !deviceSeed && accent === 'botanical') {
    focal = base.focal;
    onFocal = base.onFocal;
  } else {
    const hsl = hexToHsl(primary);
    focal =
      mode === 'dark'
        ? hslToHex(hsl.h, clamp(hsl.s, 30, 55), 16)
        : hslToHex(hsl.h, clamp(hsl.s, 40, 80), 92);
    onFocal =
      mode === 'dark'
        ? hslToHex(hsl.h, clamp(hsl.s, 40, 75), 92)
        : hslToHex(hsl.h, clamp(hsl.s, 30, 55), 16);
  }
  const focalPair = ensureAccessiblePair(onFocal, focal, {
    fg: base.onFocal,
    bg: base.focal,
  });
  focal = focalPair.bg;
  onFocal = focalPair.fg;

  const onSemantic = (color: string, dark: string): string => {
    const white = '#FFFFFF';
    const ink = mode === 'dark' ? dark : white;
    return contrastRatio(ink, color) >= MIN_TEXT_CONTRAST ? ink : contrastRatio(white, color) >= MIN_TEXT_CONTRAST ? white : base.ink;
  };

  const income = base.income;
  const expense = base.expense;
  const warning = base.warning;
  const surfaceForSoft = base.surface;
  const softAmount = mode === 'dark' ? 0.18 : 0.12;

  return {
    ...base,
    mode,
    amoled: Boolean(amoled && mode === 'dark'),
    primary,
    onPrimary,
    focal,
    onFocal,
    onIncome: onSemantic(income, '#062A16'),
    onExpense: onSemantic(expense, '#3B0A08'),
    onWarning: onSemantic(warning, '#2A1900'),
    incomeSoft: mixHex(income, surfaceForSoft, softAmount),
    expenseSoft: mixHex(expense, surfaceForSoft, softAmount),
    warningSoft: mixHex(warning, surfaceForSoft, softAmount),
    pressed: mixHex(base.ink, base.canvas, mode === 'dark' ? 0.08 : 0.06),
    ripple: hexToRgba(base.ink, 0.08),
    scrim: hexToRgba('#000000', mode === 'dark' ? 0.58 : 0.4),
    secondary: tonal.secondary,
    onSecondary: tonal.onSecondary,
    secondaryContainer: tonal.secondaryContainer,
    onSecondaryContainer: tonal.onSecondaryContainer,
    tertiary: tonal.tertiary,
    onTertiary: tonal.onTertiary,
    tertiaryContainer: tonal.tertiaryContainer,
    onTertiaryContainer: tonal.onTertiaryContainer,
  };
}

/* --------------------------------- Spacing ---------------------------------- */

/** DESIGN.md §03 spacing vocabulary. */
export const designSpace = {
  none: 0,
  micro: 2,
  tight: 4,
  related: 8,
  item: 12,
  block: 16,
  roomy: 20,
  section: 24,
  wide: 28,
  break: 32,
  empty: 48,
} as const;

export type DesignSpaceToken = keyof typeof designSpace;

/* ---------------------------------- Shape ----------------------------------- */

export interface DesignShape {
  focalPanel: number;
  panel: number;
  input: number;
  sheetTop: number;
  dialog: number;
  chip: number;
  track: number;
  categoryTile: number;
}

const ROUND_SHAPE: DesignShape = {
  focalPanel: 24,
  panel: 16,
  input: 12,
  sheetTop: 28,
  dialog: 24,
  chip: 999,
  track: 999,
  categoryTile: 12,
};

const BOXY_SHAPE: DesignShape = {
  focalPanel: 12,
  panel: 8,
  input: 8,
  sheetTop: 12,
  dialog: 12,
  chip: 8,
  track: 4,
  categoryTile: 8,
};

export function designShapeFor(cornerStyle: 'round' | 'boxy' | undefined): DesignShape {
  return cornerStyle === 'boxy' ? BOXY_SHAPE : ROUND_SHAPE;
}

export const designShape = { round: ROUND_SHAPE, boxy: BOXY_SHAPE } as const;

/* ------------------------------- Typography --------------------------------- */

export type DesignTypeRole =
  | 'display'
  | 'amountEntry'
  | 'metric'
  | 'title'
  | 'section'
  | 'body'
  | 'row'
  | 'money'
  | 'action'
  | 'meta'
  | 'caption';

export interface DesignTypeMetric {
  fontSize: number;
  lineHeight: number;
  weight: keyof FontFamilies;
  numeric: boolean;
}

/** DESIGN.md §04 type roles (size / leading / weight). */
export const designTypeMetrics: Record<DesignTypeRole, DesignTypeMetric> = {
  display: { fontSize: 36, lineHeight: 44, weight: 'bold', numeric: true },
  amountEntry: { fontSize: 32, lineHeight: 40, weight: 'semibold', numeric: true },
  metric: { fontSize: 24, lineHeight: 32, weight: 'bold', numeric: true },
  title: { fontSize: 22, lineHeight: 28, weight: 'bold', numeric: false },
  section: { fontSize: 18, lineHeight: 24, weight: 'semibold', numeric: false },
  body: { fontSize: 16, lineHeight: 24, weight: 'regular', numeric: false },
  row: { fontSize: 16, lineHeight: 22, weight: 'medium', numeric: false },
  money: { fontSize: 16, lineHeight: 22, weight: 'semibold', numeric: true },
  action: { fontSize: 14, lineHeight: 20, weight: 'semibold', numeric: false },
  meta: { fontSize: 13, lineHeight: 18, weight: 'regular', numeric: false },
  caption: { fontSize: 12, lineHeight: 16, weight: 'medium', numeric: true },
};

export const DESIGN_TYPE_ROLES = Object.keys(designTypeMetrics) as DesignTypeRole[];

/** Fresh-install default typeface (DESIGN.md §04). */
export const DESIGN_DEFAULT_FONT_ID = 'manrope';

const TABULAR: TextStyle['fontVariant'] = ['tabular-nums'];

/**
 * Builds the contract type roles from the active family's real loaded faces.
 * `scale` is the app's text-size multiplier; the OS font scale still applies
 * on top through React Native's default `allowFontScaling`.
 */
export function buildDesignTypography(
  families: FontFamilies,
  scale = 1,
): Record<DesignTypeRole, TextStyle> {
  const result = {} as Record<DesignTypeRole, TextStyle>;
  for (const role of DESIGN_TYPE_ROLES) {
    const metric = designTypeMetrics[role];
    result[role] = {
      fontFamily: families[metric.weight],
      fontSize: Math.round(metric.fontSize * scale),
      lineHeight: Math.round(metric.lineHeight * scale),
      letterSpacing: 0,
      ...(metric.numeric ? { fontVariant: TABULAR } : null),
    };
  }
  return result;
}

/* --------------------------------- Motion ----------------------------------- */

/** DESIGN.md §10 interaction timings (ms). Reduced motion collapses to 0. */
export const designMotion = {
  touchDown: 0,
  state: 120,
  disclosure: 180,
  sheetIn: 260,
  sheetOut: 200,
  reduced: 0,
} as const;

/* ------------------------------ Component sizes ----------------------------- */

/** Shared component sizes from DESIGN.md §04–§12. */
export const designSizes = {
  touchTarget: 48,
  buttonPrimary: 52,
  buttonSecondary: 48,
  buttonPaddingPrimary: 20,
  buttonPaddingSecondary: 16,
  field: 52,
  fieldHorizontalInset: 16,
  appBar: 56,
  navBar: 72,
  addDiameter: 56,
  ledgerIcon: 40,
  ledgerRowOneLine: 56,
  ledgerRowTwoLine: 68,
  ledgerRowCompactTwoLine: 60,
  ledgerRowGap: 12,
  ledgerLabelMinWidth: 96,
  sheetHandleWidth: 32,
  sheetHandleHeight: 4,
  sheetHandleTopGap: 8,
  sheetHandleBottomGap: 12,
  sheetMaxHeightRatio: 0.85,
  sheetContentPadding: 16,
  dialogMaxWidth: 400,
  dialogSideClearance: 24,
  dialogPadding: 24,
  chipVisualHeight: 32,
  chipSlotHeight: 48,
  chipGap: 8,
  segmentHeight: 48,
  progressTrack: 8,
  chartHeightPhone: 184,
  chartHeightWide: 224,
  sparklineHeight: 48,
  chartLegendGap: 16,
  iconInline: 16,
  iconRow: 20,
  iconToolbar: 24,
  iconFab: 28,
  focusRing: 2,
} as const;

/* ----------------------------- Responsive layout ---------------------------- */

export interface DesignLayout {
  width: number;
  /** Outer gutter per side. */
  gutter: number;
  /** Default gap between independent sections. */
  sectionGap: number;
  /** Interior padding for the focal panel. */
  focalPadding: number;
  /** Whether two related metrics may sit side by side. */
  pairAllowed: boolean;
  pairMinWidth: number;
  pairGap: number;
  /** Maximum combined content width. */
  maxContentWidth: number;
  /** Centered reading column cap (600–839 dp) or null. */
  readingColumn: number | null;
  /** Wide list/detail layout is available. */
  wide: boolean;
  masterMin: number;
  masterMax: number;
  detailMin: number;
  masterGap: number;
}

export const DESIGN_MAX_WIDTH = 1120;
export const DESIGN_READING_COLUMN = 640;
export const DESIGN_PAIR_MIN_WIDTH = 156;
export const DESIGN_PAIR_GAP = 12;

/** DESIGN.md §03 responsive gutter/section/focal rules. */
export function layoutForWidth(width: number): DesignLayout {
  const w = Number.isFinite(width) && width > 0 ? width : 392;
  let gutter: number;
  let sectionGap: number;
  let focalPadding: number;
  let pairAllowed: boolean;
  let readingColumn: number | null = null;
  let wide = false;

  if (w < 360) {
    gutter = 12;
    sectionGap = 20;
    focalPadding = 16;
    pairAllowed = false;
  } else if (w < 480) {
    gutter = 16;
    sectionGap = 24;
    focalPadding = 20;
    pairAllowed = true;
  } else if (w < 600) {
    gutter = 20;
    sectionGap = 24;
    focalPadding = 20;
    pairAllowed = true;
  } else if (w < 840) {
    gutter = 24;
    sectionGap = 28;
    focalPadding = 24;
    pairAllowed = true;
    readingColumn = DESIGN_READING_COLUMN;
  } else {
    gutter = 32;
    sectionGap = 32;
    focalPadding = 24;
    pairAllowed = true;
    wide = true;
  }

  return {
    width: w,
    gutter,
    sectionGap,
    focalPadding,
    pairAllowed,
    pairMinWidth: DESIGN_PAIR_MIN_WIDTH,
    pairGap: DESIGN_PAIR_GAP,
    maxContentWidth: DESIGN_MAX_WIDTH,
    readingColumn,
    wide,
    masterMin: 320,
    masterMax: 400,
    detailMin: 360,
    masterGap: 24,
  };
}

/**
 * Whether a metric pair still fits at this width and text scale. Each value
 * needs 156 usable dp including padding plus the 12 dp gap; stack above 1.2
 * text scale.
 */
export function canUseMetricPair(
  layout: DesignLayout,
  contentWidth: number,
  effectiveTextScale = 1,
): boolean {
  return layout.pairAllowed && effectiveTextScale <= 1.2 && contentWidth >= layout.pairMinWidth * 2 + layout.pairGap;
}

/** Text-size preference multiplier (matches the existing default/large/xlarge setting). */
export function fontScaleFactor(setting: 'default' | 'large' | 'xlarge' | undefined): number {
  if (setting === 'large') return 1.08;
  if (setting === 'xlarge') return 1.16;
  return 1;
}
