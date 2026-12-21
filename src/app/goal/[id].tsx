import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, KeyValueRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, ProgressBar } from '@/components/ui/controls';
import { MetricPanel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AmountField, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { LedgerRow } from '@/components/ui/primitives';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { addContribution, deleteGoal, getGoalProgress, listContributions, updateGoal } from '@/services/goals.service';
import { listAccounts } from '@/services/accounts.service';
import { formatDayMonth } from '@/utils/date';

/** Goal detail — focal saved/target progress, plain facts, and contribution history. */
export default function GoalDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [contributeOpen, setContributeOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [editAmount, setEditAmount] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [contributeError, setContributeError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const query = useQuery(async () => {
    if (!id) return null;
    const progress = await getGoalProgress(id);
    if (!progress) return null;
    const contributions = await listContributions(id);
    return { progress, contributions };
  }, [id]);

  const accounts = useQuery(() => listAccounts(), []);

  if (query.loading) {
    return (
      <ScrollScreen>
        <LoadingBlock label="Loading goal…" />
      </ScrollScreen>
    );
  }
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Goal" />
        <ErrorBlock message={query.error?.message ?? 'That goal no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { progress, contributions } = query.data;
  const goal = progress.goal;
  const linkedAccount = goal.linkedAccountId ? accounts.data?.find((account) => account.id === goal.linkedAccountId) ?? null : null;
  const selectedContributionAccount = accountId ? accounts.data?.find((account) => account.id === accountId) ?? null : null;
  const currencySymbol = money.currency === 'INR' ? '₹' : money.currency;
  const percentLabel = `${money.percent(progress.percent, 0)} funded`;

  const contribute = async () => {
    setContributeError(null);
    try {
      await addContribution({ goalId: goal.id, amount, accountId });
      toast.success('Contribution added');
      setContributeOpen(false);
      setAmount(0);
    } catch (error) {
      setContributeError(error instanceof Error ? error.message : 'Could not contribute');
    }
  };

  const saveEdit = async () => {
    setEditError(null);
    try {
      await updateGoal(goal.id, { targetAmount: editAmount });
      setEditOpen(false);
      toast.success('Target updated');
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Could not update');
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete this goal?',
      message: 'Contribution history is removed too. Money already moved stays in your accounts.',
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await deleteGoal(goal.id);
      router.back();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the goal');
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader title={goal.name} subtitle={progress.isComplete ? 'Fully funded' : percentLabel} />

      <View style={{ gap: d.space.section }}>
        <MetricPanel
          variant="focal"
          label="Saved so far"
          value={
            <MoneyText
              amount={progress.saved}
              variant="display"
              tone="neutral"
              showSign={false}
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier={`of ${money.format(goal.targetAmount)}`}
          supporting={
            <View style={{ gap: d.space.tight }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  {percentLabel}
                </AppText>
                {progress.isComplete ? (
                  <AppText variant="meta" style={{ color: d.color.onFocal }}>
                    Target reached
                  </AppText>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.tight }}>
                    <MoneyText
                      amount={progress.remaining}
                      variant="meta"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      to go
                    </AppText>
                  </View>
                )}
              </View>
              <ProgressBar
                progress={progress.percent}
                height={d.size.progressTrack}
                color={d.color.onFocal}
                trackColor={hexToRgba(d.color.onFocal, 0.2)}
              />
            </View>
          }
        />

        <View>
          <KeyValueRow
            label="Remaining"
            value={
              <MoneyText
                amount={progress.remaining}
                variant="money"
                tone={progress.remaining > 0 ? 'neutral' : 'positive'}
                showSign={false}
              />
            }
          />
          <Divider />
          {progress.requiredMonthly !== null ? (
            <>
              <KeyValueRow
                label="Needed per month (estimate)"
                value={
                  <View style={{ alignItems: 'flex-end' }}>
                    <MoneyText amount={progress.requiredMonthly} variant="money" tone="neutral" showSign={false} />
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {goal.targetDate ? `to reach target by ${formatDayMonth(new Date(goal.targetDate))}` : 'to reach target'}
                    </AppText>
                  </View>
                }
              />
              <Divider />
            </>
          ) : null}
          {goal.targetDate ? (
            <>
              <KeyValueRow
                label="Target date"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {formatDayMonth(new Date(goal.targetDate))}
                  </AppText>
                }
              />
              <Divider />
            </>
          ) : null}
          {progress.daysLeft !== null ? (
            <>
              <KeyValueRow
                label="Days left"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {String(progress.daysLeft)}
                  </AppText>
                }
              />
              <Divider />
            </>
          ) : null}
          <KeyValueRow
            label="Contributions"
            value={
              <AppText variant="row" style={{ color: d.color.ink }}>
                {String(progress.contributionsCount)}
              </AppText>
            }
          />
          {progress.lastContributionDate ? (
            <>
              <Divider />
              <KeyValueRow
                label="Last contribution"
                value={
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {formatDayMonth(new Date(progress.lastContributionDate))}
                  </AppText>
                }
              />
            </>
          ) : null}
          <Divider />
          <KeyValueRow
            label="Linked account"
            value={
              <AppText variant="row" style={{ color: d.color.ink }}>
                {linkedAccount?.name ?? (goal.linkedAccountId ? 'Linked account' : 'Not linked')}
              </AppText>
            }
          />
        </View>

        <View style={{ gap: d.space.related }}>
          <Button
            label="Add money"
            fullWidth
            onPress={() => {
              setContributeError(null);
              setContributeOpen(true);
            }}
          />
          <Button
            label="Edit target"
            variant="secondary"
            fullWidth
            onPress={() => {
              setEditError(null);
              setEditAmount(goal.targetAmount);
              setEditOpen(true);
            }}
          />
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Contributions
          </AppText>
          {contributions.length === 0 ? (
            <EmptyState compact title="No contributions yet" message="Add money to start tracking progress." />
          ) : (
            <View>
              {[...contributions].reverse().map((entry, index) => (
                <React.Fragment key={entry.id}>
                  {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                  <LedgerRow
                    icon="add-circle-outline"
                    iconColor={d.color.primary}
                    title={formatDayMonth(new Date(entry.date))}
                    subtitle={entry.note || undefined}
                    amountMinor={entry.amount}
                    amountTone="neutral"
                    showSign={false}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </View>

        <View style={{ gap: d.space.related }}>
          <Divider />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Deleting removes this goal and its contribution history. Money already moved stays in your accounts.
          </AppText>
          <Button label="Delete goal" variant="danger" fullWidth onPress={remove} />
        </View>
      </View>

      <FormSheet
        visible={contributeOpen}
        onClose={() => {
          setContributeOpen(false);
          setContributeError(null);
        }}
        title={`Add to ${goal.name}`}
        submitLabel="Add contribution"
        onSubmit={contribute}
        submitDisabled={amount <= 0}>
        <AmountField label="Contribution" valueMinor={amount} onChangeMinor={setAmount} currencySymbol={currencySymbol} />
        <PickerRow
          icon="wallet-outline"
          label="From account (optional)"
          value={selectedContributionAccount?.name ?? 'No account'}
          placeholder={!selectedContributionAccount}
          onPress={() => setAccountPickerOpen(true)}
        />
        {accountId ? <Chip label="Clear account" onPress={() => setAccountId(null)} /> : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {goal.linkedAccountId
            ? 'Linked to an account — contributing also records a transfer.'
            : 'Not linked to an account — progress only, no money moves.'}
        </AppText>
        {contributeError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {contributeError}
          </AppText>
        ) : null}
      </FormSheet>

      <FormSheet
        visible={editOpen}
        onClose={() => {
          setEditOpen(false);
          setEditError(null);
        }}
        title="Edit target"
        submitLabel="Save target"
        onSubmit={saveEdit}>
        <AmountField label="Target amount" valueMinor={editAmount} onChangeMinor={setEditAmount} currencySymbol={currencySymbol} />
        {editError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {editError}
          </AppText>
        ) : null}
      </FormSheet>

      <PickerSheet
        visible={accountPickerOpen}
        onClose={() => setAccountPickerOpen(false)}
        title="Contribute from"
        items={(accounts.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: money.format(account.currentBalance),
          icon: 'wallet-outline' as IconName,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          setAccountPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}

function PickerRow({
  icon,
  label,
  value,
  placeholder,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  placeholder?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => ({
        minHeight: d.size.field,
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        paddingHorizontal: d.size.fieldHorizontalInset,
        borderRadius: d.shape.input,
        borderWidth: 1,
        borderColor: d.color.outline,
        backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
      })}>
      <Ionicons name={icon} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {label}
        </AppText>
        <AppText variant="body" numberOfLines={1} style={{ color: placeholder ? d.color.mutedInk : d.color.ink }}>
          {value}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
    </Pressable>
  );
}
