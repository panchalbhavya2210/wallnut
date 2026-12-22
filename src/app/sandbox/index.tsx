import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import {
  KeyValueRow,
  ListGroup,
  ListRow,
  ScrollScreen,
  ScreenHeader,
  type IconName,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { PickerSheet } from '@/components/ui/sheets';
import { SandboxCompareRow } from '@/components/SandboxParts';
import {
  getSandboxBaseline,
  listSandboxScenarios,
  type SandboxScenarioRecord,
} from '@/services/financial-simulation.service';
import { compareSandbox } from '@/utils/sandbox';

/**
 * Financial Sandbox — list of saved what-if scenarios plus the baseline they
 * build on and a side-by-side comparison of any two scenarios at 12 months.
 * Read-only projections over the real financial position; the ledger is never
 * touched by a scenario.
 */
export default function SandboxHomeScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [pickerFor, setPickerFor] = useState<'a' | 'b' | null>(null);
  const [selectedA, setSelectedA] = useState<string | null>(null);
  const [selectedB, setSelectedB] = useState<string | null>(null);

  const query = useQuery(
    async () => {
      const [baseline, scenarios] = await Promise.all([getSandboxBaseline(), listSandboxScenarios()]);
      return { baseline, scenarios };
    },
    [],
    {
      scopes: ['sandbox', 'accounts', 'transactions', 'budgets', 'recurring', 'goals', 'settings'],
      name: 'sandbox.overview',
    },
  );

  const data = query.data;
  const baseline = data?.baseline ?? null;
  const scenarios = useMemo(() => data?.scenarios ?? [], [data]);
  const stats = useMemo(() => {
    if (!baseline) return null;
    const monthlySavings = baseline.monthlyIncome - baseline.fixedExpenses - baseline.budgetSpending;
    const cashSurplus = monthlySavings - baseline.plannedSavings - baseline.investmentContributions;
    return { monthlySavings, cashSurplus };
  }, [baseline]);

  const scenariosWithCompare = useMemo(
    () =>
      scenarios.map((scenario) => ({
        scenario,
        comparison: baseline ? compareSandbox(baseline, scenario.events, 12) : null,
      })),
    [scenarios, baseline],
  );

  const compareA: SandboxScenarioRecord | null = useMemo(() => {
    if (scenarios.length === 0) return null;
    return scenarios.find((scenario) => scenario.id === selectedA) ?? scenarios[0] ?? null;
  }, [scenarios, selectedA]);
  const compareB: SandboxScenarioRecord | null = useMemo(() => {
    if (scenarios.length < 2 || !compareA) return null;
    return (
      scenarios.find((scenario) => scenario.id === selectedB && scenario.id !== compareA.id) ??
      scenarios.find((scenario) => scenario.id !== compareA.id) ??
      null
    );
  }, [scenarios, selectedB, compareA]);
  const compareResult = useMemo(() => {
    if (!baseline || !compareA || !compareB) return null;
    const a = compareSandbox(baseline, compareA.events, 12);
    const b = compareSandbox(baseline, compareB.events, 12);
    return { a: a.simulated, b: b.simulated };
  }, [baseline, compareA, compareB]);

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Sandbox"
        subtitle="What-if projections, ledger untouched"
        hint={{
          id: 'sandbox',
          message:
            'Try a decision — a new loan, a raise, a big purchase — and compare the projection with your current path. Scenarios are saved separately and never change your real ledger.',
        }}
        right={
          <IconButton
            icon="add"
            accessibilityLabel="New scenario"
            onPress={() => router.push('/sandbox/new' as never)}
          />
        }
      />

      {query.loading && !data ? (
        <LoadingBlock label="Reading your current position…" />
      ) : query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : baseline && stats ? (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Monthly savings"
            value={
              <MoneyText
                amount={stats.monthlySavings}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier="Current path · income minus fixed and planned spending"
            supporting={
              <View style={{ gap: d.space.tight }}>
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  ≈ {money.format(stats.cashSurplus)} stays in cash each month after goal and investment transfers.
                </AppText>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  Starting cash {money.format(baseline.startingCash)} · net worth {money.format(baseline.startingNetWorth)}
                </AppText>
              </View>
            }
            testID="sandbox-baseline-focal"
          />

          <Section title="Starting position">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                <KeyValueRow
                  label="Available cash"
                  value={<MoneyText amount={baseline.startingCash} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Net worth"
                  value={<MoneyText amount={baseline.startingNetWorth} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Monthly income"
                  value={<MoneyText amount={baseline.monthlyIncome} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Fixed expenses & EMIs"
                  value={<MoneyText amount={baseline.fixedExpenses} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Subscription portion"
                  value={<MoneyText amount={baseline.subscriptions} variant="money" tone="muted" showSign={false} />}
                />
                <KeyValueRow
                  label="Budget-based spending"
                  value={<MoneyText amount={baseline.budgetSpending} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Planned goal savings"
                  value={<MoneyText amount={baseline.plannedSavings} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Investment contributions"
                  value={<MoneyText amount={baseline.investmentContributions} variant="money" tone="neutral" showSign={false} />}
                />
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Built from your active recurring schedules, installments, budgets and goals. Budgets already covered by a
                recurring category are skipped so nothing is counted twice. Subscription expense is part of fixed expenses.
              </AppText>
            </View>
          </Section>

          <Section
            title="Saved scenarios"
            actionLabel="New scenario"
            onAction={() => router.push('/sandbox/new' as never)}>
            {scenarios.length === 0 ? (
              <EmptyState
                compact
                title="No scenarios yet"
                message="Create a scenario to test a decision against your current path without touching your ledger."
                actionLabel="New scenario"
                onAction={() => router.push('/sandbox/new' as never)}
              />
            ) : (
              <View style={{ gap: d.space.related }}>
                <ListGroup>
                  {scenariosWithCompare.map(({ scenario, comparison }) => (
                    <ListRow
                      key={scenario.id}
                      title={scenario.name}
                      subtitle={`${scenario.events.length} event${scenario.events.length === 1 ? '' : 's'} · 12-month savings ${money.format(
                        comparison?.simulated.cumulativeSavings ?? 0,
                      )}`}
                      icon="flask-outline"
                      value={
                        comparison ? (
                          <MoneyText
                            amount={comparison.deltas.cumulativeSavings}
                            variant="money"
                            tone="positive-negative"
                            showSign
                          />
                        ) : undefined
                      }
                      chevron
                      onPress={() => router.push(`/sandbox/${scenario.id}` as never)}
                    />
                  ))}
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Values on the right show the change in 12-month savings compared with your current path.
                </AppText>
              </View>
            )}
          </Section>

          {scenarios.length >= 2 && compareA && compareB && compareResult ? (
            <Section title="Compare scenarios (12 months)">
              <View style={{ gap: d.space.related }}>
                <ListGroup>
                  <ListRow
                    title="Scenario A"
                    subtitle={compareA.name}
                    icon="flask-outline"
                    iconColor={d.color.primary}
                    chevron
                    onPress={() => setPickerFor('a')}
                  />
                  <ListRow
                    title="Scenario B"
                    subtitle={compareB.name}
                    icon="flask-outline"
                    iconColor={d.color.secondary}
                    chevron
                    onPress={() => setPickerFor('b')}
                  />
                </ListGroup>
                <ListGroup>
                  <SandboxCompareRow
                    label="Monthly savings"
                    simulated={compareResult.a.monthlySavings}
                    baseline={compareResult.b.monthlySavings}
                    baselineLabel="Scenario B"
                    money={money}
                  />
                  <SandboxCompareRow
                    label="Savings after 12 months"
                    simulated={compareResult.a.cumulativeSavings}
                    baseline={compareResult.b.cumulativeSavings}
                    baselineLabel="Scenario B"
                    money={money}
                  />
                  <SandboxCompareRow
                    label="Projected cash"
                    simulated={compareResult.a.endingCash}
                    baseline={compareResult.b.endingCash}
                    baselineLabel="Scenario B"
                    money={money}
                    tone="auto"
                  />
                  <SandboxCompareRow
                    label="Projected net worth"
                    simulated={compareResult.a.endingNetWorth}
                    baseline={compareResult.b.endingNetWorth}
                    baselineLabel="Scenario B"
                    money={money}
                    tone="neutral"
                  />
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Primary value is Scenario A; the secondary line is Scenario B.
                </AppText>
              </View>
            </Section>
          ) : null}

          <InfoBanner message="Scenarios never change your accounts, transactions, budgets or goals. Projections are estimates from today’s numbers, not predictions." />

          <PickerSheet
            visible={pickerFor !== null}
            onClose={() => setPickerFor(null)}
            title={pickerFor === 'b' ? 'Scenario B' : 'Scenario A'}
            items={scenarios.map((scenario) => ({
              id: scenario.id,
              label: scenario.name,
              subtitle: `${scenario.events.length} event${scenario.events.length === 1 ? '' : 's'}`,
              icon: 'flask-outline' as IconName,
            }))}
            selectedId={pickerFor === 'a' ? compareA?.id : compareB?.id}
            onSelect={(item) => {
              if (pickerFor === 'a') setSelectedA(item.id);
              if (pickerFor === 'b') setSelectedB(item.id);
              setPickerFor(null);
            }}
          />
        </View>
      ) : null}
    </ScrollScreen>
  );
}
