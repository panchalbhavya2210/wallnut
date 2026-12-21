import React, { useMemo } from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney } from '@/hooks/useMoney';
import { useTheme } from '@/theme/theme';
import { Card, ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { PrivacyBoundary } from '@/components/ui/primitives';
import { BarChart, DonutChart, LineChart, type Point } from '@/components/charts';
import { useChartSettings } from '@/hooks/useChartSettings';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { DEFAULT_SETTINGS, type ChartsSettings } from '@/services/settings.service';

const TREND_OPTIONS = [
  { value: 'line' as const, label: 'Line' },
  { value: 'area' as const, label: 'Area' },
  { value: 'bar' as const, label: 'Bars' },
];

const COLOR_OPTIONS = [
  { value: 'theme' as const, label: 'Theme' },
  { value: 'category' as const, label: 'Category' },
];

const BREAKDOWN_OPTIONS = [
  { value: 'donut' as const, label: 'Donut' },
  { value: 'pie' as const, label: 'Pie' },
];

function LabeledControl({
  label,
  helper,
  children,
}: {
  label: string;
  helper?: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <AppText variant="row" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      {children}
      {helper ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Chart presentation settings — Preferences template (DESIGN.md §06/§08).
 * The preview at the top uses the real chart components, so every change is
 * visible immediately and cannot drift from what the rest of the app renders.
 */
export default function ChartSettingsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const charts = useSettingsStore((state) => state.charts);
  const reduceMotion = useSettingsStore((state) => state.appearance.reduceMotion);
  const update = useSettingsStore((state) => state.update);
  const effective = useChartSettings();
  const set = <K extends keyof ChartsSettings>(key: K, value: ChartsSettings[K]) => update('charts', { [key]: value });

  const previewHeight = layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone;

  const previewPoints = useMemo<Point[]>(
    () => [
      { key: '1', label: 'W1', fullLabel: 'Week 1', value: 8200_00 },
      { key: '2', label: 'W2', fullLabel: 'Week 2', value: 6100_00 },
      { key: '3', label: 'W3', fullLabel: 'Week 3', value: 9400_00 },
      { key: '4', label: 'W4', fullLabel: 'Week 4', value: 7200_00 },
      { key: '5', label: 'W5', fullLabel: 'Week 5', value: 11200_00 },
      { key: '6', label: 'W6', fullLabel: 'Week 6', value: 8800_00 },
    ],
    [],
  );

  const previewSlices = useMemo(
    () =>
      ['Food', 'Travel', 'Home', 'Shopping'].map((label, index) => ({
        id: label,
        label,
        value: [4200, 2800, 1800, 1200][index]!,
        color: theme.chart.categorical[index % theme.chart.categorical.length]!,
      })),
    [theme.chart.categorical],
  );
  const sliceTotal = previewSlices.reduce((sum, slice) => sum + slice.value, 0);
  const trendLabel = charts.trendStyle === 'bar' ? 'Bars' : charts.trendStyle === 'area' ? 'Area' : 'Line';

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Charts"
        subtitle="One visual language for every graph"
        hint={{
          id: 'charts',
          message:
            'These are the defaults for every chart in Wallnut. Individual dashboard widgets can override a few of them from the widget configure sheet; an explicit per-widget choice always wins.',
        }}
      />

      <View style={{ gap: layout.sectionGap }}>
        <Card style={{ gap: d.space.block }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: d.space.related,
            }}>
            <View style={{ flex: 1, minWidth: 140, gap: d.space.micro }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                Preview
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {trendLabel} · {charts.colorSource === 'category' ? 'Category colours' : 'Theme colours'}
              </AppText>
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {effective.showGrid ? 'Grid on' : 'Clean'}
            </AppText>
          </View>

          <PrivacyBoundary
            label="Chart preview hidden while Privacy Mode is on"
            fallback={
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                Preview hidden while Privacy Mode is on.
              </AppText>
            }>
            <View style={{ gap: d.space.block }}>
              {charts.trendStyle === 'bar' ? (
                <BarChart
                  points={previewPoints}
                  height={previewHeight}
                  color={theme.chart.series[0]}
                  compactLabels
                />
              ) : (
                <LineChart
                  points={previewPoints}
                  height={previewHeight}
                  color={theme.chart.series[0]}
                  showArea={charts.trendStyle === 'area'}
                  showAverage={charts.showAverage}
                />
              )}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: d.space.block,
                }}>
                <DonutChart
                  slices={previewSlices}
                  size={104}
                  thickness={16}
                  centerTop="Total"
                  centerBottom={money.format(10_000 * 100, { compact: true })}
                />
                <View style={{ flex: 1, minWidth: 140, gap: d.space.tight }}>
                  {previewSlices.map((slice) => (
                    <View
                      key={slice.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: d.space.related,
                      }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: d.space.related,
                          flexShrink: 1,
                          minWidth: 0,
                        }}>
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: slice.color,
                          }}
                        />
                        <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
                          {slice.label}
                        </AppText>
                      </View>
                      <AppText variant="meta" style={{ color: d.color.ink }}>
                        {money.percent((slice.value / sliceTotal) * 100, 0)}
                      </AppText>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </PrivacyBoundary>
        </Card>

        <ListGroup title="Style">
          <LabeledControl
            label="Trend chart"
            helper="Area is the default: it reads as a trend without hiding the magnitude.">
            <SegmentedControl
              options={TREND_OPTIONS}
              value={charts.trendStyle}
              onChange={(value) => set('trendStyle', value)}
            />
          </LabeledControl>
          <LabeledControl
            label="Colours"
            helper={
              charts.colorSource === 'theme'
                ? 'Charts use the accent palette, so changing the accent restyles every graph.'
                : 'Charts keep each category’s own colour so you can recognise them at a glance.'
            }>
            <SegmentedControl
              options={COLOR_OPTIONS}
              value={charts.colorSource}
              onChange={(value) => set('colorSource', value)}
            />
          </LabeledControl>
          <LabeledControl label="Category breakdown">
            <SegmentedControl
              options={BREAKDOWN_OPTIONS}
              value={charts.breakdownStyle}
              onChange={(value) => set('breakdownStyle', value)}
            />
          </LabeledControl>
        </ListGroup>

        <ListGroup title="Details">
          <SettingSwitch
            title="Grid lines"
            subtitle="Faint horizontal guides behind the data"
            value={charts.showGrid}
            onValueChange={(value) => set('showGrid', value)}
          />
          <SettingSwitch
            title="Average line"
            subtitle="Dashed line where an average is meaningful"
            value={charts.showAverage}
            onValueChange={(value) => set('showAverage', value)}
          />
          <SettingSwitch
            title="Point markers"
            subtitle="Dots on line-chart points"
            value={charts.showMarkers}
            onValueChange={(value) => set('showMarkers', value)}
          />
          <SettingSwitch
            title="Value tooltips"
            subtitle="Tap or scrub a chart to see the exact amount"
            value={charts.showTooltips}
            onValueChange={(value) => set('showTooltips', value)}
          />
          <SettingSwitch
            title="Centre total"
            subtitle="Show the total inside a donut"
            value={charts.showCentreTotal}
            onValueChange={(value) => set('showCentreTotal', value)}
          />
        </ListGroup>

        <ListGroup title="Motion & density">
          <SettingSwitch
            title="Animate charts"
            subtitle={
              reduceMotion
                ? 'Off because Reduce motion is enabled in Appearance'
                : 'Reveal charts with a short fade — never a bouncing bar'
            }
            value={charts.animate && !reduceMotion}
            onValueChange={(value) => set('animate', value)}
          />
          <LabeledControl
            label="Point budget"
            helper="Longer series are sampled evenly (first and last always kept) so a one-year daily chart never turns into hundreds of SVG nodes. 120 is the right balance for a phone.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {([60, 120, 240] as const).map((value) => (
                <Chip
                  key={value}
                  label={`${value} points`}
                  selected={charts.maxPoints === value}
                  onPress={() => set('maxPoints', value)}
                />
              ))}
            </View>
          </LabeledControl>
        </ListGroup>

        <View style={{ gap: d.space.related }}>
          <Button
            label="Reset chart settings"
            variant="secondary"
            onPress={() => {
              update('charts', DEFAULT_SETTINGS.charts);
              toast.success('Chart settings reset');
            }}
            style={{ alignSelf: 'flex-start' }}
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Dashboard widgets can still override the chart type and average line from their own configure sheet.
          </AppText>
        </View>
      </View>
    </ScrollScreen>
  );
}
