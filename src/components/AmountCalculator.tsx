import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { useMoney } from '@/hooks/useMoney';
import { BottomSheet } from './ui/sheets';
import { AppText } from './ui/text';
import { Button } from './ui/controls';
import { currencyInfo, toMinor } from '@/utils/money';
import { evaluateCalculator, formatCalculatorAmount } from '@/utils/calculator';

const ROWS: { token: string; label: string; kind?: 'operator' | 'action' | 'equals' }[][] = [
  [
    { token: 'C', label: 'C', kind: 'action' },
    { token: '(', label: '(', kind: 'action' },
    { token: ')', label: ')', kind: 'action' },
    { token: '/', label: '÷', kind: 'operator' },
  ],
  [
    { token: '7', label: '7' },
    { token: '8', label: '8' },
    { token: '9', label: '9' },
    { token: '*', label: '×', kind: 'operator' },
  ],
  [
    { token: '4', label: '4' },
    { token: '5', label: '5' },
    { token: '6', label: '6' },
    { token: '-', label: '−', kind: 'operator' },
  ],
  [
    { token: '1', label: '1' },
    { token: '2', label: '2' },
    { token: '3', label: '3' },
    { token: '+', label: '+', kind: 'operator' },
  ],
  [
    { token: '0', label: '0' },
    { token: '.', label: '.' },
    { token: 'backspace', label: 'Delete', kind: 'action' },
    { token: '=', label: '=', kind: 'equals' },
  ],
];

/**
 * Inline amount calculator for the expense composer (DESIGN.md §08). It is
 * display arithmetic only — the value is handed back to the normal amount
 * field, then the existing validation and integer-minor-unit write path still
 * apply. Nothing is saved from this sheet.
 */
export function AmountCalculatorSheet({
  visible,
  onClose,
  initialMinor,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  initialMinor: number;
  onApply: (minor: number) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const decimals = currencyInfo(money.currency).decimals;
  const factor = 10 ** decimals;
  // The composer remounts this sheet when it opens (see its `key`), so the
  // initial expression is correct without a state-syncing effect.
  const [expression, setExpression] = useState(() =>
    initialMinor > 0 ? formatCalculatorAmount(initialMinor / factor) : '',
  );

  const result = useMemo(() => evaluateCalculator(expression), [expression]);
  const preview = result.ok ? money.format(toMinor(result.value, decimals)) : null;
  const canApply = result.ok && result.value > 0;

  const press = (token: string) => {
    if (token === 'C') {
      setExpression('');
      return;
    }
    if (token === 'backspace') {
      setExpression((current) => current.slice(0, -1));
      return;
    }
    if (token === '=') {
      if (result.ok) setExpression(formatCalculatorAmount(result.value));
      return;
    }
    setExpression((current) => {
      if (token === '.') {
        const lastNumber = current.split(/[^0-9.]/).pop() ?? '';
        if (lastNumber.includes('.')) return current;
        return `${current}${lastNumber === '' ? '0.' : '.'}`;
      }
      if (['+', '-', '*', '/'].includes(token)) {
        if (current === '') return token === '-' ? '-' : current;
        if (/[+\-*/]$/.test(current)) return `${current.slice(0, -1)}${token}`;
        return `${current}${token}`;
      }
      return `${current}${token}`;
    });
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Amount calculator"
      maxHeightRatio={0.86}
      footer={
        <Button
          label={preview ? `Use ${preview}` : 'Enter a valid expression'}
          fullWidth
          disabled={!canApply}
          onPress={() => {
            if (!canApply) return;
            onApply(toMinor(result.value, decimals));
            setExpression('');
            onClose();
          }}
        />
      }>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
        <View
          style={{
            padding: d.space.block,
            borderRadius: d.shape.panel,
            backgroundColor: d.color.mutedSurface,
            gap: d.space.tight,
          }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ minWidth: '100%' }}>
            <AppText
              variant="body"
              style={{ flex: 1, textAlign: 'right', color: expression ? d.color.ink : d.color.mutedInk }}
              numberOfLines={1}>
              {expression || '0'}
            </AppText>
          </ScrollView>
          <AppText
            variant="metric"
            style={{ textAlign: 'right', color: result.ok ? d.color.ink : d.color.expense }}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {result.ok ? money.format(toMinor(result.value, decimals)) : '—'}
          </AppText>
          {!result.ok && result.error && expression ? (
            <AppText variant="meta" style={{ textAlign: 'right', color: d.color.expense }} accessibilityLiveRegion="polite">
              {result.error}
            </AppText>
          ) : (
            <AppText variant="meta" style={{ textAlign: 'right', color: d.color.mutedInk }}>
              Tip: 450 + 120 × 2 — totals update as you type.
            </AppText>
          )}
        </View>

        <View style={{ gap: d.space.related }}>
          {ROWS.map((row, rowIndex) => (
            <View key={rowIndex} style={{ flexDirection: 'row', gap: d.space.related }}>
              {row.map((key) => {
                const isOperator = key.kind === 'operator';
                const isEquals = key.kind === 'equals';
                const isDelete = key.token === 'backspace';
                const background = isEquals
                  ? d.color.primary
                  : isOperator
                    ? d.color.focal
                    : d.color.mutedSurface;
                const foreground = isEquals ? d.color.onPrimary : isOperator ? d.color.onFocal : d.color.ink;
                return (
                  <Pressable
                    key={key.token}
                    onPress={() => press(key.token)}
                    accessibilityRole="button"
                    accessibilityLabel={isDelete ? 'Delete last digit' : key.label}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 52,
                      borderRadius: d.shape.input,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: pressed ? d.color.pressed : background,
                    })}>
                    {isDelete ? (
                      <Ionicons name="backspace-outline" size={d.size.iconRow} color={foreground} />
                    ) : (
                      <AppText variant="section" style={{ color: foreground }}>
                        {key.label}
                      </AppText>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Decimals follow your currency. The result is applied to the amount field; nothing is saved until you tap Save.
        </AppText>
      </View>
    </BottomSheet>
  );
}
