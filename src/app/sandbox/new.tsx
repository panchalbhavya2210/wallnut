import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { ListGroup, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { Field } from '@/components/ui/sheets';
import { ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { SandboxEventEditor } from '@/components/SandboxEventEditor';
import { SandboxCompareRow, SandboxEventRow, SandboxWarningBanners } from '@/components/SandboxParts';
import { toast } from '@/stores/ui.store';
import {
  createSandboxScenario,
  getSandboxBaseline,
  getSandboxScenario,
  updateSandboxScenario,
  type SandboxScenarioRecord,
} from '@/services/financial-simulation.service';
import { compareSandbox, type SandboxBaseline, type SandboxEvent } from '@/utils/sandbox';

/**
 * Financial Sandbox scenario wizard (2 steps: build → preview → save).
 * Editing an existing scenario (`/sandbox/new?id=…`) reuses the same wizard.
 */
export default function NewScenarioScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const scenarioId = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] : undefined;

  const query = useQuery(
    async () => {
      const [baseline, existing] = await Promise.all([
        getSandboxBaseline(),
        scenarioId ? getSandboxScenario(scenarioId) : Promise.resolve(null),
      ]);
      return { baseline, existing };
    },
    [scenarioId],
    {
      scopes: ['sandbox', 'accounts', 'transactions', 'budgets', 'recurring', 'goals', 'settings'],
      name: 'sandbox.wizard',
    },
  );

  if (query.loading && !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title={scenarioId ? 'Edit scenario' : 'New scenario'} />
        <LoadingBlock label="Preparing the sandbox…" />
      </ScrollScreen>
    );
  }
  if (query.error && !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title={scenarioId ? 'Edit scenario' : 'New scenario'} />
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }
  if (!query.data) return null;

  return (
    <ScenarioWizard
      key={query.data.existing?.id ?? 'new'}
      baseline={query.data.baseline}
      initialScenario={query.data.existing}
    />
  );
}

function ScenarioWizard({
  baseline,
  initialScenario,
}: {
  baseline: SandboxBaseline;
  initialScenario: SandboxScenarioRecord | null;
}) {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [step, setStep] = useState<'build' | 'preview'>('build');
  const [name, setName] = useState(initialScenario?.name ?? '');
  const [events, setEvents] = useState<SandboxEvent[]>(initialScenario?.events ?? []);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SandboxEvent | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const comparison = useMemo(() => compareSandbox(baseline, events, 12), [baseline, events]);
  const canPreview = name.trim().length > 0 && events.length > 0;

  const goBack = () => {
    if (step === 'preview') {
      setStep('build');
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/sandbox' as never);
  };

  const openEventEditor = (event: SandboxEvent | null) => {
    setEditingEvent(event);
    setEditorKey((key) => key + 1);
    setEditorVisible(true);
  };

  const handleSaveEvent = (event: SandboxEvent) => {
    setEvents((current) =>
      editingEvent ? current.map((entry) => (entry.id === event.id ? event : entry)) : [...current, event],
    );
    setEditorVisible(false);
    setEditingEvent(null);
  };

  const handlePreview = () => {
    if (!name.trim()) {
      setError('Give this scenario a name.');
      return;
    }
    if (events.length === 0) {
      setError('Add at least one hypothetical event.');
      return;
    }
    setError(null);
    setStep('preview');
  };

  const handleSave = async () => {
    if (!canPreview || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = { name: name.trim(), events };
      if (initialScenario) {
        await updateSandboxScenario(initialScenario.id, payload);
        toast.success('Scenario saved');
        router.replace(`/sandbox/${initialScenario.id}` as never);
      } else {
        const created = await createSandboxScenario(payload);
        toast.success('Scenario created');
        router.replace(`/sandbox/${created.id}` as never);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this scenario.');
    } finally {
      setSaving(false);
    }
  };

  const simulated = comparison.simulated;
  const base = comparison.baseline;

  return (
    <ScrollScreen>
      <ScreenHeader
        title={initialScenario ? 'Edit scenario' : 'New scenario'}
        subtitle={`Step ${step === 'build' ? '1' : '2'} of 2 · ${step === 'build' ? 'Events' : 'Preview'}`}
        onBack={goBack}
      />

      <View style={{ gap: layout.sectionGap }}>
        {error ? (
          <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}

        {step === 'build' ? (
          <>
            <Field
              label="Scenario name"
              value={name}
              onChangeText={(value) => {
                setError(null);
                setName(value);
              }}
              placeholder="e.g. New laptop on EMI"
            />

            <Section title="Hypothetical events" actionLabel="Add event" onAction={() => openEventEditor(null)}>
              {events.length === 0 ? (
                <InfoBanner message="Add at least one what-if event — a salary change, a new EMI, a major purchase, moving city, cancelling subscriptions and more." />
              ) : (
                <ListGroup>
                  {events.map((event) => (
                    <SandboxEventRow
                      key={event.id}
                      event={event}
                      money={money}
                      onPress={() => openEventEditor(event)}
                      onRemove={() => setEvents((current) => current.filter((entry) => entry.id !== event.id))}
                    />
                  ))}
                </ListGroup>
              )}
            </Section>

            <Button
              label="Preview projection"
              onPress={handlePreview}
              disabled={!canPreview}
              accessibilityLabel="Preview projection"
            />
            {!canPreview ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Add a name and at least one event to preview the projection.
              </AppText>
            ) : null}
          </>
        ) : (
          <>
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
                    Savings after 12 months {money.format(simulated.cumulativeSavings)} · current path{' '}
                    {money.format(base.cumulativeSavings)}.
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.onFocal }}>
                    {events.length} hypothetical event{events.length === 1 ? '' : 's'} · estimates, not predictions.
                  </AppText>
                </View>
              }
            />

            <SandboxWarningBanners warnings={simulated.warnings} money={money} />

            <Section title="Against your current path (12 months)">
              <ListGroup>
                <SandboxCompareRow
                  label="Monthly savings"
                  simulated={simulated.monthlySavings}
                  baseline={base.monthlySavings}
                  money={money}
                />
                <SandboxCompareRow
                  label="Savings after 12 months"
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

            <Section title="Events in this scenario">
              <ListGroup>
                {events.map((event) => (
                  <SandboxEventRow key={event.id} event={event} money={money} />
                ))}
              </ListGroup>
            </Section>

            <Button
              label={saving ? 'Saving…' : initialScenario ? 'Save changes' : 'Save scenario'}
              onPress={() => void handleSave()}
              disabled={!canPreview || saving}
              loading={saving}
              accessibilityLabel={initialScenario ? 'Save changes' : 'Save scenario'}
            />
            <Button label="Back to edit" variant="secondary" onPress={() => setStep('build')} disabled={saving} />
          </>
        )}
      </View>

      <SandboxEventEditor
        key={`${editorKey}-${editingEvent?.id ?? 'new'}`}
        visible={editorVisible}
        initial={editingEvent}
        onClose={() => {
          setEditorVisible(false);
          setEditingEvent(null);
        }}
        onSave={handleSaveEvent}
      />
    </ScrollScreen>
  );
}
