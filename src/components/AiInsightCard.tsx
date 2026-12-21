import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { AppText } from './ui/text';
import { Card } from './ui/layout';
import { useSettingsStore } from '@/stores/settings.store';
import { buildFinanceContext } from '@/ai/context';
import { describeAiError } from '@/ai/types';
import { generateInsight, type AiFocus, type AiInsight } from '@/ai/features';

/**
 * AI insight card for Home (DESIGN.md §08/§11).
 *
 * Loads independently of the dashboard (the page never waits on the network),
 * runs at most once per app session unless refreshed, and degrades to a quiet
 * retry card when DeepSeek is unreachable. The financial engine provides every
 * number; the model only phrases the observation.
 */

const FOCUS_LINKS: Record<Exclude<AiFocus, null>, { label: string; href: string }> = {
  spending: { label: 'View spending', href: '/analytics' },
  budgets: { label: 'Review budgets', href: '/budgets' },
  subscriptions: { label: 'Review subscriptions', href: '/recurring' },
  savings: { label: 'Monthly review', href: '/reports/monthly' },
  debt: { label: 'Money owed', href: '/debts' },
  recurring: { label: 'Recurring', href: '/recurring' },
};

type InsightState =
  | { status: 'loading' }
  | { status: 'off' }
  | { status: 'ready'; insight: AiInsight; cached: boolean }
  | { status: 'error'; message: string };

// Session-level memo so switching tabs does not re-run the model.
let sessionMemo: { key: string; state: InsightState } | null = null;

export function AiInsightCard() {
  const theme = useTheme();
  const d = theme.design;
  const ai = useSettingsStore((state) => state.ai);
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const currency = useSettingsStore((state) => state.general.currency);
  const [state, setState] = useState<InsightState>(() => sessionMemo?.state ?? { status: 'loading' });
  const mounted = useRef(true);

  const ready = ai.enabled && ai.insights && ai.apiKey.trim().length > 0 && ai.privacy !== 'none';

  const load = useCallback(
    async (force: boolean) => {
      const key = `${new Date().toISOString().slice(0, 7)}:${ai.model}:${monthStartDay}:${currency}`;
      if (!force && sessionMemo && sessionMemo.key === key) {
        setState(sessionMemo.state);
        return;
      }
      if (!ready) {
        setState({ status: 'off' });
        sessionMemo = { key, state: { status: 'off' } };
        return;
      }
      setState({ status: 'loading' });
      try {
        const context = await buildFinanceContext({ monthStartDay, currency });
        if (context.income <= 0 && context.expenses <= 0) {
          const empty: InsightState = { status: 'off' };
          sessionMemo = { key, state: empty };
          setState(empty);
          return;
        }
        const result = await generateInsight(context);
        const next: InsightState = result.ok
          ? { status: 'ready', insight: result.data, cached: result.cached }
          : { status: 'error', message: describeAiError(result.error) };
        sessionMemo = { key, state: next };
        if (mounted.current) setState(next);
      } catch (error) {
        const next: InsightState = { status: 'error', message: error instanceof Error ? error.message : 'Could not build the AI context.' };
        sessionMemo = { key, state: next };
        if (mounted.current) setState(next);
      }
    },
    [ready, ai.model, monthStartDay, currency],
  );

  useEffect(() => {
    mounted.current = true;
    void load(false);
    return () => {
      mounted.current = false;
    };
  }, [load]);

  if (state.status === 'off') return null;

  if (state.status === 'loading') {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
          <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.primary} accessible={false} />
          <AppText variant="action" style={{ color: d.color.mutedInk }}>
            AI insight
          </AppText>
        </View>
        <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
          Reading your month…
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
              AI insight
            </AppText>
          </View>
          <Pressable
            onPress={() => void load(true)}
            accessibilityRole="button"
            accessibilityLabel="Retry AI insight"
            style={({ pressed }) => ({
              minHeight: d.size.touchTarget,
              justifyContent: 'center',
              paddingHorizontal: d.space.related,
              opacity: pressed ? 0.7 : 1,
            })}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              Retry
            </AppText>
          </Pressable>
        </View>
        <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
          {state.message}
        </AppText>
      </Card>
    );
  }

  const { insight } = state;
  const tint =
    insight.severity === 'positive'
      ? d.color.income
      : insight.severity === 'warning'
        ? d.color.warning
        : d.color.primary;
  const link = insight.focus ? FOCUS_LINKS[insight.focus] : null;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flex: 1 }}>
          <Ionicons name="sparkles-outline" size={d.size.iconInline} color={tint} accessible={false} />
          <AppText variant="action" style={{ color: d.color.mutedInk }}>
            AI insight
          </AppText>
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {state.cached ? 'Cached' : 'Just now'}
        </AppText>
      </View>
      <AppText variant="section" style={{ color: d.color.ink, marginTop: d.space.related }}>
        {insight.title}
      </AppText>
      <AppText variant="body" style={{ color: d.color.mutedInk, marginTop: d.space.tight }}>
        {insight.summary}
      </AppText>
      {link ? (
        <Pressable
          onPress={() => router.push(link.href as never)}
          accessibilityRole="button"
          accessibilityLabel={link.label}
          style={({ pressed }) => ({
            marginTop: d.space.related,
            minHeight: d.size.touchTarget,
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.tight,
            opacity: pressed ? 0.7 : 1,
          })}>
          <AppText variant="action" style={{ color: d.color.primary }}>
            {link.label}
          </AppText>
          <Ionicons name="arrow-forward" size={d.size.iconInline} color={d.color.primary} />
        </Pressable>
      ) : null}
    </Card>
  );
}
