import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, KeyValueRow, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, ProgressBar } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { ACCOUNT_TYPE_LABELS, getCreditCardInfo, isCreditLike, listAccounts } from '@/services/accounts.service';

/**
 * Credit report — Analysis template (DESIGN.md §06/§08): total outstanding as
 * the focal answer with overall utilisation on one 8 dp labelled track, then
 * each card, loan or mortgage with its available credit, due date and pay
 * shortcuts. Card payments are transfers, never expenses.
 */
export default function CreditReportScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();

  const query = useQuery(async () => {
    const accounts = await listAccounts();
    const creditAccounts = accounts.filter((account) => isCreditLike(account.type));
    const infos = await Promise.all(creditAccounts.map((account) => getCreditCardInfo(account.id)));
    return { accounts: creditAccounts, infos: infos.filter((info) => info !== null) };
  }, []);

  const data = query.data;
  const totalOutstanding = data?.infos.reduce((sum, info) => sum + info.outstanding, 0) ?? 0;
  const totalLimit = data?.infos.reduce((sum, info) => sum + (info.account.creditLimit ?? 0), 0) ?? 0;
  const availableCredit = data?.infos.reduce((sum, info) => sum + (info.available ?? 0), 0) ?? 0;
  const overallUtilisation = totalLimit > 0 ? (totalOutstanding / totalLimit) * 100 : null;
  const cycleSpend = data?.infos.reduce((sum, info) => sum + info.currentCycleSpend, 0) ?? 0;

  const utilisationColor = (value: number) =>
    value > 70 ? d.color.expense : value > 30 ? d.color.warning : d.color.income;

  return (
    <ScrollScreen>
      <ScreenHeader title="Credit report" subtitle="Cards, loans and mortgages" />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !data ? (
        <LoadingBlock label="Checking your credit…" />
      ) : data.infos.length === 0 ? (
        <EmptyState
          title="No credit accounts"
          message="Add a credit card, loan or mortgage account to track outstanding balances, limits and due dates."
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Total outstanding"
            value={
              <MoneyText
                amount={-totalOutstanding}
                variant="display"
                tone="neutral"
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={`${data.infos.length} credit account${data.infos.length === 1 ? '' : 's'} · ${money.format(
              availableCredit,
            )} available`}
            supporting={
              overallUtilisation !== null ? (
                <View style={{ gap: d.space.tight }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: d.space.related,
                    }}>
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      Overall utilisation
                    </AppText>
                    <AppText variant="meta" style={{ color: d.color.onFocal }}>
                      {money.percent(overallUtilisation, 1)} of limit
                    </AppText>
                  </View>
                  {!money.hidden ? (
                    <ProgressBar
                      progress={Math.min(100, overallUtilisation)}
                      height={d.size.progressTrack}
                      color={utilisationColor(overallUtilisation)}
                      trackColor={hexToRgba(d.color.onFocal, 0.16)}
                    />
                  ) : null}
                </View>
              ) : (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  No credit limits set on these accounts.
                </AppText>
              )
            }
          />

          <Section title="Summary">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                <KeyValueRow
                  label="Credit limit"
                  value={<MoneyText amount={totalLimit} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Available credit"
                  value={<MoneyText amount={availableCredit} variant="money" tone="positive" showSign={false} />}
                />
                <KeyValueRow
                  label="Spent this cycle"
                  value={<MoneyText amount={cycleSpend} variant="money" tone="neutral" showSign={false} />}
                />
                <KeyValueRow
                  label="Accounts"
                  value={<AppText variant="money" style={{ color: d.color.ink }}>{String(data.infos.length)}</AppText>}
                />
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Paying a card is a transfer, never spending — the purchase was already counted when it happened.
              </AppText>
            </View>
          </Section>

          <View style={{ gap: d.space.section }}>
            {data.infos.map((info, index) => {
              const account = info.account;
              const utilisation = info.utilizationPercent;
              return (
                <React.Fragment key={account.id}>
                  {index > 0 ? <Divider /> : null}
                  <View style={{ gap: d.space.related }}>
                    <ListRow
                      title={account.name}
                      subtitle={`${account.institution ? `${account.institution} · ` : ''}${ACCOUNT_TYPE_LABELS[account.type]}`}
                      icon={(account.icon as IconName | null) ?? 'card-outline'}
                      iconColor={account.color ?? d.color.primary}
                      value={<MoneyText amount={account.currentBalance} variant="money" tone="negative" />}
                      chevron
                      onPress={() => router.push(`/account/${account.id}` as never)}
                    />

                    {utilisation !== null ? (
                      <View style={{ gap: d.space.tight }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: d.space.related,
                          }}>
                          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                            Utilisation
                          </AppText>
                          <AppText variant="meta" style={{ color: utilisationColor(utilisation) }}>
                            {money.percent(utilisation, 1)} used
                          </AppText>
                        </View>
                        {!money.hidden ? (
                          <ProgressBar
                            progress={Math.min(100, utilisation)}
                            height={d.size.progressTrack}
                            color={utilisationColor(utilisation)}
                          />
                        ) : null}
                      </View>
                    ) : null}

                    <ListGroup>
                      {info.available !== null ? (
                        <KeyValueRow
                          label="Available credit"
                          value={<MoneyText amount={info.available} variant="money" tone="positive" showSign={false} />}
                        />
                      ) : null}
                      {account.creditLimit ? (
                        <KeyValueRow
                          label="Credit limit"
                          value={<MoneyText amount={account.creditLimit} variant="money" tone="neutral" showSign={false} />}
                        />
                      ) : null}
                      {account.type === 'credit_card' ? (
                        <KeyValueRow
                          label="Current cycle spend"
                          value={
                            <MoneyText
                              amount={info.currentCycleSpend}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                      ) : null}
                      {account.type === 'credit_card' ? (
                        <KeyValueRow
                          label="Previous cycle"
                          value={
                            <MoneyText
                              amount={info.previousCycleSpend}
                              variant="money"
                              tone="muted"
                              showSign={false}
                            />
                          }
                        />
                      ) : null}
                      {info.minimumPayment ? (
                        <KeyValueRow
                          label="Minimum due"
                          value={
                            <MoneyText
                              amount={info.minimumPayment}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                          }
                        />
                      ) : null}
                      {account.statementDay ? (
                        <KeyValueRow
                          label="Statement day"
                          value={
                            <AppText variant="body" style={{ color: d.color.ink }}>
                              {`${account.statementDay}th`}
                            </AppText>
                          }
                        />
                      ) : null}
                      {account.paymentDueDay ? (
                        <KeyValueRow
                          label="Payment due"
                          value={
                            <AppText variant="body" style={{ color: d.color.ink }}>
                              {info.dueDate
                                ? info.dueDate.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                                : `${account.paymentDueDay}th`}
                            </AppText>
                          }
                        />
                      ) : null}
                    </ListGroup>

                    {account.type === 'credit_card' && info.outstanding > 0 ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          gap: d.space.related,
                          marginTop: d.space.tight,
                        }}>
                        <Button
                          label="Pay full"
                          variant="secondary"
                          onPress={() =>
                            router.push(
                              `/transaction/new?type=transfer&to=${account.id}&amount=${info.outstanding}` as never,
                            )
                          }
                        />
                        {account.minimumPayment ? (
                          <Button
                            label="Pay minimum"
                            variant="ghost"
                            onPress={() =>
                              router.push(
                                `/transaction/new?type=transfer&to=${account.id}&amount=${Math.min(
                                  account.minimumPayment ?? 0,
                                  info.outstanding,
                                )}` as never,
                              )
                            }
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        </View>
      )}
    </ScrollScreen>
  );
}
