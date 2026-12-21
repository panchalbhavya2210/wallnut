import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, IconName, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, IconButton, SegmentedControl } from '@/components/ui/controls';
import { LedgerRow } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { AmountField, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { createTemplate, deleteTemplate, listTemplates, markTemplateUsed, updateTemplate } from '@/services/templates.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { ACCOUNT_TYPE_LABELS, listAccounts } from '@/services/accounts.service';
import type { TransactionTemplate } from '@/db/schema';

/**
 * Quick templates — prefill the composer with one tap, never auto-save.
 *
 * Ledger template (§06): plain template rows with exact amount and visible
 * Use / Edit / Delete actions; the editor is a contract FormSheet.
 */
export default function TemplatesScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionTemplate | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState('');
  const [picker, setPicker] = useState<'none' | 'category' | 'account'>('none');

  const query = useQuery(async () => {
    const [templates, categories, accounts] = await Promise.all([listTemplates(), listCategories(), listAccounts()]);
    return { templates, categories, accounts };
  }, []);

  const openEditor = (template: TransactionTemplate | null) => {
    setEditing(template);
    setName(template?.name ?? '');
    setAmount(template?.amount ?? 0);
    setType(template?.type ?? 'expense');
    setCategoryId(template?.categoryId ?? null);
    setAccountId(template?.accountId ?? null);
    setMerchant(template?.merchant ?? '');
    setEditorOpen(true);
  };

  const save = async () => {
    try {
      if (!name.trim()) throw new Error('Give the template a name.');
      if (amount <= 0) throw new Error('Enter an amount.');
      const payload = { name, amount, type, categoryId, accountId, merchant: merchant || null };
      if (editing) {
        await updateTemplate(editing.id, payload);
        toast.success('Template updated');
      } else {
        await createTemplate(payload);
        toast.success('Template created');
      }
      setEditorOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save');
    }
  };

  const templates = query.data?.templates ?? [];

  const apply = async (template: TransactionTemplate) => {
    await markTemplateUsed(template.id);
    const params = new URLSearchParams({
      type: template.type,
      amount: (template.amount / 100).toString(),
      ...(template.categoryId ? { categoryId: template.categoryId } : {}),
      ...(template.accountId ? { accountId: template.accountId } : {}),
      ...(template.merchant ? { merchant: template.merchant } : {}),
    });
    router.push(`/transaction/new?${params.toString()}` as never);
  };

  const remove = async (template: TransactionTemplate) => {
    const ok = await confirm({
      title: `Delete "${template.name}"?`,
      message: 'This removes the shortcut only. Transactions already recorded stay in the ledger.',
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await deleteTemplate(template.id);
      toast.show('Template deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the template');
    }
  };

  const currencySymbol = money.currency === 'INR' ? '₹' : money.currency;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Quick templates"
        subtitle="One tap to prefill — you still confirm before saving"
        hint={{ id: 'templates', message: 'Templates prefill the composer for transactions you repeat. Tap Use for a filled-in form — amount, account, category and merchant all carry over.' }}
        right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add template" />}
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Loading templates…" />
      ) : query.error && !query.data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : templates.length === 0 ? (
        <EmptyState
          title="No templates yet"
          message='"Lunch ₹250 · Food · Cash" — save the transactions you repeat and enter them in two taps.'
          actionLabel="Create a template"
          onAction={() => openEditor(null)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View>
            {templates.map((template, index) => {
              const category = query.data?.categories.find((entry) => entry.id === template.categoryId);
              const account = query.data?.accounts.find((entry) => entry.id === template.accountId);
              const typeLabel = template.type === 'income' ? 'Income' : template.type === 'transfer' ? 'Transfer' : 'Expense';
              const meta = [
                typeLabel,
                category?.name ?? 'Uncategorised',
                account?.name,
                template.usageCount > 0 ? `used ${template.usageCount} time${template.usageCount === 1 ? '' : 's'}` : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const displayAmount = template.type === 'expense' ? -template.amount : template.amount;
              const spokenAmount = money.hidden ? 'Amount hidden' : money.format(displayAmount);

              return (
                <React.Fragment key={template.id}>
                  {index > 0 ? <Divider /> : null}
                  <View style={{ paddingTop: d.space.tight, paddingBottom: d.space.item, gap: d.space.related }}>
                    <LedgerRow
                      title={template.name}
                      subtitle={meta}
                      amountMinor={displayAmount}
                      amountTone={template.type === 'transfer' ? 'neutral' : 'auto'}
                      showSign={template.type !== 'transfer'}
                      icon={(template.icon as IconName) || 'flash-outline'}
                      iconColor={template.type === 'transfer' ? d.color.mutedInk : d.color.primary}
                      accessibilityLabel={`${template.name}, ${meta}, ${spokenAmount}`}
                    />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
                      <Button label="Use" onPress={() => void apply(template)} accessibilityLabel={`Use template ${template.name}`} />
                      <Button label="Edit" variant="secondary" onPress={() => openEditor(template)} accessibilityLabel={`Edit template ${template.name}`} />
                      <Button label="Delete" variant="ghost" onPress={() => void remove(template)} accessibilityLabel={`Delete template ${template.name}`} />
                    </View>
                  </View>
                </React.Fragment>
              );
            })}
          </View>

          <InfoBanner message="Templates only prefill the composer. Nothing is saved until you tap Add — so you can tweak the amount every time." />
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit template' : 'New template'}
        submitLabel={editing ? 'Save template' : 'Create template'}
        onSubmit={save}>
        <Field label="Template name" value={name} onChangeText={setName} placeholder="e.g. Lunch" />
        <AmountField label="Amount" valueMinor={amount} onChangeMinor={setAmount} currencySymbol={currencySymbol} />
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Type
          </AppText>
          <SegmentedControl
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
            ]}
            value={type === 'transfer' ? null : type}
            onChange={(next) => setType(next)}
          />
        </View>
        <Field label="Merchant (optional)" value={merchant} onChangeText={setMerchant} placeholder="e.g. Chai Point" />
        <PickerField
          label="Category"
          value={query.data?.categories.find((entry) => entry.id === categoryId)?.name ?? 'Choose category'}
          icon="pricetag-outline"
          onPress={() => setPicker('category')}
        />
        <PickerField
          label="Account"
          value={query.data?.accounts.find((entry) => entry.id === accountId)?.name ?? 'Choose account'}
          icon="wallet-outline"
          onPress={() => setPicker('account')}
        />
      </FormSheet>

      <PickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker('none')}
        title="Category"
        items={buildCategoryTree(query.data?.categories ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({ id: child.id, label: child.name, icon: child.icon as IconName, color: child.color, section: parent.name })),
        ])}
        selectedId={categoryId}
        onSelect={(item) => {
          setCategoryId(item.id);
          setPicker('none');
        }}
      />
      <PickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker('none')}
        title="Account"
        items={(query.data?.accounts ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: ACCOUNT_TYPE_LABELS[account.type],
          icon: 'wallet-outline' as IconName,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          setPicker('none');
        }}
      />
    </ScrollScreen>
  );
}

/* ------------------------------ Picker field ------------------------------- */

function PickerField({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  icon: IconName;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.tight }}>
      <AppText variant="action" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.item,
          minHeight: d.size.field,
          paddingHorizontal: d.size.fieldHorizontalInset,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
          backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
        })}>
        <Ionicons name={icon} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
        <AppText variant="body" numberOfLines={2} style={{ flex: 1, color: d.color.ink }}>
          {value}
        </AppText>
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </Pressable>
    </View>
  );
}
