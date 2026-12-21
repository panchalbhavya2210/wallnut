import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { AppText } from './text';
import { PrivacyBoundary } from './primitives';

/**
 * Shared chart frame (§09): fixed 184 dp plot height on phones / 224 dp on
 * wide screens, stable readout above the chart, 16 dp gap before the legend,
 * an accessible data list and optional previous/next controls. Privacy Mode
 * masks the entire plot.
 */
export function ChartFrame({
  title,
  value,
  comparison,
  readout,
  children,
  legend,
  dataList,
  controls,
  height,
  style,
  accessibilityLabel,
  maskInPrivacy = true,
}: {
  title?: string;
  value?: React.ReactNode;
  comparison?: React.ReactNode;
  /** Selected date / amount / comparison readout shown above the chart. */
  readout?: React.ReactNode;
  children: React.ReactNode;
  legend?: React.ReactNode;
  /** Accessible non-visual data table/list alternative. */
  dataList?: React.ReactNode;
  /** Previous/next point controls (accessible alternative to scrub gestures). */
  controls?: React.ReactNode;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  maskInPrivacy?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const plotHeight = height ?? (layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone);

  const plot = (
    <View style={{ height: plotHeight, minHeight: plotHeight }}>{children}</View>
  );

  return (
    <View style={[{ gap: d.space.related }, style]}>
      {title || value || comparison ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: d.space.item }}>
          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
            {title ? (
              <AppText variant="action" style={{ color: d.color.mutedInk }}>
                {title}
              </AppText>
            ) : null}
            {typeof value === 'string' || typeof value === 'number' ? (
              <AppText variant="metric" style={{ color: d.color.ink }}>
                {value}
              </AppText>
            ) : (
              value
            )}
          </View>
          {comparison ? <View style={{ flexShrink: 0 }}>{comparison}</View> : null}
        </View>
      ) : null}

      {readout ? (
        <View accessible accessibilityLiveRegion="polite" style={{ minHeight: 20 }}>
          {typeof readout === 'string' ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {readout}
            </AppText>
          ) : (
            readout
          )}
        </View>
      ) : null}

      {maskInPrivacy ? (
        <PrivacyBoundary
          label={accessibilityLabel ? `${accessibilityLabel} hidden` : 'Chart hidden while amounts are masked'}
          fallback={
            <View
              style={{
                height: plotHeight,
                borderRadius: d.shape.panel,
                backgroundColor: d.color.mutedSurface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Amounts hidden
              </AppText>
            </View>
          }>
          {plot}
        </PrivacyBoundary>
      ) : (
        plot
      )}

      {controls ? <View style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>{controls}</View> : null}
      {legend ? <View style={{ marginTop: d.size.chartLegendGap - d.space.related }}>{legend}</View> : null}
      {dataList}
    </View>
  );
}

/** Legend row: swatch/name/amount/share — use inside ChartFrame legend. */
export function ChartLegendRow({
  color,
  name,
  amount,
  share,
  dashed,
}: {
  color: string;
  name: string;
  amount?: React.ReactNode;
  share?: string;
  dashed?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      accessible
      accessibilityLabel={[name, share].filter(Boolean).join(', ')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.related,
        minHeight: 28,
      }}>
      {dashed ? (
        <View style={{ width: 16, height: 2, borderTopWidth: 2, borderStyle: 'dashed', borderColor: color }} />
      ) : (
        <View style={{ width: 10, height: 10, borderRadius: dashed ? 2 : 5, backgroundColor: color }} />
      )}
      <AppText variant="meta" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
        {name}
      </AppText>
      {share ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {share}
        </AppText>
      ) : null}
      {amount}
    </View>
  );
}
