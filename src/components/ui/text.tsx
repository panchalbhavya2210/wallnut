import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import { useTheme } from '@/theme/theme';
import type { TypographyVariant } from '@/theme/typography';
import { useMoney } from '@/hooks/useMoney';

export type TextTone =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'positive'
  | 'negative'
  | 'warning'
  | 'accent'
  | 'inverse';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  /**
   * @deprecated DESIGN.md §04 forbids uppercase, letter-spaced section labels.
   * Kept for API compatibility; it no longer transforms text.
   */
  uppercase?: boolean;
}

/** Typography-aware Text. Every string in the app goes through this. */
export function AppText({ variant = 'body', tone = 'primary', style, uppercase: _uppercase, ...rest }: AppTextProps) {
  const theme = useTheme();
  const color = toneColor(tone, theme);
  return (
    <Text
      {...rest}
      style={[
        theme.typography[variant],
        { color, letterSpacing: 0 },
        style,
      ]}
    />
  );
}

function toneColor(tone: TextTone, theme: ReturnType<typeof useTheme>): string {
  const c = theme.design.color;
  switch (tone) {
    case 'secondary':
      return c.mutedInk;
    case 'muted':
      return c.mutedInk;
    case 'positive':
      return c.income;
    case 'negative':
      return c.expense;
    case 'warning':
      return c.warning;
    case 'accent':
      return c.primary;
    case 'inverse':
      return theme.design.color.canvas;
    case 'primary':
    default:
      return c.ink;
  }
}

export interface MoneyTextProps extends Omit<TextProps, 'children'> {
  amount: number; // signed minor units
  variant?: TypographyVariant;
  /**
   * auto → expense colour for negative, income colour for positive (sign-driven);
   * positive-negative → income when >= 0 (for deltas);
   * neutral/secondary/muted → fixed colours;
   * positive/negative → force the semantic colour regardless of sign.
   */
  tone?: 'auto' | 'positive-negative' | 'neutral' | 'muted' | 'secondary' | 'positive' | 'negative';
  /** Show an explicit + / − sign. Defaults to true for signed display. */
  showSign?: boolean;
  compact?: boolean;
  absolute?: boolean;
  /** Render the currency symbol. */
  showSymbol?: boolean;
}

/**
 * The single way money is rendered. Applies the contract money role (tabular
 * figures, true minus signs), semantic colours and Privacy Mode masking at the
 * formatting chokepoint. In privacy mode it announces "Amount hidden" and
 * never exposes a sign-derived colour.
 */
export function MoneyText({
  amount,
  variant = 'money',
  tone = 'auto',
  showSign,
  compact,
  absolute,
  showSymbol = true,
  style,
  accessibilityLabel,
  ...rest
}: MoneyTextProps) {
  const theme = useTheme();
  const money = useMoney();
  const c = theme.design.color;

  const text = money.format(amount, {
    sign: showSign === false ? 'never' : showSign === true ? 'always' : 'auto',
    compact,
    absolute,
    showSymbol,
  });
  // True minus sign for visual polish.
  const display = text.replace(/^-/, '−');

  let color: string = c.ink;
  if (money.hidden) {
    // Never leak direction or value through colour, size or spoken label.
    color = c.mutedInk;
  } else if (tone === 'auto') {
    if (amount < 0) color = c.expense;
    else if (amount > 0) color = c.income;
  } else if (tone === 'positive-negative') {
    color = amount >= 0 ? c.income : c.expense;
  } else if (tone === 'positive') {
    color = c.income;
  } else if (tone === 'negative') {
    color = c.expense;
  } else if (tone === 'muted' || tone === 'secondary') {
    color = c.mutedInk;
  }

  return (
    <Text
      {...rest}
      accessibilityLabel={money.hidden ? 'Amount hidden' : accessibilityLabel}
      style={[theme.design.type[variant as keyof typeof theme.design.type] ?? theme.typography[variant], { color }, style]}>
      {display}
    </Text>
  );
}

/** Section/supporting label — sentence case per DESIGN.md §04. */
export function SectionLabel({ children, style, tone = 'muted' }: { children: React.ReactNode; style?: TextStyle; tone?: TextTone }) {
  return (
    <AppText variant="meta" tone={tone} style={style}>
      {children}
    </AppText>
  );
}
