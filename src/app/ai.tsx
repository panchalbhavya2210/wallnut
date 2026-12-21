import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { AppText } from '@/components/ui/text';
import { Chip, LinkRow } from '@/components/ui/controls';
import { Card, Divider, Screen, ScreenHeader } from '@/components/ui/layout';
import { EmptyState, InfoBanner } from '@/components/ui/feedback';
import { BOTTOM_NAV_HEIGHT } from '@/utils/routes';
import { useSettingsStore } from '@/stores/settings.store';
import { aiFeatureStatus, aiStatusMessage } from '@/ai/client';
import { buildFinanceContext } from '@/ai/context';
import { explainAssistant } from '@/ai/features';
import { detectIntent } from '@/ai/intents';
import { resolveIntent } from '@/ai/resolve';

/**
 * Financial Intelligence — Wallnut's assistant.
 *
 * Deterministic first: the question is matched to a financial-engine query and
 * the calculated fact is always shown. DeepSeek is asked only to explain that
 * fact (or, for unmatched questions, to answer strictly from a compact
 * snapshot). When AI is unavailable, the calculated answer still works.
 */

const SUGGESTIONS = [
  'Where did my money go this month?',
  'How much did I spend on food?',
  'Why did I spend more this month?',
  'What was my biggest expense?',
  'How much did I save?',
  'How much do I owe?',
  'How much have I lent?',
  'Which category increased the most?',
  'Can I afford a ₹20,000 purchase?',
];

interface Message {
  id: number;
  role: 'user' | 'ai';
  text: string;
  detail?: string;
  href?: string;
  hrefLabel?: string;
  note?: string;
  /** The original question, kept on failed answers so the user can retry. */
  retryText?: string;
}

let messageId = 0;

export default function AiAssistantScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const currency = useSettingsStore((state) => state.general.currency);
  const ai = useSettingsStore((state) => state.ai);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const statusError = aiFeatureStatus('assistant');
  const reduceMotion = theme.motion.reduceMotion;

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion }));
  }, [reduceMotion]);

  const ask = useCallback(
    async (question: string) => {
      const text = question.trim();
      if (!text || busy) return;
      setInput('');
      setBusy(true);
      const userId = ++messageId;
      setMessages((current) => [...current, { id: userId, role: 'user', text }]);
      scrollToEnd();

      try {
        const intent = detectIntent(text);
        const resolved = await resolveIntent(intent, { monthStartDay });

        if (resolved) {
          const aiMessageId = ++messageId;
          setMessages((current) => [
            ...current,
            { id: aiMessageId, role: 'ai', text: resolved.fact, href: resolved.href, hrefLabel: 'Open' },
          ]);
          scrollToEnd();

          if (!statusError) {
            const context = await buildFinanceContext({ monthStartDay, currency });
            const result = await explainAssistant({ question: text, fact: resolved.fact, data: resolved.data, context });
            if (result.ok) {
              setMessages((current) =>
                current.map((message) => (message.id === aiMessageId ? { ...message, detail: result.data.answer } : message)),
              );
            } else {
              const retryable =
                result.error.code === 'offline' ||
                result.error.code === 'timeout' ||
                result.error.code === 'rate_limit' ||
                result.error.code === 'provider_error' ||
                result.error.code === 'invalid_response';
              setMessages((current) =>
                current.map((message) =>
                  message.id === aiMessageId
                    ? { ...message, note: aiStatusMessage(result.error), retryText: retryable ? text : undefined }
                    : message,
                ),
              );
            }
          }
          scrollToEnd();
          return;
        }

        if (statusError) {
          // The status banner above already explains why AI is unavailable, so
          // unmatched questions never repeat the same key prompt in the thread.
          setMessages((current) => [
            ...current,
            {
              id: ++messageId,
              role: 'ai',
              text:
                'I can answer questions like “How much did I spend on food?”, “What was my biggest expense?” or “Can I afford ₹20,000?”.',
            },
          ]);
          scrollToEnd();
          return;
        }

        const context = await buildFinanceContext({ monthStartDay, currency });
        const result = await explainAssistant({
          question: text,
          fact: 'No direct Wallnut metric matched this question. Answer only from the snapshot; if it does not contain the answer, say you cannot answer that yet.',
          data: {},
          context,
        });
        setMessages((current) => [
          ...current,
          result.ok
            ? { id: ++messageId, role: 'ai', text: result.data.answer }
            : {
                id: ++messageId,
                role: 'ai',
                text: 'I could not answer that right now.',
                note: aiStatusMessage(result.error),
                retryText: text,
              },
        ]);
        scrollToEnd();
      } catch (error) {
        setMessages((current) => [
          ...current,
          {
            id: ++messageId,
            role: 'ai',
            text: 'Something went wrong while answering.',
            note: error instanceof Error ? error.message : 'Unknown error',
            retryText: text,
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, monthStartDay, currency, statusError, scrollToEnd],
  );

  const openAiSettings = () => router.push('/settings/ai' as never);
  const canSend = input.trim().length > 0 && !busy;

  const sharingLabel =
    ai.privacy === 'none'
      ? 'AI sharing is off — nothing leaves this device.'
      : ai.privacy === 'anonymized'
        ? 'Sharing with AI: anonymized summaries only.'
        : 'Sharing with AI: detailed analysis.';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: d.color.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}>
      <Screen>
        <View style={{ flex: 1, width: '100%', maxWidth: layout.readingColumn ?? 720, alignSelf: 'center' }}>
          <ScreenHeader
            title="Financial intelligence"
            subtitle="Ask about your money"
            hint={{
              id: 'ai',
              message:
                'Ask about your own numbers. Wallnut calculates the answer from your ledger first, then DeepSeek can explain it in plain language. Add a key in AI settings to turn explanations on.',
            }}
          />

          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: d.space.tight, paddingBottom: d.space.section, gap: d.space.block }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {/* Entry point to AI Quick Entry */}
            <View>
              <LinkRow
                title="Quick entry"
                subtitle="“Spent 450 at Zomato” — Wallnut fills it in, you confirm."
                icon="flash-outline"
                onPress={() => router.push('/quick-entry' as never)}
              />
              <Divider />
            </View>

            {statusError ? (
              <InfoBanner
                icon="sparkles-outline"
                tone="warning"
                title="AI explanations are off"
                message={`${aiStatusMessage(statusError)} Local answers still work below.`}
                actionLabel="Open AI settings"
                onAction={openAiSettings}
              />
            ) : null}

            {/* Privacy indicator: the active sharing level before any external use */}
            <View
              accessible
              accessibilityLabel={sharingLabel}
              style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
              <Ionicons
                name={ai.privacy === 'none' ? 'lock-closed-outline' : 'shield-checkmark-outline'}
                size={d.size.iconInline}
                color={d.color.mutedInk}
                accessible={false}
              />
              <AppText variant="meta" style={{ color: d.color.mutedInk, flex: 1 }}>
                {sharingLabel}
              </AppText>
            </View>

            {messages.length === 0 ? (
              <EmptyState
                title="Ask about your money"
                message="Wallnut calculates the answer from your ledger first. When AI is on, DeepSeek explains it in plain language. Choose a suggested question below or type your own."
              />
            ) : null}

            {messages.map((message) =>
              message.role === 'user' ? (
                <View
                  key={message.id}
                  accessible
                  accessibilityLabel={`You asked: ${message.text}`}
                  style={{
                    alignSelf: 'flex-end',
                    maxWidth: '86%',
                    backgroundColor: d.color.mutedSurface,
                    borderRadius: d.shape.panel,
                    paddingHorizontal: d.space.block,
                    paddingVertical: d.space.item,
                  }}>
                  <AppText variant="body" style={{ color: d.color.ink }}>
                    {message.text}
                  </AppText>
                </View>
              ) : (
                <Card key={message.id} style={{ gap: d.space.related }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
                    <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.primary} accessible={false} />
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      Wallnut
                    </AppText>
                  </View>

                  {/* The calculated fact always comes first; the AI explanation second */}
                  <AppText variant="body" style={{ color: d.color.ink }}>
                    {message.text}
                  </AppText>
                  {message.detail ? (
                    <AppText variant="body" style={{ color: d.color.ink }}>
                      {message.detail}
                    </AppText>
                  ) : null}
                  {message.detail || message.note ? (
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {message.detail
                        ? `Calculated from your ledger${message.note ? ` · ${message.note}` : ' · explanation by DeepSeek'}`
                        : message.note}
                    </AppText>
                  ) : null}

                  {message.href ? (
                    <Pressable
                      onPress={() => router.push(message.href as never)}
                      accessibilityRole="button"
                      accessibilityLabel={`${message.hrefLabel ?? 'Open'} related records`}
                      style={({ pressed }) => ({
                        minHeight: d.size.touchTarget,
                        flexDirection: 'row',
                        alignItems: 'center',
                        alignSelf: 'flex-start',
                        gap: d.space.tight,
                        opacity: pressed ? 0.7 : 1,
                      })}>
                      <AppText variant="action" style={{ color: d.color.primary }}>
                        {message.hrefLabel ?? 'Open'}
                      </AppText>
                      <Ionicons name="chevron-forward" size={d.size.iconInline} color={d.color.primary} accessible={false} />
                    </Pressable>
                  ) : null}

                  {message.retryText ? (
                    <Pressable
                      onPress={() => void ask(message.retryText ?? '')}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel="Try this question again"
                      accessibilityState={{ disabled: busy }}
                      style={({ pressed }) => ({
                        minHeight: d.size.touchTarget,
                        flexDirection: 'row',
                        alignItems: 'center',
                        alignSelf: 'flex-start',
                        gap: d.space.tight,
                        opacity: busy ? 0.5 : pressed ? 0.7 : 1,
                      })}>
                      <Ionicons name="refresh-outline" size={d.size.iconInline} color={d.color.primary} accessible={false} />
                      <AppText variant="action" style={{ color: d.color.primary }}>
                        Try again
                      </AppText>
                    </Pressable>
                  ) : null}
                </Card>
              ),
            )}

            {busy ? (
              <View
                accessible
                accessibilityLabel="Checking your numbers"
                accessibilityLiveRegion="polite"
                style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, paddingVertical: d.space.tight }}>
                <ActivityIndicator size="small" color={d.color.primary} />
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Checking your numbers…
                </AppText>
              </View>
            ) : null}
          </ScrollView>

          {/* Suggested questions stay above the composer */}
          <View
            style={{
              paddingTop: d.space.related,
              gap: d.space.related,
              paddingBottom: BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, d.space.tight) + d.space.tight,
            }}>
            <View>
              <AppText variant="meta" style={{ color: d.color.mutedInk, marginBottom: d.space.tight }}>
                Suggested questions
              </AppText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: d.size.chipGap, paddingRight: d.space.block }}>
                {SUGGESTIONS.map((suggestion) => (
                  <Chip key={suggestion} label={suggestion} onPress={() => void ask(suggestion)} />
                ))}
              </ScrollView>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: d.color.mutedSurface,
                  borderRadius: d.shape.input,
                  borderWidth: 1,
                  borderColor: d.color.outline,
                  paddingHorizontal: d.size.fieldHorizontalInset,
                  minHeight: d.size.field,
                }}>
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder="Ask about your money…"
                  placeholderTextColor={d.color.mutedInk}
                  accessibilityLabel="Ask about your money"
                  onSubmitEditing={() => void ask(input)}
                  returnKeyType="send"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: d.color.ink,
                    ...d.type.body,
                    paddingVertical: 0,
                    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as object) : null),
                  }}
                />
              </View>
              <Pressable
                onPress={() => void ask(input)}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel="Send question"
                accessibilityState={{ disabled: !canSend, busy }}
                android_ripple={{ color: d.color.ripple }}
                style={({ pressed }) => ({
                  width: d.size.touchTarget,
                  height: d.size.touchTarget,
                  borderRadius: d.shape.input,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: canSend ? d.color.primary : d.color.mutedSurface,
                  borderWidth: 1,
                  borderColor: canSend ? d.color.primary : d.color.outline,
                  opacity: pressed ? 0.82 : 1,
                })}>
                <Ionicons name="arrow-up" size={d.size.iconRow} color={canSend ? d.color.onPrimary : d.color.mutedInk} accessible={false} />
              </Pressable>
            </View>
          </View>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
