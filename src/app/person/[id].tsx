import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, StatusLabel } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AmountField, FormSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { SettleSheet } from '@/components/SettleSheet';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { listDebts, listPayments, listPeople, recordPayment, settleDebt, type DebtWithPerson } from '@/services/debts.service';
import { deleteSettlement, getPersonSharedActivity, payerLabel } from '@/services/shared.service';
import { formatDayMonth } from '@/utils/date';
import type { PersonSharedActivity } from '@/services/shared.service';

/** Person detail — focal net balance, shared expenses, debts and settlements. */
export default function PersonScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [paymentFor, setPaymentFor] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);

  const query = useQuery(async () => {
    if (!id) return null;
    const people = await listPeople();
    const person = people.find((entry) => entry.id === id) ?? null;
    if (!person) return null;
    const debts = (await listDebts({ includeSettled: true })).filter((debt) => debt.personId === id);
    const payments = await Promise.all(debts.map((debt) => listPayments(debt.id)));
    const shared: PersonSharedActivity = await getPersonSharedActivity(id);
    return { person, debts, payments: payments.flat(), shared };
  }, [id]);

  const activity = useMemo(() => {
    const shared = query.data?.shared;
    if (!shared) return [];
    return [
      ...shared.expenses.map((entry) => ({
        kind: 'expense' as const,
        id: entry.expense.id,
        date: entry.expense.date,
        title: entry.expense.title,
        detail: `${payerLabel(entry)}${entry.items.length > 1 ? ` · ${entry.items.length} items` : ''}${entry.groupName ? ` · ${entry.groupName}` : ''} · your share ${money.format(entry.selfShare)}`,
        amount: entry.expense.amount,
      })),
      ...shared.settlements.map((settlement) => {
        const received = settlement.toPersonId === null;
        return {
          kind: 'settlement' as const,
          id: settlement.id,
          date: settlement.date,
          title: received ? 'Settlement received' : 'Settlement paid',
          detail: settlement.note ?? 'Never income or spending',
          amount: received ? settlement.amount : -settlement.amount,
        };
      }),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10);
  }, [query.data, money]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <LoadingBlock label="Loading person…" />
      </ScrollScreen>
    );
  }
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Person" />
        <ErrorBlock message={query.error?.message ?? 'That person has no records.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { person, debts, shared } = query.data;
  const open = debts.filter((debt) => debt.status === 'open');
  const theyOwe = open.filter((debt) => debt.direction === 'lent').reduce((sum, debt) => sum + debt.remaining, 0);
  const youOwe = open.filter((debt) => debt.direction === 'borrowed').reduce((sum, debt) => sum + debt.remaining, 0);
  const activeDebt = paymentFor ? debts.find((debt) => debt.id === paymentFor) ?? null : null;
  const hasShared = shared.expenses.length > 0 || shared.balance.net !== 0;
  const totalNet = theyOwe - youOwe + shared.balance.net;

  const recordRepayment = async () => {
    if (!paymentFor) return;
    setPaymentError(null);
    try {
      await recordPayment({
        debtId: paymentFor,
        amount: paymentAmount,
        accountId: activeDebt?.accountId ?? null,
        note: activeDebt?.direction === 'lent' ? 'Repayment received' : 'Repayment made',
      });
      setPaymentFor(null);
      toast.success('Payment recorded');
      query.refresh();
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Could not record the payment');
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader title={person.name} subtitle={person.note ?? 'Money owed'} />

      <View style={{ gap: d.space.section }}>
        <MetricPanel
          variant="focal"
          label={totalNet > 0 ? 'They owe you' : totalNet < 0 ? 'You owe them' : 'Settled up'}
          value={
            <MoneyText
              amount={Math.abs(totalNet)}
              variant="display"
              tone="neutral"
              showSign={false}
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier="Net of direct debts and shared expenses"
        />

        {hasShared ? (
          <ListGroup title="Shared balance">
            <ListRow
              icon="receipt-outline"
              iconColor={d.color.primary}
              title={
                shared.balance.net > 0
                  ? `${person.name} owes you`
                  : shared.balance.net < 0
                    ? `You owe ${person.name}`
                    : 'Settled up'
              }
              subtitle={`${shared.expenses.length} shared expense${shared.expenses.length === 1 ? '' : 's'} · split bills, not loans`}
              value={
                <MoneyText
                  amount={Math.abs(shared.balance.net)}
                  variant="money"
                  tone={shared.balance.net > 0 ? 'positive' : shared.balance.net < 0 ? 'negative' : 'neutral'}
                  showSign={false}
                />
              }
            />
          </ListGroup>
        ) : null}

        {debts.length > 0 ? (
          <ListGroup title="Debts">
            {debts.map((debt) => (
              <DebtBlock
                key={debt.id}
                debt={debt}
                onRepay={() => {
                  setPaymentError(null);
                  setPaymentFor(debt.id);
                  setPaymentAmount(0);
                }}
                onSettle={async () => {
                  try {
                    await settleDebt(debt.id);
                    toast.success('Debt settled');
                    query.refresh();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'Could not settle the debt');
                  }
                }}
              />
            ))}
          </ListGroup>
        ) : null}

        {debts.length === 0 && !hasShared ? (
          <EmptyState
            title="No debts with this person"
            message="Record money lent or borrowed, or split a bill with them."
            actionLabel="Record a debt"
            onAction={() => router.push('/debt/new' as never)}
          />
        ) : null}

        {hasShared ? (
          <Button
            label={shared.balance.net === 0 ? 'Settled up' : `Settle up with ${person.name}`}
            variant={shared.balance.net === 0 ? 'secondary' : 'primary'}
            fullWidth
            disabled={shared.balance.net === 0}
            onPress={() => setSettling(true)}
          />
        ) : null}

        {activity.length > 0 ? (
          <ListGroup title="Shared activity">
            {activity.map((entry) =>
              entry.kind === 'expense' ? (
                <ListRow
                  key={`expense-${entry.id}`}
                  icon="receipt-outline"
                  iconColor={d.color.primary}
                  title={entry.title}
                  subtitle={`${formatDayMonth(new Date(entry.date))} · ${entry.detail}`}
                  value={<MoneyText amount={entry.amount} variant="money" tone="neutral" showSign={false} />}
                  chevron
                  onPress={() => router.push(`/shared/expense/${entry.id}` as never)}
                />
              ) : (
                <ListRow
                  key={`settlement-${entry.id}`}
                  icon={entry.amount > 0 ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'}
                  iconColor={d.color.mutedInk}
                  title={entry.title}
                  subtitle={`${formatDayMonth(new Date(entry.date))} · ${entry.detail}`}
                  value={<MoneyText amount={Math.abs(entry.amount)} variant="money" tone="neutral" showSign={false} />}
                  right={
                    <IconButton
                      icon="trash-outline"
                      color={d.color.mutedInk}
                      accessibilityLabel="Delete settlement"
                      onPress={async () => {
                        const ok = await confirm({
                          title: 'Delete this settlement?',
                          message: 'The balance goes back up.',
                          confirmLabel: 'Delete',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        await deleteSettlement(entry.id);
                        toast.show('Settlement deleted');
                        query.refresh();
                      }}
                    />
                  }
                />
              ),
            )}
          </ListGroup>
        ) : null}

        <Button
          label="Record a new debt"
          variant="secondary"
          fullWidth
          onPress={() => router.push('/debt/new' as never)}
        />
      </View>

      <FormSheet
        visible={Boolean(paymentFor)}
        onClose={() => {
          setPaymentFor(null);
          setPaymentError(null);
        }}
        title={activeDebt?.direction === 'lent' ? 'Repayment received' : 'Repayment made'}
        submitLabel="Record payment"
        onSubmit={recordRepayment}
        submitDisabled={paymentAmount <= 0}>
        <AmountField
          label="Amount"
          valueMinor={paymentAmount}
          onChangeMinor={setPaymentAmount}
          currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
          autoFocus
        />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Repayments never count as income or spending — they reduce the debt and move cash.
        </AppText>
        {paymentError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {paymentError}
          </AppText>
        ) : null}
      </FormSheet>

      {settling ? (
        <SettleSheet
          visible
          onClose={() => setSettling(false)}
          personId={person.id}
          personName={person.name}
          balance={shared.balance}
          onSettled={query.refresh}
        />
      ) : null}
    </ScrollScreen>
  );
}

function DebtBlock({
  debt,
  onRepay,
  onSettle,
}: {
  debt: DebtWithPerson;
  onRepay: () => void;
  onSettle: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const lent = debt.direction === 'lent';
  const settled = debt.status === 'settled';
  const tint = lent ? d.color.income : d.color.expense;

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.item }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.size.ledgerRowGap }}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: hexToRgba(tint, theme.mode === 'dark' ? 0.22 : 0.12),
          }}>
          <Ionicons
            name={lent ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
            size={d.size.iconRow}
            color={tint}
            accessible={false}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            {lent ? 'You lent' : 'You borrowed'}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {formatDayMonth(new Date(debt.date))}
            {debt.dueDate ? ` · Due ${formatDayMonth(new Date(debt.dueDate))}` : ''}
          </AppText>
        </View>
        <StatusLabel label={settled ? 'Settled' : 'Open'} tone={settled ? 'positive' : 'neutral'} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: d.space.item }}>
        <View style={{ gap: d.space.micro }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Original
          </AppText>
          <MoneyText amount={debt.principal} variant="money" tone="neutral" showSign={false} />
        </View>
        <View style={{ gap: d.space.micro }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Paid
          </AppText>
          <MoneyText amount={debt.principal - debt.remaining} variant="money" tone="neutral" showSign={false} />
        </View>
        <View style={{ gap: d.space.micro, alignItems: 'flex-end' }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Remaining
          </AppText>
          <MoneyText amount={debt.remaining} variant="money" tone={lent ? 'positive' : 'negative'} showSign={false} />
        </View>
      </View>

      {debt.description ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {debt.description}
        </AppText>
      ) : null}

      {!settled ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
          <Button label={lent ? 'Record repayment' : 'Repay'} variant="secondary" onPress={onRepay} />
          <Button label="Settle fully" variant="ghost" onPress={onSettle} />
        </View>
      ) : null}
    </View>
  );
}
