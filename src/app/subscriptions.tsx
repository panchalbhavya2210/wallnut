import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, KeyValueRow, ListGroup, Row, ScrollScreen, ScreenHeader, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { LedgerRow, MetricPanel, StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { BottomSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { toast } from '@/stores/ui.store';
import { frequencyLabel } from '@/services/recurring.service';
import {
  getSubscriptionIntelligence,
  setSubscriptionPaused,
  untrackSubscription,
  updateSubscriptionAmount,
} from '@/services/subscriptions.service';
import { formatDayMonth, fromISODate } from '@/utils/date';
import type { SubscriptionInsight } from '@/utils/subscriptions';

/**
 * Subscriptions — DESIGN.md Ledger template.
 *
 * Secondary figure + grouped findings + the full list, with one action sheet
 * per subscription. Everything is derived on-device from the recurring
 * schedules and the amounts actually charged in the ledger (no network, no
 * catalog prices). Price-change copy goes through `money.format`, so Privacy
 * Mode masks every figure before render.
 */
export default function SubscriptionsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery(() => getSubscriptionIntelligence(), [], {
    scopes: ['transactions', 'recurring'],
    name: 'subscriptions.intelligence',
  });

  const data = query.data;
  const items = useMemo(() => data?.items ?? [], [data]);
  const reviewItems = useMemo(() => items.filter((item) => item.needsReview), [items]);
  const selected = selectedId ? (items.find((item) => item.schedule.id === selectedId) ?? null) : null;
  const summary = data?.summary;

  const closeSheet = () => {
    if (!busy) setSelectedId(null);
  };

  const handleUpdate = async (insight: SubscriptionInsight) => {
    setBusy(true);
    try {
      await updateSubscriptionAmount(insight.schedule.id, insight.currentAmount);
      toast.success(`${insight.schedule.merchant} updated to the latest charge`);
      setSelectedId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update this subscription');
    } finally {
      setBusy(false);
    }
  };

  const handlePauseToggle = async (insight: SubscriptionInsight) => {
    setBusy(true);
    try {
      const next = !insight.schedule.isPaused;
      await setSubscriptionPaused(insight.schedule.id, next);
      toast.show(next ? `${insight.schedule.merchant} paused` : `${insight.schedule.merchant} resumed`);
      setSelectedId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change this subscription');
    } finally {
      setBusy(false);
    }
  };

  const handleUntrack = async (insight: SubscriptionInsight) => {
    setBusy(true);
    try {
      const ok = await confirm({
        title: `Stop tracking ${insight.schedule.merchant}?`,
        message: 'The recurring schedule stays and still posts as usual — only subscription tracking is removed.',
        confirmLabel: 'Stop tracking',
        tone: 'danger',
      });
      if (!ok) return;
      await untrackSubscription(insight.schedule.id);
      toast.show(`${insight.schedule.merchant} is no longer tracked as a subscription`);
      setSelectedId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update this subscription');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Subscriptions"
        subtitle="Yearly cost and price changes"
        hint={{
          id: 'subscriptions',
          message:
            'Price changes are detected on your device from the amounts actually charged in your ledger. Nothing is uploaded and no list price is fetched.',
        }}
      />

      {query.loading && !data ? (
        <LoadingBlock label="Checking subscriptions…" />
      ) : query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : items.length === 0 || !summary ? (
        <EmptyState
          title="No subscriptions tracked"
          message="Mark a recurring payment as a subscription in Recurring to watch its yearly cost, price changes and missed charges here."
          actionLabel="Open Recurring"
          onAction={() => router.push('/recurring' as never)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Subscriptions"
            value={
              <MoneyText
                amount={summary.monthlyTotal}
                variant="display"
                tone="neutral"
                showSign={false}
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={`${summary.activeCount} active · ≈ ${money.format(summary.annualTotal)} a year estimated`}
            supporting={
              summary.increasedCount > 0 ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  {summary.increasedCount === 1 ? '1 price increase adds' : `${summary.increasedCount} price increases add`}{' '}
                  {money.format(summary.annualIncrease)} a year
                </AppText>
              ) : (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  No price increases waiting — totals follow your latest charges
                </AppText>
              )
            }
          />

          {reviewItems.length > 0 ? (
            <View style={{ gap: d.space.related }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                Needs review
              </AppText>
              <View>
                {reviewItems.map((insight, index) => (
                  <React.Fragment key={insight.schedule.id}>
                    {index > 0 ? <Divider /> : null}
                    <FindingRow
                      insight={insight}
                      busy={busy}
                      onOpen={() => setSelectedId(insight.schedule.id)}
                      onUpdate={() => void handleUpdate(insight)}
                    />
                  </React.Fragment>
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              All subscriptions
            </AppText>
            <ListGroup>
              {items.map((insight) => (
                <SubscriptionRow
                  key={insight.schedule.id}
                  insight={insight}
                  onPress={() => setSelectedId(insight.schedule.id)}
                />
              ))}
            </ListGroup>
          </View>

          <InfoBanner message="Price changes come from the amounts that hit your ledger, so they include your plan, taxes and any regional pricing. A missed charge appears after 45+ days at the schedule's usual cadence." />
        </View>
      )}

      <BottomSheet visible={Boolean(selected)} onClose={closeSheet} title={selected?.schedule.merchant}>
        {selected ? (
          <SubscriptionSheet
            insight={selected}
            busy={busy}
            onUpdate={() => void handleUpdate(selected)}
            onPauseToggle={() => void handlePauseToggle(selected)}
            onUntrack={() => void handleUntrack(selected)}
            onEdit={() => {
              setSelectedId(null);
              router.push(`/recurring?edit=${encodeURIComponent(selected.schedule.id)}` as never);
            }}
          />
        ) : null}
      </BottomSheet>
    </ScrollScreen>
  );
}

/* --------------------------------- helpers --------------------------------- */

function cadenceWords(frequency: SubscriptionInsight['schedule']['frequency'], interval: number): string {
  const label = frequencyLabel(frequency, interval);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function dateLabel(iso: string | null): string {
  if (!iso) return '';
  return formatDayMonth(fromISODate(iso) ?? new Date(iso));
}

function badgeFor(insight: SubscriptionInsight): { label: string; tone: StatusTone; icon?: IconName } | null {
  if (insight.schedule.isPaused) return { label: 'Paused', tone: 'neutral' };
  if (insight.priceIncreasePending) return { label: 'Price up', tone: 'warning', icon: 'trending-up-outline' };
  if (insight.needsAmountUpdate) return { label: 'Check amount', tone: 'warning' };
  if (insight.duplicateIds.length > 0) return { label: 'Duplicate', tone: 'warning' };
  if (insight.isLapsed) return { label: 'No charges', tone: 'warning', icon: 'time-outline' };
  if (insight.priceChange && insight.priceChange.delta < 0) return { label: 'Price down', tone: 'neutral' };
  return null;
}

/* ------------------------------- Review finding ----------------------------- */

function FindingRow({
  insight,
  busy,
  onOpen,
  onUpdate,
}: {
  insight: SubscriptionInsight;
  busy: boolean;
  onOpen: () => void;
  onUpdate: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const merchant = insight.schedule.merchant;

  let title = `${merchant} needs a look`;
  let detail = '';
  let icon: IconName = 'alert-circle-outline';
  let tone: 'warning' | 'negative' | 'primary' = 'warning';

  if (insight.priceIncreasePending && insight.priceChange) {
    icon = 'trending-up-outline';
    title = `${merchant} costs more than expected`;
    detail = `Charged ${money.format(insight.currentAmount)} (was ${money.format(
      insight.previousAmount ?? insight.schedule.amount,
    )}) — that adds ${money.format(Math.abs(insight.annualImpact))} a year.`;
  } else if (insight.needsAmountUpdate) {
    icon = 'swap-vertical-outline';
    title = `${merchant} doesn’t match its schedule`;
    detail = `Latest charge ${money.format(insight.currentAmount)} · schedule expects ${money.format(
      insight.schedule.amount,
    )}.`;
  } else if (insight.duplicateIds.length > 0) {
    icon = 'copy-outline';
    title = `Duplicate ${merchant} schedules`;
    detail = 'Two active schedules share this name — keep one or untrack the extra.';
  } else if (insight.isLapsed && insight.lastChargeDate) {
    icon = 'time-outline';
    title = `${merchant} hasn’t charged recently`;
    detail = `No matching charge in ${insight.daysSinceLastCharge ?? 0} days — last one was ${dateLabel(
      insight.lastChargeDate,
    )}.`;
  }

  const toneColor = tone === 'warning' ? d.color.warning : d.color.primary;

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: hexToRgba(toneColor, theme.mode === 'dark' ? 0.22 : 0.12),
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={toneColor} accessible={false} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
          <AppText variant="row" style={{ color: d.color.ink }}>
            {title}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {detail}
          </AppText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
        {insight.needsAmountUpdate ? (
          <Button
            label={`Update to ${money.format(insight.currentAmount)}`}
            variant="primary"
            onPress={onUpdate}
            disabled={busy}
            loading={busy}
            accessibilityLabel={`Update ${merchant} expected amount to ${money.format(insight.currentAmount)}`}
          />
        ) : null}
        <Button
          label={insight.needsAmountUpdate ? 'Details' : 'Review'}
          variant="secondary"
          onPress={onOpen}
          accessibilityLabel={`Open ${merchant} details`}
        />
      </View>
    </View>
  );
}

/* ------------------------------ Subscription row ---------------------------- */

function SubscriptionRow({ insight, onPress }: { insight: SubscriptionInsight; onPress: () => void }) {
  const d = useTheme().design;
  const money = useMoney();
  const { schedule } = insight;
  const next = fromISODate(schedule.nextDate);
  const nextLabel = next ? formatDayMonth(next) : schedule.nextDate;
  const cadence = cadenceWords(schedule.frequency, schedule.interval);
  const subtitle = `${schedule.isPaused ? 'Paused · ' : ''}${cadence} · next ${nextLabel}`;
  const badge = badgeFor(insight);
  const amountLabel = money.hidden ? 'Amount hidden' : money.format(insight.monthlyAmount, { sign: 'never' });
  const spoken = [schedule.merchant, subtitle, `${amountLabel} a month`, badge?.label].filter(Boolean).join(', ');

  return (
    <LedgerRow
      title={schedule.merchant}
      subtitle={subtitle}
      amountMinor={insight.monthlyAmount}
      showSign={false}
      amountTone="neutral"
      status={badge ? <StatusLabel label={badge.label} tone={badge.tone} icon={badge.icon} /> : undefined}
      icon="repeat-outline"
      iconColor={schedule.isPaused ? d.color.mutedInk : d.color.primary}
      onPress={onPress}
      accessibilityLabel={spoken}
      accessibilityHint="Opens subscription details and actions"
      testID={`subscription-row-${schedule.id}`}
    />
  );
}

/* --------------------------------- Sheet ----------------------------------- */

function SubscriptionSheet({
  insight,
  busy,
  onUpdate,
  onPauseToggle,
  onEdit,
  onUntrack,
}: {
  insight: SubscriptionInsight;
  busy: boolean;
  onUpdate: () => void;
  onPauseToggle: () => void;
  onEdit: () => void;
  onUntrack: () => void;
}) {
  const d = useTheme().design;
  const money = useMoney();
  const { schedule } = insight;
  const cadence = cadenceWords(schedule.frequency, schedule.interval);
  const next = fromISODate(schedule.nextDate);

  return (
    <View style={{ gap: d.space.block, paddingBottom: d.space.section }}>
      <View>
        <KeyValueRow
          label="Latest charge"
          value={
            insight.lastChargeAmount !== null ? (
              <MoneyText amount={insight.lastChargeAmount} variant="money" tone="neutral" showSign={false} />
            ) : (
              <AppText variant="body" tone="muted">
                No matching charge yet
              </AppText>
            )
          }
        />
        {insight.lastChargeDate ? (
          <AppText variant="meta" tone="muted">
            {dateLabel(insight.lastChargeDate)} · {insight.chargeCount} matching charge
            {insight.chargeCount === 1 ? '' : 's'}
          </AppText>
        ) : null}
        <Divider />
        <KeyValueRow
          label="Schedule expects"
          value={
            <Row gap="xs" align="baseline">
              <MoneyText amount={schedule.amount} variant="money" tone="neutral" showSign={false} />
              <AppText variant="meta" tone="muted">
                {cadence}
              </AppText>
            </Row>
          }
        />
        {insight.priceChange ? (
          <KeyValueRow
            label="Latest price change"
            value={
              <AppText
                variant="money"
                tone={money.hidden ? 'primary' : insight.priceChange.delta > 0 ? 'warning' : 'positive'}>
                {money.format(insight.priceChange.from)} → {money.format(insight.priceChange.to)} (
                {money.percent(insight.priceChange.percent, 1)})
              </AppText>
            }
          />
        ) : null}
        <KeyValueRow
          label="Next charge"
          value={<AppText variant="money">{next ? formatDayMonth(next) : schedule.nextDate}</AppText>}
        />
      </View>

      <View style={{ gap: d.space.related }}>
        {insight.needsAmountUpdate ? (
          <Button
            label={`Update expected amount to ${money.format(insight.currentAmount)}`}
            variant="primary"
            onPress={onUpdate}
            disabled={busy}
            loading={busy}
            fullWidth
          />
        ) : null}
        <Button
          label={schedule.isPaused ? 'Resume subscription' : 'Pause subscription'}
          variant="secondary"
          onPress={onPauseToggle}
          disabled={busy}
          fullWidth
        />
        <Button label="Edit schedule" variant="secondary" onPress={onEdit} disabled={busy} fullWidth />
        <Button label="Not a subscription" variant="ghost" onPress={onUntrack} disabled={busy} fullWidth />
      </View>
    </View>
  );
}
