import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { ListGroup, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { ChartFrame, ChartLegendRow } from '@/components/ui/chart-frame';
import { LineChart } from '@/components/charts';
import { confirm } from '@/components/ui/confirm';
import { SandboxCompareRow, SandboxEventRow, SandboxWarningBanners } from '@/components/SandboxParts';
import { toast } from '@/stores/ui.store';
import { deleteSandboxScenario, getSandboxDetail } from '@/services/financial-simulation.service';
import { compareSandbox, SANDBOX_HORIZONS, type SandboxHorizon } from '@/utils/sandbox';

/**
 * Financial Sandbox scenario detail (DESIGN.md Analysis template):
 * horizon selector → focal monthly savings vs current path → warnings →
 * comparison rows → baseline-vs-scenario projection chart → event timeline.
 */
export default function SandboxScenarioScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const params = useLocalSearchParams<{ id?: string }>();
  const scenarioId = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] : '';
  const [horizon, setHorizon] = useState<SandboxHorizon>(12);
  const [deleting, setDeleting] = useState(false);

  const query = useQuery(
    () => (scenarioId ? getSandboxDetail(scenarioId) : Promise.resolve(null)),
    [scenarioId],
    {
      scopes: ['sandbox', 'accounts', 'transactions', 'budgets', 'recurring', 'goals', 'settings'],
      name: 'sandbox.detail',
    },
  );

  const data = query.data;
  const baseline = data?.baseline ?? null;
  const scenario = data?.scenario ?? null;

  const comparison = useMemo(
    () => (baseline && scenario ? compareSandbox(baseline, scenario.events, horizon) : null),
    [baseline, scenario, horizon],
  );

  const chartModel = useMemo(() => {
    if (!comparison) return null;
    const makePoints = (points: typeof comparison.simulated.points) =>
      points.map((point) => ({
        key: `m${point.month}`,
        label: point.month === 0 ? 'Now' : `M${point.month}`,
        fullLabel: point.month === 0 ? 'Today' : `After ${point.month} month${point.month === 1 ? '' : 's'}`,
        value: point.netWorth,
      }));
    return {
      points: makePoints(comparison.simulated.points),
      comparisonPoints: makePoints(comparison.baseline.points),
    };
  }, [comparison]);

  const editScenario = () => {
    if (!scenario) return;
    router.push(`/sandbox/new?id=${encodeURIComponent(scenario.id)}` as never);
  };

  const removeScenario = async () => {
    if (!scenario) return;
    setDeleting(true);
    try {
      const ok = await confirm({
        title: `Delete ${scenario.name}?`,
        message: 'This removes the saved scenario only. Your ledger, accounts, budgets and goals are never changed by the sandbox.',
        confirmLabel: 'Delete scenario',
        tone: 'danger',
      });
      if (!ok) return;
      await deleteSandboxScenario(scenario.id);
      toast.show('Scenario deleted');
      router.replace('/sandbox' as never);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete this scenario');
    } finally {
      setDeleting(false);
    }
  };

  if (query.loading && !data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Scenario" />
        <LoadingBlock label="Running the projection…" />
      </ScrollScreen>
    );
  }
  if (query.error && !data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Scenario" />
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }
  if (!data || !scenario || !baseline || !comparison || !chartModel) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Scenario" />
        <EmptyState
          title="Scenario not found"
          message="It may have been deleted. Open the sandbox to see your saved scenarios."
          actionLabel="Open Sandbox"
          onAction={() => router.replace('/sandbox' as never)}
        />
      </ScrollScreen>
    );
  }

  const simulated = comparison.simulated;
  const base = comparison.baseline;
  const deltas = comparison.deltas;
  const deltaText = money.format(deltas.monthlySavings, { sign: 'always' });

  return (
    <ScrollScreen>
      <ScreenHeader
        title={scenario.name}
        subtitle="Sandbox scenario"
        right={
          <IconButton
            icon="create-outline"
            accessibilityLabel="Edit scenario"
            onPress={editScenario}
          />
        }
      />

      <View style={{ gap: layout.sectionGap }}>
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Projection horizon
          </AppText>
          <Row gap="sm" wrap>
            {SANDBOX_HORIZONS.map((months) => (
              <Chip
                key={months}
                label={`${months} months`}
                selected={horizon === months}
                onPress={() => setHorizon(months)}
              />
            ))}
          </Row>
        </View>

        <MetricPanel
          variant="focal"
          label="Monthly savings"
          value={
            <MoneyText
              amount={simulated.monthlySavings}
              variant="display"
              tone="neutral"
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier="With this scenario · first month"
          supporting={
            <View style={{ gap: d.space.tight }}>
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                {deltaText} per month vs the current path ({money.format(base.monthlySavings)}).
              </AppText>
              <AppText variant="meta" style={{ color: d.color.onFocal }}>
                Savings after {horizon} months {money.format(simulated.cumulativeSavings)} vs{' '}
                {money.format(base.cumulativeSavings)} on the current path.
              </AppText>
            </View>
          }
          testID="sandbox-scenario-focal"
        />

        <SandboxWarningBanners warnings={simulated.warnings} money={money} />

        <Section title={`Against your current path (${horizon} months)`}>
          <ListGroup>
            <SandboxCompareRow
              label="Monthly savings"
              simulated={simulated.monthlySavings}
              baseline={base.monthlySavings}
              money={money}
            />
            <SandboxCompareRow
              label={`Savings after ${horizon} months`}
              simulated={simulated.cumulativeSavings}
              baseline={base.cumulativeSavings}
              money={money}
            />
            <SandboxCompareRow
              label="Projected cash"
              simulated={simulated.endingCash}
              baseline={base.endingCash}
              money={money}
              tone="auto"
            />
            <SandboxCompareRow
              label="Projected net worth"
              simulated={simulated.endingNetWorth}
              baseline={base.endingNetWorth}
              money={money}
              tone="neutral"
            />
            <SandboxCompareRow
              label="Monthly EMI"
              simulated={simulated.peakMonthlyEmi}
              baseline={base.peakMonthlyEmi}
              money={money}
              tone="neutral"
            />
          </ListGroup>
        </Section>

        <Section title="Projected net worth">
          <ChartFrame
            legend={
              <View>
                <ChartLegendRow
                  color={d.color.primary}
                  name="With scenario"
                  amount={
                    <MoneyText
                      amount={simulated.endingNetWorth}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                    />
                  }
                />
                <ChartLegendRow
                  color={d.color.mutedInk}
                  name="Current path"
                  amount={
                    <MoneyText
                      amount={base.endingNetWorth}
                      variant="money"
                      tone="muted"
                      showSign={false}
                    />
                  }
                />
              </View>
            }
            dataList={
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                From {money.format(baseline.startingNetWorth)} today to {money.format(simulated.endingNetWorth)} after{' '}
                {horizon} months with the scenario, versus {money.format(base.endingNetWorth)} on the current path.
              </AppText>
            }
            accessibilityLabel={`Projected net worth over ${horizon} months`}>
            <LineChart
              points={chartModel.points}
              comparison={chartModel.comparisonPoints}
              height={layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone}
              showArea
              baseline="auto"
              color={d.color.primary}
            />
          </ChartFrame>
        </Section>

        <Section title="Hypothetical events">
          {scenario.events.length === 0 ? (
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              This scenario has no events yet, so it matches your current path.
            </AppText>
          ) : (
            <ListGroup>
              {scenario.events.map((event) => (
                <SandboxEventRow key={event.id} event={event} money={money} />
              ))}
            </ListGroup>
          )}
        </Section>

        <View style={{ gap: d.space.related }}>
          <Button label="Edit scenario" variant="secondary" onPress={editScenario} disabled={deleting} />
          <Button
            label={deleting ? 'Deleting…' : 'Delete scenario'}
            variant="danger"
            onPress={() => void removeScenario()}
            disabled={deleting}
            loading={deleting}
          />
        </View>
      </View>
    </ScrollScreen>
  );
}
