import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, KeyValueRow, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader, SectionHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, StatusLabel } from '@/components/ui/primitives';
import { AmountField, DatePickerSheet, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import {
  createRecurring,
  createRecurringFromCandidate,
  deleteRecurring,
  detectRecurringCandidates,
  frequencyLabel,
  getSubscriptionSummary,
  getUpcoming,
  listRecurring,
  monthlyEquivalent,
  postNow,
  skipNext,
  updateRecurring,
  type RecurringCandidate,
} from '@/services/recurring.service';
import { dismissInboxItem, listInboxDismissals } from '@/services/dismissals.service';
import { isInboxDismissed } from '@/utils/inbox';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { ACCOUNT_TYPE_LABELS, listAccounts } from '@/services/accounts.service';
import { addDays, formatDayMonth, fromISODate, getPeriodRange, toISODate } from '@/utils/date';
import { getRecurringCalendar } from '@/services/recurring.service';
import type { RecurringFrequency, RecurringTransaction } from '@/db/schema';

/**
 * Recurring & subscriptions — overdue / due soon / later obligations,
 * estimated annual cost, suggested schedules and the month's calendar.
 */
export default function RecurringScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const params = useLocalSearchParams<{ edit?: string }>();
  const handledEditRef = useRef<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringTransaction | null>(null);
  const [merchant, setMerchant] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(0);
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [interval, setIntervalValue] = useState(1);
  const [nextDate, setNextDate] = useState(new Date());
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [reminderDaysBefore, setReminderDaysBefore] = useState(3);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [transferAccountId, setTransferAccountId] = useState<string | null>(null);
  const [autoPost, setAutoPost] = useState(true);
  const [isSubscription, setIsSubscription] = useState(false);
  const [picker, setPicker] = useState<'none' | 'category' | 'account' | 'transfer' | 'date' | 'endDate'>('none');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery(async () => {
    const [items, upcoming, subscriptions, accounts, categories] = await Promise.all([
      listRecurring(),
      getUpcoming(12),
      getSubscriptionSummary(),
      listAccounts(),
      listCategories(),
    ]);
    const month = getPeriodRange('thisMonth', {});
    const calendar = await getRecurringCalendar(month.start, month.end);
    const candidates = await detectRecurringCandidates();
    const dismissals = await listInboxDismissals();
    return { items, upcoming, subscriptions, accounts, categories, calendar, month, candidates, dismissals };
  }, []);

  const data = query.data;
  const dismissedHints = useSettingsStore((state) => state.hints.dismissed);
  // Suggestions dismissed before the inbox existed are stored as hints; new
  // dismissals live in the shared inbox_dismissals table so both screens agree.
  const visibleSuggestions = (data?.candidates ?? []).filter(
    (candidate) =>
      !dismissedHints.includes(`rec-suggest:${candidate.merchant.toLowerCase()}`) &&
      !isInboxDismissed(data?.dismissals ?? [], 'recurring_candidate', candidate.merchant.toLowerCase()),
  );

  const dismissCandidate = (merchantName: string) => {
    void dismissInboxItem('recurring_candidate', merchantName.toLowerCase());
  };

  const createFromCandidate = async (candidate: RecurringCandidate) => {
    await createRecurringFromCandidate(candidate);
    toast.success(`${candidate.merchant} added as a monthly schedule`);
  };

  const monthlyRecurring = useMemo(() => {
    if (!data) return 0;
    return data.items
      .filter((item) => item.type === 'expense')
      .reduce((sum, item) => {
        const multiplier =
          item.frequency === 'monthly' ? item.interval : item.frequency === 'yearly' ? item.interval / 12 : item.frequency === 'weekly' ? (item.interval * 52) / 12 : item.interval * 30;
        return sum + item.amount * multiplier;
      }, 0);
  }, [data]);

  const todayISO = toISODate(new Date());
  const soonISO = toISODate(addDays(new Date(), 7));

  const groups = useMemo(() => {
    const overdue: RecurringTransaction[] = [];
    const dueSoon: RecurringTransaction[] = [];
    const later: RecurringTransaction[] = [];
    for (const item of data?.items ?? []) {
      if (!item.isPaused && item.nextDate <= todayISO) overdue.push(item);
      else if (!item.isPaused && item.nextDate <= soonISO) dueSoon.push(item);
      else later.push(item);
    }
    return { overdue, dueSoon, later };
  }, [data?.items, todayISO, soonISO]);

  const openEditor = (item: RecurringTransaction | null) => {
    setEditing(item);
    setMerchant(item?.merchant ?? '');
    setDescription(item?.description ?? '');
    setAmount(item?.amount ?? 0);
    setType(item?.type ?? 'expense');
    setFrequency(item?.frequency ?? 'monthly');
    setIntervalValue(item?.interval ?? 1);
    setNextDate(item?.nextDate ? fromISODate(item.nextDate) ?? new Date(item.nextDate) : new Date());
    setEndDate(item?.endDate ? fromISODate(item.endDate) : null);
    setReminderDaysBefore(item?.reminderDaysBefore ?? 3);
    setCategoryId(item?.categoryId ?? null);
    setAccountId(item?.accountId ?? null);
    setTransferAccountId(item?.transferAccountId ?? null);
    setAutoPost(item?.autoPost ?? true);
    setIsSubscription(item?.isSubscription ?? false);
    setFormError(null);
    setEditorOpen(true);
  };

  // Deep link from Subscriptions (`/recurring?edit=<id>`) opens that schedule once.
  const editId = typeof params.edit === 'string' ? params.edit : Array.isArray(params.edit) ? params.edit[0] : undefined;
  useEffect(() => {
    if (!editId || !data || handledEditRef.current === editId) return;
    const target = data.items.find((item) => item.id === editId);
    if (!target) return;
    handledEditRef.current = editId;
    const timer = setTimeout(() => openEditor(target), 0);
    return () => clearTimeout(timer);
  }, [editId, data]);

  const save = async () => {
    setFormError(null);
    try {
      if (!merchant.trim()) throw new Error('Give it a name.');
      if (amount <= 0) throw new Error('Enter an amount.');
      if (!accountId) throw new Error('Choose an account.');
      if (type === 'transfer' && (!transferAccountId || transferAccountId === accountId)) {
        throw new Error('Choose a different destination account.');
      }
      if (endDate && toISODate(endDate) < toISODate(nextDate)) {
        throw new Error('End date must be on or after the next occurrence.');
      }
      const payload = {
        merchant: merchant.trim(),
        description: description.trim() ? description.trim() : null,
        amount,
        type,
        frequency,
        interval,
        nextDate: toISODate(nextDate),
        endDate: endDate ? toISODate(endDate) : null,
        reminderDaysBefore,
        categoryId: type === 'transfer' ? null : categoryId,
        accountId,
        transferAccountId: type === 'transfer' ? transferAccountId : null,
        autoPost,
        isSubscription,
      };
      if (editing) {
        await updateRecurring(editing.id, payload);
        toast.success('Updated');
      } else {
        await createRecurring(payload);
        toast.success('Recurring payment added');
      }
      setEditorOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save');
    }
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await confirm({ title: `Delete ${editing.merchant}?`, message: 'Already-posted transactions stay in your ledger.', tone: 'danger', confirmLabel: 'Delete' });
    if (!ok) return;
    await deleteRecurring(editing.id);
    setEditorOpen(false);
    toast.show('Recurring payment deleted');
  };

  const handlePost = async (item: RecurringTransaction) => {
    const dateLabel = formatDayMonth(fromISODate(item.nextDate) ?? new Date(item.nextDate));
    await postNow(item.id);
    toast.success(`Posted ${dateLabel}`);
  };

  const handleSkip = async (item: RecurringTransaction) => {
    const dateLabel = formatDayMonth(fromISODate(item.nextDate) ?? new Date(item.nextDate));
    await skipNext(item.id);
    toast.show(`Skipped ${dateLabel}`);
  };

  const renderGroup = (title: string, items: RecurringTransaction[]) => {
    if (items.length === 0) return null;
    return (
      <ListGroup title={title}>
        {items.map((item) => (
          <ScheduleRow
            key={item.id}
            item={item}
            onEdit={() => openEditor(item)}
            onPost={() => void handlePost(item)}
            onSkip={() => void handleSkip(item)}
          />
        ))}
      </ListGroup>
    );
  };

  const accountName = data?.accounts.find((account) => account.id === accountId)?.name;
  const transferAccountName = data?.accounts.find((account) => account.id === transferAccountId)?.name;
  const categoryName = data?.categories.find((category) => category.id === categoryId)?.name;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Recurring"
        subtitle="Bills, salary, SIPs and subscriptions"
        hint={{ id: 'recurring', message: 'Schedules post themselves on their date, or wait for your confirmation. Overdue items stay marked "Overdue" until you post or skip them.' }}
        right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add recurring" />}
      />

      {query.error && !data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading && !data ? (
        <LoadingBlock label="Loading schedules…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {data && data.items.length > 0 ? (
            <MetricPanel
              variant="focal"
              label="Committed each month"
              value={<MoneyText amount={monthlyRecurring} variant="display" tone="neutral" showSign={false} style={{ color: d.color.onFocal }} />}
              qualifier="Estimated from active expense schedules"
              supporting={
                <View style={{ gap: d.space.related }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related }}>
                    <AppText variant="body" style={{ color: d.color.onFocal }}>
                      Estimated per year
                    </AppText>
                    <Row gap="xs" align="baseline">
                      <AppText variant="meta" style={{ color: d.color.onFocal }}>
                        ≈
                      </AppText>
                      <MoneyText amount={monthlyRecurring * 12} variant="money" tone="neutral" showSign={false} style={{ color: d.color.onFocal }} />
                      <AppText variant="meta" style={{ color: d.color.onFocal }}>
                        /year estimated
                      </AppText>
                    </Row>
                  </View>
                </View>
              }
            />
          ) : null}

          {data && data.items.length === 0 ? (
            <EmptyState
              title="No recurring payments"
              message="Add rent, subscriptions or salary so Wallnut can forecast and remind you."
              actionLabel="Add recurring"
              onAction={() => openEditor(null)}
            />
          ) : (
            <View style={{ gap: layout.sectionGap }}>
              {renderGroup('Overdue', groups.overdue)}
              {renderGroup('Due soon', groups.dueSoon)}
              {renderGroup('Later', groups.later)}
            </View>
          )}

          {visibleSuggestions.length > 0 ? (
            <View style={{ gap: d.space.related }}>
              <SectionHeader title="Suggested schedules" />
              <AppText variant="body" tone="secondary">
                These look like monthly payments from your history. Create them so they post and remind automatically.
              </AppText>
              <ListGroup>
                {visibleSuggestions.map((candidate) => (
                  <View key={candidate.merchant} style={{ paddingVertical: d.space.item, gap: d.space.related }}>
                    <View style={{ gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                        {candidate.merchant}
                      </AppText>
                      <Row gap="xs" align="baseline" wrap>
                        <AppText variant="meta" tone="muted">
                          ≈
                        </AppText>
                        <MoneyText amount={candidate.amount} variant="meta" tone="muted" showSign={false} />
                        <AppText variant="meta" tone="muted">
                          /month estimated · seen {candidate.count} times
                        </AppText>
                      </Row>
                    </View>
                    <Row gap="sm" wrap>
                      <Button label="Create" variant="secondary" onPress={() => void createFromCandidate(candidate)} accessibilityLabel={`Create schedule for ${candidate.merchant}`} />
                      <Button label="Dismiss" variant="ghost" onPress={() => dismissCandidate(candidate.merchant)} accessibilityLabel={`Dismiss suggestion for ${candidate.merchant}`} />
                    </Row>
                  </View>
                ))}
              </ListGroup>
            </View>
          ) : null}

          {data && data.subscriptions.activeCount > 0 ? (
            <View style={{ gap: d.space.related }}>
              <SectionHeader
                title="Subscriptions"
                actionLabel="Review"
                onAction={() => router.push('/subscriptions' as never)}
              />
              <ListGroup>
                <KeyValueRow
                  label="Monthly total"
                  value={
                    <Row gap="xs" align="baseline">
                      <MoneyText amount={data.subscriptions.monthlyTotal} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" tone="muted">
                        /month
                      </AppText>
                    </Row>
                  }
                />
                <KeyValueRow
                  label="Estimated annual cost"
                  value={
                    <Row gap="xs" align="baseline">
                      <AppText variant="meta" tone="muted">
                        ≈
                      </AppText>
                      <MoneyText amount={data.subscriptions.annualTotal} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" tone="muted">
                        /year estimated
                      </AppText>
                    </Row>
                  }
                />
                {data.subscriptions.items.slice(0, 5).map((item) => (
                  <ListRow
                    key={item.recurring.id}
                    title={item.recurring.merchant}
                    subtitle={`≈ ${money.format(item.annualAmount)}/year estimated`}
                    value={
                      <Row gap="xs" align="baseline">
                        <MoneyText amount={item.monthlyAmount} variant="money" tone="neutral" showSign={false} />
                        <AppText variant="meta" tone="muted">
                          /month
                        </AppText>
                      </Row>
                    }
                    onPress={() => router.push('/subscriptions' as never)}
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}

          {data && data.calendar.length > 0 ? (
            <ListGroup title="This month">
              {data.calendar.map((entry, index) => (
                <View
                  key={`${entry.recurring.id}-${entry.date}-${index}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item, minHeight: d.size.ledgerRowOneLine, paddingVertical: d.space.item }}>
                  <AppText variant="meta" tone="muted" style={{ width: 52 }}>
                    {formatDayMonth(fromISODate(entry.date) ?? new Date(entry.date))}
                  </AppText>
                  <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                    {entry.recurring.merchant}
                  </AppText>
                  <MoneyText amount={entry.amount} variant="money" tone={entry.amount > 0 ? 'positive' : 'neutral'} showSign />
                </View>
              ))}
            </ListGroup>
          ) : null}

          <InfoBanner message="Recurring items post automatically on their date, or wait for your confirmation when auto-post is off. Posting is idempotent, so reopening the app never double-posts." />
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit recurring payment' : 'New recurring payment'}
        submitLabel={editing ? 'Save' : 'Add'}
        onSubmit={save}
        destructive={Boolean(editing)}
        onDelete={editing ? remove : undefined}>
        {formError ? (
          <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
        <AmountField label="Amount" valueMinor={amount} onChangeMinor={setAmount} currencySymbol={money.currency === 'INR' ? '₹' : money.currency} />
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Type
          </AppText>
          <SegmentedControl
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
              { value: 'transfer', label: 'Transfer' },
            ]}
            value={type}
            onChange={setType}
          />
        </View>
        <Field label="Name" value={merchant} onChangeText={setMerchant} placeholder="e.g. Netflix" />
        <Field label="Notes" value={description} onChangeText={setDescription} placeholder="Optional note" />
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Cadence
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {(['monthly', 'weekly', 'yearly', 'daily', 'custom'] as RecurringFrequency[]).map((entry) => (
              <Chip
                key={entry}
                label={entry === 'custom' ? 'Custom days' : entry.charAt(0).toUpperCase() + entry.slice(1)}
                selected={frequency === entry}
                onPress={() => setFrequency(entry)}
              />
            ))}
          </View>
        </View>
        {frequency === 'custom' ? (
          <Field label="Every N days" value={String(interval)} onChangeText={(value) => setIntervalValue(Number(value) || 1)} keyboardType="numeric" />
        ) : null}
        <PickerField label="Next date" value={formatDayMonth(nextDate)} onPress={() => setPicker('date')} />
        <View style={{ gap: d.space.tight }}>
          <PickerField
            label="End date"
            value={endDate ? formatDayMonth(endDate) : 'No end date'}
            muted={!endDate}
            onPress={() => setPicker('endDate')}
          />
          {endDate ? (
            <Button
              label="Remove end date"
              variant="ghost"
              onPress={() => setEndDate(null)}
              accessibilityLabel="Remove end date"
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Reminder
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {[0, 1, 3, 7].map((days) => (
              <Chip
                key={days}
                label={days === 0 ? 'On the day' : `${days} day${days === 1 ? '' : 's'} before`}
                selected={reminderDaysBefore === days}
                onPress={() => setReminderDaysBefore(days)}
              />
            ))}
          </View>
        </View>
        <PickerField label="Account" value={accountName ?? 'Choose account'} muted={!accountName} onPress={() => setPicker('account')} />
        {type === 'transfer' ? (
          <PickerField label="Destination account" value={transferAccountName ?? 'Choose account'} muted={!transferAccountName} onPress={() => setPicker('transfer')} />
        ) : (
          <PickerField label="Category" value={categoryName ?? 'Choose category'} muted={!categoryName} onPress={() => setPicker('category')} />
        )}
        <View>
          <SettingSwitch title="Post automatically" subtitle="Otherwise it waits for your confirmation" value={autoPost} onValueChange={setAutoPost} />
          <Divider />
          <SettingSwitch title="This is a subscription" subtitle="Tracks its yearly cost estimate" value={isSubscription} onValueChange={setIsSubscription} />
        </View>
      </FormSheet>

      <PickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker('none')}
        title="Account"
        items={(data?.accounts ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: ACCOUNT_TYPE_LABELS[account.type],
          icon: 'wallet-outline' as IconName,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          setPicker('none');
        }}
      />
      <PickerSheet
        visible={picker === 'transfer'}
        onClose={() => setPicker('none')}
        title="Destination account"
        items={(data?.accounts ?? [])
          .filter((account) => account.id !== accountId)
          .map((account) => ({ id: account.id, label: account.name, icon: 'wallet-outline' as IconName }))}
        selectedId={transferAccountId}
        onSelect={(item) => {
          setTransferAccountId(item.id);
          setPicker('none');
        }}
      />
      <PickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker('none')}
        title="Category"
        items={buildCategoryTree(data?.categories ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({
            id: child.id,
            label: child.name,
            icon: child.icon as IconName,
            color: child.color,
            section: parent.name,
          })),
        ])}
        selectedId={categoryId}
        onSelect={(item) => {
          setCategoryId(item.id);
          setPicker('none');
        }}
      />
      <DatePickerSheet
        visible={picker === 'date'}
        onClose={() => setPicker('none')}
        value={nextDate}
        onSelect={setNextDate}
        title="Next occurrence"
      />
      <DatePickerSheet
        visible={picker === 'endDate'}
        onClose={() => setPicker('none')}
        value={endDate ?? nextDate}
        onSelect={(date) => {
          setEndDate(date);
          setPicker('none');
        }}
        title="End date"
      />
    </ScrollScreen>
  );
}

/* --------------------------------- Row -------------------------------------- */

function cadenceWords(frequency: RecurringFrequency, interval: number): string {
  const label = frequencyLabel(frequency, interval);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function ScheduleRow({
  item,
  onEdit,
  onPost,
  onSkip,
}: {
  item: RecurringTransaction;
  onEdit: () => void;
  onPost: () => void;
  onSkip: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const nextDate = fromISODate(item.nextDate) ?? new Date(item.nextDate);
  const dateLabel = formatDayMonth(nextDate);
  const todayISO = toISODate(new Date());
  const overdue = !item.isPaused && item.nextDate <= todayISO;
  const signedAmount = item.type === 'income' ? item.amount : -item.amount;
  const cadence = cadenceWords(item.frequency, item.interval);
  const tint = item.type === 'income' ? d.color.income : d.color.primary;
  const icon: IconName = item.isSubscription ? 'repeat-outline' : item.type === 'income' ? 'arrow-down-circle-outline' : 'calendar-outline';
  const flags = [
    item.isPaused ? 'paused' : null,
    item.isSubscription ? 'subscription' : null,
    !item.autoPost ? 'confirm first' : null,
    item.type === 'transfer' ? 'transfer' : null,
    item.endDate ? `ends ${formatDayMonth(fromISODate(item.endDate) ?? new Date(item.endDate))}` : null,
    item.reminderDaysBefore !== 3
      ? item.reminderDaysBefore === 0
        ? 'remind on the day'
        : `remind ${item.reminderDaysBefore} days before`
      : null,
  ].filter(Boolean);
  const amountLabel = money.hidden ? 'Amount hidden' : money.format(signedAmount);
  const accessibilityLabel = `${item.merchant}, ${amountLabel}, next ${dateLabel}, ${cadence}${overdue ? ', overdue' : ''}${
    flags.length ? `, ${flags.join(', ')}` : ''
  }`;

  return (
    <View>
      <Pressable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Opens this schedule for editing"
        style={({ pressed }) => ({ backgroundColor: pressed ? d.color.pressed : 'transparent' })}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: d.size.ledgerRowGap,
            paddingVertical: d.space.item,
            minHeight: d.size.ledgerRowTwoLine,
          }}>
          <View
            style={{
              width: d.size.ledgerIcon,
              height: d.size.ledgerIcon,
              borderRadius: d.shape.categoryTile,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: hexToRgba(tint, theme.mode === 'dark' ? 0.22 : 0.12),
            }}>
            <Ionicons name={icon} size={d.size.iconRow} color={tint} accessible={false} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
            <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
              {item.merchant}
            </AppText>
            <AppText variant="meta" tone="muted">
              Next {dateLabel} · {cadence}
            </AppText>
            {item.description ? (
              <AppText variant="meta" tone="muted" numberOfLines={2}>
                {item.description}
              </AppText>
            ) : null}
            {item.frequency === 'custom' ? (
              <Row gap="xs" align="baseline" wrap>
                <AppText variant="meta" tone="muted">
                  ≈
                </AppText>
                <MoneyText
                  amount={monthlyEquivalent(item.amount, item.frequency, item.interval)}
                  variant="meta"
                  tone="muted"
                  showSign={false}
                />
                <AppText variant="meta" tone="muted">
                  /month estimated
                </AppText>
              </Row>
            ) : null}
            {flags.length > 0 ? (
              <AppText variant="meta" tone="muted">
                {flags.join(' · ')}
              </AppText>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: d.space.tight }}>
            <MoneyText amount={signedAmount} variant="money" tone={item.type === 'income' ? 'positive' : 'neutral'} showSign />
            {overdue ? <StatusLabel label="Overdue" tone="warning" /> : null}
          </View>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: d.space.related, paddingBottom: d.space.item }}>
        <Button
          label="Post"
          variant="secondary"
          onPress={onPost}
          accessibilityLabel={`Post ${item.merchant} for ${dateLabel}`}
          style={{ flex: 1 }}
        />
        <Button
          label={`Skip ${dateLabel}`}
          variant="ghost"
          onPress={onSkip}
          accessibilityLabel={`Skip ${item.merchant} on ${dateLabel}`}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

/* ------------------------------ Picker field -------------------------------- */

function PickerField({
  label,
  value,
  muted,
  onPress,
}: {
  label: string;
  value: string;
  muted?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.tight }}>
      <AppText variant="action" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}. Change`}
        style={({ pressed }) => ({
          minHeight: d.size.field,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: d.space.related,
          paddingHorizontal: d.size.fieldHorizontalInset,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
          backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
        })}>
        <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: muted ? d.color.mutedInk : d.color.ink }}>
          {value}
        </AppText>
        <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </Pressable>
    </View>
  );
}
