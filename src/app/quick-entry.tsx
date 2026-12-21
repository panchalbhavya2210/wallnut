import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, Divider, IconName, Screen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { AppBar, Field } from '@/components/ui/primitives';
import { InfoBanner } from '@/components/ui/feedback';
import { AmountField, DatePickerSheet, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { BatchRow, type BatchEditField } from '@/components/QuickEntryBatchRow';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { useSettingsStore } from '@/stores/settings.store';
import { aiFeatureStatus, aiStatusMessage } from '@/ai/client';
import {
  analyzeQuickEntry,
  analyzeQuickEntryBatch,
  applyAnswer,
  applyCommandPatch,
  confirmQuickEntry,
  confirmQuickEntryBatch,
  patchBatchItem,
  removeBatchItem,
  skipQuestion,
  type ExecutionResult,
  type QuickEntryAnalysis,
  type QuickEntryBatchAnalysis,
  type QuickEntryQuestion,
} from '@/ai/commands';
import { batchRowIssue, commandRows } from '@/ai/commands/resolve';
import { commandSummary, type AiFinancialCommand } from '@/ai/commands/schema';
import type { AiError } from '@/ai/types';
import { publishWidgetSnapshot } from '@/widgets/publish';
import { fromISODate, toISODate } from '@/utils/date';

/**
 * AI Quick Entry — natural language in, a strict command out, confirmed by the
 * user, executed by the existing financial services.
 *
 * A message with several movements ("450 zomato, 200 cab") becomes a list of
 * commands on one verification screen; a single sentence keeps the classic
 * question → confirmation flow. Either way the model never writes anything:
 * every byte of persistence goes through the same services the manual
 * composer uses.
 */

const EXAMPLES = [
  'Spent 450 at Zomato',
  'Paid 1200 electricity from Kotak',
  'Got salary 42000',
  'Lent Rahul 2000',
  'Rahul paid me back 1000',
  'Move 5000 from Kotak to Cash',
  'Spent 2000 on Amazon with HDFC card',
  'Spent 500 yesterday',
  'Dinner 3000 split between me, Rahul and Amit',
  'Netflix 649 every month',
  'Spent 450 at Zomato, 200 on cab, 1200 on rent',
];

type Phase = 'input' | 'question' | 'confirm' | 'batch';

/** True when the input could hold several movements (commas, lines, semis). */
function looksLikeList(value: string): boolean {
  return /[\n,;]/.test(value);
}

export default function QuickEntryScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const params = useLocalSearchParams<{ type?: string; q?: string }>();
  const typeHint: 'expense' | 'income' | 'transfer' | undefined =
    params.type === 'income' || params.type === 'transfer' || params.type === 'expense' ? params.type : undefined;
  const ai = useSettingsStore((state) => state.ai);
  const money = useMoney();
  const status = aiFeatureStatus('quickEntry');

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [phase, setPhase] = useState<Phase>('input');
  const [analysis, setAnalysis] = useState<QuickEntryAnalysis | null>(null);
  const [batch, setBatch] = useState<QuickEntryBatchAnalysis | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [executeError, setExecuteError] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'none' | 'account' | 'toAccount' | 'category' | 'date'>('none');
  const [rowEdit, setRowEdit] = useState<{ itemId: string; field: BatchEditField } | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [amountDraft, setAmountDraft] = useState(0);

  const question = analysis && phase === 'question' ? (analysis.questions[questionIndex] ?? null) : null;
  const listMode = looksLikeList(input);
  const rowIssues = useMemo(
    () => (batch ? batch.items.map((item) => batchRowIssue(item.analysis.command, item.analysis.missing)) : []),
    [batch],
  );
  const blockedRows = rowIssues.filter(Boolean).length;
  const editingItem =
    batch && rowEdit ? (batch.items.find((item) => item.id === rowEdit.itemId) ?? null) : null;

  const friendlyError = (error: AiError) =>
    error.code === 'invalid_response' || error.code === 'provider_error'
      ? 'Couldn’t understand that. Try: “Spent ₹450 at Zomato, 200 on cab”'
      : aiStatusMessage(error);

  const execute = async (next: QuickEntryAnalysis) => {
    if (saving) return;
    setSaving(true);
    setExecuteError(null);
    try {
      const result = await confirmQuickEntry(next);
      void publishWidgetSnapshot();
      announce(result);
      router.back();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save';
      toast.error(error instanceof Error ? error.message : 'Could not save');
      setExecuteError(message);
      setPhase('confirm');
    } finally {
      setSaving(false);
    }
  };

  const announce = (result: ExecutionResult) => {
    if (result.undo) {
      toast.undo(result.summary, () => {
        void result.undo?.().then(() => publishWidgetSnapshot());
      }, { title: 'Saved' });
    } else {
      toast.success(result.summary, { title: 'Saved' });
    }
  };

  const begin = (next: QuickEntryAnalysis) => {
    setAnalysis(next);
    setExecuteError(null);
    setQuestionIndex(0);
    setAnswerText('');
    setSelectedLabels([]);
    if (next.questions.length > 0) {
      setPhase('question');
      return;
    }
    if (next.decision === 'auto_save') {
      void execute(next);
      return;
    }
    setPhase('confirm');
  };

  /**
   * One message in. A multi-movement message goes to the list parser and lands
   * on the bulk verification screen; a single sentence keeps the classic
   * question → confirmation flow. A list that only parsed one movement (or
   * failed to parse) is handed to the single-sentence path, so nothing the
   * user typed is ever dropped on a technicality.
   */
  const submit = async (sentenceOverride?: string, options: { forceSingle?: boolean } = {}) => {
    const sentence = (sentenceOverride ?? input).trim();
    if (!sentence || busy) return;
    setBusy(true);
    setErrorText(null);
    setExecuteError(null);
    try {
      if (!options.forceSingle && looksLikeList(sentence)) {
        const list = await analyzeQuickEntryBatch(sentence, { typeHint });
        if (list.ok) {
          // One movement and nothing left over is just the classic flow.
          if (list.data.items.length === 1 && list.data.excluded.length === 0) {
            begin(list.data.items[0]!.analysis);
            return;
          }
          setBatchError(null);
          setBatch(list.data);
          setPhase('batch');
          return;
        }
        // Malformed list output still gets the single-sentence parser's shot;
        // anything else (offline, bad key) fails identically there, so say it now.
        if (list.error.code !== 'invalid_response') {
          setErrorText(friendlyError(list.error));
          return;
        }
      }

      const result = await analyzeQuickEntry(sentence, { typeHint });
      if (!result.ok) {
        setErrorText(friendlyError(result.error));
        return;
      }
      begin(result.data);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : 'Could not parse that.');
    } finally {
      setBusy(false);
    }
  };

  // "Enter separately" hands a fragment to this screen through ?q= — parse it
  // once with the single-sentence path (never splitting it again).
  const autoSubmitted = React.useRef(false);
  React.useEffect(() => {
    if (autoSubmitted.current || !params.q) return;
    autoSubmitted.current = true;
    setInput(params.q);
    void submit(params.q, { forceSingle: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  const advance = (next: QuickEntryAnalysis) => {
    setAnalysis(next);
    setExecuteError(null);
    if (next.questions.length > 0) {
      setQuestionIndex(0);
      setAnswerText('');
      setSelectedLabels([]);
      setPhase('question');
      return;
    }
    setPhase('confirm');
    if (next.decision === 'auto_save') void execute(next);
  };

  const chooseOption = (option: { id: string; label: string }) => {
    if (!analysis || !question) return;
    if (question.multi) {
      setSelectedLabels((current) =>
        current.includes(option.label) ? current.filter((label) => label !== option.label) : [...current, option.label],
      );
      return;
    }
    advance(applyAnswer(analysis, question, { optionId: option.id, optionLabel: option.label }));
  };

  const submitAnswer = () => {
    if (!analysis || !question) return;
    if (question.multi) {
      if (selectedLabels.length === 0 && !answerText.trim()) return;
      advance(applyAnswer(analysis, question, { labels: selectedLabels, text: answerText }));
      return;
    }
    if (!answerText.trim() && question.options.length === 0) return;
    if (!answerText.trim()) return;
    advance(applyAnswer(analysis, question, { text: answerText }));
  };

  const skip = () => {
    if (!analysis || !question) return;
    advance(skipQuestion(analysis, question));
  };

  const openComposer = () => {
    if (!analysis) return;
    const { command, resolved } = analysis;
    const amount = command.amount !== null ? String(command.amount) : undefined;

    // Lending/borrowing keep the debt editor; settlements live on Money owed;
    // splits/recurring/goals open their own screens. Nothing dead-ends.
    if (command.intent === 'CREATE_LENDING' || command.intent === 'CREATE_LOAN') {
      router.replace({
        pathname: '/debt/new',
        params: {
          direction: command.intent === 'CREATE_LENDING' ? 'lent' : 'borrowed',
          amount,
          person: resolved.counterparty?.name ?? command.person ?? undefined,
          date: command.date ?? undefined,
          accountId: resolved.account?.id ?? undefined,
          description: command.notes ?? undefined,
        },
      } as never);
      return;
    }
    if (command.intent === 'CREATE_SETTLEMENT') {
      router.replace('/debts' as never);
      return;
    }
    if (command.intent === 'CREATE_SHARED_EXPENSE') {
      router.replace({ pathname: '/shared/expense/new', params: { amount } } as never);
      return;
    }
    if (command.intent === 'CREATE_RECURRING') {
      router.replace('/recurring' as never);
      return;
    }
    if (command.intent === 'CREATE_GOAL_CONTRIBUTION') {
      router.replace('/goals' as never);
      return;
    }

    const type = command.intent === 'CREATE_TRANSFER' ? 'transfer' : command.intent === 'CREATE_INCOME' ? 'income' : 'expense';
    router.replace({
      pathname: '/transaction/new',
      params: {
        type,
        amount,
        accountId: resolved.account?.id ?? undefined,
        categoryId: resolved.category?.id ?? undefined,
        merchant: command.merchant ?? undefined,
        to: resolved.toAccount?.id ?? undefined,
        date: command.date ?? undefined,
        notes: command.notes ?? undefined,
      },
    } as never);
  };

  /* ------------------------------ Batch entry ------------------------------- */

  const patchRow = (itemId: string, patch: Partial<AiFinancialCommand>) => {
    setBatchError(null);
    setBatch((current) => (current ? patchBatchItem(current, itemId, patch) : current));
  };

  const removeRow = (itemId: string) => {
    setBatchError(null);
    setBatch((current) => (current ? removeBatchItem(current, itemId) : current));
  };

  const openRowEditor = (itemId: string, field: BatchEditField) => {
    if (!batch) return;
    const item = batch.items.find((entry) => entry.id === itemId);
    if (!item) return;
    if (field === 'name') setNameDraft(item.analysis.command.merchant ?? '');
    if (field === 'amount') setAmountDraft(Math.round((item.analysis.command.amount ?? 0) * 100));
    setRowEdit({ itemId, field });
  };

  const saveBatch = async () => {
    if (!batch || saving || batch.items.length === 0 || blockedRows > 0) return;
    setSaving(true);
    setBatchError(null);
    try {
      const outcome = await confirmQuickEntryBatch(batch);
      void publishWidgetSnapshot();
      if (outcome.failed) {
        // Keep exactly the rows that were not written; the saved ones are gone.
        const savedIds = new Set(outcome.saved.map((entry) => entry.id));
        setBatch((current) => (current ? { ...current, items: current.items.filter((item) => !savedIds.has(item.id)) } : current));
        const savedCount = outcome.saved.length;
        const failedItem = batch.items.find((item) => item.id === outcome.failed?.id);
        const failedLabel = failedItem
          ? failedItem.analysis.command.merchant ?? commandSummary(failedItem.analysis.command)
          : null;
        const reason = `${failedLabel ? `“${failedLabel}”` : 'One row'} could not be saved: ${outcome.failed.message}`;
        setBatchError(
          savedCount === 0
            ? `${reason} Nothing was saved. Every row is still here — save again to retry.`
            : `${reason} Saved ${savedCount} of ${batch.items.length}. Only the unsaved rows remain below — save again to retry them.`,
        );
        toast.error(
          savedCount === 0 ? outcome.failed.message : `Saved ${savedCount} of ${batch.items.length}. ${outcome.failed.message}`,
          { title: savedCount === 0 ? 'Nothing was saved' : 'Some rows were not saved' },
        );
        return;
      }
      const count = outcome.saved.length;
      const title = count === 1 ? 'Saved 1 transaction' : `Saved ${count} transactions`;
      const detail =
        outcome.saved
          .slice(0, 2)
          .map((entry) => entry.result.summary)
          .join(' · ') + (count > 2 ? ` · +${count - 2} more` : '');
      toast.undo(detail, () => {
        void outcome.undo().then(() => publishWidgetSnapshot());
      }, { title });
      router.back();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save';
      setBatchError(`${message} Nothing was saved. Your rows are still here — save again to retry.`);
      toast.error(error instanceof Error ? error.message : 'Could not save', { title: 'Nothing was saved' });
    } finally {
      setSaving(false);
    }
  };

  /** Sends one excluded fragment through the single-entry flow in a new sheet. */
  const openSeparately = (fragment: string) => {
    router.push({ pathname: '/quick-entry', params: { q: fragment } } as never);
  };

  /* --------------------------- Inline card editing --------------------------- */

  const pickAccount = (accountId: string) => {
    setSheet('none');
    if (!analysis) return;
    if (accountId === '__none__') {
      setAnalysis(applyCommandPatch(analysis, { account: null }));
      return;
    }
    const account = analysis.local.accounts.find((entry) => entry.id === accountId);
    if (!account) return;
    const question: QuickEntryQuestion = {
      field: 'account',
      prompt: '',
      help: null,
      options: [],
      allowFreeText: false,
      multi: false,
      skippable: false,
      skipLabel: null,
    };
    setAnalysis(applyAnswer(analysis, question, { optionId: account.id, optionLabel: account.name }));
  };

  const pickToAccount = (accountId: string) => {
    setSheet('none');
    if (!analysis || accountId === '__none__') return;
    const account = analysis.local.accounts.find((entry) => entry.id === accountId);
    if (!account) return;
    const question: QuickEntryQuestion = {
      field: 'toAccount',
      prompt: '',
      help: null,
      options: [],
      allowFreeText: false,
      multi: false,
      skippable: false,
      skipLabel: null,
    };
    setAnalysis(applyAnswer(analysis, question, { optionId: account.id, optionLabel: account.name }));
  };

  const pickCategory = (categoryId: string) => {
    setSheet('none');
    if (!analysis) return;
    if (categoryId === '__none__') {
      setAnalysis(applyCommandPatch(analysis, { category: null }));
      return;
    }
    const category = analysis.local.categories.find((entry) => entry.id === categoryId);
    if (!category) return;
    const question: QuickEntryQuestion = {
      field: 'category',
      prompt: '',
      help: null,
      options: [],
      allowFreeText: false,
      multi: false,
      skippable: false,
      skipLabel: null,
    };
    setAnalysis(applyAnswer(analysis, question, { optionId: category.id, optionLabel: category.name }));
  };

  const pickDate = (value: Date) => {
    setSheet('none');
    if (!analysis) return;
    setAnalysis(applyCommandPatch(analysis, { date: toISODate(value) }));
  };

  /* ------------------------------- AI disabled ------------------------------ */

  if (status) {
    return (
      <Screen>
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <AppBar title="Quick entry" leading={<HeaderCloseButton />} />
          <View style={{ paddingTop: d.space.section, paddingBottom: Math.max(insets.bottom, d.space.section), gap: d.space.block }}>
            <InfoBanner
              tone="warning"
              message={
                status.code === 'not_configured'
                  ? 'Add your DeepSeek API key to use natural-language entry. Manual entry keeps working offline.'
                  : aiStatusMessage(status)
              }
            />
            <Button label="Open AI settings" fullWidth onPress={() => router.push('/settings/ai' as never)} />
            <Button
              label="Enter manually instead"
              variant="secondary"
              fullWidth
              onPress={() => router.replace('/transaction/new' as never)}
            />
          </View>
        </View>
      </Screen>
    );
  }

  /* ---------------------------------- Render -------------------------------- */

  const headerSubtitle =
    phase === 'input'
      ? 'Describe it in your own words'
      : phase === 'question'
        ? 'One detail to confirm'
        : phase === 'confirm'
          ? 'Review before saving'
          : 'Review every row';

  return (
    <Screen>
      <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <AppBar title="Quick entry" subtitle={headerSubtitle} leading={<HeaderCloseButton />} />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: d.space.tight, paddingBottom: d.space.section, gap: layout.sectionGap }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Input */}
          {phase === 'input' ? (
            <>
              <Field
                label="What happened?"
                value={input}
                onChangeText={setInput}
                placeholder={
                  listMode ? 'One per line or comma-separated, e.g. 450 Zomato, 200 cab' : 'e.g. Spent 450 at Zomato'
                }
                multiline
                autoFocus
                editable={!busy}
                helper={
                  listMode
                    ? 'One movement per line or comma. Every row is reviewed before anything is saved.'
                    : 'Words or figures — Wallnut maps the amount, account, category and date.'
                }
              />

              {errorText ? (
                <View accessibilityRole="alert">
                  <InfoBanner tone="warning" title="Couldn’t read that" message={errorText} />
                </View>
              ) : null}

              {ai.suggestions ? (
                <View style={{ gap: d.space.related }}>
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    Try an example
                  </AppText>
                  <View>
                    {EXAMPLES.map((example, index) => (
                      <React.Fragment key={example}>
                        {index > 0 ? <Divider /> : null}
                        <Pressable
                          onPress={() => setInput(example)}
                          accessibilityRole="button"
                          accessibilityLabel={`Use example: ${example}`}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: d.space.item,
                            minHeight: d.size.ledgerRowOneLine,
                            paddingVertical: d.space.item,
                            backgroundColor: pressed ? d.color.pressed : 'transparent',
                          })}>
                          <AppText variant="row" style={{ flex: 1, color: d.color.ink }}>
                            {example}
                          </AppText>
                          <Ionicons name="add-circle-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                        </Pressable>
                      </React.Fragment>
                    ))}
                  </View>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Several transactions at once? Separate them with commas or new lines — you review every one before
                    anything is saved.
                  </AppText>
                </View>
              ) : null}
            </>
          ) : null}

          {/* Follow-up question */}
          {phase === 'question' && question ? (
            <View style={{ gap: d.space.block }}>
              <View style={{ gap: d.space.tight }}>
                <AppText variant="section" style={{ color: d.color.ink }}>
                  {question.prompt}
                </AppText>
                {question.help ? (
                  <AppText variant="body" style={{ color: d.color.mutedInk }}>
                    {question.help}
                  </AppText>
                ) : null}
              </View>

              {question.options.length > 0 ? (
                <View>
                  {question.options.map((option, index) => {
                    const selected = question.multi ? selectedLabels.includes(option.label) : false;
                    return (
                      <React.Fragment key={option.id}>
                        {index > 0 ? <Divider /> : null}
                        <Pressable
                          onPress={() => chooseOption(option)}
                          accessibilityRole={question.multi ? 'checkbox' : 'button'}
                          accessibilityLabel={option.subtitle ? `${option.label}, ${option.subtitle}` : option.label}
                          accessibilityState={question.multi ? { checked: selected } : undefined}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: d.space.item,
                            minHeight: d.size.ledgerRowOneLine,
                            paddingVertical: d.space.item,
                            backgroundColor: pressed ? d.color.pressed : 'transparent',
                          })}>
                          <Ionicons
                            name={question.multi ? (selected ? 'checkbox' : 'square-outline') : 'ellipse-outline'}
                            size={d.size.iconRow}
                            color={selected ? d.color.primary : d.color.mutedInk}
                            accessible={false}
                          />
                          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                            <AppText variant="row" style={{ color: selected ? d.color.primary : d.color.ink }}>
                              {option.label}
                            </AppText>
                            {option.subtitle ? (
                              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                {option.subtitle}
                              </AppText>
                            ) : null}
                          </View>
                          {!question.multi ? (
                            <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
                          ) : null}
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              ) : null}

              {question.allowFreeText ? (
                <Field
                  label={question.field === 'amount' ? 'Amount' : question.multi ? 'Add names' : 'Your answer'}
                  value={answerText}
                  onChangeText={setAnswerText}
                  placeholder={question.field === 'amount' ? '450' : question.multi ? 'Me, Rahul, Amit' : 'Type a name'}
                  keyboardType={question.field === 'amount' ? 'decimal-pad' : 'default'}
                  autoFocus
                  onSubmitEditing={submitAnswer}
                  suffix={
                    <IconButton
                      icon="arrow-forward"
                      onPress={submitAnswer}
                      accessibilityLabel="Send answer"
                      color={d.color.primary}
                    />
                  }
                />
              ) : null}
            </View>
          ) : null}

          {/* Confirmation */}
          {phase === 'confirm' && analysis ? (
            <View style={{ gap: d.space.block }}>
              <Card style={{ gap: d.space.related }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: d.space.item,
                  }}>
                  <AppText variant="section" style={{ flex: 1, color: d.color.ink }}>
                    {analysis.decision === 'compact_confirm' ? 'Ready to save' : commandSummary(analysis.command)}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {Math.round(analysis.command.confidence * 100)}% sure
                  </AppText>
                </View>

                <View>
                  {commandRows(analysis.resolved, analysis.local).map((row, index) => {
                    const editable = Boolean(row.field);
                    const valueColor =
                      row.tone === 'positive'
                        ? d.color.income
                        : row.tone === 'negative'
                          ? d.color.expense
                          : editable
                            ? d.color.primary
                            : row.tone === 'muted'
                              ? d.color.mutedInk
                              : d.color.ink;
                    const content = (
                      <>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {row.label}
                        </AppText>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: d.space.tight,
                            flexShrink: 1,
                          }}>
                          <AppText variant="row" style={{ color: valueColor, textAlign: 'right', flexShrink: 1 }}>
                            {row.value}
                          </AppText>
                          {editable ? (
                            <Ionicons
                              name="chevron-down"
                              size={d.size.iconInline}
                              color={d.color.mutedInk}
                              accessible={false}
                            />
                          ) : null}
                        </View>
                      </>
                    );
                    return (
                      <React.Fragment key={`${row.label}-${index}`}>
                        {index > 0 ? <Divider /> : null}
                        {row.field ? (
                          <Pressable
                            onPress={() => setSheet(row.field as 'account' | 'toAccount' | 'category' | 'date')}
                            accessibilityRole="button"
                            accessibilityLabel={`${row.label}: ${row.value}. Change`}
                            style={({ pressed }) => ({
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: d.space.item,
                              minHeight: d.size.touchTarget,
                              paddingVertical: d.space.item,
                              backgroundColor: pressed ? d.color.pressed : 'transparent',
                            })}>
                            {content}
                          </Pressable>
                        ) : (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: d.space.item,
                              minHeight: d.size.touchTarget,
                              paddingVertical: d.space.item,
                            }}>
                            {content}
                          </View>
                        )}
                      </React.Fragment>
                    );
                  })}
                </View>
              </Card>

              {executeError ? (
                <View accessibilityRole="alert">
                  <InfoBanner
                    tone="negative"
                    title="Couldn’t save this"
                    message={`${executeError} Nothing was saved. Your details are still here — try Save again.`}
                  />
                </View>
              ) : null}

              {analysis.resolved.unknown.category ? (
                <InfoBanner
                  tone="warning"
                  message={`I don’t know the category “${analysis.resolved.unknown.category}” — tap Category to pick one.`}
                />
              ) : null}

              {analysis.command.intent === 'CREATE_LENDING' || analysis.command.intent === 'CREATE_LOAN' ? (
                <InfoBanner message="Recorded as money owed — never counted as spending or income. Pick an account above to move the cash, or keep “Track only”." />
              ) : null}

              {analysis.command.intent === 'CREATE_SETTLEMENT' ? (
                <InfoBanner message="This records a repayment against the oldest open debt — never income or spending." />
              ) : null}
            </View>
          ) : null}

          {/* Bulk verification: every row is editable before anything saves */}
          {phase === 'batch' && batch ? (
            <View style={{ gap: d.space.block }}>
              <View style={{ gap: d.space.related }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: d.space.related,
                  }}>
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    {batch.items.length === 1 ? '1 transaction' : `${batch.items.length} transactions`}
                  </AppText>
                  {batch.cached ? (
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      From cache
                    </AppText>
                  ) : null}
                </View>
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Check the name, amount, category, date and account on each row — tap any of them to change it. Nothing
                  is saved until you tap Save all.
                </AppText>
                {blockedRows > 0 ? (
                  <AppText variant="meta" style={{ color: d.color.warning }}>
                    {blockedRows === 1 ? '1 row still needs attention.' : `${blockedRows} rows still need attention.`} Fix
                    or remove{blockedRows === 1 ? ' it' : ' them'} to save.
                  </AppText>
                ) : null}
              </View>

              {batchError ? (
                <View accessibilityRole="alert">
                  <InfoBanner
                    tone="negative"
                    title="Rows weren’t saved"
                    message={batchError}
                    actionLabel={saving ? undefined : 'Retry save'}
                    onAction={saving ? undefined : () => void saveBatch()}
                  />
                </View>
              ) : null}

              <View style={{ gap: d.space.item }}>
                {batch.items.map((item) => (
                  <BatchRow
                    key={item.id}
                    item={item}
                    issue={batchRowIssue(item.analysis.command, item.analysis.missing)}
                    disabled={saving}
                    onEdit={openRowEditor}
                    onDelete={removeRow}
                  />
                ))}
              </View>

              {batch.items.length === 0 ? (
                <InfoBanner tone="warning" message="Every row was removed. Go back to type something else." />
              ) : null}

              {batch.excluded.length > 0 ? (
                <View style={{ gap: d.space.related }}>
                  <AppText variant="section" style={{ color: d.color.ink }}>
                    Not saved in bulk
                  </AppText>
                  <View>
                    {batch.excluded.map((fragment, index) => (
                      <React.Fragment key={fragment}>
                        {index > 0 ? <Divider /> : null}
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: d.space.item,
                            paddingVertical: d.space.item,
                            minHeight: d.size.ledgerRowOneLine,
                          }}>
                          <AppText variant="row" style={{ flex: 1, minWidth: 0, color: d.color.ink }}>
                            {fragment}
                          </AppText>
                          <Button
                            label="Enter separately"
                            variant="secondary"
                            onPress={() => openSeparately(fragment)}
                            accessibilityLabel={`Enter separately: ${fragment}`}
                          />
                        </View>
                      </React.Fragment>
                    ))}
                  </View>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Loans, splits and subscriptions need their own review, so bulk entry leaves them alone.
                  </AppText>
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        {/* Anchored footer: one primary commit per active step */}
        <View
          style={{
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: d.color.divider,
            paddingTop: d.space.item,
            paddingBottom: keyboard > 0 ? d.space.item + keyboard : Math.max(insets.bottom, d.space.item),
            gap: d.space.related,
          }}>
          {phase === 'input' ? (
            <Button
              label={listMode ? 'Check them all' : 'Ask Wallnut'}
              fullWidth
              loading={busy}
              onPress={() => void submit()}
            />
          ) : null}

          {phase === 'question' && question ? (
            <View style={{ gap: d.space.related }}>
              {question.options.length > 0 || question.multi ? (
                <Button label="Continue" fullWidth onPress={submitAnswer} />
              ) : null}
              {question.skippable ? (
                <Button label={question.skipLabel ?? 'Skip'} variant="secondary" fullWidth onPress={skip} />
              ) : null}
              <Button
                label="Back"
                variant="ghost"
                onPress={() => setPhase('input')}
                style={{ alignSelf: 'center' }}
              />
            </View>
          ) : null}

          {phase === 'confirm' && analysis ? (
            <View style={{ gap: d.space.related }}>
              <Button label="Save" fullWidth loading={saving} onPress={() => void execute(analysis)} />
              <View style={{ flexDirection: 'row', gap: d.space.related }}>
                <Button label="Edit" variant="secondary" onPress={openComposer} style={{ flex: 1 }} />
                <Button label="Cancel" variant="ghost" onPress={() => setPhase('input')} style={{ flex: 1 }} />
              </View>
            </View>
          ) : null}

          {phase === 'batch' && batch ? (
            <View style={{ gap: d.space.related }}>
              <Button
                label={batch.items.length === 1 ? 'Save transaction' : `Save all ${batch.items.length}`}
                fullWidth
                loading={saving}
                disabled={batch.items.length === 0 || blockedRows > 0}
                onPress={() => void saveBatch()}
              />
              <Button
                label="Back"
                variant="ghost"
                onPress={() => {
                  setBatchError(null);
                  setBatch(null);
                  setPhase('input');
                }}
                style={{ alignSelf: 'center' }}
              />
            </View>
          ) : null}
        </View>
      </View>

      {/* Inline editors for the confirmation card */}
      {analysis ? (
        <>
          <PickerSheet
            visible={sheet === 'account' || sheet === 'toAccount'}
            onClose={() => setSheet('none')}
            title={sheet === 'toAccount' ? 'Where should it go?' : 'Which account?'}
            items={[
              ...(sheet === 'account' &&
              (analysis.command.intent === 'CREATE_LENDING' ||
                analysis.command.intent === 'CREATE_LOAN' ||
                analysis.command.intent === 'CREATE_SETTLEMENT' ||
                analysis.command.intent === 'CREATE_GOAL_CONTRIBUTION')
                ? [{ id: '__none__', label: 'Track only', subtitle: 'No cash movement', icon: 'remove-circle-outline' as IconName }]
                : []),
              ...analysis.local.accounts.map((account) => ({
                id: account.id,
                label: account.name,
                subtitle: money.format(account.currentBalance),
                icon: 'wallet-outline' as IconName,
              })),
            ]}
            selectedId={sheet === 'toAccount' ? (analysis.resolved.toAccount?.id ?? '') : (analysis.resolved.account?.id ?? '__none__')}
            onSelect={(item) => (sheet === 'toAccount' ? pickToAccount(item.id) : pickAccount(item.id))}
          />
          <PickerSheet
            visible={sheet === 'category'}
            onClose={() => setSheet('none')}
            title="Category"
            items={[
              { id: '__none__', label: 'Leave uncategorised', icon: 'remove-circle-outline' as IconName },
              ...analysis.local.categories
                .filter((category) => !category.isArchived && !category.parentId)
                .filter((category) => {
                  const wantsIncome =
                    analysis.command.transactionType === 'INCOME' || analysis.command.intent === 'CREATE_INCOME';
                  return category.type === (wantsIncome ? 'income' : 'expense');
                })
                .map((category) => ({
                  id: category.id,
                  label: category.name,
                  icon: (category.icon as IconName) ?? 'pricetag-outline',
                })),
            ]}
            selectedId={analysis.resolved.category?.id ?? '__none__'}
            onSelect={(item) => pickCategory(item.id)}
          />
          <DatePickerSheet
            visible={sheet === 'date'}
            onClose={() => setSheet('none')}
            value={fromISODate(analysis.command.date ?? '') ?? new Date()}
            onSelect={pickDate}
            title="Date"
          />
        </>
      ) : null}

      {/* Inline editors for a bulk row */}
      {rowEdit && editingItem ? (
        <>
          <PickerSheet
            visible={rowEdit.field === 'account' || rowEdit.field === 'toAccount'}
            onClose={() => setRowEdit(null)}
            title={rowEdit.field === 'toAccount' ? 'Where should it go?' : 'Which account?'}
            items={(batch?.local.accounts ?? []).map((account) => ({
              id: account.id,
              label: account.name,
              subtitle: money.format(account.currentBalance),
              icon: 'wallet-outline' as IconName,
            }))}
            selectedId={
              rowEdit.field === 'toAccount'
                ? (editingItem.analysis.resolved.toAccount?.id ?? '')
                : (editingItem.analysis.resolved.account?.id ?? '')
            }
            onSelect={(item) => {
              patchRow(
                rowEdit.itemId,
                rowEdit.field === 'toAccount' ? { toAccount: item.label } : { account: item.label },
              );
              setRowEdit(null);
            }}
          />
          <PickerSheet
            visible={rowEdit.field === 'category'}
            onClose={() => setRowEdit(null)}
            title="Category"
            items={[
              { id: '__none__', label: 'Leave uncategorised', icon: 'remove-circle-outline' as IconName },
              ...(batch?.local.categories ?? [])
                .filter((category) => !category.isArchived && !category.parentId)
                .filter((category) => {
                  const wantsIncome =
                    editingItem.analysis.command.transactionType === 'INCOME' ||
                    editingItem.analysis.command.intent === 'CREATE_INCOME';
                  return category.type === (wantsIncome ? 'income' : 'expense');
                })
                .map((category) => ({
                  id: category.id,
                  label: category.name,
                  icon: (category.icon as IconName) ?? 'pricetag-outline',
                })),
            ]}
            selectedId={editingItem.analysis.resolved.category?.id ?? '__none__'}
            onSelect={(item) => {
              patchRow(rowEdit.itemId, { category: item.id === '__none__' ? null : item.label });
              setRowEdit(null);
            }}
          />
          <DatePickerSheet
            visible={rowEdit.field === 'date'}
            onClose={() => setRowEdit(null)}
            value={fromISODate(editingItem.analysis.command.date ?? '') ?? new Date()}
            onSelect={(value) => {
              patchRow(rowEdit.itemId, { date: toISODate(value) });
              setRowEdit(null);
            }}
            title="Date"
          />
          <FormSheet
            visible={rowEdit.field === 'name'}
            onClose={() => setRowEdit(null)}
            title="Name"
            submitLabel="Save name"
            onSubmit={() => {
              patchRow(rowEdit.itemId, { merchant: nameDraft.trim() || null });
              setRowEdit(null);
            }}>
            <Field
              label="What is this for?"
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="e.g. Zomato"
              autoFocus
            />
          </FormSheet>
          <FormSheet
            visible={rowEdit.field === 'amount'}
            onClose={() => setRowEdit(null)}
            title="Amount"
            submitLabel="Set amount"
            onSubmit={() => {
              patchRow(rowEdit.itemId, { amount: amountDraft > 0 ? amountDraft / 100 : null });
              setRowEdit(null);
            }}>
            <AmountField
              label="Amount"
              valueMinor={amountDraft}
              onChangeMinor={setAmountDraft}
              currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
              autoFocus
            />
          </FormSheet>
        </>
      ) : null}
    </Screen>
  );
}

/* --------------------------------- Pieces ---------------------------------- */

function HeaderCloseButton() {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Close quick entry"
      android_ripple={{ color: d.color.ripple, borderless: true }}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name="close" size={d.size.iconToolbar} color={d.color.ink} accessible={false} />
    </Pressable>
  );
}
