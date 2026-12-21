import type { TextStyle } from 'react-native';

import { buildDesignTypography, type DesignTypeRole } from './design';
import { DEFAULT_FONT_ID, FONT_OPTIONS, fontFamiliesFor, type FontFamilies } from './fonts';
import type { M3TypeRole } from './m3';

/**
 * Wallnut type roles.
 *
 * `DESIGN.md` §04 is the source of truth (`theme.design.type` / new code).
 * The legacy variant names below are mapped onto those contract roles so
 * every existing screen inherits the new scale without per-screen edits:
 *
 *  - caption → meta (supporting text), captionMedium → caption (small label)
 *  - titleSmall → section, bodyMedium → row, label → action
 *  - numeric* → display / metric / money with tabular figures
 *
 * Existing code should migrate to `theme.design.type.<role>` as screens are
 * touched; do not add new uses of legacy variants.
 */

export type LegacyTypographyVariant =
  | 'display'
  | 'headline'
  | 'title'
  | 'titleSmall'
  | 'body'
  | 'bodyMedium'
  | 'bodySmall'
  | 'caption'
  | 'captionMedium'
  | 'label'
  | 'overline'
  | 'numericLarge'
  | 'numericMedium'
  | 'numericSmall'
  | 'numericBody'
  | 'numericCaption';

export type TypographyVariant = LegacyTypographyVariant | M3TypeRole | DesignTypeRole;

export type AppTypography = Record<TypographyVariant, TextStyle>;

export function buildTypography(families: FontFamilies, factor = 1): AppTypography {
  const t = buildDesignTypography(families, factor);
  return {
    // Contract roles (also available via theme.design.type)
    ...t,

    // Legacy aliases
    display: t.display,
    headline: t.metric,
    title: t.title,
    titleSmall: t.section,
    body: t.body,
    bodyMedium: t.row,
    bodySmall: t.meta,
    caption: t.meta,
    captionMedium: t.caption,
    label: t.action,
    overline: t.caption,
    numericLarge: t.display,
    numericMedium: t.metric,
    numericSmall: t.money,
    numericBody: t.money,
    numericCaption: t.caption,

    // M3 role aliases kept for compatibility
    displayLarge: t.display,
    displayMedium: t.display,
    displaySmall: t.display,
    headlineLarge: t.title,
    headlineMedium: t.title,
    headlineSmall: t.section,
    titleLarge: t.title,
    titleMedium: t.row,
    bodyLarge: t.body,
    labelLarge: t.action,
    labelMedium: t.caption,
    labelSmall: t.caption,
  };
}

/** Manrope-based default — keeps direct imports working when no theme is present. */
export const typography = buildTypography(fontFamiliesFor(DEFAULT_FONT_ID));

export { DEFAULT_FONT_ID, FONT_OPTIONS };
export type { FontFamilies };
