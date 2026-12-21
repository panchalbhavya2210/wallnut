import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, IconName, KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, PrivacyBoundary, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { DonutChart } from '@/components/charts';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import {
  ACCOUNT_TYPE_LABELS,
  investmentSummary,
  isInvestment,
  isLiability,
  listAccounts,
} from '@/services/accounts.service';
import { getDebtOverview } from '@/services/debts.service';
import { getNetWorthBreakdown } from '@/services/net-worth.service';
import { fromISODate } from '@/utils/date';

/**
 * Assets report — Analysis template (DESIGN.md §06/§08): composition total as
 * the focal answer, then cash, investments (with dated valuations and signed
 * gains/losses in words) and money owed to you.
 */
export default function AssetsReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();

  const query = useQuery(async () => {
    const [accounts, breakdown, debts] = await Promise.all([
      listAccounts(),
      getNetWorthBreakdown(),
      getDebtOverview(),
    ]);
    return { accounts, breakdown, debts };
  }, []);

  const data = query.data;
  const accounts = data?.accounts ?? [];
  const assetAccounts = accounts.filter((account) => account.includeInNetWorth && !isLiability(account.type));
  const investments = accounts.filter((account) => isInvestment(account.type));
  const liquid = assetAccounts.filter((account) => account.type !== 'investment' && account.type !== 'insurance');
  const insurance = assetAccounts.filter((account) => account.type === 'insurance');

  const liquidTotal = liquid.reduce((sum, account) => sum + account.currentBalance, 0);
  const investmentTotal = investments.reduce((sum, account) => sum + account.currentBalance, 0);
  const insuranceTotal = insurance.reduce((sum, account) => sum + account.currentBalance, 0);
  const receivables = data?.breakdown.receivables ?? 0;
  const totalAssets = data?.breakdown.assets ?? 0;

  const slices = [
    { id: 'liquid', label: 'Cash & bank', value: Math.max(0, liquidTotal), color: d.color.income },
    { id: 'investments', label: 'Investments', value: Math.max(0, investmentTotal), color: d.color.primary },
    { id: 'receivables', label: 'Money owed to you', value: receivables, color: d.color.warning },
    { id: 'insurance', label: 'Insurance', value: Math.max(0, insuranceTotal), color: d.color.outline },
  ].filter((slice) => slice.value > 0);

  const owingPeople = data?.debts.people.filter((person) => person.lentRemaining > 0) ?? [];

  return (
    <ScrollScreen>
      <ScreenHeader title="Assets report" subtitle="What you own and what it earns" />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !data ? (
        <LoadingBlock label="Collecting your assets…" />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          message="Add accounts to see your asset composition."
          actionLabel="Open accounts"
          onAction={() => router.push('/accounts' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Total assets"
            value={
              <MoneyText
                amount={totalAssets}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
                showSign={false}
              />
            }
            qualifier="Cash and bank, investments, insurance and money owed to you."
            supporting={
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                {money.hidden
                  ? 'Amounts hidden while privacy mode is on.'
                  : 'Values use each account’s latest recorded balance or manual valuation.'}
              </AppText>
            }
          />

          <Section title="Composition">
            <View style={{ gap: d.space.block }}>
              {slices.length > 0 ? (
                <PrivacyBoundary
                  fallback={<AppText variant="meta" style={{ color: d.color.mutedInk }}>Amounts hidden</AppText>}>
                  <View style={{ alignItems: 'center' }}>
                    <DonutChart
                      size={150}
                      thickness={20}
                      slices={slices}
                      centerTop="Assets"
                      centerBottom={money.format(totalAssets, { compact: true })}
                    />
                  </View>
                </PrivacyBoundary>
              ) : null}
              <ListGroup>
                <KeyValueRow
                  label="Cash and bank"
                  value={<MoneyText amount={liquidTotal} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Investments"
                  value={<MoneyText amount={investmentTotal} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Money owed to you"
                  value={<MoneyText amount={receivables} variant="money" tone="positive" showSign={false} />}
                />
                {insuranceTotal > 0 ? (
                  <KeyValueRow
                    label="Insurance"
                    value={<MoneyText amount={insuranceTotal} variant="money" tone="neutral" showSign={false} />}
                  />
                ) : null}
              </ListGroup>
            </View>
          </Section>

          <Section
            title="Cash and bank"
            actionLabel="Open accounts"
            onAction={() => router.push('/accounts' as never)}>
            {liquid.length === 0 ? (
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                No spendable accounts.
              </AppText>
            ) : (
              <ListGroup>
                {liquid.map((account) => (
                  <ListRow
                    key={account.id}
                    title={account.name}
                    subtitle={`${ACCOUNT_TYPE_LABELS[account.type]}${account.institution ? ` · ${account.institution}` : ''}`}
                    icon={(account.icon as IconName | null) ?? 'wallet-outline'}
                    iconColor={account.color ?? d.color.income}
                    value={<MoneyText amount={account.currentBalance} variant="money" tone="neutral" showSign={false} />}
                    chevron
                    onPress={() => router.push(`/account/${account.id}` as never)}
                  />
                ))}
              </ListGroup>
            )}
          </Section>

          <Section title="Investments">
            {investments.length === 0 ? (
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                No investment accounts. Add one to track value and gains here.
              </AppText>
            ) : (
              <View>
                <ListGroup>
                  {investments.map((account) => {
                    const summary = investmentSummary(account);
                    const parsedValuation = summary.lastValuationDate ? fromISODate(summary.lastValuationDate) : null;
                    const valuationLabel = summary.lastValuationDate
                      ? parsedValuation
                        ? `Valued ${parsedValuation.toLocaleDateString(undefined, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}`
                        : `Valued ${summary.lastValuationDate}`
                      : 'Not yet valued';
                    const gainTone =
                      summary.gain > 0 ? d.color.income : summary.gain < 0 ? d.color.expense : d.color.mutedInk;
                    const changePercent =
                      summary.gainPercent !== null
                        ? `${summary.gainPercent > 0 ? '+' : summary.gainPercent < 0 ? '−' : ''}${money.percent(
                            Math.abs(summary.gainPercent),
                            1,
                          )}`
                        : null;
                    const spoken = money.hidden
                      ? `${account.name}, amount hidden`
                      : `${account.name}, value ${money.format(summary.value)}, invested ${money.format(
                          summary.invested,
                        )}, ${summary.gain > 0 ? 'gain' : summary.gain < 0 ? 'loss' : 'no change'}${
                          summary.gain !== 0 ? ` ${money.format(Math.abs(summary.gain))}` : ''
                        }, ${valuationLabel}`;
                    return (
                      <Pressable
                        key={account.id}
                        onPress={() => router.push(`/account/${account.id}` as never)}
                        accessibilityRole="button"
                        accessibilityLabel={spoken}
                        style={({ pressed }) => ({
                          flexDirection: 'row',
                          alignItems: 'flex-start',
                          gap: d.space.item,
                          paddingVertical: d.space.item,
                          minHeight: d.size.ledgerRowTwoLine,
                          backgroundColor: pressed ? d.color.pressed : 'transparent',
                        })}>
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            marginTop: d.space.related,
                            backgroundColor: account.color ?? d.color.primary,
                          }}
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
                            {account.name}
                          </AppText>
                          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                            Invested {money.format(summary.invested)}
                          </AppText>
                          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                            {valuationLabel}
                          </AppText>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                          <MoneyText amount={summary.value} variant="money" tone="neutral" showSign={false} />
                          {!money.hidden ? (
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                justifyContent: 'flex-end',
                                gap: d.space.tight,
                              }}>
                              <AppText variant="meta" style={{ color: gainTone }}>
                                {summary.gain > 0 ? 'Gain' : summary.gain < 0 ? 'Loss' : 'No change'}
                              </AppText>
                              {summary.gain !== 0 ? (
                                <MoneyText amount={summary.gain} variant="money" tone="positive-negative" showSign />
                              ) : null}
                              {changePercent ? (
                                <AppText variant="meta" style={{ color: gainTone }}>
                                  {changePercent}
                                </AppText>
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={d.size.iconRow}
                          color={d.color.mutedInk}
                          accessible={false}
                        />
                      </Pressable>
                    );
                  })}
                </ListGroup>
                {investmentTotal > 0 ? (
                  <View>
                    <Divider style={{ marginTop: d.space.related }} />
                    <KeyValueRow
                      label="Total invested value"
                      value={
                        <MoneyText amount={investmentTotal} variant="money" tone="neutral" showSign={false} />
                      }
                    />
                  </View>
                ) : null}
              </View>
            )}
          </Section>

          <Section title="Money owed to you">
            <View style={{ gap: d.space.related }}>
              {owingPeople.length === 0 ? (
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Nobody owes you right now.
                </AppText>
              ) : (
                <ListGroup>
                  {owingPeople.map((person) => (
                    <ListRow
                      key={person.person.id}
                      title={person.person.name}
                      subtitle={`${person.openCount} open item${person.openCount === 1 ? '' : 's'}`}
                      value={
                        <MoneyText amount={person.lentRemaining} variant="money" tone="positive" showSign={false} />
                      }
                      chevron
                      onPress={() => router.push(`/person/${person.person.id}` as never)}
                    />
                  ))}
                </ListGroup>
              )}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Lending moves cash into a receivable — it is not spending, so it does not reduce your assets.
              </AppText>
            </View>
          </Section>

          <Section title="What you owe">
            <ListGroup>
              <KeyValueRow
                label="Cards, loans & mortgages"
                value={<MoneyText amount={data.breakdown.accountsLiabilities} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Money you owe people"
                value={<MoneyText amount={-data.breakdown.payables} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Total liabilities"
                value={<MoneyText amount={data.breakdown.liabilities} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Net worth"
                value={<MoneyText amount={data.breakdown.netWorth} variant="money" tone="positive-negative" showSign />}
              />
            </ListGroup>
          </Section>
        </View>
      )}
    </ScrollScreen>
  );
}
