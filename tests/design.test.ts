import { describe, expect, it } from 'vitest';

import {
  DESIGN_AMOLED_OVERRIDES,
  DESIGN_DARK_COLORS,
  DESIGN_DEFAULT_FONT_ID,
  DESIGN_LIGHT_COLORS,
  MIN_GRAPHIC_CONTRAST,
  MIN_TEXT_CONTRAST,
  buildDesignColors,
  buildDesignTypography,
  canUseMetricPair,
  contrastRatio,
  designMotion,
  designShape,
  designShapeFor,
  designSizes,
  designSpace,
  designTypeMetrics,
  ensureAccessiblePair,
  fallbackColors,
  fontScaleFactor,
  layoutForWidth,
  type DesignTypeRole,
} from '@/theme/design';
import { accents, type AccentName } from '@/theme/colors';
import { buildThemeColors } from '@/theme/palette';
import type { FontFamilies } from '@/theme/fonts';

const ACCENT_NAMES = Object.keys(accents) as AccentName[];

describe('DESIGN.md contract tokens', () => {
  it('uses the exact §05 fallback palette roles', () => {
    expect(DESIGN_LIGHT_COLORS).toMatchObject({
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
    });
    expect(DESIGN_DARK_COLORS).toMatchObject({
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
    });
  });

  it('applies AMOLED canvas/surface overrides in dark mode only', () => {
    expect(fallbackColors('dark', true)).toMatchObject(DESIGN_AMOLED_OVERRIDES);
    expect(fallbackColors('light', true).canvas).toBe(DESIGN_LIGHT_COLORS.canvas);
  });

  it('resolves the default fresh palette to the contract botanical roles', () => {
    const light = buildDesignColors({ mode: 'light', accent: 'botanical', palette: 'wallnut' });
    expect(light.primary).toBe(DESIGN_LIGHT_COLORS.primary);
    expect(light.onPrimary).toBe(DESIGN_LIGHT_COLORS.onPrimary);
    expect(light.focal).toBe(DESIGN_LIGHT_COLORS.focal);
    expect(light.onFocal).toBe(DESIGN_LIGHT_COLORS.onFocal);
    const dark = buildDesignColors({ mode: 'dark', accent: 'botanical', palette: 'wallnut' });
    expect(dark.primary).toBe(DESIGN_DARK_COLORS.primary);
    expect(dark.focal).toBe(DESIGN_DARK_COLORS.focal);
  });

  it('maps all existing accents and both palettes into accessible primary/focal pairs', () => {
    // The repository ships 20 accent names (botanical + magenta/indigo set + neon set).
    expect(ACCENT_NAMES).toHaveLength(20);
    for (const mode of ['light', 'dark'] as const) {
      for (const accent of ACCENT_NAMES) {
        for (const palette of ['wallnut', 'material'] as const) {
          const colors = buildDesignColors({ mode, accent, palette });
          expect(contrastRatio(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(colors.onFocal, colors.focal)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(colors.ink, colors.canvas)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(colors.ink, colors.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(colors.mutedInk, colors.canvas)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(contrastRatio(colors.mutedInk, colors.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(colors.income).toBe(mode === 'dark' ? DESIGN_DARK_COLORS.income : DESIGN_LIGHT_COLORS.income);
          expect(colors.expense).toBe(mode === 'dark' ? DESIGN_DARK_COLORS.expense : DESIGN_LIGHT_COLORS.expense);
          expect(colors.warning).toBe(mode === 'dark' ? DESIGN_DARK_COLORS.warning : DESIGN_LIGHT_COLORS.warning);
        }
      }
    }
  });

  it('keeps semantic money colours identical across palettes and modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      const material = buildThemeColors({ mode, accent: 'indigo', palette: 'material', deviceSeed: '#7C4DFF' });
      const classic = buildThemeColors({ mode, accent: 'indigo', palette: 'wallnut' });
      expect(material.positive).toBe(classic.positive);
      expect(material.negative).toBe(classic.negative);
      expect(material.warning).toBe(classic.warning);
      expect(material.design.income).toBe(classic.design.income);
    }
  });

  it('validates contrast pairs and falls back to both roles together', () => {
    expect(ensureAccessiblePair('#FFFFFF', '#000000', { fg: '#000000', bg: '#FFFFFF' })).toEqual({ fg: '#FFFFFF', bg: '#000000' });
    expect(ensureAccessiblePair('#777777', '#888888', { fg: '#FFFFFF', bg: '#000000' })).toEqual({ fg: '#FFFFFF', bg: '#000000' });
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
  });

  it('maps legacy theme tokens onto the contract roles', () => {
    const light = buildThemeColors({ mode: 'light', accent: 'botanical', palette: 'wallnut' });
    expect(light.background).toBe(DESIGN_LIGHT_COLORS.canvas);
    expect(light.surface).toBe(DESIGN_LIGHT_COLORS.surface);
    expect(light.text).toBe(DESIGN_LIGHT_COLORS.ink);
    expect(light.positive).toBe(DESIGN_LIGHT_COLORS.income);
    expect(light.negative).toBe(DESIGN_LIGHT_COLORS.expense);
    expect(light.inputBackground).toBe(DESIGN_LIGHT_COLORS.mutedSurface);
    expect(light.m3.surface).toBe(light.background);
    expect(light.m3.onSurface).toBe(light.text);
    const amoled = buildThemeColors({ mode: 'dark', accent: 'botanical', palette: 'wallnut', amoled: true });
    expect(amoled.background).toBe('#000000');
    expect(amoled.surface).toBe('#121614');
  });

  it('defines the exact §04 typography roles and scales from loaded faces', () => {
    const expected: Record<DesignTypeRole, [number, number]> = {
      display: [36, 44],
      amountEntry: [32, 40],
      metric: [24, 32],
      title: [22, 28],
      section: [18, 24],
      body: [16, 24],
      row: [16, 22],
      money: [16, 22],
      action: [14, 20],
      meta: [13, 18],
      caption: [12, 16],
    };
    for (const [role, [size, leading]] of Object.entries(expected)) {
      const metric = designTypeMetrics[role as DesignTypeRole];
      expect(metric.fontSize).toBe(size);
      expect(metric.lineHeight).toBe(leading);
    }
    const families: FontFamilies = {
      regular: 'Manrope_400Regular',
      medium: 'Manrope_500Medium',
      semibold: 'Manrope_600SemiBold',
      bold: 'Manrope_700Bold',
    };
    const type = buildDesignTypography(families);
    expect(type.display.fontFamily).toBe('Manrope_700Bold');
    expect(type.body.fontFamily).toBe('Manrope_400Regular');
    expect(type.money.fontFamily).toBe('Manrope_600SemiBold');
    expect(type.money.fontVariant).toEqual(['tabular-nums']);
    expect(type.display.letterSpacing).toBe(0);
    expect(buildDesignTypography(families, 1.16).display.fontSize).toBe(Math.round(36 * 1.16));
    expect(fontScaleFactor('large')).toBeCloseTo(1.08);
    expect(fontScaleFactor('xlarge')).toBe(1.16);
    expect(fontScaleFactor('default')).toBe(1);
  });

  it('defaults a fresh install to the Manrope family', () => {
    expect(DESIGN_DEFAULT_FONT_ID).toBe('manrope');
  });

  it('matches the §03 responsive gutter/section/focal rules', () => {
    const at320 = layoutForWidth(320);
    expect(at320).toMatchObject({ gutter: 12, sectionGap: 20, focalPadding: 16, pairAllowed: false });
    const at392 = layoutForWidth(392);
    expect(at392).toMatchObject({ gutter: 16, sectionGap: 24, focalPadding: 20, pairAllowed: true });
    const at500 = layoutForWidth(500);
    expect(at500).toMatchObject({ gutter: 20, sectionGap: 24, focalPadding: 20 });
    const at700 = layoutForWidth(700);
    expect(at700).toMatchObject({ gutter: 24, sectionGap: 28, focalPadding: 24, readingColumn: 640 });
    const at900 = layoutForWidth(900);
    expect(at900).toMatchObject({
      gutter: 32,
      sectionGap: 32,
      focalPadding: 24,
      wide: true,
      maxContentWidth: 1120,
      masterMin: 320,
      masterMax: 400,
      detailMin: 360,
      masterGap: 24,
    });
    expect(canUseMetricPair(at392, 360)).toBe(true);
    expect(canUseMetricPair(at392, 296)).toBe(false);
    expect(canUseMetricPair(at320, 340)).toBe(false);
    expect(canUseMetricPair(at392, 360, 1.3)).toBe(false);
  });

  it('uses the §03 spacing vocabulary', () => {
    expect(designSpace).toEqual({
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
    });
  });

  it('uses the §05 shape scale for round and boxy corners', () => {
    expect(designShapeFor('round')).toEqual({
      focalPanel: 24,
      panel: 16,
      input: 12,
      sheetTop: 28,
      dialog: 24,
      chip: 999,
      track: 999,
      categoryTile: 12,
    });
    expect(designShapeFor('boxy')).toEqual({
      focalPanel: 12,
      panel: 8,
      input: 8,
      sheetTop: 12,
      dialog: 12,
      chip: 8,
      track: 4,
      categoryTile: 8,
    });
    expect(designShape.round.focalPanel).toBe(24);
  });

  it('uses the §10 motion timings and component sizes', () => {
    expect(designMotion).toEqual({
      touchDown: 0,
      state: 120,
      disclosure: 180,
      sheetIn: 260,
      sheetOut: 200,
      reduced: 0,
    });
    expect(designSizes.touchTarget).toBe(48);
    expect(designSizes.buttonPrimary).toBe(52);
    expect(designSizes.buttonSecondary).toBe(48);
    expect(designSizes.field).toBe(52);
    expect(designSizes.appBar).toBe(56);
    expect(designSizes.navBar).toBe(72);
    expect(designSizes.addDiameter).toBe(56);
    expect(designSizes.ledgerRowOneLine).toBe(56);
    expect(designSizes.ledgerRowTwoLine).toBe(68);
    expect(designSizes.ledgerRowCompactTwoLine).toBe(60);
    expect(designSizes.sheetMaxHeightRatio).toBe(0.85);
    expect(designSizes.chartHeightPhone).toBe(184);
    expect(designSizes.chartHeightWide).toBe(224);
    expect(designSizes.chipSlotHeight).toBe(48);
    expect(designSizes.chipVisualHeight).toBe(32);
    expect(designSizes.segmentHeight).toBe(48);
    expect(MIN_GRAPHIC_CONTRAST).toBe(3);
  });
});
