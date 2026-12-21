import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { IconName, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, SegmentedControl } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { SettleSheet } from '@/components/SettleSheet';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { createPerson, listPeople } from '@/services/debts.service';
import {
  addGroupMember,
  deleteSharedGroup,
  deleteSettlement,
  getSharedBalances,
  getSharedGroupSummary,
  listSettlements,
  listSharedExpenses,
  payerLabel,
  recordSettlement,
  removeGroupMember,
  updateSharedGroup,
} from '@/services/shared.service';
import { formatDayMonth } from '@/utils/date';
import type { SettlementSuggestionWithNames } from '@/services/shared.service';
import type { PersonBalance } from '@/utils/split';

type GroupTab = 'expenses' | 'balances' | 'members' | 'settlements';

const TAB_OPTIONS: { value: GroupTab; label: string }[] = [
  { value: 'expenses', label: 'Expenses' },
  { value: 'balances', label: 'Balances' },
  { value: 'members', label: 'Members' },
  { value: 'settlements', label: 'Settled' },
];

/** One group (trip, flat, office lunch): expenses, balances, members, settlements. */
export default function SharedGroupScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<GroupTab>('expenses');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [newPersonOpen, setNewPersonOpen] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');
  const [settling, setSettling] = useState<{ personId: string; name: string; balance: PersonBalance } | null>(null);
  const [recording, setRecording] = useState<SettlementSuggestionWithNames | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery(async () => {
    if (!id) return null;
    const summary = await getSharedGroupSummary(id);
    if (!summary) return null;
    const [globalBalances, expenses, settlements, people] = await Promise.all([
      getSharedBalances(),
      listSharedExpenses({ groupId: id }),
      listSettlements({ groupId: id }),
      listPeople(),
    ]);
    return { summary, globalBalances, expenses, settlements, people };
  }, [id]);

  const peopleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const person of query.data?.people ?? []) map.set(person.id, person.name);
    return map;
  }, [query.data]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <LoadingBlock label="Loading group…" />
      </ScrollScreen>
    );
  }
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Group" />
        <ErrorBlock message={query.error?.message ?? 'That group no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { summary, globalBalances, expenses, settlements, people } = query.data;
  const group = summary.group;
  const payerCount = new Set(expenses.flatMap((entry) => entry.payers.map((payer) => payer.name))).size;

  const nameOf = (key: string | null) => (key === null ? 'You' : (peopleById.get(key) ?? 'Unknown'));

  const settleFor = (personId: string, name: string, fallback: PersonBalance) => {
    const global = globalBalances.people.find((balance) => balance.personId === personId);
    setSettling({
      personId,
      name,
      balance: global ?? { personId, theyOwe: Math.max(0, fallback.net), youOwe: Math.max(0, -fallback.net), net: fallback.net },
    });
  };

  const recordSuggestion = async (suggestion: SettlementSuggestionWithNames) => {
    if (busy) return;
    const fromPersonId = suggestion.fromKey === 'self' ? null : suggestion.fromKey;
    const toPersonId = suggestion.toKey === 'self' ? null : suggestion.toKey;

    // When the user's own cash moves, settle through the sheet so an account
    // can be chosen. Between two other members there is no cash movement.
    if (fromPersonId === null || toPersonId === null) {
      settleFor(
        fromPersonId ?? toPersonId!,
        fromPersonId ? suggestion.fromName : suggestion.toName,
        { personId: fromPersonId ?? toPersonId!, theyOwe: 0, youOwe: 0, net: 0 },
      );
      return;
    }

    setRecordingError(null);
    setRecording(suggestion);
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title={group.name}
        subtitle="Shared group"
        right={
          <>
            <IconButton
              icon="create-outline"
              onPress={() => {
                setEditName(group.name);
                setEditing(true);
              }}
              accessibilityLabel="Edit group"
            />
            <IconButton
              icon="add"
              onPress={() => router.push(`/shared/expense/new?groupId=${group.id}` as never)}
              accessibilityLabel="New expense in group"
            />
          </>
        }
      />

      <View style={{ gap: d.space.section }}>
        <MetricPanel
          variant="focal"
          label="Total spent"
          value={
            <MoneyText
              amount={summary.totalSpent}
              variant="display"
              tone="neutral"
              showSign={false}
              style={{ color: d.color.onFocal }}
            />
          }
          supporting={
            <View style={{ gap: d.space.related }}>
              <View style={{ gap: d.space.tight }}>
                <Row justify="space-between" align="center">
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    You paid
                  </AppText>
                  <MoneyText
                    amount={summary.youPaid}
                    variant="money"
                    tone="neutral"
                    showSign={false}
                    style={{ color: d.color.onFocal }}
                  />
                </Row>
                <Row justify="space-between" align="center">
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    Your share
                  </AppText>
                  <MoneyText
                    amount={summary.yourShare}
                    variant="money"
                    tone="neutral"
                    showSign={false}
                    style={{ color: d.color.onFocal }}
                  />
                </Row>
                <Row justify="space-between" align="center">
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    You should receive
                  </AppText>
                  <MoneyText
                    amount={summary.youAreOwed}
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
                    amount={summary.youOwe}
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
              <AppText variant="meta" style={{ color: d.color.onFocal }}>
                {`${expenses.length} expense${expenses.length === 1 ? '' : 's'} paid by ${payerCount} member${payerCount === 1 ? '' : 's'}`}
              </AppText>
            </View>
          }
        />

        <SegmentedControl options={TAB_OPTIONS} value={tab} onChange={setTab} />

        {tab === 'expenses' ? (
          expenses.length === 0 ? (
            <EmptyState
              title="No expenses in this group"
              message="Add the first bill — the group summary updates instantly."
              actionLabel="New expense"
              onAction={() => router.push(`/shared/expense/new?groupId=${group.id}` as never)}
            />
          ) : (
            <ListGroup>
              {expenses.map((entry) => (
                <ListRow
                  key={entry.expense.id}
                  icon="receipt-outline"
                  iconColor={d.color.primary}
                  title={entry.expense.title}
                  subtitle={`${formatDayMonth(new Date(entry.expense.date))} · ${payerLabel(entry)}${
                    entry.items.length > 1 ? ` · ${entry.items.length} items` : ''
                  }`}
                  value={
                    <View style={{ alignItems: 'flex-end' }}>
                      <MoneyText amount={entry.expense.amount} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        {`your share ${money.format(entry.selfShare)}`}
                      </AppText>
                    </View>
                  }
                  chevron
                  onPress={() => router.push(`/shared/expense/${entry.expense.id}` as never)}
                />
              ))}
            </ListGroup>
          )
        ) : null}

        {tab === 'balances' ? (
          <View style={{ gap: d.space.section }}>
            {summary.suggestions.length > 0 ? (
              <View style={{ gap: d.space.related }}>
                <ListGroup title="Suggested transfers">
                  {summary.suggestions.map((suggestion) => (
                    <ListRow
                      key={`${suggestion.fromKey}-${suggestion.toKey}`}
                      icon="swap-horizontal-outline"
                      iconColor={d.color.primary}
                      title={`${suggestion.fromName} → ${suggestion.toName}`}
                      subtitle="Fewest transfers to settle the group"
                      value={
                        <View style={{ alignItems: 'flex-end', gap: d.space.tight }}>
                          <MoneyText amount={suggestion.amount} variant="money" tone="neutral" showSign={false} />
                          <Button
                            label="Record"
                            variant="secondary"
                            accessibilityLabel={`Record ${suggestion.fromName} to ${suggestion.toName}`}
                            onPress={() => {
                              void recordSuggestion(suggestion);
                            }}
                          />
                        </View>
                      }
                    />
                  ))}
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Settling through the app between two other members records it without touching your cash.
                </AppText>
              </View>
            ) : null}

            {summary.balances.length === 0 ? (
              <EmptyState compact title="All settled" message="Nobody owes anybody in this group." />
            ) : (
              <View style={{ gap: d.space.related }}>
                <ListGroup title="Member balances">
                  {summary.balances.map((balance) => {
                    const global = balance.personId
                      ? globalBalances.people.find((entry) => entry.personId === balance.personId) ?? null
                      : null;
                    const showSettle = Boolean(global && global.net !== 0);
                    const subtitle =
                      balance.net > 0
                        ? `Gets back ${money.format(balance.net)}`
                        : balance.net < 0
                          ? `Owes ${money.format(-balance.net)}`
                          : 'Settled up';
                    const personId = balance.personId;
                    return (
                      <ListRow
                        key={balance.key}
                        icon={personId === null ? 'person-circle-outline' : 'person-outline'}
                        iconColor={d.color.primary}
                        title={balance.name}
                        subtitle={subtitle}
                        right={
                          showSettle || personId ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight }}>
                              {showSettle && global ? (
                                <Chip
                                  label="Settle"
                                  size="sm"
                                  onPress={() => settleFor(global.personId, balance.name, global)}
                                />
                              ) : null}
                              {personId ? (
                                <IconButton
                                  icon="chevron-forward"
                                  color={d.color.mutedInk}
                                  accessibilityLabel={`Open ${balance.name}`}
                                  onPress={() => router.push(`/person/${personId}` as never)}
                                />
                              ) : null}
                            </View>
                          ) : undefined
                        }
                      />
                    );
                  })}
                </ListGroup>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Balances are what each person paid minus what they consumed. Suggested transfers above clear the group with the fewest payments.
                </AppText>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'members' ? (
          <View style={{ gap: d.space.related }}>
            {summary.members.length > 0 ? (
              <ListGroup title="Members">
                {summary.members.map((member) => (
                  <ListRow
                    key={member.personId}
                    icon="person-outline"
                    iconColor={d.color.primary}
                    title={member.name}
                    right={
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight }}>
                        <IconButton
                          icon="chevron-forward"
                          color={d.color.mutedInk}
                          accessibilityLabel={`Open ${member.name}`}
                          onPress={() => router.push(`/person/${member.personId}` as never)}
                        />
                        <IconButton
                          icon="close-circle-outline"
                          color={d.color.mutedInk}
                          accessibilityLabel={`Remove ${member.name}`}
                          onPress={async () => {
                            await removeGroupMember(group.id, member.personId);
                            toast.show(`${member.name} removed from ${group.name}`);
                            query.refresh();
                          }}
                        />
                      </View>
                    }
                  />
                ))}
              </ListGroup>
            ) : null}
            <Button label="Add member" variant="secondary" fullWidth onPress={() => setAddingMember(true)} />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Removing a member only removes them from this group — their expenses and balances stay.
            </AppText>
          </View>
        ) : null}

        {tab === 'settlements' ? (
          settlements.length === 0 ? (
            <EmptyState
              title="No settlements yet"
              message="Record a suggested transfer or settle up with a person — settlements never count as income or spending."
            />
          ) : (
            <ListGroup title="Settled">
              {settlements.map((settlement) => (
                <ListRow
                  key={settlement.id}
                  icon="swap-horizontal-outline"
                  iconColor={d.color.primary}
                  title={`${nameOf(settlement.fromPersonId)} → ${nameOf(settlement.toPersonId)}`}
                  subtitle={`${formatDayMonth(new Date(settlement.date))}${settlement.note ? ` · ${settlement.note}` : ''}`}
                  value={<MoneyText amount={settlement.amount} variant="money" tone="neutral" showSign={false} />}
                  right={
                    <IconButton
                      icon="trash-outline"
                      color={d.color.mutedInk}
                      accessibilityLabel="Delete settlement"
                      onPress={async () => {
                        const ok = await confirm({
                          title: 'Delete this settlement?',
                          message: 'The balances go back up.',
                          confirmLabel: 'Delete',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        await deleteSettlement(settlement.id);
                        toast.show('Settlement deleted');
                        query.refresh();
                      }}
                    />
                  }
                />
              ))}
            </ListGroup>
          )
        ) : null}

        <InfoBanner message="All shares sum to each bill. Your ledger only records cash that actually left your accounts — the rest is money owed, and settlements are never income or spending." />
      </View>

      {/* Confirm a settlement between two other members */}
      <FormSheet
        visible={Boolean(recording)}
        onClose={() => {
          setRecording(null);
          setRecordingError(null);
        }}
        title="Record settlement"
        submitLabel="Record"
        submitDisabled={busy}
        onSubmit={async () => {
          if (!recording) return;
          setBusy(true);
          setRecordingError(null);
          try {
            await recordSettlement({
              fromPersonId: recording.fromKey === 'self' ? null : recording.fromKey,
              toPersonId: recording.toKey === 'self' ? null : recording.toKey,
              amount: recording.amount,
              groupId: group.id,
              note: 'Group settlement',
            });
            toast.success('Settlement recorded');
            setRecording(null);
            query.refresh();
          } catch (error) {
            setRecordingError(error instanceof Error ? error.message : 'Could not record the settlement');
          } finally {
            setBusy(false);
          }
        }}>
        <AppText variant="body" style={{ color: d.color.ink }}>
          {recording ? `${recording.fromName} pays ${recording.toName}` : ''}
        </AppText>
        <Row justify="space-between" align="center">
          <AppText variant="body" tone="secondary">
            Amount
          </AppText>
          <MoneyText amount={recording?.amount ?? 0} variant="money" tone="neutral" showSign={false} />
        </Row>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          This adjusts the group balances. Neither person's cash accounts are touched because the app only tracks your own accounts.
        </AppText>
        {recordingError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {recordingError}
          </AppText>
        ) : null}
      </FormSheet>

      {/* Edit group */}
      <FormSheet
        visible={editing}
        onClose={() => setEditing(false)}
        title="Edit group"
        submitLabel="Save"
        submitDisabled={!editName.trim()}
        destructive
        onDelete={async () => {
          const ok = await confirm({
            title: `Delete ${group.name}?`,
            message: 'Only possible when the group has no expenses. Its member list is removed too.',
            confirmLabel: 'Delete',
            tone: 'danger',
          });
          if (!ok) return;
          try {
            await deleteSharedGroup(group.id);
            setEditing(false);
            toast.show('Group deleted');
            router.back();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not delete the group');
          }
        }}
        onSubmit={async () => {
          try {
            await updateSharedGroup(group.id, { name: editName });
            setEditing(false);
            toast.success('Group updated');
            query.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not update the group');
          }
        }}>
        <Field label="Group name" value={editName} onChangeText={setEditName} autoFocus />
        <Button
          label={group.isArchived ? 'Unarchive group' : 'Archive group'}
          variant="secondary"
          fullWidth
          onPress={async () => {
            try {
              await updateSharedGroup(group.id, { isArchived: !group.isArchived });
              toast.show(group.isArchived ? 'Group unarchived' : 'Group archived');
              setEditing(false);
              query.refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Could not update the group');
            }
          }}
        />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Archiving hides the group without touching its expenses or balances. Deleting is only possible when the group has no expenses.
        </AppText>
      </FormSheet>

      {/* Add member */}
      <PickerSheet
        visible={addingMember}
        onClose={() => setAddingMember(false)}
        title="Add member"
        items={people
          .filter((person) => !summary.members.some((member) => member.personId === person.id))
          .map((person) => ({ id: person.id, label: person.name, icon: 'person-outline' as IconName }))}
        emptyTitle="Everyone is already a member"
        emptyMessage="Create a new person to add them."
        onSelect={async (item) => {
          await addGroupMember(group.id, item.id);
          setAddingMember(false);
          toast.success(`${item.label} added`);
          query.refresh();
        }}
        createLabel="New person"
        onCreate={() => {
          setAddingMember(false);
          setNewPersonName('');
          setNewPersonOpen(true);
        }}
      />

      <FormSheet
        visible={newPersonOpen}
        onClose={() => setNewPersonOpen(false)}
        title="New person"
        submitLabel="Add person"
        submitDisabled={!newPersonName.trim()}
        onSubmit={async () => {
          try {
            const person = await createPerson({ name: newPersonName });
            await addGroupMember(group.id, person.id);
            setNewPersonOpen(false);
            toast.success(`${person.name} added`);
            query.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not add the person');
          }
        }}>
        <Field label="Name" value={newPersonName} onChangeText={setNewPersonName} placeholder="e.g. Neha" autoFocus />
      </FormSheet>

      {settling ? (
        <SettleSheet
          visible
          onClose={() => setSettling(null)}
          personId={settling.personId}
          personName={settling.name}
          balance={settling.balance}
          groupId={group.id}
          onSettled={query.refresh}
        />
      ) : null}
    </ScrollScreen>
  );
}
