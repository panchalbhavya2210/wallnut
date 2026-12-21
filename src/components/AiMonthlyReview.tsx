import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText } from './ui/text';
import { Card, SectionHeader } from './ui/layout';
import { useSettingsStore } from '@/stores/settings.store';
import { buildFinanceContext } from '@/ai/context';
import { describeAiError } from '@/ai/types';
import { generateMonthlyReview, type MonthlyReviewSummary } from '@/ai/features';
import { formatMonthYear, type DateRange } from '@/utils/date';

/**
 * AI summary block for the monthly report (DESIGN.md §08/§11). The engine has
 * already calculated every metric on this screen; the model only writes the
 * interpretation, and only when the user has AI + monthly review turned on with
 * a key configured. The engine figures above stay visible when AI is off.
 */

type State =
  | { status: 'loading' }
  | { status: 'off' }
  | { status: 'error'; message: string }
  | { status: 'ready'; summary: MonthlyReviewSummary };

export function AiMonthlyReview({ range }: { range: DateRange }) {
  const theme = useTheme();
  const d = theme.design;
  const ai = useSettingsStore((state) => state.ai);
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const currency = useSettingsStore((state) => state.general.currency);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);

  const ready = ai.enabled && ai.monthlyReview && ai.apiKey.trim().length > 0 && ai.privacy !== 'none';
  const periodKey = formatMonthYear(range.start);

  const load = useCallback(async () => {
    if (!ready) {
      setState({ status: 'off' });
      return;
    }
    setState({ status: 'loading' });
    try {
      const context = await buildFinanceContext({
        monthStartDay,
        currency,
        range,
        periodLabel: periodKey,
      });
      if (context.income <= 0 && context.expenses <= 0) {
        setState({ status: 'off' });
        return;
      }
      const result = await generateMonthlyReview(context);
      setState(result.ok ? { status: 'ready', summary: result.data } : { status: 'error', message: describeAiError(result.error) });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Could not build the AI context.' });
    }
  }, [ready, monthStartDay, currency, range, periodKey]);

  useEffect(() => {
    void load();
  }, [load, nonce]);

  if (state.status === 'off') return null;

  if (state.status === 'loading') {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
          <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.primary} accessible={false} />
          <AppText variant="action" style={{ color: d.color.mutedInk }}>
            AI review · {periodKey}
          </AppText>
        </View>
        <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
          Reading the month…
        </AppText>
      </Card>
    );
  }

  if (state.status === 'error') {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flex: 1 }}>
            <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.mutedInk} accessible={false} />
            <AppText variant="action" style={{ color: d.color.mutedInk }}>
              AI review · {periodKey}
            </AppText>
          </View>
          <Pressable
            onPress={() => setNonce((value) => value + 1)}
            accessibilityRole="button"
            accessibilityLabel="Retry AI review"
            style={{ minHeight: d.size.touchTarget, justifyContent: 'center', paddingHorizontal: d.space.related }}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              Retry
            </AppText>
          </Pressable>
        </View>
        <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
          {state.message}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
          The engine figures above do not depend on AI.
        </AppText>
      </Card>
    );
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.primary} accessible={false} />
        <AppText variant="action" style={{ color: d.color.mutedInk }}>
          AI review · {periodKey}
        </AppText>
      </View>
      <AppText variant="section" style={{ color: d.color.ink, marginTop: d.space.related }}>
        {state.summary.headline}
      </AppText>

      {state.summary.changed.length > 0 ? (
        <View style={{ marginTop: d.space.block, gap: d.space.related }}>
          <SectionHeader title="What changed" style={{ marginBottom: 0 }} />
          {state.summary.changed.map((entry) => (
            <View key={`${entry.label}-${entry.detail}`} style={{ flexDirection: 'row', gap: d.space.related }}>
              <View style={[styles.dot, { backgroundColor: d.color.primary }]} />
              <AppText variant="body" style={{ color: d.color.ink, flex: 1 }}>
                {entry.label}
                {entry.detail ? ` — ${entry.detail}` : ''}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {state.summary.goingWell.length > 0 ? (
        <View style={{ marginTop: d.space.block, gap: d.space.related }}>
          <SectionHeader title="Going well" style={{ marginBottom: 0 }} />
          {state.summary.goingWell.map((entry) => (
            <View key={entry} style={{ flexDirection: 'row', gap: d.space.related }}>
              <View style={[styles.dot, { backgroundColor: d.color.income }]} />
              <AppText variant="body" style={{ color: d.color.mutedInk, flex: 1 }}>
                {entry}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {state.summary.watch.length > 0 ? (
        <View style={{ marginTop: d.space.block, gap: d.space.related }}>
          <SectionHeader title="Watch next month" style={{ marginBottom: 0 }} />
          {state.summary.watch.map((entry) => (
            <View key={entry} style={{ flexDirection: 'row', gap: d.space.related }}>
              <View style={[styles.dot, { backgroundColor: d.color.warning }]} />
              <AppText variant="body" style={{ color: d.color.mutedInk, flex: 1 }}>
                {entry}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 9,
  },
});
