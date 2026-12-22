import React, { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { useTheme } from '@/theme/theme';
import { useMoney } from '@/hooks/useMoney';
import type { AutopsyWaterfallStep } from '@/utils/autopsy';
import { AppText } from './ui/text';

/**
 * Waterfall chart for the Financial Autopsy: usual savings → each contributing
 * factor (income and category impacts on savings) → this cycle's savings.
 * Built from measured Views so typography and theme tokens apply everywhere;
 * bars are tappable and carry spoken labels. Designed to sit inside ChartFrame
 * (which masks the whole plot in Privacy Mode and supplies the data list).
 */
export function WaterfallChart({
  steps,
  height = 184,
  selectedKey,
  onSelect,
}: {
  steps: AutopsyWaterfallStep[];
  height?: number;
  selectedKey?: string | null;
  onSelect?: (key: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const [width, setWidth] = useState(0);
  const labelHeight = 40;
  const plotHeight = Math.max(60, height - labelHeight);
  const topPad = 8;
  const bottomPad = 8;

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  if (steps.length === 0) return null;

  const values = steps.flatMap((step) => [step.startValue, step.endValue, 0]);
  let domainMin = Math.min(...values);
  let domainMax = Math.max(...values);
  if (domainMin === domainMax) {
    domainMin -= 1;
    domainMax += 1;
  }
  const span = domainMax - domainMin;
  domainMin -= span * 0.08;
  domainMax += span * 0.08;

  const range = domainMax - domainMin;
  const innerHeight = plotHeight - topPad - bottomPad;
  const yFor = (value: number) => topPad + ((domainMax - value) / range) * innerHeight;

  const slotWidth = width > 0 ? width / steps.length : 0;
  const gap = Math.min(d.space.related, slotWidth * 0.22);
  const barWidth = Math.max(8, Math.min(slotWidth - gap, 44));

  const shortLabel = (step: AutopsyWaterfallStep): string => {
    if (step.kind === 'start') return 'Usual';
    if (step.kind === 'end') return 'Now';
    if (step.kind === 'other') return 'Other';
    const clean = step.label.replace(' & Dining', '').replace(' & Utilities', '');
    return clean.length > 8 ? `${clean.slice(0, 7)}…` : clean;
  };

  const barColor = (step: AutopsyWaterfallStep): string => {
    if (step.kind === 'start' || step.kind === 'end') {
      return step.endValue < 0 ? d.color.expense : d.color.primary;
    }
    if (step.impact === 0) return d.color.mutedInk;
    return step.impact >= 0 ? d.color.income : d.color.expense;
  };

  const barTop = (step: AutopsyWaterfallStep) => Math.min(yFor(step.startValue), yFor(step.endValue));
  const barHeight = (step: AutopsyWaterfallStep) =>
    Math.max(2, Math.abs(yFor(step.startValue) - yFor(step.endValue)));

  const zeroY = yFor(0);
  const zeroVisible = domainMin <= 0 && domainMax >= 0;

  return (
    <View style={{ height, width: '100%' }} onLayout={onLayout}>
      {width > 0 ? (
        <View style={{ height, width }}>
          {zeroVisible ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: zeroY,
                height: StyleSheet.hairlineWidth,
                backgroundColor: d.color.outline,
              }}
            />
          ) : null}

          {steps.map((step, index) => {
            const next = steps[index + 1];
            const x = index * slotWidth + (slotWidth - barWidth) / 2;
            if (!next) return null;
            const connectorValue = step.kind === 'factor' || step.kind === 'other' ? step.endValue : step.endValue;
            const connectorY = yFor(connectorValue);
            const nextX = (index + 1) * slotWidth + (slotWidth - barWidth) / 2;
            const lineLeft = x + barWidth;
            const lineWidth = Math.max(0, nextX - lineLeft);
            if (lineWidth <= 0) return null;
            return (
              <View
                key={`connector-${step.key}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: lineLeft,
                  top: connectorY,
                  width: lineWidth,
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: d.color.divider,
                }}
              />
            );
          })}

          {steps.map((step, index) => {
            const selected = selectedKey === step.key;
            const color = barColor(step);
            const x = index * slotWidth + (slotWidth - barWidth) / 2;
            const top = barTop(step);
            const barH = barHeight(step);
            const spokenImpact =
              step.kind === 'factor' || step.kind === 'other'
                ? `, ${step.impact >= 0 ? 'plus' : 'minus'} ${money.format(Math.abs(step.impact), { sign: 'never' })}`
                : `, ${money.format(step.endValue)}`;
            const label = `${step.label}${spokenImpact}`;
            const bar = (
              <View
                style={{
                  position: 'absolute',
                  left: x,
                  top,
                  width: barWidth,
                  height: barH,
                  borderRadius: Math.min(d.shape.input, barH / 2),
                  backgroundColor: color,
                  borderWidth: selected ? 2 : 0,
                  borderColor: d.color.ink,
                  opacity: selectedKey && !selected ? 0.72 : 1,
                }}
              />
            );
            return (
              <React.Fragment key={step.key}>
                {onSelect ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected }}
                    onPress={() => onSelect(step.key)}
                    style={{ position: 'absolute', left: index * slotWidth, top: 0, width: slotWidth, height: plotHeight }}>
                    {bar}
                  </Pressable>
                ) : (
                  bar
                )}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: index * slotWidth,
                    top: plotHeight + d.space.tight,
                    width: slotWidth,
                    height: labelHeight - d.space.tight,
                    alignItems: 'center',
                  }}>
                  <AppText
                    variant="meta"
                    numberOfLines={2}
                    style={{
                      color: selected ? d.color.ink : d.color.mutedInk,
                      textAlign: 'center',
                    }}>
                    {shortLabel(step)}
                  </AppText>
                </View>
              </React.Fragment>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
