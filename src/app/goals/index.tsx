import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, ProgressBar } from '@/components/ui/controls';
import { EmptyState, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { AmountField, DatePickerSheet, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { addContribution, createGoal, deleteGoal, getGoalsProgress, updateGoal, type GoalProgress } from '@/services/goals.service';
import { listAccounts } from '@/services/accounts.service';
import { formatDayMonth, toISODate } from '@/utils/date';

/** Savings goals — money being accumulated, deliberately separate from budgets. */
export default function GoalsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const params = useLocalSearchParams<{ action?: string }>();
  const [editorOpen, setEditorOpen] = useState(params.action === 'new');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState(0);
  const [targetDate, setTargetDate] = useState<Date | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [contributeTo, setContributeTo] = useState<string | null>(params.action === 'contribute' ? '__pick__' : null);
  const [contributionAmount, setContributionAmount] = useState(0);
  const [contributionAccountId, setContributionAccountId] = useState<string | null>(null);
  const [contributionError, setContributionError] = useState<string | null>(null);

  const query = useQuery(() => getGoalsProgress(), []);
  const accounts = useQuery(() => listAccounts(), []);
  const goals = query.data ?? [];
  const currencySymbol = money.currency === 'INR' ? '₹' : money.currency;

  const openEditor = (goalId: string | null) => {
    const existing = goalId ? goals.find((entry) => entry.goal.id === goalId) : null;
    setEditingId(goalId);
    setName(existing?.goal.name ?? '');
    setTarget(existing?.goal.targetAmount ?? 0);
    setTargetDate(existing?.goal.targetDate ? new Date(existing.goal.targetDate) : null);
    setAccountId(existing?.goal.linkedAccountId ?? null);
    setEditorError(null);
    setEditorOpen(true);
  };

  const save = async () => {
    setEditorError(null);
    try {
      if (!name.trim()) throw new Error('Give the goal a name.');
      if (target <= 0) throw new Error('Set a target amount.');
      const payload = {
        name: name.trim(),
        targetAmount: target,
        targetDate: targetDate ? toISODate(targetDate) : null,
        linkedAccountId: accountId,
      };
      if (editingId) {
        await updateGoal(editingId, payload);
        toast.success('Goal updated');
      } else {
        await createGoal(payload);
        toast.success('Goal created');
      }
      setEditorOpen(false);
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : 'Could not save the goal');
    }
  };

  const contribute = async () => {
    if (!contributeTo || contributeTo === '__pick__') return;
    setContributionError(null);
    try {
      await addContribution({
        goalId: contributeTo,
        amount: contributionAmount,
        accountId: contributionAccountId,
      });
      toast.success('Contribution added');
      setContributeTo(null);
      setContributionAmount(0);
    } catch (error) {
      setContributionError(error instanceof Error ? error.message : 'Could not add the contribution');
    }
  };

  const remove = async () => {
    if (!editingId) return;
    const ok = await confirm({
      title: 'Delete this goal?',
      message: 'Contribution history is removed too. Money already moved stays in your accounts.',
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await deleteGoal(editingId);
      setEditorOpen(false);
      toast.show('Goal deleted');
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : 'Could not delete the goal');
    }
  };

  const activeGoal = contributeTo && contributeTo !== '__pick__' ? goals.find((entry) => entry.goal.id === contributeTo) : null;
  const linkedAccount = accountId ? accounts.data?.find((account) => account.id === accountId) ?? null : null;
  const contributionAccount = contributionAccountId
    ? accounts.data?.find((account) => account.id === contributionAccountId) ?? null
    : null;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Goals"
        subtitle={goals.length > 0 ? `${goals.filter((goal) => goal.isComplete).length} of ${goals.length} funded` : 'Money you are setting aside'}
        hint={{ id: 'goals', message: "Goals hold money you're setting aside. Add a target and date, contribute from any account, and Wallnut shows the monthly amount needed to get there." }}
        right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add goal" />}
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Loading goals…" />
      ) : goals.length === 0 ? (
        <EmptyState
          title="No goals yet"
          message="Goals track money you're accumulating — a trip, an emergency fund, a new laptop. They are never counted as spending."
          actionLabel="Create a goal"
          onAction={() => openEditor(null)}
        />
      ) : (
        <View style={{ gap: d.space.section }}>
          <View>
            {goals.map((progress, index) => (
              <React.Fragment key={progress.goal.id}>
                {index > 0 ? <Divider /> : null}
                <GoalRow
                  progress={progress}
                  onOpen={() => router.push(`/goal/${progress.goal.id}` as never)}
                  onAddMoney={() => {
                    setContributeTo(progress.goal.id);
                    setContributionAmount(0);
                    setContributionError(null);
                  }}
                  onEdit={() => openEditor(progress.goal.id)}
                />
              </React.Fragment>
            ))}
          </View>

          <InfoBanner message="Contributions update the saved amount. If a goal is linked to an account, contributing also records a transfer so your ledger stays truthful." />
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditorError(null);
        }}
        title={editingId ? 'Edit goal' : 'New goal'}
        submitLabel={editingId ? 'Save goal' : 'Create goal'}
        onSubmit={save}
        destructive={Boolean(editingId)}
        onDelete={editingId ? remove : undefined}>
        <Field
          label="Goal name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setEditorError(null);
          }}
          placeholder="e.g. Emergency fund"
          autoFocus={!editingId}
        />
        <ChipRow options={['Emergency fund', 'Trip', 'New laptop', 'Home deposit', 'Car']} value={name} onPick={(value) => { setName(value); setEditorError(null); }} />
        <AmountField label="Target amount" valueMinor={target} onChangeMinor={setTarget} currencySymbol={currencySymbol} />
        <PickerRow
          icon="calendar-outline"
          label="Target date"
          value={targetDate ? formatDayMonth(targetDate) : 'Not set'}
          placeholder={!targetDate}
          onPress={() => setDatePickerOpen(true)}
        />
        {targetDate ? <Chip label="Clear target date" onPress={() => setTargetDate(null)} /> : null}
        <PickerRow
          icon="wallet-outline"
          label="Linked account (optional)"
          value={linkedAccount?.name ?? 'None'}
          placeholder={!linkedAccount}
          onPress={() => setAccountPickerOpen(true)}
        />
        {accountId ? <Chip label="Unlink account" onPress={() => setAccountId(null)} /> : null}
        {editorError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {editorError}
          </AppText>
        ) : null}
      </FormSheet>

      <FormSheet
        visible={Boolean(contributeTo)}
        onClose={() => {
          setContributeTo(null);
          setContributionError(null);
        }}
        title={activeGoal ? `Add to ${activeGoal.goal.name}` : 'Add contribution'}
        submitLabel="Add contribution"
        onSubmit={contribute}
        submitDisabled={contributionAmount <= 0}>
        {contributeTo === '__pick__' ? (
          <ListGroup title="Choose a goal">
            {goals.map((goal) => (
              <ListRow
                key={goal.goal.id}
                icon={(goal.goal.icon as IconName) || 'flag-outline'}
                iconColor={goal.goal.color}
                title={goal.goal.name}
                subtitle={`${money.percent(goal.percent, 0)} funded`}
                chevron
                onPress={() => {
                  setContributeTo(goal.goal.id);
                  setContributionError(null);
                }}
              />
            ))}
          </ListGroup>
        ) : (
          <>
            <AmountField
              label="Contribution"
              valueMinor={contributionAmount}
              onChangeMinor={setContributionAmount}
              currencySymbol={currencySymbol}
            />
            <PickerRow
              icon="wallet-outline"
              label="From account (optional)"
              value={contributionAccount?.name ?? 'No account'}
              placeholder={!contributionAccount}
              onPress={() => setAccountPickerOpen(true)}
            />
            {contributionAccountId ? <Chip label="Clear account" onPress={() => setContributionAccountId(null)} /> : null}
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {activeGoal?.goal.linkedAccountId
                ? 'This goal is linked to an account, so contributing records a real transfer.'
                : 'Without a linked account this only tracks progress — no money moves.'}
            </AppText>
            {contributionError ? (
              <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
                {contributionError}
              </AppText>
            ) : null}
          </>
        )}
      </FormSheet>

      <DatePickerSheet
        visible={datePickerOpen}
        onClose={() => setDatePickerOpen(false)}
        value={targetDate ?? new Date()}
        onSelect={setTargetDate}
        title="Target date"
      />
      <PickerSheet
        visible={accountPickerOpen}
        onClose={() => setAccountPickerOpen(false)}
        title="Choose account"
        items={(accounts.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: money.format(account.currentBalance),
          icon: 'wallet-outline' as IconName,
        }))}
        onSelect={(item) => {
          if (contributeTo) setContributionAccountId(item.id);
          else setAccountId(item.id);
          setAccountPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}

function GoalRow({
  progress,
  onOpen,
  onAddMoney,
  onEdit,
}: {
  progress: GoalProgress;
  onOpen: () => void;
  onAddMoney: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const goal = progress.goal;
  const iconColor = goal.color || d.color.primary;
  const percentLabel = `${money.percent(progress.percent, 0)} funded`;
  const targetLabel = goal.targetDate ? formatDayMonth(new Date(goal.targetDate)) : null;
  const spoken = [
    goal.name,
    `${money.format(progress.saved)} of ${money.format(goal.targetAmount)} saved`,
    progress.isComplete ? 'Target reached' : `${money.format(progress.remaining)} to go`,
    percentLabel,
    progress.requiredMonthly !== null && !progress.isComplete ? `${money.format(progress.requiredMonthly)} per month needed` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.item }}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens goal details"
        style={({ pressed }) => ({
          gap: d.space.item,
          borderRadius: d.shape.input,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.size.ledgerRowGap }}>
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: hexToRgba(iconColor, theme.mode === 'dark' ? 0.22 : 0.12),
            }}>
            <Ionicons name={(goal.icon as IconName) || 'flag-outline'} size={d.size.iconRow} color={iconColor} accessible={false} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
            <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
              {goal.name}
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: d.space.tight }}>
              <MoneyText amount={progress.saved} variant="money" tone="neutral" showSign={false} />
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                of
              </AppText>
              <MoneyText amount={goal.targetAmount} variant="money" tone="neutral" showSign={false} />
            </View>
          </View>
        </View>

        <View style={{ gap: d.space.tight }}>
          <Row justify="space-between" align="center">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight, flexShrink: 1 }}>
              {progress.isComplete ? (
                <AppText variant="row" style={{ color: d.color.income }}>
                  Target reached
                </AppText>
              ) : (
                <>
                  <MoneyText amount={progress.remaining} variant="row" tone="neutral" showSign={false} />
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    to go
                  </AppText>
                </>
              )}
            </View>
            <AppText variant="action" style={{ color: d.color.ink }}>
              {percentLabel}
            </AppText>
          </Row>
          <ProgressBar
            progress={progress.percent}
            height={d.size.progressTrack}
            color={progress.isComplete ? d.color.income : d.color.primary}
          />
          {progress.requiredMonthly !== null && !progress.isComplete ? (
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: d.space.tight }}>
              <MoneyText amount={progress.requiredMonthly} variant="meta" tone="muted" showSign={false} />
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {`/month needed${targetLabel ? ` to reach target by ${targetLabel}` : ''}`}
              </AppText>
            </View>
          ) : null}
        </View>
      </Pressable>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <Button label="Add money" variant="secondary" onPress={onAddMoney} />
        <Button label="Edit" variant="ghost" onPress={onEdit} />
      </View>
    </View>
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

function ChipRow({ options, value, onPick }: { options: string[]; value: string; onPick: (value: string) => void }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
      {options.map((option) => (
        <Chip key={option} label={option} selected={value === option} onPress={() => onPick(option)} />
      ))}
    </View>
  );
}
