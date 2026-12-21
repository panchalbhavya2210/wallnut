import { View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { canUseMetricPair, fontScaleFactor } from '@/theme/design';
import { Divider, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { EmptyState, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { getDebtOverview, type DebtWithPerson } from '@/services/debts.service';
import { formatDayMonth } from '@/utils/date';

/** Money owed — receivables and payables, by person. */
export default function DebtsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const fontScale = useSettingsStore((state) => state.appearance.fontScale);
  const query = useQuery(() => getDebtOverview(), []);
  const data = query.data;
  const contentWidth = Math.min(layout.width - layout.gutter * 2, layout.readingColumn ?? layout.maxContentWidth);
  const pairFits = canUseMetricPair(layout, contentWidth, fontScaleFactor(fontScale));
  const recentLent = (data?.recent ?? []).filter((debt) => debt.direction === 'lent');
  const recentBorrowed = (data?.recent ?? []).filter((debt) => debt.direction === 'borrowed');

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Money owed"
        subtitle="Lending and borrowing, kept out of income and spending"
        hint={{ id: 'debts', message: "Track money you've lent or borrowed without touching income or spending. Record payments as they happen — balances update in place." }}
        right={
          <IconButton
            icon="add"
            onPress={() => router.push('/debt/new?direction=lent' as never)}
            accessibilityLabel="Add debt"
          />
        }
      />

      {query.loading && !data ? (
        <LoadingBlock label="Loading money owed…" />
      ) : !data || (data.openCount === 0 && data.sharedCount === 0) ? (
        <EmptyState
          title="Nothing owed"
          message="Track money you lend or borrow, or split a bill — shared expenses appear in this same balance."
          actionLabel="Record a debt"
          onAction={() => router.push('/debt/new?direction=lent' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.related }}>
            <View style={{ flexDirection: pairFits ? 'row' : 'column', gap: pairFits ? d.space.item : d.space.block }}>
              <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Owed to you
                </AppText>
                <MoneyText amount={data.theyOweYou} variant="metric" tone="positive" showSign={false} />
              </View>
              <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  You owe
                </AppText>
                <MoneyText amount={data.youOwe} variant="metric" tone="negative" showSign={false} />
              </View>
            </View>
            <Divider />
            <Row justify="space-between" align="center">
              <AppText variant="body" tone="secondary">
                Net position
              </AppText>
              <MoneyText amount={data.net} variant="money" tone="positive-negative" showSign={data.net !== 0} />
            </Row>
            {data.overdueCount > 0 ? (
              <AppText variant="meta" style={{ color: d.color.warning }}>
                {`${data.overdueCount} past its due date`}
              </AppText>
            ) : null}
            {data.dueThisMonth > 0 ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {`${money.format(data.dueThisMonth)} due this month`}
              </AppText>
            ) : null}
          </View>

          {data.people.length > 0 ? (
            <ListGroup title="People">
              {data.people.map((summary) => {
                const word = summary.net > 0 ? 'owes you' : summary.net < 0 ? 'you owe' : 'settled';
                const parts = [
                  summary.openCount > 0 ? `${summary.openCount} open` : null,
                  summary.lentRemaining > 0 ? `${money.format(summary.lentRemaining)} lent` : null,
                  summary.borrowedRemaining > 0 ? `${money.format(summary.borrowedRemaining)} borrowed` : null,
                  summary.openCount === 0 && summary.sharedNet !== 0 ? 'shared expenses' : null,
                  summary.openCount > 0 && summary.sharedNet !== 0 ? 'includes shared' : null,
                ].filter(Boolean);
                return (
                  <ListRow
                    key={summary.person.id}
                    icon="person-outline"
                    iconColor={d.color.primary}
                    title={summary.person.name}
                    subtitle={parts.join(' · ') || word}
                    value={
                      <View style={{ alignItems: 'flex-end' }}>
                        <MoneyText amount={summary.net} variant="money" tone="positive-negative" showSign={summary.net !== 0} />
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {word}
                        </AppText>
                      </View>
                    }
                    chevron
                    onPress={() => router.push(`/person/${summary.person.id}` as never)}
                  />
                );
              })}
            </ListGroup>
          ) : null}

          {recentLent.length > 0 ? (
            <ListGroup title="Owed to you">
              {recentLent.map((debt) => (
                <DebtRow key={debt.id} debt={debt} />
              ))}
            </ListGroup>
          ) : null}

          {recentBorrowed.length > 0 ? (
            <ListGroup title="You owe">
              {recentBorrowed.map((debt) => (
                <DebtRow key={debt.id} debt={debt} />
              ))}
            </ListGroup>
          ) : null}

          <View style={{ gap: d.space.related }}>
            <Row gap="sm">
              <Button
                label="I lent money"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => router.push('/debt/new?direction=lent' as never)}
              />
              <Button
                label="I borrowed"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => router.push('/debt/new?direction=borrowed' as never)}
              />
            </Row>
            <Button label="Shared expenses" variant="secondary" fullWidth onPress={() => router.push('/shared' as never)} />
          </View>

          <InfoBanner message="Lending moves money out of an account and creates a receivable. Repayments reduce it. Shared expenses add their computed balances here too — neither is ever counted as income or spending." />
        </View>
      )}
    </ScrollScreen>
  );
}

function DebtRow({ debt }: { debt: DebtWithPerson }) {
  const theme = useTheme();
  const d = theme.design;
  const lent = debt.direction === 'lent';
  const subtitle = [
    formatDayMonth(new Date(debt.date)),
    debt.dueDate ? `Due ${formatDayMonth(new Date(debt.dueDate))}` : null,
    debt.description?.trim() || null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ListRow
      icon={lent ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
      iconColor={lent ? d.color.income : d.color.expense}
      title={debt.personName}
      subtitle={subtitle}
      value={
        <View style={{ alignItems: 'flex-end' }}>
          <MoneyText
            amount={lent ? debt.remaining : -debt.remaining}
            variant="money"
            tone={lent ? 'positive' : 'negative'}
            showSign
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {lent ? 'owes you' : 'you owe'}
          </AppText>
        </View>
      }
      chevron
      onPress={() => router.push(`/person/${debt.personId}` as never)}
    />
  );
}
