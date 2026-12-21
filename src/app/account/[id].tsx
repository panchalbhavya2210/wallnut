import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import {
  Card,
  Divider,
  IconName,
  KeyValueRow,
  ScrollScreen,
  ScreenHeader,
  SectionHeader,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar } from '@/components/ui/controls';
import { LedgerRow, MetricPanel, PrivacyBoundary } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { LineChart } from '@/components/charts';
import { AccountEditor } from '@/components/AccountEditor';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import {
  ACCOUNT_TYPE_LABELS,
  accountTransactionCounts,
  getAccount,
  getCreditCardInfo,
  investmentSummary,
  investmentTypeLabel,
  isLiability,
  updateAccount,
} from '@/services/accounts.service';
import { getAccountBalanceTrend, getPeriodSummary, getTrend } from '@/services/analytics.service';
import { listTransactions } from '@/services/transactions.service';
import { formatDayMonth, formatMonthYear, getPeriodRange, previousRange } from '@/utils/date';

/**
 * Account detail — Detail template (DESIGN.md §08):
 * identity header → focal balance panel → credit card / investment panels →
 * balance history chart → plain period flows → recent ledger rows → actions
 * (reconcile, archive/restore).
 */
export default function AccountDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const [editorOpen, setEditorOpen] = useState(false);

  const query = useQuery(async () => {
    if (!id) return null;
    const account = await getAccount(id);
    if (!account) return null;
    const range = getPeriodRange('thisMonth', { monthStartDay });
    const previous = previousRange(range);
    const [trend, current, prior, recent, counts, card] = await Promise.all([
      getAccountBalanceTrend(id, getPeriodRange('1y', { monthStartDay }), 'month'),
      getPeriodSummary({ range, accountIds: [id] }),
      getPeriodSummary({ range: previous, accountIds: [id] }),
      listTransactions({ accountIds: [id], limit: 25, includeTransfers: true, includeRefunds: true, includeAdjustments: true, includeDebtActivity: true }),
      accountTransactionCounts(id),
      account.type === 'credit_card' ? getCreditCardInfo(id) : Promise.resolve(null),
    ]);
    return { account, trend, current, prior, recent, counts, card, range };
  }, [id, monthStartDay]);

  if (query.loading) return <ScrollScreen><LoadingBlock label="Loading account…" /></ScrollScreen>;
  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Account" />
        <ErrorBlock message={query.error?.message ?? 'This account no longer exists.'} onRetry={query.refresh} />
      </ScrollScreen>
    );
  }

  const { account, trend, current, prior, recent, counts, card, range } = query.data;
  const liability = isLiability(account.type);
  const investment = account.type === 'investment' ? investmentSummary(account) : null;

  const archive = async () => {
    const ok = await confirm({
      title: account.isArchived ? 'Restore account?' : 'Archive account?',
      message: account.isArchived
        ? 'It returns to your accounts list.'
        : 'Archived accounts keep their history but leave lists and totals.',
      confirmLabel: account.isArchived ? 'Restore' : 'Archive',
    });
    if (!ok) return;
    await updateAccount(account.id, { isArchived: !account.isArchived });
    toast.show(account.isArchived ? 'Account restored' : 'Account archived');
  };

  const balanceAmount = liability ? Math.abs(account.currentBalance) : account.currentBalance;
  const activitySummary = `${counts.count} transaction${counts.count === 1 ? '' : 's'}${
    counts.min ? ` · since ${formatDayMonth(new Date(counts.min))}` : ''
  }`;
  const cardLimit = card?.account.creditLimit ?? null;
  const cardUtilisation = card?.utilizationPercent ?? null;
  const utilisationColor =
    cardUtilisation === null
      ? d.color.primary
      : cardUtilisation >= 100
        ? d.color.expense
        : cardUtilisation > 70
          ? d.color.warning
          : d.color.primary;

  return (
    <ScrollScreen>
      <ScreenHeader
        title={account.name}
        subtitle={`${ACCOUNT_TYPE_LABELS[account.type]}${account.institution ? ` · ${account.institution}` : ''}${
          account.isArchived ? ' · archived' : ''
        }`}
        right={<Button label="Edit" variant="ghost" onPress={() => setEditorOpen(true)} />}
      />

      <View style={{ gap: layout.sectionGap }}>
        {/* Focal balance panel */}
        <MetricPanel
          variant="focal"
          label={liability ? 'Outstanding' : 'Balance'}
          value={
            <MoneyText
              amount={balanceAmount}
              variant="display"
              tone="neutral"
              style={{ color: d.color.onFocal }}
            />
          }
          qualifier={activitySummary}
        />

        {/* Credit card panel */}
        {card ? (
          <>
            <Card style={{ gap: d.space.block }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                Credit card
              </AppText>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: d.space.item,
                  flexWrap: 'wrap',
                }}>
                <View style={{ gap: d.space.micro, flexShrink: 1 }}>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Outstanding
                  </AppText>
                  <MoneyText amount={card.outstanding} variant="metric" tone="neutral" />
                </View>
                <View style={{ gap: d.space.micro, alignItems: 'flex-end', flexShrink: 1 }}>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Available credit
                  </AppText>
                  {card.available === null ? (
                    <AppText variant="money" style={{ color: d.color.mutedInk }}>
                      Not set
                    </AppText>
                  ) : (
                    <MoneyText amount={card.available} variant="money" tone="neutral" />
                  )}
                </View>
              </View>

              {cardUtilisation !== null ? (
                <View style={{ gap: d.space.tight }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: d.space.related,
                      flexWrap: 'wrap',
                    }}>
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      Utilisation
                    </AppText>
                    <AppText variant="meta" style={{ color: utilisationColor }}>
                      {money.percent(cardUtilisation, 1)} of limit used
                    </AppText>
                  </View>
                  <ProgressBar
                    progress={money.hidden ? 0 : cardUtilisation}
                    color={utilisationColor}
                  />
                </View>
              ) : (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Set a credit limit in the account editor to see available credit and utilisation.
                </AppText>
              )}

              <View>
                <KeyValueRow
                  label="Statement date"
                  value={card.statementDate ? formatDayMonth(card.statementDate) : 'Not set'}
                />
                <KeyValueRow label="Payment due" value={card.dueDate ? formatDayMonth(card.dueDate) : 'Not set'} />
                <KeyValueRow
                  label="Limit"
                  value={
                    cardLimit ? (
                      <MoneyText amount={cardLimit} variant="money" tone="neutral" />
                    ) : (
                      'Not set'
                    )
                  }
                />
                {card.minimumPayment ? (
                  <KeyValueRow
                    label="Minimum payment"
                    value={<MoneyText amount={card.minimumPayment} variant="money" tone="neutral" />}
                  />
                ) : null}
                <KeyValueRow
                  label="This cycle spend"
                  value={<MoneyText amount={card.currentCycleSpend} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Previous cycle spend"
                  value={<MoneyText amount={card.previousCycleSpend} variant="money" tone="neutral" showSign={false} />}
                />
              </View>

              {(card.outstanding ?? 0) > 0 ? (
                <View style={{ gap: d.space.tight }}>
                  <View style={{ flexDirection: 'row', gap: d.space.related }}>
                    <Button
                      label="Pay full"
                      style={{ flex: 1 }}
                      onPress={() =>
                        router.push(
                          `/transaction/new?type=transfer&to=${account.id}&amount=${((card.outstanding ?? 0) / 100).toFixed(2).replace(/\.00$/, '')}` as never,
                        )
                      }
                    />
                    <Button
                      label="Pay minimum"
                      variant="secondary"
                      style={{ flex: 1 }}
                      disabled={(card.minimumPayment ?? 0) <= 0}
                      onPress={() =>
                        router.push(
                          `/transaction/new?type=transfer&to=${account.id}&amount=${((card.minimumPayment ?? 0) / 100).toFixed(2).replace(/\.00$/, '')}` as never,
                        )
                      }
                    />
                  </View>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    Full {money.format(card.outstanding)}
                    {card.minimumPayment ? ` · Minimum ${money.format(card.minimumPayment)}` : ''}
                  </AppText>
                </View>
              ) : null}
            </Card>
            <InfoBanner message="Card payments are recorded as transfers, so settling this bill never counts as a second expense." />
          </>
        ) : null}

        {/* Investment panel */}
        {investment ? (
          <Card style={{ gap: d.space.block }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              {investmentTypeLabel(investment.investmentType)}
            </AppText>

            <View style={{ gap: d.space.micro }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Current value
              </AppText>
              <MoneyText amount={investment.value} variant="metric" tone="neutral" showSign={false} />
            </View>

            <View>
              <KeyValueRow
                label={money.hidden ? 'Change' : investment.gain >= 0 ? 'Gain' : 'Loss'}
                value={
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.related }}>
                    <MoneyText amount={investment.gain} variant="money" tone="positive-negative" showSign />
                    {investment.gainPercent !== null && !money.hidden ? (
                      <AppText
                        variant="meta"
                        style={{ color: investment.gain >= 0 ? d.color.income : d.color.expense }}>
                        {`${investment.gain >= 0 ? '+' : '−'}${money.percent(Math.abs(investment.gainPercent), 1)}`}
                      </AppText>
                    ) : null}
                  </View>
                }
              />
              <KeyValueRow
                label="Invested"
                value={<MoneyText amount={investment.invested} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Last valuation"
                value={
                  investment.lastValuationDate
                    ? formatDayMonth(new Date(investment.lastValuationDate))
                    : 'Not valued yet'
                }
              />
            </View>

            <Button
              label="Update value"
              variant="secondary"
              onPress={() => setEditorOpen(true)}
              style={{ alignSelf: 'flex-start' }}
            />
          </Card>
        ) : null}

        {/* Balance history chart */}
        {trend.length > 1 ? (
          <Card style={{ gap: d.space.block }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Balance history
            </AppText>
            <PrivacyBoundary
              label="Balance history hidden while amounts are hidden"
              fallback={
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Balance history is hidden while amounts are hidden.
                </AppText>
              }>
              <View style={{ marginHorizontal: -d.space.related }}>
                <LineChart
                  points={trend.map((point) => ({
                    key: point.key,
                    label: point.label,
                    fullLabel: point.fullLabel,
                    value: point.value,
                  }))}
                  height={layout.wide ? d.size.chartHeightWide : d.size.chartHeightPhone}
                  showArea
                  baseline="auto"
                />
              </View>
            </PrivacyBoundary>
          </Card>
        ) : null}

        {/* Period flows — plain rows, no enclosing panel */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            {formatMonthYear(range.start)}
          </AppText>
          <View>
            <KeyValueRow
              label="Money in"
              value={<MoneyText amount={current.totals.income} variant="money" tone="positive" />}
            />
            <KeyValueRow
              label="Money out"
              value={<MoneyText amount={-current.totals.netExpense} variant="money" tone="negative" />}
            />
            <KeyValueRow
              label="Transfers"
              value={<MoneyText amount={-current.totals.transfers} variant="money" tone="muted" absolute />}
            />
            <KeyValueRow label="Transactions" value={String(current.totals.transactionCount)} />
          </View>
          {prior.totals.transactionCount > 0 ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Last month: {money.format(prior.totals.netExpense)} spent
            </AppText>
          ) : null}
        </View>

        {/* Recent transactions — plain ledger rows */}
        <View>
          <SectionHeader title="Recent transactions" actionLabel="See all" onAction={() => router.push('/transactions')} />
          {recent.length === 0 ? (
            <EmptyState
              compact
              title="No transactions yet"
              message="Add a transaction to see activity for this account."
              actionLabel="Add transaction"
              onAction={() => router.push(`/transaction/new?type=expense` as never)}
            />
          ) : (
            <View>
              {recent.map((row, index) => (
                <React.Fragment key={row.id}>
                  {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                  <LedgerRow
                    title={row.merchant || row.description || row.categoryName || 'Transaction'}
                    subtitle={`${formatDayMonth(new Date(row.date))}${row.categoryName ? ` · ${row.categoryName}` : ''}${
                      row.isTransfer ? ' · transfer' : ''
                    }`}
                    amountMinor={row.amount}
                    amountTone={row.isTransfer ? 'neutral' : 'auto'}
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

        {/* Actions */}
        <View style={{ gap: d.space.related }}>
          <Button
            label="Reconcile balance"
            variant="secondary"
            icon="git-compare-outline"
            fullWidth
            onPress={() => router.push(`/adjust?accountId=${account.id}` as never)}
          />
          <Button
            label={account.isArchived ? 'Restore account' : 'Archive account'}
            variant="ghost"
            fullWidth
            onPress={archive}
          />
        </View>
      </View>

      <AccountEditor visible={editorOpen} onClose={() => setEditorOpen(false)} account={account} />
    </ScrollScreen>
  );
}
