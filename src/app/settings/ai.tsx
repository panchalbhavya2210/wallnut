import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ListRow, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, IconButton, SettingSwitch } from '@/components/ui/controls';
import { Field as ContractField, StatusLabel } from '@/components/ui/primitives';
import { confirm } from '@/components/ui/confirm';
import { toast } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import { clearAiCache } from '@/ai/cache';
import { testAiConnection } from '@/ai/client';

const CONFIRMATION_MODES = [
  {
    value: 'always' as const,
    label: 'Always confirm',
    detail: 'Show the full review card before anything is saved.',
  },
  {
    value: 'smart' as const,
    label: 'Smart',
    detail: 'One-tap card for simple transactions; full review for transfers, debts, splits and large amounts.',
  },
  {
    value: 'auto' as const,
    label: 'Auto-save',
    detail:
      'Trusted quick save for simple, high-confidence transactions (with undo). Transfers, debts, splits and large amounts still confirm.',
  },
];

const PRIVACY_OPTIONS = [
  { value: 'none' as const, label: 'Never send', detail: 'AI features are disabled — nothing leaves the device.' },
  {
    value: 'anonymized' as const,
    label: 'Anonymized summaries',
    detail: 'Aggregates and category names only. Merchant names are sent only when you explicitly ask about them (or for categorization).',
  },
  {
    value: 'detailed' as const,
    label: 'Detailed analysis',
    detail: 'Merchant and category names may be included in insights.',
  },
];

function ControlBlock({
  label,
  helper,
  children,
}: {
  label?: string;
  helper?: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      {label ? (
        <AppText variant="action" style={{ color: d.color.ink }}>
          {label}
        </AppText>
      ) : null}
      {children}
      {helper ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: d.space.item,
        minHeight: d.size.touchTarget,
        paddingVertical: d.space.related,
      }}>
      <AppText variant="body" style={{ color: d.color.mutedInk, flexShrink: 1 }}>
        {label}
      </AppText>
      <View style={{ flexShrink: 1 }}>{children}</View>
    </View>
  );
}

/**
 * AI & Automation settings — Preferences template (DESIGN.md §06/§08). The
 * DeepSeek key is user-supplied and stored in Wallnut's local SQLite database
 * only — nothing is bundled or uploaded anywhere except the provider request
 * the user triggers.
 */
export default function AiSettingsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const ai = useSettingsStore((state) => state.ai);
  const updateAi = useSettingsStore((state) => state.update);
  const [keyDraft, setKeyDraft] = useState(ai.apiKey);
  const [reveal, setReveal] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearing, setClearing] = useState(false);

  // Keep the draft in sync if settings are restored/reset elsewhere.
  useEffect(() => {
    setKeyDraft(ai.apiKey);
  }, [ai.apiKey]);

  const saveKey = () => {
    updateAi('ai', { apiKey: keyDraft.trim() });
    if (keyDraft.trim()) toast.success('DeepSeek key saved on this device');
  };

  const test = async () => {
    if (keyDraft.trim() !== ai.apiKey.trim()) saveKey();
    setTesting(true);
    try {
      const result = await testAiConnection();
      if (result.ok) toast.success('DeepSeek connection works');
      else toast.error(result.error.message || 'Could not reach DeepSeek');
    } finally {
      setTesting(false);
    }
  };

  const clearCache = async () => {
    setClearing(true);
    try {
      await clearAiCache();
      toast.show('AI cache cleared');
    } catch {
      toast.error('Could not clear the AI cache');
    } finally {
      setClearing(false);
    }
  };

  const clearKey = async () => {
    const ok = await confirm({
      title: 'Clear your DeepSeek API key?',
      message: 'AI features stop working until you add a key again. Your data stays on this device.',
      confirmLabel: 'Clear key',
      tone: 'danger',
    });
    if (!ok) return;
    setKeyDraft('');
    updateAi('ai', { apiKey: '' });
    toast.show('API key removed');
  };

  const hasKey = Boolean(ai.apiKey.trim());
  const statusWord = !ai.enabled ? 'Off' : hasKey ? 'Ready' : 'No key';
  const statusTone = !ai.enabled ? 'neutral' : hasKey ? 'positive' : 'warning';
  const confirmationDetail =
    CONFIRMATION_MODES.find((option) => option.value === ai.confirmationMode)?.detail ?? CONFIRMATION_MODES[0]!.detail;

  return (
    <ScrollScreen>
      <ScreenHeader title="AI & Automation" subtitle="DeepSeek explanations + natural-language money entry" />

      <View style={{ gap: layout.sectionGap }}>
        <ListGroup title="Features">
          <ListRow
            title="AI status"
            value={<StatusLabel label={statusWord} tone={statusTone} />}
          />
          <SettingSwitch
            title="Enable AI"
            subtitle="Turns on DeepSeek explanations and AI features. Local tools keep working when off."
            value={ai.enabled}
            onValueChange={(value) => updateAi('ai', { enabled: value })}
          />
          <SettingSwitch
            title="AI assistant"
            subtitle="Financial Intelligence screen and explanations"
            value={ai.assistant}
            onValueChange={(value) => updateAi('ai', { assistant: value })}
          />
          <SettingSwitch
            title="AI categorization"
            subtitle="Suggest a category for new transactions"
            value={ai.categorization}
            onValueChange={(value) => updateAi('ai', { categorization: value })}
          />
          <SettingSwitch
            title="AI insights"
            subtitle="One short observation on Home"
            value={ai.insights}
            onValueChange={(value) => updateAi('ai', { insights: value })}
          />
          <SettingSwitch
            title="Affordability explanations"
            subtitle="“Can I afford this?” answers"
            value={ai.affordability}
            onValueChange={(value) => updateAi('ai', { affordability: value })}
          />
          <SettingSwitch
            title="Monthly review"
            subtitle="AI summary in the monthly report"
            value={ai.monthlyReview}
            onValueChange={(value) => updateAi('ai', { monthlyReview: value })}
          />
        </ListGroup>

        <ListGroup title="AI quick entry">
          <SettingSwitch
            title="AI quick entry"
            subtitle="Type “Spent 450 at Zomato” and Wallnut builds the transaction"
            value={ai.quickEntry}
            onValueChange={(value) => updateAi('ai', { quickEntry: value })}
          />
          <ControlBlock label="Confirmation mode" helper={confirmationDetail}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {CONFIRMATION_MODES.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  selected={ai.confirmationMode === option.value}
                  onPress={() => updateAi('ai', { confirmationMode: option.value })}
                />
              ))}
            </View>
          </ControlBlock>
          <SettingSwitch
            title="AI suggestions"
            subtitle="Example phrases while you type"
            value={ai.suggestions}
            onValueChange={(value) => updateAi('ai', { suggestions: value })}
          />
          <SettingSwitch
            title="Send financial context to AI"
            subtitle="Account, category, merchant, person and goal names — never balances or ledger rows"
            value={ai.shareContext}
            onValueChange={(value) => updateAi('ai', { shareContext: value })}
          />
          <View style={{ paddingVertical: d.space.item, gap: d.space.micro }}>
            <InfoRow label="AI provider">
              <AppText variant="row" style={{ color: d.color.ink }}>
                {ai.provider === 'deepseek' ? 'DeepSeek' : ai.provider}
              </AppText>
            </InfoRow>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              AI interprets the sentence; Wallnut's financial engine validates and saves. The model can never write to the
              database directly.
            </AppText>
          </View>
        </ListGroup>

        <ListGroup title="DeepSeek">
          <View style={{ paddingVertical: d.space.item, gap: d.space.block }}>
            <ContractField
              label="API key"
              value={keyDraft}
              onChangeText={setKeyDraft}
              onBlur={saveKey}
              onSubmitEditing={saveKey}
              placeholder="sk-…"
              secureTextEntry={!reveal}
              autoCapitalize="none"
              autoCorrect={false}
              helper="Stored only in Wallnut's local database on this device. Never bundled into the app or sent anywhere except DeepSeek."
              suffix={
                <IconButton
                  icon={reveal ? 'eye-off-outline' : 'eye-outline'}
                  onPress={() => setReveal((value) => !value)}
                  accessibilityLabel={reveal ? 'Hide API key' : 'Show API key'}
                />
              }
            />
            {keyDraft !== ai.apiKey ? (
              <Button label="Save" variant="secondary" onPress={saveKey} style={{ alignSelf: 'flex-start' }} />
            ) : null}
            <ContractField
              label="Model"
              value={ai.model}
              onChangeText={(value) => updateAi('ai', { model: value })}
              placeholder="deepseek-chat"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <ContractField
              label="Base URL"
              value={ai.baseUrl}
              onChangeText={(value) => updateAi('ai', { baseUrl: value })}
              placeholder="https://api.deepseek.com"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
              <Button
                label={testing ? 'Testing…' : 'Test connection'}
                variant="secondary"
                onPress={() => void test()}
                disabled={testing || !hasKey}
              />
            </View>
          </View>
        </ListGroup>

        <ListGroup title="Privacy">
          {PRIVACY_OPTIONS.map((option) => {
            const selected = ai.privacy === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => updateAi('ai', { privacy: option.value })}
                accessibilityRole="radio"
                accessibilityLabel={`${option.label}. ${option.detail}`}
                accessibilityState={{ checked: selected, selected }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: d.space.item,
                  minHeight: d.size.ledgerRowTwoLine,
                  paddingVertical: d.space.item,
                  backgroundColor: pressed ? d.color.pressed : 'transparent',
                })}>
                <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {option.label}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {option.detail}
                  </AppText>
                </View>
                {selected ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={d.size.iconRow}
                    color={d.color.primary}
                    accessible={false}
                  />
                ) : (
                  <View style={{ width: d.size.iconRow, height: d.size.iconRow }} />
                )}
              </Pressable>
            );
          })}
        </ListGroup>

        <ListGroup title="Usage & cache">
          <ListRow
            title="Requests this month"
            value={
              <AppText variant="money" style={{ color: d.color.ink }}>
                {ai.usageCount}
              </AppText>
            }
          />
          <ListRow
            title="Estimated cost"
            value={
              <AppText variant="money" style={{ color: d.color.ink }}>
                {`$${ai.estimatedCostUsd.toFixed(3)}`}
              </AppText>
            }
          />
          <ControlBlock helper="Estimates use DeepSeek's published token prices. Identical requests are served from the local cache and cost nothing.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
              <Button
                label={clearing ? 'Clearing…' : 'Clear AI cache'}
                variant="secondary"
                onPress={() => void clearCache()}
                disabled={clearing}
              />
            </View>
          </ControlBlock>
        </ListGroup>

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Remove API key
          </AppText>
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            Removing the key stops DeepSeek requests until you add one again. Cached answers and every local feature keep
            working.
          </AppText>
          <Button
            label="Clear API key"
            variant="danger"
            disabled={!hasKey && !keyDraft.trim()}
            onPress={() => void clearKey()}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Wallnut's financial engine calculates every number; DeepSeek only explains them. AI is optional and the app works
          fully without it.
        </AppText>
      </View>
    </ScrollScreen>
  );
}
