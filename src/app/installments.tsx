import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { IconName, KeyValueRow, ListGroup, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, StatusLabel } from '@/components/ui/primitives';
import { AmountField, BottomSheet, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { toast } from '@/stores/ui.store';
import {
  cancelInstallment,
  createInstallment,
  deleteInstallment,
  listInstallmentProgress,
  type InstallmentProgress,
} from '@/services/installments.service';
import { ACCOUNT_TYPE_LABELS, listAccounts } from '@/services/accounts.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { addDays, formatDayMonth, fromISODate, toISODate } from '@/utils/date';

/** Installment plans — one purchase, N linked monthly charges. */
export default function InstallmentsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [editorOpen, setEditorOpen] = useState(false);
  const [name, setName] = useState('');
  const [merchant, setMerchant] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState(0);
  const [count, setCount] = useState(6);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [picker, setPicker] = useState<'none' | 'account' | 'category'>('none');
  const [formError, setFormError] = useState<string | null>(null);
  const [detailPlan, setDetailPlan] = useState<InstallmentProgress | null>(null);

  const query = useQuery(async () => {
    const [plans, accounts, categories] = await Promise.all([listInstallmentProgress(), listAccounts(), listCategories()]);
    return { plans, accounts, categories };
  }, []);

  const data = query.data;
  const monthlyBurden = (data?.plans ?? []).reduce((sum, plan) => sum + plan.nextAmount, 0);
  const todayISO = toISODate(new Date());
  const soonISO = toISODate(addDays(new Date(), 7));

  const groups = useMemo(() => {
    const overdue: InstallmentProgress[] = [];
    const dueSoon: InstallmentProgress[] = [];
    const later: InstallmentProgress[] = [];
    for (const plan of data?.plans ?? []) {
      if (plan.nextDate && plan.nextDate <= todayISO) overdue.push(plan);
      else if (plan.nextDate && plan.nextDate <= soonISO) dueSoon.push(plan);
      else later.push(plan);
    }
    return { overdue, dueSoon, later };
  }, [data?.plans, todayISO, soonISO]);

  const save = async () => {
    setFormError(null);
    try {
      if (!name.trim()) throw new Error('Give the plan a name.');
      if (purchaseAmount <= 0) throw new Error('Enter the purchase amount.');
      if (!accountId) throw new Error('Choose the account the plan bills to.');
      await createInstallment({
        name: name.trim(),
        merchant: merchant.trim() || null,
        purchaseAmount,
        totalCount: count,
        accountId,
        categoryId,
      });
      setEditorOpen(false);
      toast.success('Installment plan created');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not create the plan');
    }
  };

  const cancelPlan = async (plan: InstallmentProgress) => {
    const ok = await confirm({
      title: 'Cancel the remaining installments?',
      message: 'Already-posted charges stay in your ledger.',
      confirmLabel: 'Cancel plan',
      tone: 'danger',
    });
    if (!ok) return;
    await cancelInstallment(plan.plan.id);
    setDetailPlan(null);
    toast.show('Plan cancelled');
  };

  const removePlan = async (plan: InstallmentProgress) => {
    const ok = await confirm({
      title: 'Delete this plan?',
      message: 'Posted transactions are kept; the plan link is removed.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteInstallment(plan.plan.id);
    setDetailPlan(null);
    toast.show('Plan deleted');
  };

  const renderGroup = (title: string, plans: InstallmentProgress[]) => {
    if (plans.length === 0) return null;
    return (
      <ListGroup title={title}>
        {plans.map((plan) => (
          <PlanRow key={plan.plan.id} plan={plan} onOpen={() => setDetailPlan(plan)} />
        ))}
      </ListGroup>
    );
  };

  const detailAccountName = detailPlan
    ? (data?.accounts.find((account) => account.id === detailPlan.plan.accountId)?.name ?? 'Account')
    : '';
  const detailCategoryName = detailPlan
    ? (data?.categories.find((category) => category.id === detailPlan.plan.categoryId)?.name ?? 'Uncategorised')
    : '';
  const detailStatus = detailPlan
    ? !detailPlan.nextDate
      ? 'Complete'
      : detailPlan.nextDate <= todayISO
        ? 'Overdue'
        : detailPlan.nextDate <= soonISO
          ? 'Due soon'
          : 'Scheduled'
    : '';

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Installments"
        subtitle="Split purchases into monthly charges"
        hint={{ id: 'installments', message: 'Installment plans split a purchase into monthly charges. Wallnut posts each charge and tracks the remaining balance.' }}
        right={
          <IconButton
            icon="add"
            onPress={() => {
              setFormError(null);
              setEditorOpen(true);
            }}
            accessibilityLabel="Add installment plan"
          />
        }
      />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading && !data ? (
        <LoadingBlock label="Loading plans…" />
      ) : (data?.plans.length ?? 0) === 0 ? (
        <EmptyState
          title="No installment plans"
          message="Convert a big purchase into N linked monthly charges. The plan and its charges stay connected."
          actionLabel="Create a plan"
          onAction={() => {
            setFormError(null);
            setEditorOpen(true);
          }}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Monthly installments"
            value={<MoneyText amount={monthlyBurden} variant="display" tone="neutral" showSign={false} style={{ color: d.color.onFocal }} />}
            qualifier={`${data?.plans.length ?? 0} active plan${(data?.plans.length ?? 0) === 1 ? '' : 's'} · next monthly charges`}
          />

          {renderGroup('Overdue', groups.overdue)}
          {renderGroup('Due soon', groups.dueSoon)}
          {renderGroup('Later', groups.later)}

          <InfoBanner message="The first installment posts immediately; the rest post automatically on their dates. Every charge carries the plan's id, so you always know where it came from." />
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title="New installment plan"
        submitLabel="Create plan"
        onSubmit={save}
        submitDisabled={purchaseAmount <= 0 || !accountId}>
        {formError ? (
          <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
        <Field label="Plan name" value={name} onChangeText={setName} placeholder="e.g. Laptop" autoFocus />
        <Field label="Merchant (optional)" value={merchant} onChangeText={setMerchant} placeholder="e.g. Croma" />
        <AmountField label="Purchase amount" valueMinor={purchaseAmount} onChangeMinor={setPurchaseAmount} currencySymbol={money.currency === 'INR' ? '₹' : money.currency} />
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Number of installments
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {[3, 6, 9, 12, 18, 24].map((option) => (
              <Chip key={option} label={`${option} months`} selected={count === option} onPress={() => setCount(option)} />
            ))}
          </View>
        </View>
        <AppText variant="meta" tone="muted">
          {purchaseAmount > 0 ? `About ${money.format(Math.round(purchaseAmount / count))}/month for ${count} months.` : 'Choose the number of installments.'}
        </AppText>
        <PickerField
          label="Account"
          value={data?.accounts.find((account) => account.id === accountId)?.name ?? 'Choose account'}
          muted={!accountId}
          onPress={() => setPicker('account')}
        />
        <PickerField
          label="Category"
          value={data?.categories.find((category) => category.id === categoryId)?.name ?? 'Uncategorised'}
          muted={!categoryId}
          onPress={() => setPicker('category')}
        />
      </FormSheet>

      <BottomSheet visible={Boolean(detailPlan)} onClose={() => setDetailPlan(null)} title={detailPlan ? detailPlan.plan.name : ''}>
        {detailPlan ? (
          <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
            <View style={{ gap: d.space.related }}>
              <Row justify="space-between" align="center" gap="sm" wrap>
                <AppText variant="meta" tone="muted">
                  {detailPlan.plan.postedCount} of {detailPlan.plan.totalCount} paid
                </AppText>
                <StatusLabel label={detailStatus} tone={detailStatus === 'Overdue' ? 'warning' : detailStatus === 'Complete' ? 'positive' : 'neutral'} />
              </Row>
              <ProgressBar progress={detailPlan.percent} height={d.size.progressTrack} />
              <AppText variant="body" tone="secondary">
                {detailPlan.nextDate
                  ? `Next charge ${money.format(detailPlan.nextAmount)} on ${formatDayMonth(fromISODate(detailPlan.nextDate) ?? new Date(detailPlan.nextDate))}.`
                  : 'All installments for this plan are posted.'}
              </AppText>
            </View>

            <View>
              <KeyValueRow
                label="Purchase amount"
                value={<MoneyText amount={detailPlan.plan.purchaseAmount} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Monthly charge"
                value={<MoneyText amount={detailPlan.plan.installmentAmount} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Paid so far"
                value={<MoneyText amount={detailPlan.paidAmount} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Remaining"
                value={<MoneyText amount={detailPlan.remainingAmount} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Remaining payments"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {Math.max(0, detailPlan.plan.totalCount - detailPlan.plan.postedCount)} of {detailPlan.plan.totalCount}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Next charge date"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {detailPlan.nextDate ? formatDayMonth(fromISODate(detailPlan.nextDate) ?? new Date(detailPlan.nextDate)) : 'None'}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Started"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {formatDayMonth(fromISODate(detailPlan.plan.startDate) ?? new Date(detailPlan.plan.startDate))}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Account"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {detailAccountName}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Category"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {detailCategoryName}
                  </AppText>
                }
              />
            </View>

            <View style={{ gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Plan actions
              </AppText>
              <Button label="Cancel remaining" variant="secondary" fullWidth onPress={() => void cancelPlan(detailPlan)} />
              <Button label="Delete plan" variant="danger" fullWidth onPress={() => void removePlan(detailPlan)} />
            </View>
          </View>
        ) : null}
      </BottomSheet>

      <PickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker('none')}
        title="Account"
        items={(data?.accounts ?? []).map((account) => ({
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
      <PickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker('none')}
        title="Category"
        items={buildCategoryTree(data?.categories ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({ id: child.id, label: child.name, icon: child.icon as IconName, color: child.color, section: parent.name })),
        ])}
        selectedId={categoryId}
        onSelect={(item) => {
          setCategoryId(item.id);
          setPicker('none');
        }}
      />
    </ScrollScreen>
  );
}

/* --------------------------------- Row -------------------------------------- */

function PlanRow({ plan, onOpen }: { plan: InstallmentProgress; onOpen: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const todayISO = toISODate(new Date());
  const overdue = Boolean(plan.nextDate && plan.nextDate <= todayISO);
  const remainingPayments = Math.max(0, plan.plan.totalCount - plan.plan.postedCount);
  const nextLabel = plan.nextDate
    ? `Next charge ${formatDayMonth(fromISODate(plan.nextDate) ?? new Date(plan.nextDate))}`
    : 'Plan complete';
  const amountLabel = money.hidden ? 'Amount hidden' : `${money.format(plan.plan.installmentAmount)} per month`;
  const accessibilityLabel = `${plan.plan.name}, ${amountLabel}, ${nextLabel}, ${plan.plan.postedCount} of ${plan.plan.totalCount} paid, ${remainingPayments} remaining${
    overdue ? ', overdue' : ''
  }`;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Opens plan details"
      style={({ pressed }) => ({ backgroundColor: pressed ? d.color.pressed : 'transparent', paddingVertical: d.space.item, gap: d.space.related })}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {plan.plan.name}
          </AppText>
          <AppText variant="meta" tone="muted">
            {nextLabel}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
          <Row gap="xs" align="baseline">
            <MoneyText amount={plan.plan.installmentAmount} variant="money" tone="neutral" showSign={false} />
            <AppText variant="meta" tone="muted">
              /month
            </AppText>
          </Row>
          {overdue ? <StatusLabel label="Overdue" tone="warning" /> : null}
        </View>
      </View>
      <ProgressBar progress={plan.percent} height={d.size.progressTrack} />
      <Row justify="space-between" align="center" gap="sm" wrap>
        <AppText variant="meta" tone="muted">
          {plan.plan.postedCount} of {plan.plan.totalCount} paid
        </AppText>
        <AppText variant="meta" tone="muted">
          {remainingPayments === 0 ? 'All paid' : `${remainingPayments} payment${remainingPayments === 1 ? '' : 's'} left`}
        </AppText>
      </Row>
    </Pressable>
  );
}

/* ------------------------------ Picker field -------------------------------- */

function PickerField({
  label,
  value,
  muted,
  onPress,
}: {
  label: string;
  value: string;
  muted?: boolean;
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
        accessibilityLabel={`${label}: ${value}. Change`}
        style={({ pressed }) => ({
          minHeight: d.size.field,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: d.space.related,
          paddingHorizontal: d.size.fieldHorizontalInset,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
          backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
        })}>
        <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: muted ? d.color.mutedInk : d.color.ink }}>
          {value}
        </AppText>
        <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </Pressable>
    </View>
  );
}
