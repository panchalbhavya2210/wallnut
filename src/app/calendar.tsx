import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { canUseMetricPair, fontScaleFactor } from '@/theme/design';
import { Card, Divider, IconName, Row, ScrollScreen, ScreenHeader, SectionHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { LedgerRow } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AppCalendar, LedgerDayCell, CalendarArrow, type DateData } from '@/components/ui/calendar';
import { PickerSheet } from '@/components/ui/sheets';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { listTransactions, type TransactionListItem } from '@/services/transactions.service';
import { getRecurringCalendar } from '@/services/recurring.service';
import {
  addMonths,
  endOfMonth,
  formatMonthYear,
  fromISODate,
  isSameMonth,
  monthKey,
  startOfMonth,
  toISODate,
} from '@/utils/date';

/**
 * Calendar — Analysis template (DESIGN.md §08):
 * period → month metrics → activity grid (or agenda fallback) with a labeled
 * legend → the selected day's ledger. Day cells never carry money totals; they
 * show up to three activity dots instead.
 */
export default function CalendarScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const fontScale = useSettingsStore((state) => state.appearance.fontScale);

  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState<Date>(() => new Date());
  const [pickerOpen, setPickerOpen] = useState(false);

  const monthStart = startOfMonth(month);
  const monthEnd = endOfMonth(month);
  const monthStartKey = toISODate(monthStart);
  const monthEndKey = toISODate(monthEnd);

  const query = useQuery(async () => {
    const [transactions, schedule] = await Promise.all([
      listTransactions({
        from: monthStartKey,
        to: monthEndKey,
        limit: 800,
        includeTransfers: true,
        includeRefunds: true,
        includeAdjustments: true,
        includeDebtActivity: true,
        sort: 'date_asc',
      }),
      getRecurringCalendar(monthStart, monthEnd),
    ]);
    return { transactions, schedule };
  }, [monthStartKey, monthEndKey]);

  const byDay = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; count: number }>();
    for (const row of query.data?.transactions ?? []) {
      const entry = map.get(row.date) ?? { income: 0, expense: 0, count: 0 };
      if (row.type === 'income') entry.income += row.amount;
      if (row.type === 'expense') entry.expense += Math.abs(row.amount);
      if (row.type === 'refund') entry.expense -= Math.abs(row.amount);
      entry.count += 1;
      map.set(row.date, entry);
    }
    return map;
  }, [query.data]);

  const scheduledByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of query.data?.schedule ?? []) {
      map.set(entry.date, (map.get(entry.date) ?? 0) + entry.amount);
    }
    return map;
  }, [query.data]);

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const entry of byDay.values()) {
      income += entry.income;
      expense += entry.expense;
    }
    return { income, expense };
  }, [byDay]);

  const selectedKey = toISODate(selected);
  const selectedTransactions = useMemo(
    () => (query.data?.transactions ?? []).filter((row) => row.date === selectedKey),
    [query.data, selectedKey],
  );
  const selectedScheduled = scheduledByDay.get(selectedKey) ?? 0;

  const markedDates = useMemo(
    () => ({ [selectedKey]: { selected: true } }),
    [selectedKey],
  );

  const dotsForDate = (key: string) => {
    const entry = byDay.get(key);
    const dots: { color: string; label: string }[] = [];
    if (entry && entry.income > 0) dots.push({ color: d.color.income, label: 'income' });
    if (entry && entry.expense > 0) dots.push({ color: d.color.expense, label: 'spending' });
    if ((scheduledByDay.get(key) ?? 0) !== 0) dots.push({ color: d.color.warning, label: 'scheduled' });
    return dots;
  };

  const agendaDays = useMemo(() => {
    const keys = new Set<string>([...byDay.keys(), ...scheduledByDay.keys()]);
    return Array.from(keys)
      .filter((key) => key >= monthStartKey && key <= monthEndKey)
      .sort((a, b) => a.localeCompare(b))
      .map((key) => ({
        key,
        date: fromISODate(key)!,
        entry: byDay.get(key),
        scheduled: scheduledByDay.get(key) ?? 0,
      }));
  }, [byDay, scheduledByDay, monthStartKey, monthEndKey]);

  // Seven 48 dp targets need 336 dp of usable width (§08); otherwise agenda.
  const contentWidth = Math.min(layout.width - layout.gutter * 2, layout.readingColumn ?? layout.maxContentWidth);
  const gridFits = contentWidth >= 7 * d.size.touchTarget;
  const pairFits = canUseMetricPair(layout, contentWidth, fontScaleFactor(fontScale));

  const chooseMonth = (nextMonth: Date) => {
    const normalized = startOfMonth(nextMonth);
    setMonth(normalized);
    const now = new Date();
    setSelected(isSameMonth(normalized, now) ? now : normalized);
  };

  const shiftMonth = (delta: number) => chooseMonth(addMonths(month, delta));

  const monthOptions = useMemo(() => {
    const base = startOfMonth(new Date());
    return Array.from({ length: 25 }, (_, index) => addMonths(base, index - 12));
  }, []);

  const today = new Date();
  const viewingCurrentMonth = isSameMonth(month, today);

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Calendar"
        subtitle="Income, spending and bills by day"
        hint={{ id: 'calendar', message: 'A day-by-day view of income, spending and bills. Swipe or step through months to plan around paydays and due dates.' }}
      />

      {query.error ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading && !query.data ? (
        <LoadingBlock label="Loading calendar…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {/* Period: month step controls + month picker */}
          <View style={{ gap: d.space.related }}>
            <Row justify="space-between" align="center">
              <IconButton icon="chevron-back" onPress={() => shiftMonth(-1)} accessibilityLabel="Previous month" />
              <Pressable
                onPress={() => setPickerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`Month: ${formatMonthYear(month)}. Open month picker`}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: d.space.tight,
                  minHeight: d.size.touchTarget,
                  paddingHorizontal: d.space.item,
                  borderRadius: d.shape.input,
                  backgroundColor: pressed ? d.color.pressed : 'transparent',
                })}>
                <AppText variant="section" style={{ color: d.color.ink }}>
                  {formatMonthYear(month)}
                </AppText>
                <Ionicons name="chevron-down" size={d.size.iconInline} color={d.color.mutedInk} />
              </Pressable>
              <IconButton icon="chevron-forward" onPress={() => shiftMonth(1)} accessibilityLabel="Next month" />
            </Row>
            {!viewingCurrentMonth ? (
              <Chip
                label="Back to today"
                icon="today-outline"
                onPress={() => {
                  setMonth(startOfMonth(today));
                  setSelected(today);
                }}
              />
            ) : null}
          </View>

          {/* Month metrics — related pair, stacked when either would be cramped */}
          <View style={{ flexDirection: pairFits ? 'row' : 'column', gap: d.space.item }}>
            <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Month income
              </AppText>
              <MoneyText amount={monthTotals.income} variant="metric" tone="positive" showSign={false} />
            </View>
            <View style={{ flex: pairFits ? 1 : undefined, gap: d.space.micro }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Month spending
              </AppText>
              <MoneyText amount={-monthTotals.expense} variant="metric" tone="negative" showSign={false} />
            </View>
          </View>

          {/* Plot: seven-column grid with dots, or the agenda fallback */}
          {gridFits ? (
            <Card padded={false} style={{ paddingVertical: d.space.related, gap: d.space.related }}>
              <AppCalendar
                initialDate={toISODate(monthStart)}
                markedDates={markedDates}
                hideArrows
                renderHeader={() => null}
                dayComponent={(props) => (
                  <LedgerDayCell {...props} dots={props.date?.dateString ? dotsForDate(props.date.dateString) : []} />
                )}
                renderArrow={(direction) => <CalendarArrow direction={direction === 'left' ? 'left' : 'right'} />}
                onDayPress={(day) => {
                  const parsed = fromISODate(day.dateString);
                  if (parsed) setSelected(parsed);
                }}
                onMonthChange={(day: DateData) => {
                  const parsed = fromISODate(day.dateString);
                  if (parsed) chooseMonth(startOfMonth(parsed));
                }}
              />
              <CalendarLegend />
            </Card>
          ) : (
            <View style={{ gap: d.space.related }}>
              <CalendarLegend />
              {agendaDays.length === 0 ? (
                <EmptyState
                  icon="calendar-outline"
                  title="Nothing this month"
                  message="No income, spending or scheduled bills are recorded in this month."
                  compact
                />
              ) : (
                <View>
                  {agendaDays.map((day, index) => {
                    const active = day.key === selectedKey;
                    const entry = day.entry;
                    return (
                      <React.Fragment key={day.key}>
                        {index > 0 ? <Divider /> : null}
                        <Pressable
                          onPress={() => setSelected(day.date)}
                          accessibilityRole="button"
                          accessibilityLabel={`${day.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${
                            entry && entry.count > 0 ? `, ${entry.count} transaction${entry.count === 1 ? '' : 's'}` : ''
                          }${day.scheduled !== 0 ? `, ${money.format(Math.abs(day.scheduled))} scheduled` : ''}`}
                          accessibilityState={{ selected: active }}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: d.space.item,
                            minHeight: d.size.ledgerRowTwoLine,
                            paddingVertical: d.space.item,
                            paddingHorizontal: d.space.related,
                            marginHorizontal: -d.space.related,
                            borderRadius: d.shape.input,
                            backgroundColor: active ? d.color.focal : pressed ? d.color.pressed : 'transparent',
                          })}>
                          <View style={{ width: 44, alignItems: 'center', gap: d.space.micro }}>
                            <AppText variant="section" style={{ color: active ? d.color.onFocal : d.color.ink }}>
                              {day.date.getDate()}
                            </AppText>
                            <AppText variant="caption" style={{ color: active ? d.color.onFocal : d.color.mutedInk }}>
                              {day.date.toLocaleDateString(undefined, { weekday: 'short' })}
                            </AppText>
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                            <AppText variant="row" style={{ color: active ? d.color.onFocal : d.color.ink }} numberOfLines={1}>
                              {day.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                            </AppText>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flexWrap: 'wrap' }}>
                              {entry && entry.income > 0 ? (
                                <MoneyText amount={entry.income} variant="meta" tone="positive" showSign={false} />
                              ) : null}
                              {entry && entry.expense > 0 ? (
                                <MoneyText amount={-entry.expense} variant="meta" tone="negative" showSign={false} />
                              ) : null}
                              {day.scheduled !== 0 ? (
                                <AppText variant="meta" style={{ color: active ? d.color.onFocal : d.color.warning }}>
                                  Scheduled {money.format(Math.abs(day.scheduled))}
                                </AppText>
                              ) : null}
                              {(!entry || entry.count === 0) && !day.scheduled ? (
                                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                                  No activity
                                </AppText>
                              ) : null}
                            </View>
                          </View>
                          <Ionicons
                            name="chevron-forward"
                            size={d.size.iconRow}
                            color={active ? d.color.onFocal : d.color.mutedInk}
                            accessible={false}
                          />
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Evidence: the selected day's ledger */}
          <View style={{ gap: d.space.tight }}>
            <SectionHeader
              title={selected.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
              actionLabel={selectedTransactions.length > 0 ? 'Open records' : undefined}
              onAction={
                selectedTransactions.length > 0
                  ? () => router.push({ pathname: '/(app)/transactions', params: { from: selectedKey, to: selectedKey } } as never)
                  : undefined
              }
            />
            {selectedTransactions.length === 0 ? (
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                No transactions recorded on this day.
                {selectedScheduled !== 0 ? ` ${money.format(Math.abs(selectedScheduled))} scheduled.` : ''}
              </AppText>
            ) : (
              <View>
                {selectedTransactions.map((row, index) => (
                  <React.Fragment key={row.id}>
                    {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                    <DayLedgerRow row={row} />
                  </React.Fragment>
                ))}
              </View>
            )}
            {selectedTransactions.length > 0 && selectedScheduled !== 0 ? (
              <AppText variant="meta" style={{ color: d.color.warning }}>
                Scheduled on this day: {money.format(Math.abs(selectedScheduled))}
              </AppText>
            ) : null}
            {selectedTransactions.length > 0 ? (
              <Button
                label="Open day in Records"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: '/(app)/transactions', params: { from: selectedKey, to: selectedKey } } as never)
                }
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        </View>
      )}

      <PickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Choose month"
        items={monthOptions.map((option) => ({
          id: monthKey(option),
          label: formatMonthYear(option),
          icon: (isSameMonth(option, month) ? 'radio-button-on-outline' : 'calendar-outline') as IconName,
        }))}
        selectedId={monthKey(month)}
        onSelect={(item) => {
          const parsed = monthOptions.find((option) => monthKey(option) === item.id);
          if (parsed) chooseMonth(parsed);
          setPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}

function CalendarLegend() {
  const theme = useTheme();
  const d = theme.design;
  const items = [
    { color: d.color.income, label: 'Income' },
    { color: d.color.expense, label: 'Spending' },
    { color: d.color.warning, label: 'Scheduled' },
  ];
  return (
    <Row gap="md" wrap style={{ paddingHorizontal: d.space.block }} justify="flex-start">
      {items.map((item) => (
        <View key={item.label} style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.color }} />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {item.label}
          </AppText>
        </View>
      ))}
    </Row>
  );
}

function DayLedgerRow({ row }: { row: TransactionListItem }) {
  const theme = useTheme();
  const d = theme.design;
  const title = row.merchant || row.description || row.categoryName || 'Transaction';
  const icon = (row.categoryIcon as IconName) ?? (row.isTransfer ? 'swap-horizontal-outline' : 'pricetag-outline');
  const color = row.isTransfer ? d.color.primary : (row.categoryColor ?? d.color.mutedInk);
  const subtitle = row.isTransfer
    ? `${row.accountName} → ${row.transferAccountName ?? '?'}`
    : `${row.categoryName ?? 'Uncategorised'} · ${row.accountName}`;

  return (
    <LedgerRow
      title={title}
      subtitle={subtitle}
      amountMinor={row.amount}
      amountTone={row.isTransfer ? 'neutral' : 'auto'}
      showSign
      icon={icon}
      iconColor={color}
      onPress={() => router.push(`/transaction/${row.id}` as never)}
      accessibilityLabel={`${title}, ${row.isTransfer ? 'transfer' : row.amount < 0 ? 'expense' : 'income'}, ${subtitle}`}
    />
  );
}
