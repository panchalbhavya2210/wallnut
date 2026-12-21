import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { IconName, Row } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, SegmentedControl } from '@/components/ui/controls';
import { Field as InputField } from '@/components/ui/primitives';
import { AmountField, BottomSheet, DatePickerSheet, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { AmountDisplay, AmountKeypad } from '@/components/AmountKeypad';
import { AmountCalculatorSheet } from '@/components/AmountCalculator';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { ACCOUNT_TYPE_LABELS, listAccounts, listSelectableAccounts } from '@/services/accounts.service';
import { listCategories } from '@/services/categories.service';
import { listTags } from '@/services/tags.service';
import {
  createTransaction,
  deleteTransaction,
  getRecentMerchants,
  getTransactionDetail,
  updateTransaction,
  type TransactionSplitInput,
} from '@/services/transactions.service';
import { addAttachment } from '@/services/attachments.service';
import { aiFeatureStatus, aiStatusMessage } from '@/ai/client';
import { suggestCategory, type CategorySuggestion } from '@/ai/features';
import { analyzeQuickEntry } from '@/ai/commands';
import { fromISODate, toISODate } from '@/utils/date';
import { currencyInfo } from '@/utils/money';
import { formatCalculatorAmount } from '@/utils/calculator';
import type { TransactionType } from '@/db/schema';

/**
 * Quick-add / edit transaction. Amount first, everything else one tap away in
 * sheets. Never more than one screen, never a giant form.
 */

type ComposerType = 'expense' | 'income' | 'transfer';

export default function TransactionComposer() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const money = useMoney();
  const params = useLocalSearchParams<{ id?: string; type?: string; templateId?: string; amount?: string; accountId?: string; categoryId?: string; merchant?: string; to?: string; date?: string; notes?: string }>();
  const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const editingId = params.id;

  const settings = useSettingsStore((state) => state);
  const updateFinance = useSettingsStore((state) => state.update);

  const [type, setType] = useState<ComposerType>((param(params.type) as ComposerType) ?? settings.finance.defaultTransactionType);
  // Quick templates (and deep links) prefill amount/account/category/merchant.
  const [amountText, setAmountText] = useState(() => param(params.amount) ?? '');
  const [accountId, setAccountId] = useState<string | null>(() => param(params.accountId) ?? settings.finance.defaultAccountId);
  const [transferAccountId, setTransferAccountId] = useState<string | null>(() => param(params.to) ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(() => param(params.categoryId) ?? settings.finance.defaultCategoryId);
  const [merchant, setMerchant] = useState(() => param(params.merchant) ?? '');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => fromISODate(param(params.date) ?? '') ?? new Date());
  const [notes, setNotes] = useState(() => param(params.notes) ?? '');
  const [reference, setReference] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [splits, setSplits] = useState<TransactionSplitInput[]>([]);
  const [isReviewed, setIsReviewed] = useState(true);
  const [pendingFiles, setPendingFiles] = useState<{ uri: string; name: string; mimeType?: string | null; size?: number | null }[]>([]);
  const [sheet, setSheet] = useState<'none' | 'category' | 'account' | 'to' | 'merchant' | 'date' | 'tags' | 'advanced' | 'split'>('none');
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<CategorySuggestion | null>(null);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiFillText, setAiFillText] = useState('');
  const [aiFilling, setAiFilling] = useState(false);
  const [loaded, setLoaded] = useState(!editingId);
  /** Optional fields live under "More details"; revealed when editing populated data. */
  const [detailsOpen, setDetailsOpen] = useState(false);
  /** One numeric input surface at a time: collapse the custom pad while typing text. */
  const [textFocused, setTextFocused] = useState(false);

  const categoriesQuery = useQuery(() => listCategories(), []);
  const accountsQuery = useQuery(() => listSelectableAccounts(), []);
  const allAccountsQuery = useQuery(() => listAccounts(), []);
  const tagsQuery = useQuery(() => listTags(), []);
  const recentMerchants = useQuery(() => getRecentMerchants(14), []);

  /* ------------------------------ Load for edit ----------------------------- */
  useEffect(() => {
    if (!editingId) return;
    let cancelled = false;
    void (async () => {
      const detail = await getTransactionDetail(editingId);
      if (cancelled || !detail) return;
      setType(detail.type === 'income' ? 'income' : detail.type === 'transfer' ? 'transfer' : 'expense');
      setAmountText((Math.abs(detail.amount) / 100).toFixed(2).replace(/\.00$/, ''));
      setAccountId(detail.accountId);
      setTransferAccountId(detail.transferAccountId);
      setCategoryId(detail.categoryId);
      setMerchant(detail.merchant ?? '');
      setDescription(detail.description ?? '');
      setDate(fromISODate(detail.date) ?? new Date());
      setNotes(detail.notes ?? '');
      setReference(detail.reference ?? '');
      setTagIds(detail.tagIds);
      setIsReviewed(detail.isReviewed);
      if (detail.splits.length > 0) {
        setSplits(detail.splits.map((split) => ({ categoryId: split.categoryId, amount: split.amount, note: split.note })));
      }
      if (
        detail.description ||
        detail.reference ||
        detail.notes ||
        detail.tagIds.length > 0 ||
        detail.splits.length > 0 ||
        !detail.isReviewed
      ) {
        setDetailsOpen(true);
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [editingId]);

  /* ------------------------------ Derived state ----------------------------- */
  const selectedAccount = useMemo(
    () => allAccountsQuery.data?.find((account) => account.id === accountId) ?? null,
    [allAccountsQuery.data, accountId],
  );
  const selectedCategory = useMemo(
    () => categoriesQuery.data?.find((category) => category.id === categoryId) ?? null,
    [categoriesQuery.data, categoryId],
  );
  const transferAccount = useMemo(
    () => allAccountsQuery.data?.find((account) => account.id === transferAccountId) ?? null,
    [allAccountsQuery.data, transferAccountId],
  );

  const amountMinor = useMemo(() => {
    const parsed = Number(amountText || '0');
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }, [amountText]);

  useEffect(() => {
    if (!accountId && accountsQuery.data && accountsQuery.data.length > 0) {
      setAccountId(accountsQuery.data[0]!.id);
    }
  }, [accountsQuery.data, accountId]);

  const categoryItems = useMemo(() => {
    const list = categoriesQuery.data ?? [];
    const typeFilter = type === 'income' ? 'income' : 'expense';
    const filtered = list.filter((category) => !category.parentId && category.type === typeFilter);
    const byParent = new Map<string, typeof list>();
    for (const category of list) {
      if (!category.parentId) continue;
      const bucket = byParent.get(category.parentId) ?? [];
      bucket.push(category);
      byParent.set(category.parentId, bucket);
    }
    return filtered.flatMap((parent) => [
      {
        id: parent.id,
        label: parent.name,
        icon: parent.icon as IconName,
        color: parent.color,
        section: type === 'income' ? 'Income' : 'Categories',
      },
      ...(byParent.get(parent.id) ?? []).map((child) => ({
        id: child.id,
        label: child.name,
        icon: child.icon as IconName,
        color: child.color,
        section: parent.name,
      })),
    ]);
  }, [categoriesQuery.data, type]);

  const splitRemaining = amountMinor - splits.reduce((sum, split) => sum + Math.round(split.amount), 0);

  // A failed save keeps the draft; clear the stale error once the user edits.
  useEffect(() => {
    setSaveError(null);
  }, [type, amountText, accountId, transferAccountId, categoryId, merchant, date, notes, reference, description, isReviewed, splits]);

  // The suggestion belongs to the merchant/amount it was made for.
  useEffect(() => {
    setAiSuggestion(null);
  }, [merchant, categoryId, type]);

  const suggestCategoryWithAi = async () => {
    const status = aiFeatureStatus('categorization');
    if (status) {
      toast.show(aiStatusMessage(status));
      router.push('/settings/ai' as never);
      return;
    }
    setAiSuggesting(true);
    try {
      const categories = categoryItems.map((item) => ({
        id: item.id,
        name: item.label,
        parentName: item.section !== 'Categories' && item.section !== 'Income' ? item.section : null,
      }));
      const result = await suggestCategory({
        merchant,
        amountMinor,
        type: type === 'income' ? 'income' : 'expense',
        categories,
      });
      if (result.ok) setAiSuggestion(result.data);
      else toast.error(aiStatusMessage(result.error));
    } catch {
      toast.error('Could not ask DeepSeek for a category');
    } finally {
      setAiSuggesting(false);
    }
  };

  const fillFromSentence = async () => {
    const sentence = aiFillText.trim();
    if (!sentence || aiFilling) return;
    const status = aiFeatureStatus('quickEntry');
    if (status) {
      toast.show(aiStatusMessage(status));
      router.push('/settings/ai' as never);
      return;
    }
    setAiFilling(true);
    try {
      const result = await analyzeQuickEntry(sentence, {
        typeHint: type === 'transfer' ? 'transfer' : type === 'income' ? 'income' : 'expense',
      });
      if (!result.ok) {
        toast.error(aiStatusMessage(result.error));
        return;
      }
      const analysis = result.data;
      const { command, resolved, amountMinor, questions } = analysis;
      const plain =
        command.intent === 'CREATE_TRANSACTION' ||
        command.intent === 'CREATE_INCOME' ||
        command.intent === 'CREATE_TRANSFER';
      // Anything with a different shape (shared bill, loan, recurring) keeps
      // its dedicated verification screen; a partial composer would be lying.
      if (!plain || amountMinor === null || !resolved.account) {
        router.push({ pathname: '/quick-entry', params: { q: sentence } } as never);
        return;
      }

      setType(command.intent === 'CREATE_TRANSFER' ? 'transfer' : command.intent === 'CREATE_INCOME' ? 'income' : 'expense');
      setAmountText(String(command.amount ?? amountMinor / 100));
      setAccountId(resolved.account.id);
      if (resolved.toAccount) setTransferAccountId(resolved.toAccount.id);
      if (resolved.category) setCategoryId(resolved.category.id);
      if (command.merchant) setMerchant(command.merchant);
      if (command.date) setDate(fromISODate(command.date) ?? new Date());
      if (command.notes) setNotes(command.notes);
      setAiFillText('');
      const pending = questions.length > 0;
      toast.success('Review the fields, then save', {
        title: pending ? 'AI filled what it could' : 'AI filled the form',
        durationMs: 4200,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read that sentence');
    } finally {
      setAiFilling(false);
    }
  };

  /* --------------------------------- Actions -------------------------------- */

  const save = async () => {
    // A ref guard closes the same-tick double-tap race that a state flag cannot:
    // two taps before the first re-render used to create two transactions.
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (amountMinor === 0) throw new Error('Enter an amount above zero.');
      if (!accountId) throw new Error('Choose an account.');
      if (type === 'transfer' && !transferAccountId) throw new Error('Choose the destination account.');
      if (type === 'transfer' && accountId === transferAccountId) throw new Error('Choose two different accounts.');
      if (type === 'expense' && splits.length > 0 && splitRemaining !== 0) {
        throw new Error('Splits must add up to the total amount.');
      }

      const payload = {
        accountId,
        categoryId: type === 'transfer' ? null : categoryId,
        amount: amountMinor,
        type: (type === 'expense' ? 'expense' : type === 'income' ? 'income' : 'transfer') as TransactionType,
        merchant: merchant || null,
        description: description || null,
        date: toISODate(date),
        notes: notes || null,
        reference: reference || null,
        transferAccountId: type === 'transfer' ? transferAccountId : null,
        isReviewed,
        splits: type === 'expense' || type === 'income' ? splits : [],
        tagIds,
        applyRules: !editingId,
      };

      let savedId = editingId ?? null;
      if (editingId) {
        await updateTransaction(editingId, payload);
      } else {
        const created = await createTransaction(payload);
        savedId = created.id;
      }

      // The ledger row is already committed at this point. Attachment or
      // settings failures must not throw back into the save handler — retrying
      // a "failed" save would create a duplicate transaction.
      if (savedId && pendingFiles.length > 0) {
        for (const file of pendingFiles) {
          try {
            await addAttachment(savedId, file);
          } catch {
            toast.error('Transaction saved, but the receipt could not be attached.');
            break;
          }
        }
      }

      if (!editingId) {
        try {
          updateFinance('finance', {
            defaultAccountId: accountId,
            defaultCategoryId: categoryId,
          });
        } catch {
          // Remembering defaults is a convenience; never fail the save for it.
        }
      }
      const kind = type === 'transfer' ? 'Transfer' : type === 'income' ? 'Income' : 'Expense';
      toast.success(`${money.format(amountMinor)}${merchant ? ` · ${merchant}` : ''}`, {
        title: editingId ? `${kind} updated` : `${kind} saved`,
      });
      router.back();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the transaction';
      // Keep the draft and offer Retry in place (§08); never imply it saved.
      setSaveError(message);
      toast.error(message, { title: 'Not saved' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editingId) return;
    const ok = await confirm({ title: 'Delete this transaction?', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    await deleteTransaction(editingId);
    toast.show('Transaction deleted');
    router.back();
  };

  const pickReceipt = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled) return;
      setPendingFiles((current) => [
        ...current,
        ...result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name ?? 'receipt',
          mimeType: asset.mimeType,
          size: asset.size,
        })),
      ]);
      if (editingId) {
        for (const asset of result.assets) {
          await addAttachment(editingId, {
            uri: asset.uri,
            name: asset.name ?? 'receipt',
            mimeType: asset.mimeType,
            size: asset.size,
          });
        }
        setPendingFiles((current) => current.slice(0, 0));
        toast.success('Receipt attached');
      }
    } catch {
      toast.error('Could not attach that file');
    }
  };

  const detailsSummary = [
    tagIds.length > 0 ? `${tagIds.length} tag${tagIds.length === 1 ? '' : 's'}` : null,
    splits.length > 0 ? `${splits.length} split${splits.length === 1 ? '' : 's'}` : null,
    pendingFiles.length > 0 ? `${pendingFiles.length} receipt${pendingFiles.length === 1 ? '' : 's'}` : null,
    !isReviewed ? 'Needs review' : null,
    description ? 'Description' : null,
    reference ? 'Reference' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: d.color.canvas, paddingTop: insets.top }}>
      {/* Header: 56 dp bar, 48 dp leading close, 48 dp delete when editing */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.related,
          minHeight: d.size.appBar,
          paddingHorizontal: layout.gutter,
        }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => ({
            width: d.size.touchTarget,
            height: d.size.touchTarget,
            borderRadius: d.shape.input,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? d.color.pressed : 'transparent',
          })}>
          <Ionicons name="close" size={d.size.iconToolbar} color={d.color.ink} />
        </Pressable>
        <AppText variant="title" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
          {editingId ? 'Edit transaction' : 'New transaction'}
        </AppText>
        {editingId ? (
          <Pressable
            onPress={() => void remove()}
            accessibilityRole="button"
            accessibilityLabel="Delete"
            style={({ pressed }) => ({
              width: d.size.touchTarget,
              height: d.size.touchTarget,
              borderRadius: d.shape.input,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? d.color.pressed : 'transparent',
            })}>
            <Ionicons name="trash-outline" size={d.size.iconToolbar} color={d.color.expense} />
          </Pressable>
        ) : (
          <View style={{ width: d.size.touchTarget }} />
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: layout.gutter, paddingBottom: d.space.section }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Natural-language fill. AI only populates the form; Save is still the only write path. */}
        {!editingId && settings.ai.enabled && settings.ai.quickEntry && settings.ai.apiKey.trim() ? (
          <View style={{ gap: d.space.tight, marginBottom: d.space.block }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                minHeight: 56,
                paddingLeft: d.size.fieldHorizontalInset,
                paddingRight: d.space.tight,
                borderRadius: d.shape.input,
                backgroundColor: d.color.mutedSurface,
                borderWidth: 1,
                borderColor: d.color.outline,
              }}>
              <Ionicons name="sparkles-outline" size={d.size.iconRow} color={d.color.primary} />
              <TextInput
                value={aiFillText}
                onChangeText={setAiFillText}
                onFocus={() => setTextFocused(true)}
                onBlur={() => setTextFocused(false)}
                placeholder="Describe it — “450 zomato yesterday”"
                placeholderTextColor={d.color.mutedInk}
                editable={!aiFilling}
                returnKeyType="go"
                accessibilityLabel="Describe a transaction"
                onSubmitEditing={() => void fillFromSentence()}
                style={{
                  flex: 1,
                  color: d.color.ink,
                  fontFamily: d.type.body.fontFamily,
                  fontSize: d.type.body.fontSize,
                  lineHeight: d.type.body.lineHeight,
                  paddingVertical: 0,
                }}
              />
              <Pressable
                onPress={() => void fillFromSentence()}
                disabled={!aiFillText.trim() || aiFilling}
                accessibilityRole="button"
                accessibilityLabel="Fill the form from this sentence"
                style={({ pressed }) => ({
                  width: d.size.touchTarget,
                  height: d.size.touchTarget,
                  borderRadius: d.shape.input,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: aiFillText.trim() ? d.color.primary : 'transparent',
                  opacity: pressed || aiFilling ? 0.6 : 1,
                })}>
                <Ionicons
                  name={aiFilling ? 'hourglass-outline' : 'arrow-up'}
                  size={d.size.iconRow}
                  color={aiFillText.trim() ? d.color.onPrimary : d.color.mutedInk}
                />
              </Pressable>
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Wallnut fills the amount, merchant, category and account. Nothing is saved until you tap Save.
            </AppText>
          </View>
        ) : null}

        {/* Type first — make the selected kind unmistakable before entry */}
        <SegmentedControl
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfer' },
          ]}
          value={type}
          onChange={(value) => setType(value)}
        />

        {/* Amount display + calculator */}
        <View style={{ alignItems: 'center', paddingVertical: d.space.block, gap: d.space.related }}>
          <AmountDisplay
            value={amountText}
            currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
            tone={type === 'expense' ? 'negative' : type === 'income' ? 'positive' : 'primary'}
          />
          {type !== 'transfer' ? (
            <Pressable
              onPress={() => setCalculatorOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Open amount calculator"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                minHeight: d.size.touchTarget,
                paddingHorizontal: d.space.item,
                borderRadius: d.shape.input,
                backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
              })}>
              <Ionicons name="calculator-outline" size={d.size.iconRow} color={d.color.primary} />
              <AppText variant="action" style={{ color: d.color.ink }}>
                Calculator
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {/* Required fields directly on the canvas — one owner per inset */}
        <View>
          <FieldRow
            icon="wallet-outline"
            iconColor={selectedAccount?.color ?? undefined}
            label={type === 'transfer' ? 'From' : 'Account'}
            value={selectedAccount?.name ?? 'Choose account'}
            onPress={() => setSheet('account')}
          />
          {type === 'transfer' ? (
            <FieldRow
              icon="arrow-forward-circle-outline"
              label="To"
              value={transferAccount?.name ?? 'Choose destination'}
              onPress={() => setSheet('to')}
            />
          ) : null}
          {type !== 'transfer' ? (
            <FieldRow
              icon={(selectedCategory?.icon as IconName) ?? 'pricetag-outline'}
              iconColor={selectedCategory?.color}
              label="Category"
              value={selectedCategory?.name ?? 'Uncategorised'}
              onPress={() => setSheet('category')}
            />
          ) : null}
          <FieldRow
            icon="storefront-outline"
            label="Merchant"
            value={merchant || 'Add merchant'}
            muted={!merchant}
            onPress={() => setSheet('merchant')}
          />
          <FieldRow
            icon="calendar-outline"
            label="Date"
            value={formatDateLabel(date)}
            onPress={() => setSheet('date')}
            last
          />
        </View>

        {/* Optional note on the main surface; custom pad collapses while typing */}
        <View style={{ marginTop: d.space.block }}>
          <InputField
            label="Note"
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional note"
            onFocus={() => setTextFocused(true)}
            onBlur={() => setTextFocused(false)}
          />
        </View>

        {/* AI category suggestion — optional, nothing is applied without a tap */}
        {settings.ai.enabled &&
        settings.ai.categorization &&
        settings.ai.apiKey.trim().length > 0 &&
        type !== 'transfer' &&
        !categoryId &&
        merchant.trim().length >= 2 ? (
          aiSuggestion ? (
            <View
              style={{
                marginTop: d.space.block,
                padding: d.space.block,
                borderRadius: d.shape.panel,
                backgroundColor: d.color.focal,
                gap: d.space.related,
              }}>
              <Row gap="sm">
                <Ionicons name="sparkles-outline" size={d.size.iconInline} color={d.color.onFocal} />
                <AppText variant="action" style={{ color: d.color.onFocal }}>
                  AI suggestion
                </AppText>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  {Math.round(aiSuggestion.confidence * 100)}% confident
                </AppText>
              </Row>
              <AppText variant="row" style={{ color: d.color.onFocal }}>
                {aiSuggestion.path ? `${aiSuggestion.path} › ` : ''}
                {aiSuggestion.categoryName}
              </AppText>
              <Row gap="sm">
                <Button
                  label="Use category"
                  size="sm"
                  onPress={() => {
                    setCategoryId(aiSuggestion.categoryId);
                    setAiSuggestion(null);
                    toast.success(`Category set to ${aiSuggestion.categoryName}`);
                  }}
                />
                <Button label="Dismiss" size="sm" variant="secondary" onPress={() => setAiSuggestion(null)} />
              </Row>
            </View>
          ) : (
            <Pressable
              onPress={() => void suggestCategoryWithAi()}
              disabled={aiSuggesting}
              accessibilityRole="button"
              accessibilityLabel="Suggest category with AI"
              style={({ pressed }) => ({
                marginTop: d.space.block,
                minHeight: d.size.touchTarget,
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                alignSelf: 'flex-start',
                opacity: pressed || aiSuggesting ? 0.65 : 1,
              })}>
              <Ionicons name={aiSuggesting ? 'hourglass-outline' : 'sparkles-outline'} size={d.size.iconInline} color={d.color.primary} />
              <AppText variant="action" style={{ color: d.color.primary }}>
                {aiSuggesting ? 'Asking DeepSeek…' : 'Suggest category with AI'}
              </AppText>
            </Pressable>
          )
        ) : null}

        {/* Everything optional lives under one disclosure (no nested cards) */}
        <View style={{ marginTop: d.space.block, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: d.color.divider }}>
          <Pressable
            onPress={() => setDetailsOpen((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel="More details"
            accessibilityState={{ expanded: detailsOpen }}
            style={({ pressed }) => ({
              minHeight: 56,
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.space.item,
              paddingVertical: d.space.item,
              backgroundColor: pressed ? d.color.pressed : 'transparent',
            })}>
            <Ionicons name="options-outline" size={d.size.iconRow} color={d.color.mutedInk} />
            <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                More details
              </AppText>
              <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
                {detailsSummary || 'Tags, splits, receipt, review, description, reference'}
              </AppText>
            </View>
            <Ionicons name={detailsOpen ? 'chevron-up' : 'chevron-down'} size={d.size.iconRow} color={d.color.mutedInk} />
          </Pressable>

          {detailsOpen ? (
            <View style={{ gap: d.space.block, paddingBottom: d.space.section }}>
              <Row gap="sm" wrap>
                <Chip label="Tags" icon="pricetags-outline" selected={tagIds.length > 0} onPress={() => setSheet('tags')} />
                {type !== 'transfer' ? (
                  <Chip label="Split" icon="git-branch-outline" selected={splits.length > 0} onPress={() => setSheet('split')} />
                ) : null}
                <Chip label="Receipt" icon="attach-outline" selected={pendingFiles.length > 0} onPress={pickReceipt} />
                <Chip
                  label={isReviewed ? 'Reviewed' : 'Needs review'}
                  icon={isReviewed ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                  selected={!isReviewed}
                  onPress={() => setIsReviewed((value) => !value)}
                />
                {type !== 'transfer' ? (
                  <Chip
                    label="Shared expense"
                    icon="people-circle-outline"
                    onPress={() => {
                      const prefill = amountText.trim() ? `?amount=${encodeURIComponent(amountText.trim())}` : '';
                      router.push(`/shared/expense/new${prefill}` as never);
                    }}
                  />
                ) : null}
              </Row>

              {tagIds.length > 0 && type !== 'transfer' ? (
                <Row gap="sm" wrap>
                  {tagIds.map((tagId) => {
                    const tag = tagsQuery.data?.find((entry) => entry.id === tagId);
                    if (!tag) return null;
                    return (
                      <Chip
                        key={tagId}
                        label={tag.name}
                        size="sm"
                        selected
                        color={tag.color}
                        onPress={() => setTagIds((current) => current.filter((id) => id !== tagId))}
                      />
                    );
                  })}
                </Row>
              ) : null}

              {splits.length > 0 ? (
                <View style={{ gap: d.space.related }}>
                  <Row justify="space-between" align="center">
                    <AppText variant="action" style={{ color: d.color.ink }}>
                      Splits
                    </AppText>
                    <AppText variant="meta" tone={splitRemaining === 0 ? 'positive' : 'negative'}>
                      {splitRemaining === 0 ? 'Balanced' : `Unallocated ${money.format(splitRemaining, { absolute: true })}`}
                    </AppText>
                  </Row>
                  {splits.map((split, index) => {
                    const category = categoriesQuery.data?.find((entry) => entry.id === split.categoryId);
                    return (
                      <Row key={index} justify="space-between" style={{ minHeight: 40 }}>
                        <Row gap="sm">
                          <Ionicons
                            name={(category?.icon as IconName) ?? 'pricetag-outline'}
                            size={16}
                            color={category?.color ?? d.color.mutedInk}
                          />
                          <AppText variant="body" style={{ color: d.color.ink }}>
                            {category?.name ?? 'Category'}
                          </AppText>
                        </Row>
                        <MoneyText amount={split.amount} variant="money" tone="neutral" showSign={false} />
                      </Row>
                    );
                  })}
                  <Pressable
                    onPress={() => setSheet('split')}
                    accessibilityRole="button"
                    accessibilityLabel="Edit splits"
                    style={{ minHeight: d.size.touchTarget, justifyContent: 'center', alignSelf: 'flex-start' }}>
                    <AppText variant="action" style={{ color: d.color.primary }}>
                      Edit splits
                    </AppText>
                  </Pressable>
                </View>
              ) : null}

              {pendingFiles.length > 0 ? (
                <View style={{ gap: d.space.related }}>
                  {pendingFiles.map((file, index) => (
                    <Row key={`${file.uri}-${index}`} gap="sm" style={{ minHeight: 40 }}>
                      <Ionicons name="attach-outline" size={16} color={d.color.mutedInk} />
                      <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk, flex: 1 }}>
                        {file.name}
                      </AppText>
                      <Pressable
                        onPress={() => setPendingFiles((current) => current.filter((_, i) => i !== index))}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${file.name}`}
                        style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} />
                      </Pressable>
                    </Row>
                  ))}
                </View>
              ) : null}

              <InputField
                label="Short description"
                value={description}
                onChangeText={setDescription}
                placeholder="What was this for?"
                onFocus={() => setTextFocused(true)}
                onBlur={() => setTextFocused(false)}
              />
              <InputField
                label="Reference"
                value={reference}
                onChangeText={setReference}
                placeholder="UPI / cheque / invoice number"
                onFocus={() => setTextFocused(true)}
                onBlur={() => setTextFocused(false)}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Numeric surface collapses while a text field has the keyboard */}
      <View
        style={{
          paddingHorizontal: layout.gutter,
          paddingTop: d.space.item,
          paddingBottom: Math.max(insets.bottom, d.space.item),
          gap: d.space.item,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: d.color.divider,
          backgroundColor: d.color.canvas,
        }}>
        {!textFocused ? <AmountKeypad value={amountText} onChange={setAmountText} onSubmit={save} /> : null}
        {saveError ? (
          <View
            accessibilityRole="alert"
            style={{
              gap: d.space.related,
              padding: d.space.item,
              borderRadius: d.shape.panel,
              backgroundColor: d.color.expenseSoft,
            }}>
            <View style={{ gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.expense }}>
                Couldn’t save this {type === 'transfer' ? 'transfer' : type}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.ink }}>
                {saveError} Your entries are still here.
              </AppText>
            </View>
            <Button label="Try again" variant="secondary" onPress={() => void save()} />
          </View>
        ) : null}
        <Button
          label={editingId ? 'Save changes' : `Add ${type === 'transfer' ? 'transfer' : type}`}
          size="lg"
          fullWidth
          loading={saving}
          disabled={!loaded || amountMinor === 0}
          onPress={() => void save()}
        />
      </View>

      {/* Sheets */}
      <AmountCalculatorSheet
        key={calculatorOpen ? 'calculator-open' : 'calculator-closed'}
        visible={calculatorOpen}
        onClose={() => setCalculatorOpen(false)}
        initialMinor={amountMinor}
        onApply={(minor) => {
          const decimals = currencyInfo(money.currency).decimals;
          setAmountText(formatCalculatorAmount(minor / 10 ** decimals));
        }}
      />
      <PickerSheet
        visible={sheet === 'category'}
        onClose={() => setSheet('none')}
        title="Category"
        items={categoryItems}
        selectedId={categoryId}
        onSelect={(item) => {
          setCategoryId(item.id);
          setSheet('none');
        }}
        createLabel="New category"
        onCreate={() => {
          setSheet('none');
          router.push('/categories');
        }}
      />
      <PickerSheet
        visible={sheet === 'account'}
        onClose={() => setSheet('none')}
        title={type === 'transfer' ? 'From account' : 'Account'}
        items={(accountsQuery.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: `${ACCOUNT_TYPE_LABELS[account.type]} · ${money.format(account.currentBalance)}`,
          icon: 'wallet-outline' as IconName,
          color: account.color ?? undefined,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          if (item.id === transferAccountId) setTransferAccountId(null);
          setSheet('none');
        }}
        createLabel="Manage accounts"
        onCreate={() => {
          setSheet('none');
          router.push('/accounts');
        }}
      />
      <PickerSheet
        visible={sheet === 'to'}
        onClose={() => setSheet('none')}
        title="Destination account"
        items={(accountsQuery.data ?? [])
          .filter((account) => account.id !== accountId)
          .map((account) => ({
            id: account.id,
            label: account.name,
            subtitle: `${ACCOUNT_TYPE_LABELS[account.type]} · ${money.format(account.currentBalance)}`,
            icon: 'wallet-outline' as IconName,
            color: account.color ?? undefined,
          }))}
        selectedId={transferAccountId}
        onSelect={(item) => {
          setTransferAccountId(item.id);
          setSheet('none');
        }}
      />
      <MerchantSheet
        visible={sheet === 'merchant'}
        onClose={() => setSheet('none')}
        value={merchant}
        recent={(recentMerchants.data ?? []).map((entry) => entry.merchant)}
        onSave={(value) => {
          setMerchant(value);
          setSheet('none');
        }}
      />
      <DatePickerSheet
        visible={sheet === 'date'}
        onClose={() => setSheet('none')}
        value={date}
        onSelect={setDate}
      />
      <PickerSheet
        visible={sheet === 'tags'}
        onClose={() => setSheet('none')}
        title="Tags"
        items={(tagsQuery.data ?? []).map((tag) => ({
          id: tag.id,
          label: tag.name,
          icon: 'pricetag-outline' as IconName,
          color: tag.color,
        }))}
        selectedIds={tagIds}
        emptyTitle="No tags yet"
        emptyMessage="Create tags like Trip, Work or Tax to group transactions across categories."
        createLabel="New tag"
        onCreate={() => {
          setNewTagName('');
          setSheet('none');
          setNewTagOpen(true);
        }}
        onSelect={(item) => {
          setTagIds((current) =>
            current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id],
          );
        }}
      />

      <FormSheet
        visible={newTagOpen}
        onClose={() => setNewTagOpen(false)}
        title="New tag"
        submitLabel="Create tag"
        submitDisabled={!newTagName.trim()}
        onSubmit={async () => {
          try {
            const { createTag } = await import('@/services/tags.service');
            const tag = await createTag(newTagName.trim());
            setTagIds((current) => (current.includes(tag.id) ? current : [...current, tag.id]));
            setNewTagOpen(false);
            toast.success(`Tag "${tag.name}" created`);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not create the tag');
          }
        }}>
        <Field
          label="Tag name"
          value={newTagName}
          onChangeText={setNewTagName}
          placeholder="e.g. Goa trip, Work, Tax"
          autoFocus
        />
        <AppText variant="caption" tone="muted">
          Tags sit beside categories: one category per transaction, as many tags as you like.
        </AppText>
      </FormSheet>
      <SplitSheet
        visible={sheet === 'split'}
        onClose={() => setSheet('none')}
        total={amountMinor}
        splits={splits}
        onSplits={setSplits}
        categories={categoryItems}
      />
    </View>
  );
}

/* --------------------------------- Pieces ---------------------------------- */

function FieldRow({
  icon,
  iconColor,
  label,
  value,
  onPress,
  muted,
  last,
}: {
  icon: IconName;
  iconColor?: string;
  label: string;
  value: string;
  onPress: () => void;
  muted?: boolean;
  last?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      android_ripple={{ color: d.color.ripple }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: 56,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: d.color.divider,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name={icon} size={d.size.iconRow} color={iconColor ?? d.color.mutedInk} />
      <AppText variant="meta" style={{ width: 76, color: d.color.mutedInk }}>
        {label}
      </AppText>
      <AppText variant="row" numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: muted ? d.color.mutedInk : d.color.ink }}>
        {value}
      </AppText>
      <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} />
    </Pressable>
  );
}

function formatDateLabel(date: Date): string {
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (isToday) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function MerchantSheet({
  visible,
  onClose,
  value,
  recent,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  value: string;
  recent: string[];
  onSave: (value: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [text, setText] = useState(value);
  useEffect(() => {
    if (visible) setText(value);
  }, [visible, value]);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Merchant"
      footer={<Button label="Use merchant" fullWidth onPress={() => onSave(text.trim())} />}>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
        <Field label="Merchant name" value={text} onChangeText={setText} placeholder="e.g. Amazon, Swiggy, Landlord" autoFocus />
        {recent.length > 0 ? (
          <View style={{ gap: d.space.related }}>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Recent merchants
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {recent.map((entry) => (
                <Chip key={entry} label={entry} onPress={() => onSave(entry)} />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}

function AdvancedSheet({
  visible,
  onClose,
  notes,
  reference,
  description,
  onNotes,
  onReference,
  onDescription,
}: {
  visible: boolean;
  onClose: () => void;
  notes: string;
  reference: string;
  description: string;
  onNotes: (value: string) => void;
  onReference: (value: string) => void;
  onDescription: (value: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Details" footer={<Button label="Done" fullWidth onPress={onClose} />}>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
        <Field label="Short description" value={description} onChangeText={onDescription} placeholder="What was this for?" />
        <Field label="Notes" value={notes} onChangeText={onNotes} placeholder="Anything you'll want to remember" multiline />
        <Field label="Reference" value={reference} onChangeText={onReference} placeholder="UPI / cheque / invoice number" />
      </View>
    </BottomSheet>
  );
}

function SplitSheet({
  visible,
  onClose,
  total,
  splits,
  onSplits,
  categories,
}: {
  visible: boolean;
  onClose: () => void;
  total: number;
  splits: TransactionSplitInput[];
  onSplits: (splits: TransactionSplitInput[]) => void;
  categories: { id: string; label: string; icon: IconName; color: string; section?: string }[];
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const [picking, setPicking] = useState(false);
  const [draftMinor, setDraftMinor] = useState(0);
  const [draftCategory, setDraftCategory] = useState<string | null>(null);
  const remaining = total - splits.reduce((sum, split) => sum + Math.round(split.amount), 0);
  const draftCategoryEntry = categories.find((entry) => entry.id === draftCategory);
  const canAdd = Boolean(draftCategory) && draftMinor > 0;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Split transaction"
      footer={
        <Button
          label={remaining === 0 ? 'Done' : 'Allocate the full amount'}
          fullWidth
          disabled={remaining !== 0}
          onPress={onClose}
        />
      }>
      <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
        <View style={{ gap: d.space.related }}>
          <Row justify="space-between" align="center" gap="sm">
            <AppText variant="section" style={{ color: d.color.ink }}>
              Splits
            </AppText>
            <AppText
              variant="action"
              style={{
                color: remaining === 0 ? d.color.income : remaining > 0 ? d.color.warning : d.color.expense,
              }}>
              {remaining === 0
                ? 'Balanced'
                : remaining > 0
                  ? `${money.format(remaining)} unallocated`
                  : `${money.format(Math.abs(remaining))} over total`}
            </AppText>
          </Row>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Split {money.format(total)} across categories. Analytics use the split amounts.
          </AppText>
        </View>

        {splits.length > 0 ? (
          <View>
            {splits.map((split, index) => {
              const category = categories.find((entry) => entry.id === split.categoryId);
              return (
                <React.Fragment key={index}>
                  {index > 0 ? (
                    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
                  ) : null}
                  <Row justify="space-between" gap="sm" style={{ minHeight: d.size.ledgerRowOneLine }}>
                    <Row gap="sm" style={{ flex: 1, minWidth: 0 }}>
                      <View
                        style={{
                          width: d.size.ledgerIcon,
                          height: d.size.ledgerIcon,
                          borderRadius: d.shape.categoryTile,
                          backgroundColor: `${category?.color ?? d.color.primary}1F`,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Ionicons
                          name={(category?.icon as IconName) ?? 'pricetag-outline'}
                          size={d.size.iconRow}
                          color={category?.color ?? d.color.primary}
                        />
                      </View>
                      <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                        {category?.label ?? 'Category'}
                      </AppText>
                    </Row>
                    <MoneyText amount={split.amount} variant="money" tone="neutral" showSign={false} />
                    <IconButton
                      icon="close-circle-outline"
                      accessibilityLabel={`Remove ${category?.label ?? 'split'}`}
                      onPress={() => onSplits(splits.filter((_, i) => i !== index))}
                      color={d.color.mutedInk}
                    />
                  </Row>
                </React.Fragment>
              );
            })}
          </View>
        ) : null}

        <View style={{ gap: d.space.block }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Add a split
          </AppText>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`Split category: ${draftCategoryEntry?.label ?? 'Choose category'}`}
            style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Category
            </AppText>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                minHeight: d.size.field,
                paddingHorizontal: d.size.fieldHorizontalInset,
                borderRadius: d.shape.input,
                borderWidth: 1,
                borderColor: d.color.outline,
                backgroundColor: d.color.mutedSurface,
              }}>
              <Ionicons
                name={(draftCategoryEntry?.icon as IconName) ?? 'pricetag-outline'}
                size={d.size.iconRow}
                color={draftCategoryEntry?.color ?? d.color.mutedInk}
              />
              <AppText
                variant="body"
                numberOfLines={1}
                style={{ flex: 1, color: draftCategoryEntry ? d.color.ink : d.color.mutedInk }}>
                {draftCategoryEntry?.label ?? 'Choose category'}
              </AppText>
              <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} />
            </View>
          </Pressable>
          <AmountField
            label="Amount"
            valueMinor={draftMinor}
            onChangeMinor={setDraftMinor}
            currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
          />
          <Button
            label="Add split"
            variant="secondary"
            disabled={!canAdd}
            onPress={() => {
              if (!draftCategory || draftMinor <= 0) return;
              onSplits([...splits, { categoryId: draftCategory, amount: Math.round(draftMinor) }]);
              setDraftCategory(null);
              setDraftMinor(0);
            }}
          />
        </View>
      </View>

      <PickerSheet
        visible={picking}
        onClose={() => setPicking(false)}
        title="Split category"
        items={categories}
        selectedId={draftCategory}
        onSelect={(item) => {
          setDraftCategory(item.id);
          setPicking(false);
        }}
      />
    </BottomSheet>
  );
}
