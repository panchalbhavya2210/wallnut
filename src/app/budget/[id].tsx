import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, KeyValueRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar, SettingSwitch } from '@/components/ui/controls';
import { LedgerRow, MetricPanel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { AmountField, FormSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { deleteBudget, getBudget, getBudgetProgress, updateBudget } from '@/services/budgets.service';
import { listTransactions } from '@/services/transactions.service';
import { formatDayMonth, fromISODate } from '@/utils/date';

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Budget detail — Detail template (DESIGN.md §08):
 * identity header + Edit → focal remaining/overage panel with a labeled pace
 * track → plain outlook rows → plain-language pace banner → matching ledger
 * rows → separated delete area. Edit saves in place and shows errors inline.
 */
export default function BudgetDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [editOpen, setEditOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [rollover, setRollover] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery(async () => {
    if (!id) return null;
    const budget = await getBudget(id);
    if (!budget) return null;
    const progress = await getBudgetProgress(budget);
    const transactions = await listTransactions({
      categoryIds: budget.categoryId ? [budget.categoryId] : [],
      from: progress.periodStart,
      to: progress.periodEnd,
      limit: 40,
      includeRefunds: true,
      sort: 'date_desc',
    });
    return { budget, progress, transactions };
  }, [id]);

  if (query.loading) return <ScrollScreen><LoadingBlock label="Loading budget…" /></ScrollScreen>;
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Budget" />
        <ErrorBlock message={query.error?.message ?? 'This budget no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { budget, progress, transactions } = query.data;

  const startEdit = () => {
    setAmount(budget.amount);
    setRollover(budget.rolloverEnabled);
    setFormError(null);
    setEditOpen(true);
  };

  const save = async () => {
    setFormError(null);
    try {
      await updateBudget(budget.id, { amount, rolloverEnabled: rollover });
      setEditOpen(false);
      toast.success('Budget updated');
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Couldn't update the budget. Your changes are still here.",
      );
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete this budget?',
      message: 'This removes the budget only. Your transactions stay in your ledger.',
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    await deleteBudget(budget.id);
    router.back();
  };

  const daysGone = progress.daysElapsed;
  const expectedPercent = (daysGone / progress.daysTotal) * 100;
  const ahead = progress.percent > expectedPercent + 5;
  const behind = progress.percent < expectedPercent - 5;
  const over = progress.remaining < 0;
  const projectedOver = progress.projected > budget.amount;
  const trackColor = over ? d.color.expense : ahead ? d.color.warning : d.color.primary;
  const paceText = ahead ? 'Ahead of pace' : behind ? 'Under pace' : 'On pace';

  return (
    <ScrollScreen>
      <ScreenHeader
        title={progress.categoryName ?? 'Budget'}
        subtitle={`${capitalize(budget.period)} · ${formatDayMonth(fromISODate(progress.periodStart) ?? new Date())} → ${formatDayMonth(fromISODate(progress.periodEnd) ?? new Date())}`}
        right={<Button label="Edit" variant="ghost" onPress={startEdit} />}
      />

      <View style={{ gap: layout.sectionGap }}>
        {/* Focal answer: remaining or overage, with labeled pace track */}
        <MetricPanel
          variant="focal"
          label={money.hidden ? 'Budget' : over ? 'Over budget' : 'Left this period'}
          value={
            <MoneyText
              amount={over ? Math.abs(progress.remaining) : progress.remaining}
              variant="display"
              tone="neutral"
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier={`Spent ${money.format(progress.spent)} of ${money.format(budget.amount)} · ${money.percent(progress.percent, 1)} used`}
          supporting={
            <View style={{ gap: d.space.related }}>
              <PaceTrack
                progress={money.hidden ? 0 : progress.percent}
                pacePercent={expectedPercent}
                color={trackColor}
                trackColor={hexToRgba(d.color.onFocal, 0.22)}
                markerColor={d.color.onFocal}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: d.space.related,
                  flexWrap: 'wrap',
                }}>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  Day {daysGone} of {progress.daysTotal} · even pace {money.percent(expectedPercent, 0)}
                </AppText>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  {paceText}
                </AppText>
              </View>
            </View>
          }
        />

        {/* Outlook — plain KeyValueRows */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Outlook
          </AppText>
          <View>
            <KeyValueRow
              label="Remaining"
              value={
                <MoneyText
                  amount={progress.remaining}
                  variant="money"
                  tone={progress.remaining < 0 ? 'negative' : 'positive'}
                />
              }
            />
            <KeyValueRow
              label="Safe to spend"
              value={
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.tight }}>
                  <MoneyText
                    amount={progress.safeToSpendPerDay}
                    variant="money"
                    tone="neutral"
                    showSign={false}
                  />
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    /day
                  </AppText>
                </View>
              }
            />
            <KeyValueRow label="Days remaining" value={String(progress.daysRemaining)} />
            <KeyValueRow
              label="Projected end"
              value={
                <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                  <MoneyText
                    amount={progress.projected}
                    variant="money"
                    tone={projectedOver ? 'negative' : 'positive'}
                  />
                  <AppText
                    variant="meta"
                    style={{ color: projectedOver ? d.color.expense : d.color.mutedInk }}>
                    {projectedOver
                      ? `${money.format(progress.projected - budget.amount)} over at this pace`
                      : 'Within budget at this pace'}
                  </AppText>
                </View>
              }
            />
          </View>
        </View>

        {/* Plain-language pace banner */}
        <InfoBanner
          tone={ahead ? 'warning' : 'accent'}
          message={
            ahead
              ? `You're ahead of pace — ${money.percent(progress.percent - expectedPercent, 0)} above the even line.`
              : behind
                ? `You're under pace by ${money.percent(expectedPercent - progress.percent, 0)} — comfortably on track.`
                : `You're tracking almost exactly on pace.`
          }
        />

        {/* Transactions in this period — plain ledger rows */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Transactions in this period
          </AppText>
          {transactions.length === 0 ? (
            <EmptyState
              compact
              title="Nothing yet"
              message="No spending in this category for the current period."
            />
          ) : (
            <View>
              {transactions.map((row, index) => (
                <React.Fragment key={row.id}>
                  {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                  <LedgerRow
                    title={row.merchant || row.description || 'Transaction'}
                    subtitle={`${formatDayMonth(new Date(row.date))} · ${row.accountName}${
                      row.type === 'refund' ? ' · refund' : ''
                    }`}
                    amountMinor={row.amount}
                    amountTone="auto"
                    showSign
                    icon={(row.categoryIcon as IconName) ?? 'pricetag-outline'}
                    iconColor={row.categoryColor ?? d.color.mutedInk}
                    onPress={() => router.push(`/transaction/${row.id}` as never)}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </View>

        {/* Separated destructive area */}
        <View style={{ gap: d.space.item, paddingTop: d.space.related }}>
          <Divider />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Deleting removes this budget only. Your transactions stay in your ledger.
          </AppText>
          <Button label="Delete budget" variant="danger" fullWidth onPress={remove} />
        </View>
      </View>

      <FormSheet
        visible={editOpen}
        onClose={() => {
          setEditOpen(false);
          setFormError(null);
        }}
        title="Edit budget"
        submitLabel="Save budget"
        onSubmit={save}>
        <AmountField
          label="Budget amount"
          valueMinor={amount}
          onChangeMinor={(value) => {
            setAmount(value);
            setFormError(null);
          }}
          currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
        />
        <View>
          <Divider />
          <SettingSwitch
            title="Rollover unspent money"
            subtitle="Unused budget carries into the next period"
            value={rollover}
            onValueChange={(value) => {
              setRollover(value);
              setFormError(null);
            }}
          />
        </View>
        {formError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
      </FormSheet>
    </ScrollScreen>
  );
}

/* ------------------------------- Pace track -------------------------------- */

function PaceTrack({
  progress,
  pacePercent,
  color,
  trackColor,
  markerColor,
}: {
  progress: number;
  pacePercent: number;
  color: string;
  trackColor: string;
  markerColor: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const clamped = Math.max(0, Math.min(100, pacePercent));
  return (
    <View style={{ paddingVertical: d.space.tight }}>
      <View>
        <ProgressBar progress={progress} color={color} trackColor={trackColor} />
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            left: `${clamped}%` as `${number}%`,
            top: -d.space.tight,
            bottom: -d.space.tight,
            width: d.size.focusRing,
            marginLeft: -d.size.focusRing / 2,
            borderRadius: d.size.focusRing / 2,
            backgroundColor: markerColor,
          }}
        />
      </View>
    </View>
  );
}
