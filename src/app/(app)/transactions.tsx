import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Screen, IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton, SettingSwitch, SegmentedControl } from '@/components/ui/controls';
import { LedgerRow, StatusLabel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AppHeader, TopTabs } from '@/components/AppHeader';
import { BottomSheet, DatePickerSheet, PickerSheet } from '@/components/ui/sheets';
import { SwipeableRow } from '@/components/ui/SwipeableRow';
import { confirm } from '@/components/ui/confirm';
import { CompactPeriodSheet, PeriodPill } from '@/components/PeriodPicker';
import { useQuery, useDebouncedValue, useNow } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { useUiStore, toast } from '@/stores/ui.store';
import { listAccounts, ACCOUNT_TYPE_LABELS } from '@/services/accounts.service';
import { listCategories, buildCategoryTree } from '@/services/categories.service';
import { addTagToTransactions, listTags } from '@/services/tags.service';
import {
  bulkDeleteTransactions,
  bulkUpdateAccount,
  bulkUpdateCategory,
  countTransactions,
  deleteTransaction,
  getDailyTransactionTotals,
  listTransactions,
  markReviewed,
  summarizeTransactions,
  type TransactionFilters,
  type TransactionListItem,
} from '@/services/transactions.service';
import { fromISODate, getPeriodRange, toISODate, type PeriodPreset } from '@/utils/date';
import {
  bucketKeyForDate,
  groupRecords,
  RECORDS_GROUPING_LABELS,
  resolveRecordsGrouping,
  rowDateLabel,
  rowTimeLabel,
  type RecordsGrouping,
} from '@/utils/records';
import { BOTTOM_NAV_HEIGHT } from '@/utils/routes';

/**
 * Transactions — the statement view: period control with a running total, day
 * (or week/month) groups with statement rows, and the full search/filter/
 * bulk-edit toolkit behind the header.
 */

type TabKey = 'all' | 'expenses' | 'income' | 'transfers';

const PAGE_SIZE = 60;

/** Row badge copy for anything that wasn't typed by hand. */
const CAPTURE_SOURCE_LABELS: Record<string, string> = {
  csv: 'Imported',
  json: 'Imported',
  ofx: 'Imported',
  pdf: 'Imported',
  sms: 'From SMS',
  notification: 'From notification',
  widget: 'From widget',
  ai: 'From AI',
};

export default function TransactionsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const now = useNow();
  const params = useLocalSearchParams<{
    search?: string;
    categoryId?: string;
    categoryName?: string;
    merchantCanonical?: string;
    merchantName?: string;
    uncategorised?: string;
    from?: string;
    to?: string;
  }>();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const confirmDeletion = useSettingsStore((state) => state.transactions.confirmDeletion);
  const showIcons = useSettingsStore((state) => state.transactions.showIcons);
  const statementGroups = useSettingsStore((state) => state.transactions.groupByDate);
  const recordsPeriod = useSettingsStore((state) => state.transactions.recordsPeriod);
  const recordsGrouping = useSettingsStore((state) => state.transactions.recordsGrouping);
  const updateTransactions = useSettingsStore((state) => state.update);

  const selectionMode = useUiStore((state) => state.selectionMode);
  const selectedIds = useUiStore((state) => state.selectedIds);
  const toggleSelected = useUiStore((state) => state.toggleSelected);
  const setSelectionMode = useUiStore((state) => state.setSelectionMode);
  const clearSelection = useUiStore((state) => state.clearSelection);

  const [tab, setTab] = useState<TabKey>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 220);
  const [showFilters, setShowFilters] = useState(false);
  const [showPeriod, setShowPeriod] = useState(false);
  const [showViewOptions, setShowViewOptions] = useState(false);
  const [filters, setFilters] = useState<TransactionFilters>(() => ({
    categoryIds: params.categoryId ? [String(params.categoryId)] : undefined,
    merchantCanonical: params.merchantCanonical ? String(params.merchantCanonical) : undefined,
    uncategorisedOnly: params.uncategorised === '1' ? true : undefined,
    from: params.from ? String(params.from) : undefined,
    to: params.to ? String(params.to) : undefined,
  }));
  const [page, setPage] = useState(1);
  const [searchOpen, setSearchOpen] = useState(params.search === '1');

  // Android back exits search before popping the route (§06 back layering).
  useEffect(() => {
    if (!searchOpen || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSearchOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [searchOpen]);

  // Drill-downs from Insights/category/merchant detail arrive as route params.
  // Apply them once per distinct route scope, so clearing the filter afterwards
  // is not undone by a re-render.
  const appliedScope = useRef('');
  useFocusEffect(
    useCallback(() => {
      if (!params.categoryId && !params.merchantCanonical && params.uncategorised !== '1' && !params.from && !params.to) return;
      const key = `${params.categoryId ?? ''}|${params.merchantCanonical ?? ''}|${params.uncategorised ?? ''}|${params.from ?? ''}|${params.to ?? ''}`;
      if (appliedScope.current === key) return;
      appliedScope.current = key;
      setFilters((current) => ({
        ...current,
        categoryIds: params.categoryId ? [String(params.categoryId)] : current.categoryIds,
        merchantCanonical: params.merchantCanonical ? String(params.merchantCanonical) : current.merchantCanonical,
        uncategorisedOnly: params.uncategorised === '1' ? true : current.uncategorisedOnly,
        from: params.from ? String(params.from) : current.from,
        to: params.to ? String(params.to) : current.to,
      }));
      setPage(1);
    }, [params.categoryId, params.merchantCanonical, params.uncategorised, params.from, params.to]),
  );

  const scopeLabel = filters.uncategorisedOnly
    ? 'Uncategorised'
    : filters.categoryIds?.length
      ? params.categoryName
        ? String(params.categoryName)
        : 'Category filter'
      : filters.merchantCanonical
        ? params.merchantName
          ? String(params.merchantName)
          : filters.merchantCanonical
        : null;

  const period = recordsPeriod;
  const range = useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay]);
  /** A from/to filter from the filter sheet wins over the period preset. */
  const customRange = Boolean(filters.from || filters.to);

  const tabFilters: TransactionFilters = useMemo(() => {
    switch (tab) {
      case 'expenses':
        return { types: ['expense', 'refund'], includeRefunds: true };
      case 'income':
        return { types: ['income'] };
      case 'transfers':
        return { types: ['transfer'] };
      default:
        return { includeTransfers: true, includeRefunds: true, includeAdjustments: true, includeDebtActivity: true };
    }
  }, [tab]);

  /** Everything except paging — the shape the Σ totals and group subtotals use. */
  const baseFilters: TransactionFilters = useMemo(
    () => ({
      ...tabFilters,
      ...filters,
      from: customRange ? filters.from : toISODate(range.start),
      to: customRange ? filters.to : toISODate(range.end),
      search: debouncedSearch || undefined,
    }),
    [tabFilters, filters, customRange, range.start, range.end, debouncedSearch],
  );

  const effectiveFilters: TransactionFilters = useMemo(
    () => ({ ...baseFilters, limit: PAGE_SIZE * page, offset: 0, sort: 'date_desc' }),
    [baseFilters, page],
  );

  const query = useQuery(() => listTransactions(effectiveFilters), [JSON.stringify(effectiveFilters)]);

  const transfersInTotal = tab === 'transfers';
  const summary = useQuery(
    () => summarizeTransactions(baseFilters, { transfersInTotal }),
    [JSON.stringify(baseFilters), transfersInTotal],
  );
  // Exact per-day totals, so group subtotals stay right even while the list is paged.
  const daily = useQuery(
    () => getDailyTransactionTotals(baseFilters, { transfersInTotal }),
    [JSON.stringify(baseFilters), transfersInTotal],
  );

  useFocusEffect(
    useCallback(() => {
      setPage(1);
      return () => undefined;
    }, []),
  );

  const rows = query.data ?? [];
  const resolvedGrouping = resolveRecordsGrouping(period, recordsGrouping);

  const bucketTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const row of daily.data ?? []) {
      const key = bucketKeyForDate(row.date, resolvedGrouping);
      const entry = map.get(key) ?? { total: 0, count: 0 };
      entry.total += row.total;
      entry.count += row.count;
      map.set(key, entry);
    }
    return map;
  }, [daily.data, resolvedGrouping]);

  const groups = useMemo(
    () =>
      statementGroups
        ? groupRecords(rows, resolvedGrouping, { now, transfersInTotal }).map((group) => {
            const exact = bucketTotals.get(group.key);
            return exact ? { ...group, total: exact.total, count: exact.count } : group;
          })
        : [{ key: 'all', grouping: resolvedGrouping, label: '', subtitle: '', rows, total: 0, count: rows.length }],
    [rows, statementGroups, resolvedGrouping, now, transfersInTotal, bucketTotals],
  );

  const activeFilterCount = countActiveFilters(filters);

  // Live match count for the filter sheet's Apply action (same scope as the list).
  const previewFilters = useCallback(
    (draft: TransactionFilters): TransactionFilters => ({
      ...tabFilters,
      ...draft,
      from: draft.from || toISODate(range.start),
      to: draft.to || toISODate(range.end),
      search: debouncedSearch || undefined,
    }),
    [tabFilters, range.start, range.end, debouncedSearch],
  );

  const handleDelete = async (item: TransactionListItem) => {
    if (confirmDeletion) {
      const ok = await confirm({
        title: 'Delete transaction?',
        message: `${item.merchant ?? item.description ?? 'This transaction'} · ${money.format(item.amount)}`,
        confirmLabel: 'Delete',
        tone: 'danger',
      });
      if (!ok) return;
    }
    await deleteTransaction(item.id);
    toast.show('Transaction deleted');
  };

  const handleBulkDelete = async () => {
    const ok = await confirm({
      title: `Delete ${selectedIds.length} transactions?`,
      message: 'This cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    await bulkDeleteTransactions(selectedIds);
    clearSelection();
    toast.show(`${selectedIds.length} transactions deleted`);
  };

  return (
    <Screen>
      {/* Header */}
      {selectionMode ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: d.space.item,
            paddingBottom: d.space.item,
          }}>
          <AppText variant="title">{selectedIds.length} selected</AppText>
          <IconButton icon="close" onPress={clearSelection} accessibilityLabel="Exit selection" />
        </View>
      ) : (
        <AppHeader
          title="Transactions"
          subtitle={summary.data ? `${summary.data.count} transaction${summary.data.count === 1 ? '' : 's'}` : undefined}
          onSearch={() => setSearchOpen((value) => !value)}
          onFilter={() => setShowFilters(true)}
        />
      )}

      {/* Period + grouped net result on one line when possible */}
      {!selectionMode ? (
        <View style={{ paddingBottom: d.space.item, gap: d.space.tight }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: d.space.related,
            }}>
            <PeriodPill
              value={customRange ? 'custom' : period}
              monthStartDay={monthStartDay}
              onRequestOpen={() => setShowPeriod(true)}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flexShrink: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.related, flexShrink: 1 }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {customRange ? 'Total in range' : 'Total'}
                </AppText>
                {summary.data ? (
                  <MoneyText
                    amount={summary.data.total}
                    variant="money"
                    tone={
                      transfersInTotal
                        ? 'neutral'
                        : summary.data.total < 0
                          ? 'negative'
                          : summary.data.total > 0
                            ? 'positive'
                            : 'neutral'
                    }
                    showSign={summary.data.total !== 0}
                  />
                ) : (
                  <AppText variant="money" style={{ color: d.color.mutedInk }}>
                    —
                  </AppText>
                )}
              </View>
              <Pressable
                onPress={() => setShowViewOptions(true)}
                accessibilityRole="button"
                accessibilityLabel="View options"
                style={({ pressed }) => ({
                  width: d.size.touchTarget,
                  height: d.size.touchTarget,
                  borderRadius: d.shape.input,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? d.color.pressed : 'transparent',
                })}>
                <Ionicons name="ellipsis-vertical" size={d.size.iconRow} color={d.color.mutedInk} />
              </Pressable>
            </View>
          </View>
          {customRange ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {filters.from ?? '…'} → {filters.to ?? '…'}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {/* Search */}
      {!selectionMode && (searchOpen || search.length > 0) ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.related,
            backgroundColor: d.color.mutedSurface,
            borderRadius: d.shape.input,
            borderWidth: 1,
            borderColor: d.color.outline,
            paddingLeft: d.size.fieldHorizontalInset,
            paddingRight: d.space.tight,
            minHeight: 52,
            marginBottom: d.space.item,
          }}>
          <Ionicons name="search-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
          <TextInput
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Search merchant, notes, category, tag…"
            placeholderTextColor={d.color.mutedInk}
            accessibilityLabel="Search transactions"
            autoFocus
            style={{
              flex: 1,
              paddingVertical: 0,
              color: d.color.ink,
              fontFamily: d.type.body.fontFamily,
              fontSize: d.type.body.fontSize,
              lineHeight: d.type.body.lineHeight,
            }}
          />
          {search ? (
            <Pressable
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* View tabs (underline) + active restriction chips with Clear all */}
      {!selectionMode ? (
        <View style={{ marginBottom: d.space.related, gap: d.space.related }}>
          <TopTabs
            tabs={[
              { value: 'all' as TabKey, label: 'All' },
              { value: 'expenses' as TabKey, label: 'Expenses' },
              { value: 'income' as TabKey, label: 'Income' },
              { value: 'transfers' as TabKey, label: 'Transfers' },
            ]}
            value={tab}
            onChange={(next) => {
              setTab(next);
              setPage(1);
            }}
          />
          {scopeLabel || activeFilterCount > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.size.chipGap }}>
              {scopeLabel ? (
                <Chip
                  label={scopeLabel}
                  icon="pricetag-outline"
                  selected
                  onPress={() => {
                    setFilters((current) => ({
                      ...current,
                      categoryIds: undefined,
                      merchantCanonical: undefined,
                      uncategorisedOnly: undefined,
                    }));
                    setPage(1);
                  }}
                />
              ) : null}
              {activeFilterCount > 0 ? (
                <Chip
                  label={`${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'}`}
                  icon="options-outline"
                  selected
                  onPress={() => setShowFilters(true)}
                />
              ) : null}
              <Pressable
                onPress={() => {
                  setSearch('');
                  setFilters({});
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear all filters"
                style={{ minHeight: d.size.touchTarget, justifyContent: 'center', paddingHorizontal: d.space.related }}>
                <AppText variant="action" tone="accent">
                  Clear all
                </AppText>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* List */}
      {query.loading && rows.length === 0 ? (
        <LoadingBlock label="Loading transactions…" />
      ) : query.error ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={search || activeFilterCount > 0 ? 'search-outline' : 'receipt-outline'}
          title={search || activeFilterCount > 0 ? 'No matching transactions' : 'No transactions yet'}
          message={
            search || activeFilterCount > 0
              ? 'Try a different search or clear the filters.'
              : 'Tap the + button to record your first transaction.'
          }
          actionLabel={search || activeFilterCount > 0 ? 'Clear filters' : 'Add transaction'}
          onAction={() => {
            if (search || activeFilterCount > 0) {
              setSearch('');
              setFilters({});
            } else {
              router.push('/transaction/new');
            }
          }}
        />
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.key}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: BOTTOM_NAV_HEIGHT + d.space.section + 24 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={9}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={<RefreshControl refreshing={false} onRefresh={query.refresh} tintColor={d.color.mutedInk} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore(summary.data?.count, rows.length) && !query.loading) setPage((value) => value + 1);
          }}
          renderItem={({ item: group }) => (
            <View style={{ marginBottom: d.space.section }}>
              {group.label ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: d.space.related,
                    minHeight: 40,
                    paddingBottom: d.space.tight,
                  }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="action" style={{ color: d.color.ink }} numberOfLines={1}>
                      {group.label}
                    </AppText>
                    {group.subtitle ? (
                      <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
                        {group.subtitle}
                      </AppText>
                    ) : null}
                  </View>
                  {resolvedGrouping !== 'day' ? (
                    <MoneyText
                      amount={group.total}
                      variant="money"
                      tone={group.total < 0 ? 'negative' : group.total > 0 ? 'positive' : 'neutral'}
                      showSign={group.total !== 0}
                    />
                  ) : null}
                </View>
              ) : null}
              {group.rows.map((row) => (
                <TransactionRow
                  key={row.id}
                  row={row}
                  now={now}
                  showIcon={showIcons}
                  showDate={resolvedGrouping !== 'day'}
                  selectionMode={selectionMode}
                  selected={selectedIds.includes(row.id)}
                  onPress={() => {
                    if (selectionMode) toggleSelected(row.id);
                    else router.push(`/transaction/${row.id}` as never);
                  }}
                  onLongPress={() => {
                    setSelectionMode(true);
                    toggleSelected(row.id);
                  }}
                  onDelete={() => handleDelete(row)}
                  onEdit={() => router.push(`/transaction/${row.id}?edit=1` as never)}
                  onReviewed={() => {
                    void markReviewed([row.id], !row.isReviewed);
                    toast.show(row.isReviewed ? 'Marked unreviewed' : 'Marked reviewed');
                  }}
                />
              ))}
            </View>
          )}
        />
      )}

      {/* Bulk action bar */}
      {selectionMode && selectedIds.length > 0 ? (
        <BulkActionBar
          ids={selectedIds}
          onDone={clearSelection}
          onDelete={handleBulkDelete}
        />
      ) : null}

      {showFilters ? (
        <FilterSheet
          visible
          onClose={() => setShowFilters(false)}
          filters={filters}
          previewFilters={previewFilters}
          onApply={(next) => {
            setFilters(next);
            setPage(1);
            setShowFilters(false);
          }}
          onClear={() => {
            setFilters({});
            setPage(1);
          }}
        />
      ) : null}

      <CompactPeriodSheet
        visible={showPeriod}
        onClose={() => setShowPeriod(false)}
        value={period}
        onChange={(next: PeriodPreset) => {
          updateTransactions('transactions', { recordsPeriod: next });
          setPage(1);
        }}
        monthStartDay={monthStartDay}
        grouping={recordsGrouping}
        onGroupingChange={(next: RecordsGrouping) => updateTransactions('transactions', { recordsGrouping: next })}
      />

      <ViewOptionsSheet
        visible={showViewOptions}
        onClose={() => setShowViewOptions(false)}
        grouping={recordsGrouping}
        onGroupingChange={(next: RecordsGrouping) => updateTransactions('transactions', { recordsGrouping: next })}
        resolved={resolvedGrouping}
        statementGroups={statementGroups}
        onStatementGroupsChange={(next: boolean) => updateTransactions('transactions', { groupByDate: next })}
        showIcons={showIcons}
        onShowIconsChange={(next: boolean) => updateTransactions('transactions', { showIcons: next })}
        filterCount={activeFilterCount}
        onOpenFilters={() => {
          setShowViewOptions(false);
          setShowFilters(true);
        }}
        onClearFilters={() => {
          setFilters({});
          setPage(1);
        }}
      />
    </Screen>
  );
}

function hasMore(total: number | undefined, loaded: number): boolean {
  return total !== undefined && loaded < total;
}

/* ------------------------------- Row -------------------------------------- */

function TransactionRow({
  row,
  now,
  showIcon,
  showDate,
  selectionMode,
  selected,
  onPress,
  onLongPress,
  onDelete,
  onEdit,
  onReviewed,
}: {
  row: TransactionListItem;
  now: Date;
  showIcon: boolean;
  showDate: boolean;
  selectionMode: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onReviewed: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const icon = (row.categoryIcon as IconName) ?? (row.isTransfer ? 'swap-horizontal-outline' : 'pricetag-outline');
  const color = row.isTransfer ? d.color.primary : (row.categoryColor ?? d.color.mutedInk);
  const title = row.merchant || row.description || row.categoryName || 'Transaction';
  const note = row.notes && row.notes !== title ? row.notes : null;
  const metaParts = row.isTransfer
    ? [`${row.accountName} → ${row.transferAccountName ?? '?'}`]
    : [row.categoryName && row.categoryName !== title ? row.categoryName : null, row.accountName];
  if (row.isRecurring) metaParts.push('Recurring');
  if (row.splitCount > 0) metaParts.push(`${row.splitCount} splits`);
  if (note) metaParts.push(`“${note}”`);
  const timeLabel = showDate ? rowDateLabel(row.date, now) : rowTimeLabel(row.date);
  const captureLabel = row.captureSource && row.captureSource !== 'manual' ? CAPTURE_SOURCE_LABELS[row.captureSource] ?? 'Imported' : null;
  const subtitle = [timeLabel, ...metaParts].filter(Boolean).join(' · ');

  const statusNode = !row.isReviewed ? (
    <Pressable
      onPress={onReviewed}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Mark reviewed">
      <StatusLabel label="Needs review" tone="warning" />
    </Pressable>
  ) : captureLabel ? (
    <StatusLabel label={captureLabel} tone="neutral" />
  ) : (
    <Pressable
      onPress={onReviewed}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Mark unreviewed">
      <Ionicons name="checkmark-circle" size={16} color={d.color.income} />
    </Pressable>
  );

  return (
    <SwipeableRow
      enabled={!selectionMode}
      leftAction={{
        icon: 'create-outline',
        label: 'Edit',
        color: d.color.primary,
        background: d.color.focal,
        onTrigger: onEdit,
      }}
      rightAction={{
        icon: 'trash-outline',
        label: 'Delete',
        color: d.color.expense,
        background: d.color.expenseSoft,
        onTrigger: onDelete,
      }}>
      <LedgerRow
        leading={
          selectionMode ? (
            <Ionicons
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={selected ? d.color.primary : d.color.mutedInk}
            />
          ) : undefined
        }
        title={title}
        subtitle={subtitle}
        amountMinor={row.amount}
        amountTone={row.isTransfer ? 'neutral' : 'auto'}
        showSign
        status={statusNode}
        icon={showIcon ? icon : undefined}
        iconColor={color}
        onPress={onPress}
        onLongPress={onLongPress}
        selected={selected}
        accessibilityLabel={`${title}, ${row.isTransfer ? 'transfer' : row.amount < 0 ? 'expense' : 'income'}, ${timeLabel}${row.isReviewed ? '' : ', needs review'}`}
      />
    </SwipeableRow>
  );
}

/* --------------------------- View options sheet ---------------------------- */

function ViewOptionsSheet({
  visible,
  onClose,
  grouping,
  onGroupingChange,
  resolved,
  statementGroups,
  onStatementGroupsChange,
  showIcons,
  onShowIconsChange,
  filterCount,
  onOpenFilters,
  onClearFilters,
}: {
  visible: boolean;
  onClose: () => void;
  grouping: RecordsGrouping;
  onGroupingChange: (grouping: RecordsGrouping) => void;
  resolved: 'day' | 'week' | 'month';
  statementGroups: boolean;
  onStatementGroupsChange: (value: boolean) => void;
  showIcons: boolean;
  onShowIconsChange: (value: boolean) => void;
  filterCount: number;
  onOpenFilters: () => void;
  onClearFilters: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <BottomSheet visible={visible} onClose={onClose} title="View options">
      <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Group by
          </AppText>
          <SegmentedControl
            options={(['auto', 'day', 'week', 'month'] as RecordsGrouping[]).map((option) => ({
              value: option,
              label: RECORDS_GROUPING_LABELS[option],
            }))}
            value={grouping}
            onChange={onGroupingChange}
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {grouping === 'auto'
              ? `Automatic — currently grouped by ${resolved}.`
              : `Showing ${resolved} groups.`}
          </AppText>
        </View>

        <View>
          <SettingSwitch
            title="Statement groups"
            subtitle="Subtotal headers for each day, week or month."
            value={statementGroups}
            onValueChange={onStatementGroupsChange}
          />
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
          <SettingSwitch
            title="Category icons"
            subtitle="Colour-coded icons with a review tick."
            value={showIcons}
            onValueChange={onShowIconsChange}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: d.space.related }}>
          <Button
            label={filterCount > 0 ? `Filters · ${filterCount}` : 'Filters'}
            variant="secondary"
            onPress={onOpenFilters}
            style={{ flex: 1 }}
          />
          {filterCount > 0 ? <Button label="Clear" variant="ghost" onPress={onClearFilters} /> : null}
        </View>
      </View>
    </BottomSheet>
  );
}

/* --------------------------- Bulk action bar ------------------------------ */

function BulkActionBar({ ids, onDone, onDelete }: { ids: string[]; onDone: () => void; onDelete: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const [sheet, setSheet] = useState<'none' | 'category' | 'account' | 'tag'>('none');
  const categories = useQuery(() => listCategories(), []);
  const accounts = useQuery(() => listAccounts(), []);
  const tags = useQuery(() => listTags(), []);

  const categoryItems = useMemo(() => {
    const tree = buildCategoryTree(categories.data ?? []);
    return tree.flatMap((parent) => [
      { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color, section: 'Categories' },
      ...parent.children.map((child) => ({
        id: child.id,
        label: child.name,
        icon: child.icon as IconName,
        color: child.color,
        section: parent.name,
      })),
    ]);
  }, [categories.data]);

  return (
    <View
      style={{
        position: 'absolute',
        left: d.space.block,
        right: d.space.block,
        bottom: BOTTOM_NAV_HEIGHT + d.space.block,
        backgroundColor: d.color.surface,
        borderRadius: d.shape.panel,
        padding: d.space.related,
        ...theme.shadow('lg'),
      }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: d.space.tight }}>
        <BulkButton icon="pricetag-outline" label="Category" onPress={() => setSheet('category')} />
        <BulkButton icon="wallet-outline" label="Account" onPress={() => setSheet('account')} />
        <BulkButton icon="pricetags-outline" label="Tag" onPress={() => setSheet('tag')} />
        <BulkButton
          icon="checkmark-done-outline"
          label="Reviewed"
          onPress={async () => {
            await markReviewed(ids, true);
            toast.show('Marked reviewed');
            onDone();
          }}
        />
        <BulkButton icon="trash-outline" label="Delete" tone="negative" onPress={onDelete} />
      </View>

      <PickerSheet
        visible={sheet === 'category'}
        onClose={() => setSheet('none')}
        title={`Categorise ${ids.length} transactions`}
        items={categoryItems}
        onSelect={async (item) => {
          await bulkUpdateCategory(ids, item.id);
          setSheet('none');
          toast.show(`Moved to ${item.label}`);
          onDone();
        }}
      />
      <PickerSheet
        visible={sheet === 'account'}
        onClose={() => setSheet('none')}
        title={`Move ${ids.length} transactions`}
        items={(accounts.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: ACCOUNT_TYPE_LABELS[account.type],
          icon: 'wallet-outline' as IconName,
          color: account.color ?? undefined,
        }))}
        onSelect={async (item) => {
          await bulkUpdateAccount(ids, item.id);
          setSheet('none');
          toast.show(`Moved to ${item.label}`);
          onDone();
        }}
      />
      <PickerSheet
        visible={sheet === 'tag'}
        onClose={() => setSheet('none')}
        title={`Tag ${ids.length} transactions`}
        items={(tags.data ?? []).map((tag) => ({ id: tag.id, label: tag.name, icon: 'pricetag-outline' as IconName, color: tag.color }))}
        emptyTitle="No tags yet"
        emptyMessage="Create a tag from More → Tags first."
        onSelect={async (item) => {
          await addTagToTransactions(ids, item.id);
          setSheet('none');
          toast.show(`Tagged ${item.label}`);
          onDone();
        }}
      />
    </View>
  );
}

function BulkButton({
  icon,
  label,
  onPress,
  tone,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'negative';
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: d.size.touchTarget,
        alignItems: 'center',
        justifyContent: 'center',
        gap: d.space.tight,
        paddingVertical: d.space.related,
        borderRadius: d.shape.input,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name={icon} size={d.size.iconRow} color={tone === 'negative' ? d.color.expense : d.color.mutedInk} />
      <AppText variant="caption" style={{ color: tone === 'negative' ? d.color.expense : d.color.mutedInk }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/* ------------------------------ Filter sheet ------------------------------ */

function countActiveFilters(filters: TransactionFilters): number {
  let count = 0;
  if (filters.from || filters.to) count++;
  if (filters.accountIds?.length) count++;
  if (filters.categoryIds?.length) count++;
  if (filters.tagIds?.length) count++;
  if (filters.minAmount !== undefined || filters.maxAmount !== undefined) count++;
  if (filters.merchant) count++;
  if (filters.merchantCanonical) count++;
  if (filters.uncategorisedOnly) count++;
  if (filters.onlyRecurring) count++;
  if (filters.includeTransfers === false) count++;
  if (filters.includeRefunds === false) count++;
  if (filters.includeAdjustments === false) count++;
  return count;
}

function FilterSheet({
  visible,
  onClose,
  filters,
  previewFilters,
  onApply,
  onClear,
}: {
  visible: boolean;
  onClose: () => void;
  filters: TransactionFilters;
  /** Builds the transaction query for a draft so Apply can preview matches (§08). */
  previewFilters: (draft: TransactionFilters) => TransactionFilters;
  onApply: (filters: TransactionFilters) => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [draft, setDraft] = useState<TransactionFilters>(filters);
  const [sheet, setSheet] = useState<'none' | 'accounts' | 'categories' | 'tags' | 'from' | 'to'>('none');
  const [match, setMatch] = useState<{ key: string; count: number | null }>({ key: '', count: null });

  const accounts = useQuery(() => listAccounts(), []);
  const categories = useQuery(() => listCategories(), []);
  const tags = useQuery(() => listTags(), []);

  useEffect(() => {
    if (visible) setDraft(filters);
  }, [visible, filters]);

  const previewKey = JSON.stringify(previewFilters(draft));
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const params = JSON.parse(previewKey) as TransactionFilters;
    const timer = setTimeout(() => {
      countTransactions(params)
        .then((count) => {
          if (!cancelled) setMatch({ key: previewKey, count });
        })
        .catch(() => {
          if (!cancelled) setMatch({ key: previewKey, count: null });
        });
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [visible, previewKey]);

  const previewReady = match.key === previewKey && match.count !== null;
  const applyLabel = previewReady
    ? `Show ${match.count} transaction${match.count === 1 ? '' : 's'}`
    : 'Show results';

  const accountName = (id: string) => accounts.data?.find((account) => account.id === id)?.name ?? id;
  const categoryName = (id: string) => categories.data?.find((category) => category.id === id)?.name ?? id;
  const tagName = (id: string) => tags.data?.find((tag) => tag.id === id)?.name ?? id;

  const amountPresets: [string, number | undefined, number | undefined][] = [
    ['Under ₹500', undefined, 50_000],
    ['₹500 – ₹2,000', 50_000, 200_000],
    ['₹2,000 – ₹10,000', 200_000, 1_000_000],
    ['Over ₹10,000', 1_000_000, undefined],
  ];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Filters"
      maxHeightRatio={0.9}
      footer={
        <View style={{ flexDirection: 'row', gap: d.space.related }}>
          <Button
            label="Clear all"
            variant="secondary"
            onPress={() => {
              setDraft({});
              onClear();
            }}
            style={{ flex: 1 }}
          />
          <Button label={applyLabel} onPress={() => onApply(draft)} style={{ flex: 2 }} />
        </View>
      }>
      <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
        {/* Date */}
        <FilterBlock label="Date">
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            <Chip label={draft.from ? `From ${draft.from}` : 'From'} selected={Boolean(draft.from)} onPress={() => setSheet('from')} />
            <Chip label={draft.to ? `To ${draft.to}` : 'To'} selected={Boolean(draft.to)} onPress={() => setSheet('to')} />
            <Chip
              label="This month"
              onPress={() => {
                const now = new Date();
                setDraft({ ...draft, from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toISODate(now) });
              }}
            />
            <Chip
              label="Last 30 days"
              onPress={() => {
                const now = new Date();
                setDraft({ ...draft, from: toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), to: toISODate(now) });
              }}
            />
          </View>
        </FilterBlock>

        {/* Accounts */}
        <FilterBlock
          label="Accounts"
          actionLabel={draft.accountIds?.length ? 'Clear' : undefined}
          onAction={() => setDraft({ ...draft, accountIds: undefined })}>
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            {(draft.accountIds ?? []).map((id) => (
              <Chip key={id} label={accountName(id)} selected onPress={() => setDraft({ ...draft, accountIds: draft.accountIds?.filter((x) => x !== id) })} />
            ))}
            <Chip label="Choose accounts" icon="add" onPress={() => setSheet('accounts')} />
          </View>
        </FilterBlock>

        {/* Categories */}
        <FilterBlock
          label="Categories"
          actionLabel={draft.categoryIds?.length ? 'Clear' : undefined}
          onAction={() => setDraft({ ...draft, categoryIds: undefined })}>
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            {(draft.categoryIds ?? []).map((id) => (
              <Chip key={id} label={categoryName(id)} selected onPress={() => setDraft({ ...draft, categoryIds: draft.categoryIds?.filter((x) => x !== id) })} />
            ))}
            <Chip
              label="Uncategorised"
              selected={draft.uncategorisedOnly === true}
              onPress={() => setDraft({ ...draft, uncategorisedOnly: draft.uncategorisedOnly ? undefined : true })}
            />
            <Chip label="Choose categories" icon="add" onPress={() => setSheet('categories')} />
          </View>
        </FilterBlock>

        {/* Amount */}
        <FilterBlock label="Amount">
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            {amountPresets.map(([label, min, max]) => (
              <Chip
                key={label}
                label={label}
                selected={draft.minAmount === min && draft.maxAmount === max}
                onPress={() => setDraft({ ...draft, minAmount: min, maxAmount: max })}
              />
            ))}
            {draft.minAmount !== undefined || draft.maxAmount !== undefined ? (
              <Chip label="Clear" onPress={() => setDraft({ ...draft, minAmount: undefined, maxAmount: undefined })} />
            ) : null}
          </View>
        </FilterBlock>

        {/* Tags */}
        <FilterBlock
          label="Tags"
          actionLabel={draft.tagIds?.length ? 'Clear' : undefined}
          onAction={() => setDraft({ ...draft, tagIds: undefined })}>
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            {(draft.tagIds ?? []).map((id) => (
              <Chip key={id} label={tagName(id)} selected onPress={() => setDraft({ ...draft, tagIds: draft.tagIds?.filter((x) => x !== id) })} />
            ))}
            <Chip label="Choose tags" icon="add" onPress={() => setSheet('tags')} />
          </View>
        </FilterBlock>

        {/* Toggles */}
        <FilterBlock label="Include">
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            <Chip label="Transfers" selected={draft.includeTransfers === true} onPress={() => setDraft({ ...draft, includeTransfers: draft.includeTransfers === true ? false : true })} />
            <Chip label="Refunds" selected={draft.includeRefunds === true} onPress={() => setDraft({ ...draft, includeRefunds: draft.includeRefunds === true ? false : true })} />
            <Chip label="Adjustments" selected={draft.includeAdjustments === true} onPress={() => setDraft({ ...draft, includeAdjustments: draft.includeAdjustments === true ? false : true })} />
            <Chip label="Recurring only" selected={draft.onlyRecurring === true} onPress={() => setDraft({ ...draft, onlyRecurring: draft.onlyRecurring === true ? undefined : true })} />
          </View>
        </FilterBlock>

        {/* Where the row came from */}
        <FilterBlock label="Source">
          <View style={{ flexDirection: 'row', gap: d.size.chipGap, flexWrap: 'wrap' }}>
            <Chip
              label="Imported"
              selected={draft.importedOnly === true}
              onPress={() => setDraft({ ...draft, importedOnly: draft.importedOnly === true ? undefined : true, manualOnly: undefined })}
            />
            <Chip
              label="Manual entry"
              selected={draft.manualOnly === true}
              onPress={() => setDraft({ ...draft, manualOnly: draft.manualOnly === true ? undefined : true, importedOnly: undefined })}
            />
            <Chip
              label="Needs review"
              selected={draft.includeUnreviewedOnly === true}
              onPress={() => setDraft({ ...draft, includeUnreviewedOnly: draft.includeUnreviewedOnly === true ? undefined : true })}
            />
          </View>
        </FilterBlock>

        <FilterBlock label="Merchant">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.space.related,
              backgroundColor: d.color.mutedSurface,
              borderRadius: d.shape.input,
              borderWidth: 1,
              borderColor: d.color.outline,
              paddingHorizontal: d.size.fieldHorizontalInset,
              minHeight: d.size.field,
            }}>
            <Ionicons name="storefront-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
            <TextInput
              value={draft.merchant ?? ''}
              onChangeText={(value) => setDraft({ ...draft, merchant: value || undefined })}
              placeholder="Merchant contains…"
              placeholderTextColor={d.color.mutedInk}
              accessibilityLabel="Merchant contains"
              style={{ flex: 1, color: d.color.ink, ...d.type.body, paddingVertical: 0 }}
            />
          </View>
        </FilterBlock>
      </View>

      <PickerSheet
        visible={sheet === 'accounts'}
        onClose={() => setSheet('none')}
        title="Filter by account"
        items={(accounts.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: ACCOUNT_TYPE_LABELS[account.type],
          icon: 'wallet-outline' as IconName,
        }))}
        selectedId={null}
        footer={<Button label="Done" fullWidth onPress={() => setSheet('none')} />}
        onSelect={(item) => {
          setDraft((current) => ({
            ...current,
            accountIds: Array.from(new Set([...(current.accountIds ?? []), item.id])),
          }));
        }}
      />
      <PickerSheet
        visible={sheet === 'categories'}
        onClose={() => setSheet('none')}
        title="Filter by category"
        items={buildCategoryTree(categories.data ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({
            id: child.id,
            label: child.name,
            icon: child.icon as IconName,
            color: child.color,
            section: parent.name,
          })),
        ])}
        footer={<Button label="Done" fullWidth onPress={() => setSheet('none')} />}
        onSelect={(item) => {
          setDraft((current) => ({
            ...current,
            categoryIds: Array.from(new Set([...(current.categoryIds ?? []), item.id])),
          }));
        }}
      />
      <PickerSheet
        visible={sheet === 'tags'}
        onClose={() => setSheet('none')}
        title="Filter by tag"
        items={(tags.data ?? []).map((tag) => ({ id: tag.id, label: tag.name, icon: 'pricetag-outline' as IconName, color: tag.color }))}
        emptyTitle="No tags yet"
        footer={<Button label="Done" fullWidth onPress={() => setSheet('none')} />}
        onSelect={(item) => {
          setDraft((current) => ({ ...current, tagIds: Array.from(new Set([...(current.tagIds ?? []), item.id])) }));
        }}
      />
      <DatePickerSheet
        visible={sheet === 'from'}
        onClose={() => setSheet('none')}
        value={draft.from ? fromISODate(draft.from) ?? new Date() : new Date()}
        onSelect={(date) => setDraft((current) => ({ ...current, from: toISODate(date) }))}
        title="From date"
      />
      <DatePickerSheet
        visible={sheet === 'to'}
        onClose={() => setSheet('none')}
        value={draft.to ? fromISODate(draft.to) ?? new Date() : new Date()}
        onSelect={(date) => setDraft((current) => ({ ...current, to: toISODate(date) }))}
        title="To date"
      />
    </BottomSheet>
  );
}

function FilterBlock({
  label,
  children,
  actionLabel,
  onAction,
}: {
  label: string;
  children: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.related }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: d.space.related, minHeight: actionLabel && onAction ? d.size.touchTarget : undefined }}>
        <AppText variant="action" style={{ color: d.color.ink, flex: 1 }}>
          {label}
        </AppText>
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            accessibilityLabel={`${actionLabel} ${label}`}
            style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
            <AppText variant="action" style={{ color: d.color.primary }}>
              {actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}
