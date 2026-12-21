import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { Divider, KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, StatusLabel } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { SettleSheet } from '@/components/SettleSheet';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { getPersonSharedBalance, getSharedExpense, payerLabel } from '@/services/shared.service';
import { formatDayMonth } from '@/utils/date';
import type { PersonBalance } from '@/utils/split';

const EMPTY_BALANCE: PersonBalance = { personId: '', theyOwe: 0, youOwe: 0, net: 0 };

/** One shared expense: who paid, everyone's share, and the settlement action. */
export default function SharedExpenseDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [settling, setSettling] = useState<{ personId: string; name: string; balance: PersonBalance } | null>(null);

  const query = useQuery(async () => {
    if (!id) return null;
    const detail = await getSharedExpense(id);
    if (!detail) return null;
    const others = detail.participants.filter((participant) => participant.personId);
    const balance = others.length === 1 && others[0]?.personId
      ? await getPersonSharedBalance(others[0].personId)
      : null;
    return { detail, balance };
  }, [id]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <LoadingBlock label="Loading shared expense…" />
      </ScrollScreen>
    );
  }
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Shared expense" />
        <ErrorBlock message={query.error?.message ?? 'That shared expense no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { detail, balance } = query.data;
  const { expense, participants } = detail;
  const otherPeople = participants.filter((participant) => participant.personId);
  const singleOther = otherPeople.length === 1 ? otherPeople[0]! : null;
  const selfInvolved = participants.some((participant) => participant.personId === null) || detail.selfPaid > 0;
  const othersPaid = expense.amount - detail.selfPaid;
  const payerDescription = payerLabel(detail);
  const payerText = payerDescription === 'you paid' ? 'You paid' : payerDescription;
  const splitText = expense.splitType === 'equal' ? 'split equally' : `split by ${expense.splitType}`;

  return (
    <ScrollScreen>
      <ScreenHeader
        title={expense.title}
        subtitle={`${formatDayMonth(new Date(expense.date))}${detail.groupName ? ` · ${detail.groupName}` : ''}`}
        right={
          <IconButton
            icon="create-outline"
            onPress={() => router.push(`/shared/expense/new?id=${expense.id}` as never)}
            accessibilityLabel="Edit shared expense"
          />
        }
      />

      <View style={{ gap: d.space.section }}>
        <MetricPanel
          variant="focal"
          label="Total bill"
          value={
            <MoneyText
              amount={expense.amount}
              variant="display"
              tone="neutral"
              showSign={false}
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier={`${payerText}${detail.groupName ? ` · ${detail.groupName}` : ''} · ${splitText}`}
        />

        {detail.items.length > 1 ? (
          <ListGroup title="Items">
            {detail.items.map((item) => (
              <ListRow
                key={item.id}
                title={item.name}
                value={<MoneyText amount={item.amount} variant="money" tone="neutral" showSign={false} />}
              />
            ))}
          </ListGroup>
        ) : null}

        {detail.payers.length > 0 ? (
          <ListGroup title="Paid by">
            {detail.payers.map((payer) => (
              <ListRow
                key={payer.id}
                icon="wallet-outline"
                iconColor={d.color.primary}
                title={payer.personId === null ? 'You' : payer.name}
                value={<MoneyText amount={payer.amount} variant="money" tone="neutral" showSign={false} />}
                chevron={Boolean(payer.personId)}
                onPress={payer.personId ? () => router.push(`/person/${payer.personId}` as never) : undefined}
              />
            ))}
          </ListGroup>
        ) : null}

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            What this means
          </AppText>
          <View>
            <KeyValueRow
              label="Your share (spending)"
              value={<MoneyText amount={detail.selfShare} variant="money" tone="neutral" showSign={false} />}
            />
            {detail.selfPaid > 0 ? (
              <>
                <Divider />
                <KeyValueRow
                  label="You paid"
                  value={<MoneyText amount={detail.selfPaid} variant="money" tone="neutral" showSign={false} />}
                />
              </>
            ) : othersPaid > 0 ? (
              <>
                <Divider />
                <KeyValueRow
                  label="Paid by others"
                  value={<MoneyText amount={othersPaid} variant="money" tone="neutral" showSign={false} />}
                />
              </>
            ) : null}
            {detail.owedToYou > 0 ? (
              <>
                <Divider />
                <KeyValueRow
                  label="You are owed"
                  value={<MoneyText amount={detail.owedToYou} variant="money" tone="positive" showSign={false} />}
                />
              </>
            ) : detail.youOwe > 0 ? (
              <>
                <Divider />
                <KeyValueRow
                  label="You owe"
                  value={<MoneyText amount={detail.youOwe} variant="money" tone="negative" showSign={false} />}
                />
              </>
            ) : !selfInvolved ? (
              <>
                <Divider />
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Not your expense — tracked for the group only.
                </AppText>
              </>
            ) : null}
          </View>
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Participants
          </AppText>
          <ListGroup>
            {participants.map((participant) => (
              <ParticipantRow
                key={participant.id}
                participant={participant}
                isPayer={detail.payers.some((payer) => payer.personId === participant.personId)}
                onPress={
                  participant.personId
                    ? () => router.push(`/person/${participant.personId}` as never)
                    : undefined
                }
              />
            ))}
          </ListGroup>
        </View>

        {expense.notes ? (
          <View style={{ gap: d.space.tight }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Notes
            </AppText>
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              {expense.notes}
            </AppText>
          </View>
        ) : null}

        {singleOther && balance ? (
          <Button
            label={
              balance.net === 0
                ? `Settled up with ${singleOther.name}`
                : balance.net > 0
                  ? `Settle up · ${singleOther.name} owes you ${money.format(balance.net)}`
                  : `Settle up · you owe ${singleOther.name} ${money.format(-balance.net)}`
            }
            variant={balance.net === 0 ? 'secondary' : 'primary'}
            fullWidth
            disabled={balance.net === 0}
            onPress={() => setSettling({ personId: singleOther.personId!, name: singleOther.name, balance })}
          />
        ) : null}

        {otherPeople.length > 1 ? (
          <Button
            label="View balances to settle up"
            variant="secondary"
            fullWidth
            onPress={() => router.push('/shared' as never)}
          />
        ) : null}

        <InfoBanner message="Editing or deleting this expense recalculates everyone's balance and the linked cash entries. Settlements stay recorded separately." />
      </View>

      {settling ? (
        <SettleSheet
          visible
          onClose={() => setSettling(null)}
          personId={settling.personId}
          personName={settling.name}
          balance={settling.balance ?? EMPTY_BALANCE}
          onSettled={query.refresh}
        />
      ) : null}
    </ScrollScreen>
  );
}

function ParticipantRow({
  participant,
  isPayer,
  onPress,
}: {
  participant: { id: string; personId: string | null; name: string; share: number };
  isPayer: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const isSelf = participant.personId === null;
  const displayName = isSelf ? 'You' : participant.name;
  const content = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
      }}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.size.ledgerIcon / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: d.color.mutedSurface,
        }}>
        <AppText variant="row" style={{ color: d.color.ink }}>
          {participant.name.slice(0, 1)}
        </AppText>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flexWrap: 'wrap' }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            {displayName}
          </AppText>
          {isPayer ? <StatusLabel label="paid" tone="primary" /> : null}
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {isSelf ? 'Your share' : 'Their share'}
        </AppText>
      </View>
      <MoneyText amount={participant.share} variant="money" tone="neutral" showSign={false} />
      {!isSelf ? (
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      ) : null}
    </View>
  );

  if (!onPress || isSelf) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${displayName}${isPayer ? ', paid' : ''}, ${isSelf ? 'your share' : 'their share'} ${money.format(participant.share)}`}
      style={({ pressed }) => ({
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      {content}
    </Pressable>
  );
}
