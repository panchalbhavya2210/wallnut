import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { IconName, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, LedgerRow } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { EmptyState, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet } from '@/components/ui/sheets';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { createSharedGroup, getSharedOverview, payerLabel } from '@/services/shared.service';
import { formatDayMonth } from '@/utils/date';

/** Shared expenses — groups, balances and recent splits in one place. */
export default function SharedExpensesScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const query = useQuery(() => getSharedOverview(), []);
  const data = query.data;
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Shared expenses"
        subtitle="Split bills with people — without inflating your spending"
        hint={{
          id: 'shared',
          message:
            'When you pay ₹4,000 for a dinner where your share is ₹1,000, Wallnut records ₹1,000 as your spending and ₹3,000 as money owed to you. The cash account still drops by ₹4,000.',
        }}
        right={
          <IconButton
            icon="add"
            onPress={() => router.push('/shared/expense/new' as never)}
            accessibilityLabel="New shared expense"
          />
        }
      />

      {query.loading && !data ? (
        <LoadingBlock label="Loading shared expenses…" />
      ) : !data || (data.expenseCount === 0 && data.groups.length === 0) ? (
        <View style={{ gap: d.space.section }}>
          <EmptyState
            title="No shared expenses yet"
            message="Split a trip, a dinner or the rent. Your share counts as spending; the rest becomes money owed."
            actionLabel="Create a shared expense"
            onAction={() => router.push('/shared/expense/new' as never)}
          />
          <Button
            label="Start a group instead"
            variant="secondary"
            fullWidth
            onPress={() => {
              setGroupName('');
              setCreatingGroup(true);
            }}
          />
        </View>
      ) : (
        <View style={{ gap: d.space.section }}>
          <MetricPanel
            variant="focal"
            label="Net position"
            value={
              <MoneyText
                amount={data.net}
                variant="display"
                tone="neutral"
                showSign={data.net !== 0}
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={
              data.net > 0 ? 'You are owed overall' : data.net < 0 ? 'You owe overall' : 'All settled up'
            }
            supporting={
              <View style={{ gap: d.space.related }}>
                <View style={{ gap: d.space.related }}>
                  <Row justify="space-between" align="center">
                    <AppText variant="body" style={{ color: d.color.onFocal }}>
                      Owed to you
                    </AppText>
                    <MoneyText
                      amount={data.theyOweYou}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  </Row>
                  <Row justify="space-between" align="center">
                    <AppText variant="body" style={{ color: d.color.onFocal }}>
                      You owe
                    </AppText>
                    <MoneyText
                      amount={data.youOwe}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  </Row>
                </View>
                <View
                  style={{
                    height: StyleSheet.hairlineWidth,
                    backgroundColor: hexToRgba(d.color.onFocal, 0.22),
                  }}
                />
                <View style={{ gap: d.space.tight }}>
                  <Row justify="space-between" align="center">
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      Shared expenses
                    </AppText>
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      {`${data.expenseCount} bill${data.expenseCount === 1 ? '' : 's'}`}
                    </AppText>
                  </Row>
                  <Row justify="space-between" align="center">
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      Total bills
                    </AppText>
                    <MoneyText
                      amount={data.totalSpent}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  </Row>
                  <Row justify="space-between" align="center">
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      Your share
                    </AppText>
                    <MoneyText
                      amount={data.yourShare}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  </Row>
                  <Row justify="space-between" align="center">
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      You paid
                    </AppText>
                    <MoneyText
                      amount={data.youPaid}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                      style={{ color: d.color.onFocal }}
                    />
                  </Row>
                </View>
              </View>
            }
          />

          <View style={{ gap: d.space.related }}>
            <Button label="New expense" fullWidth onPress={() => router.push('/shared/expense/new' as never)} />
            <Button
              label="New group"
              variant="secondary"
              fullWidth
              onPress={() => {
                setGroupName('');
                setCreatingGroup(true);
              }}
            />
          </View>

          {data.groups.length > 0 ? (
            <ListGroup title="Groups">
              {data.groups.map((entry) => (
                <ListRow
                  key={entry.group.id}
                  icon={(entry.group.icon as IconName) || 'people-outline'}
                  iconColor={entry.group.color}
                  title={entry.group.name}
                  subtitle={`${entry.expenseCount} expense${entry.expenseCount === 1 ? '' : 's'} · your share ${money.format(entry.yourShare)}`}
                  value={
                    <View style={{ alignItems: 'flex-end' }}>
                      <MoneyText
                        amount={entry.net}
                        variant="money"
                        tone="positive-negative"
                        showSign={entry.net !== 0}
                      />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        {entry.net === 0 ? 'settled' : entry.net > 0 ? 'they owe you' : 'you owe'}
                      </AppText>
                    </View>
                  }
                  chevron
                  onPress={() => router.push(`/shared/group/${entry.group.id}` as never)}
                />
              ))}
            </ListGroup>
          ) : null}

          {data.people.length > 0 ? (
            <ListGroup title="People">
              {data.people.map((balance) => (
                <ListRow
                  key={balance.personId}
                  icon="person-outline"
                  iconColor={d.color.primary}
                  title={balance.name}
                  subtitle={
                    balance.net > 0 ? 'Owes you from shared expenses' : 'You owe them from shared expenses'
                  }
                  value={
                    <View style={{ alignItems: 'flex-end' }}>
                      <MoneyText amount={balance.net} variant="money" tone="positive-negative" showSign />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        {balance.net > 0 ? 'owes you' : 'you owe'}
                      </AppText>
                    </View>
                  }
                  chevron
                  onPress={() => router.push(`/person/${balance.personId}` as never)}
                />
              ))}
            </ListGroup>
          ) : null}

          {data.recent.length > 0 ? (
            <ListGroup title="Recent splits">
              {data.recent.map((entry) => (
                <LedgerRow
                  key={entry.expense.id}
                  icon="receipt-outline"
                  iconColor={d.color.primary}
                  title={entry.expense.title}
                  subtitle={`${formatDayMonth(new Date(entry.expense.date))} · ${payerLabel(entry)}${
                    entry.items.length > 1 ? ` · ${entry.items.length} items` : ''
                  }${entry.groupName ? ` · ${entry.groupName}` : ''}`}
                  amountMinor={entry.expense.amount}
                  amountTone="neutral"
                  showSign={false}
                  status={
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {`your share ${money.format(entry.selfShare)}`}
                    </AppText>
                  }
                  accessibilityLabel={`${entry.expense.title}, ${formatDayMonth(new Date(entry.expense.date))}, ${payerLabel(entry)}, total ${money.format(entry.expense.amount)}, your share ${money.format(entry.selfShare)}`}
                  onPress={() => router.push(`/shared/expense/${entry.expense.id}` as never)}
                />
              ))}
            </ListGroup>
          ) : null}

          <InfoBanner message="Only your own share counts as spending. Other people's shares become money owed to you, and the full bill still leaves the paying account." />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: d.space.related }}>
            <Ionicons name="lock-closed-outline" size={d.size.iconInline} color={d.color.mutedInk} accessible={false} />
            <AppText variant="meta" style={{ color: d.color.mutedInk, flexShrink: 1 }}>
              Everyone stays local — no accounts, no invites.
            </AppText>
          </View>
        </View>
      )}

      <FormSheet
        visible={creatingGroup}
        onClose={() => setCreatingGroup(false)}
        title="New group"
        submitLabel="Create group"
        submitDisabled={!groupName.trim()}
        onSubmit={async () => {
          try {
            const group = await createSharedGroup({ name: groupName });
            setCreatingGroup(false);
            toast.success(`Group "${group.name}" created`);
            router.push(`/shared/group/${group.id}` as never);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not create the group');
          }
        }}>
        <Field
          label="Group name"
          value={groupName}
          onChangeText={setGroupName}
          placeholder="e.g. Goa Trip, Flat expenses, Office lunch"
          autoFocus
        />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Groups keep a trip or a household together. Balances still roll up into Money owed per person.
        </AppText>
      </FormSheet>
    </ScrollScreen>
  );
}
