import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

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
import { usePerfRender } from '@/hooks/usePerf';
import { useMoney } from '@/hooks/useMoney';
import { useTimeCurrency } from '@/hooks/useTimeCurrency';
import { workTimeForAmount } from '@/utils/time-currency';
import { useDbStore, selectScopeVersion } from '@/stores/db.store';
import { useSettingsStore } from '@/stores/settings.store';
import { useUiStore, toast } from '@/stores/ui.store';
import { perf } from '@/utils/perf';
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
  listTransactionsPage,
  markReviewed,
  summarizeTransactions,
  type TransactionCursor,
  type TransactionFilters,
  type TransactionListItem,
} from '@/services/transactions.service';
import { fromISODate, getPeriodRange, toISODate, type PeriodPreset } from '@/utils/date';
import {
  bucketKeyForDate,
  flattenRecordGroups,
  groupRecords,
  RECORDS_GROUPING_LABELS,
  resolveRecordsGrouping,
  rowDateLabel,
  rowTimeLabel,
  type RecordsFlatItem,
  type RecordsGrouping,
} from '@/utils/records';
import { mergeUniquePage } from '@/utils/pagination';
import { BOTTOM_NAV_HEIGHT } from '@/utils/routes';

/**
 * Transactions — the statement view: period control with a running total, day
 * (or week/month) groups with statement rows, and the full search/filter/
 * bulk-edit toolkit behind the header.
 */

type TabKey = 'all' | 'expenses' | 'income' | 'transfers';

const PAGE_SIZE = 60;

type RecordsListItem = RecordsFlatItem<TransactionListItem>;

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
  usePerfRender('TransactionsScreen');
  const theme = useTheme();
  const d = theme.design;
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
  const timeCurrency = useTimeCurrency();
  const workRate = timeCurrency?.canCalculate ? timeCurrency.effectiveHourlyRate : null;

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
  const [searchOpen, setSearchOpen] = useState(params.search === '1');

  // Incremental cursor pagination state (Perf Overhaul Phase 2). Loaded rows
  // are kept in a flat array and appended page by page; filter changes reset
  // the cursor and generation so stale responses can never land.
  const [items, setItems] = useState<TransactionListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<TransactionCursor | null>(null);
  const [hasMorePages, setHasMorePages] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<Error | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const generationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const itemsRef = useRef<TransactionListItem[]>([]);
  const focusedRef = useRef(true);
  const dirtyRef = useRef(false);
  const lastFilterKeyRef = useRef<string | null>(null);
  const lastLoadedDayRef = useRef<string>('');
  const lastRefreshTokenRef = useRef(0);
  const lastDataVersionRef = useRef<number>(-1);
  const baseFiltersRef = useRef<TransactionFilters>({});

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

  const dataVersion = useDbStore((state) => selectScopeVersion(state, ['transactions', 'accounts', 'categories', 'tags']));
  const filterKey = JSON.stringify(baseFilters);

  useEffect(() => {
    baseFiltersRef.current = baseFilters;
  }, [baseFilters]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Focus tracking: refresh dirty screens when focused, never query while a
  // kept-alive (blurred) Records screen is hidden.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      setFocusTick((value) => value + 1);
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );

  const transfersInTotal = tab === 'transfers';
  const summary = useQuery(
    () => summarizeTransactions(baseFiltersRef.current, { transfersInTotal }),
    [filterKey, transfersInTotal],
    { scopes: ['transactions', 'accounts', 'categories', 'tags'], cacheKey: 'records.summary', name: 'records.summary' },
  );
  // Exact per-day totals, so group subtotals stay right even while the list is paged.
  const daily = useQuery(
    () => getDailyTransactionTotals(baseFiltersRef.current, { transfersInTotal }),
    [filterKey, transfersInTotal],
    { scopes: ['transactions', 'accounts', 'categories', 'tags'], cacheKey: 'records.daily', name: 'records.daily' },
  );

  // Cursor-paginated list loader. A single effect handles filter resets and
  // invalidation/focus/manual refreshes; every request captures a generation
  // number and stale responses are dropped.
  useEffect(() => {
    if (!focusedRef.current) {
      dirtyRef.current = true;
      return;
    }
    const currentDay = toISODate(new Date());
    const filterChanged = lastFilterKeyRef.current !== filterKey;
    const dayChanged = lastLoadedDayRef.current !== currentDay;
    const dataVersionChanged = lastDataVersionRef.current !== dataVersion;
    if (!filterChanged) {
      const forced = refreshToken !== 0 && refreshToken !== lastRefreshTokenRef.current;
      if (!forced && !dirtyRef.current && !dayChanged && !dataVersionChanged) return;
    }
    lastFilterKeyRef.current = filterKey;
    lastLoadedDayRef.current = currentDay;
    lastDataVersionRef.current = dataVersion;
    dirtyRef.current = false;
    lastRefreshTokenRef.current = refreshToken;
    const generation = ++generationRef.current;
    const filters = baseFiltersRef.current;
    const previousCount = filterChanged ? 0 : itemsRef.current.length;
    const targetCount = Math.max(PAGE_SIZE, previousCount);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    if (filterChanged || previousCount === 0) {
      setItems([]);
      itemsRef.current = [];
      setListLoading(true);
    }
    setListError(null);
    const stopQuery = perf.timer('records.loadPage', 'query');
    void (async () => {
      try {
        let collected: TransactionListItem[] = [];
        let cursor: TransactionCursor | null = null;
        let more = true;
        while (collected.length < targetCount && more) {
          const pageResult = await listTransactionsPage(
            { ...filters, sort: 'date_desc', cursor },
            { limit: PAGE_SIZE },
          );
          if (generationRef.current !== generation) return;
          collected = collected.concat(pageResult.rows);
          cursor = pageResult.nextCursor;
          more = pageResult.hasMore && cursor !== null;
          // Show the first page as soon as it arrives on a fresh/reset load.
          if (collected.length >= PAGE_SIZE && filterChanged) {
            // On fresh loads we still finish up to the initial PAGE_SIZE only.
            break;
          }
        }
        stopQuery();
        if (generationRef.current !== generation) return;
        // Deduplicate defensively by id (keyset paging should never overlap,
        // but an insert at the page boundary must not render twice).
        const seen = new Set<string>();
        const nextItems = collected.filter((row) => {
          if (seen.has(row.id)) return false;
          seen.add(row.id);
          return true;
        });
        itemsRef.current = nextItems;
        setItems(nextItems);
        setNextCursor(cursor);
        setHasMorePages(more);
        setListLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      } catch (error: unknown) {
        stopQuery();
        if (generationRef.current !== generation) return;
        const normalised = error instanceof Error ? error : new Error(String(error));
        console.warn('[records] failed:', normalised.message);
        setListError(normalised);
        setListLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    })();
  }, [filterKey, dataVersion, refreshToken, focusTick]);

  // Invalidation while blurred marks dirty; this effect captures scope bumps
  // that happen while backgrounded without issuing SQL.
  useEffect(() => {
    if (!focusedRef.current) dirtyRef.current = true;
  }, [dataVersion]);

  const refreshList = useCallback(() => setRefreshToken((value) => value + 1), []);

  const loadMore = useCallback(() => {
    if (loadingMoreRef.current || !hasMorePages || !nextCursor || !focusedRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const generation = generationRef.current;
    const cursor = nextCursor;
    const filters = baseFiltersRef.current;
    void listTransactionsPage({ ...filters, sort: 'date_desc', cursor }, { limit: PAGE_SIZE })
      .then((pageResult) => {
        if (generationRef.current !== generation) return;
        const existing = itemsRef.current;
        const merged = mergeUniquePage(existing, pageResult.rows);
        const nextItems = merged.rows;
        itemsRef.current = nextItems;
        setItems(nextItems);
        setNextCursor(pageResult.nextCursor);
        setHasMorePages(pageResult.hasMore && pageResult.nextCursor !== null);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      })
      .catch((error: unknown) => {
        if (generationRef.current !== generation) return;
        console.warn('[records] loadMore failed:', error instanceof Error ? error.message : String(error));
        setLoadingMore(false);
        loadingMoreRef.current = false;
      });
  }, [hasMorePages, nextCursor]);

  const rows = items;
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

  const listData = useMemo<RecordsListItem[]>(() => {
    const grouped = statementGroups
      ? groupRecords(rows, resolvedGrouping, { now, transfersInTotal }).map((group) => {
          const exact = bucketTotals.get(group.key);
          return exact ? { ...group, total: exact.total, count: exact.count } : group;
        })
      : [{ key: 'all', grouping: resolvedGrouping, label: '', subtitle: '', rows, total: 0, count: rows.length }];
    return flattenRecordGroups(grouped, { grouping: resolvedGrouping, includeHeaders: statementGroups });
  }, [rows, statementGroups, resolvedGrouping, now, transfersInTotal, bucketTotals]);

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

  const handleDelete = useCallback(
    async (item: TransactionListItem) => {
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
    },
    [confirmDeletion, money],
  );

  const handleRowPress = useCallback(
    (row: TransactionListItem) => {
      if (selectionMode) toggleSelected(row.id);
      else router.push(`/transaction/${row.id}` as never);
    },
    [selectionMode, toggleSelected],
  );
  const handleRowLongPress = useCallback(
    (row: TransactionListItem) => {
      setSelectionMode(true);
      toggleSelected(row.id);
    },
    [setSelectionMode, toggleSelected],
  );
  const handleRowEdit = useCallback((row: TransactionListItem) => {
    router.push(`/transaction/${row.id}?edit=1` as never);
  }, []);
  const handleRowDelete = useCallback(
    (row: TransactionListItem) => {
      void handleDelete(row);
    },
    [handleDelete],
  );
  const handleRowReviewed = useCallback((row: TransactionListItem) => {
    void markReviewed([row.id], !row.isReviewed);
    toast.show(row.isReviewed ? 'Marked unreviewed' : 'Marked reviewed');
  }, []);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const renderItem = useCallback(
    ({ item }: { item: RecordsListItem }) => {
      if (item.kind === 'header') {
        return <RecordsGroupHeader label={item.label} subtitle={item.subtitle} total={item.total} showTotal={item.showTotal} />;
      }
      return (
        <View style={item.groupEnd ? { marginBottom: d.space.section } : undefined}>
          <TransactionRow
            row={item.row}
            now={now}
            showIcon={showIcons}
            showDate={item.showDate}
            selectionMode={selectionMode}
            selected={selectedSet.has(item.row.id)}
            onPress={handleRowPress}
            onLongPress={handleRowLongPress}
            onDelete={handleRowDelete}
            onEdit={handleRowEdit}
            onReviewed={handleRowReviewed}
            workRate={workRate}
          />
        </View>
      );
    },
    [
      d.space.section,
      handleRowDelete,
      handleRowEdit,
      handleRowLongPress,
      handleRowPress,
      handleRowReviewed,
      now,
      selectedSet,
      selectionMode,
      showIcons,
      workRate,
    ],
  );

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
      {listError ? (
        <ErrorBlock message={listError.message} onRetry={refreshList} />
      ) : listLoading && rows.length === 0 ? (
        <LoadingBlock label="Loading transactions…" />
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
          data={listData}
          keyExtractor={(item) => item.key}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: BOTTOM_NAV_HEIGHT + d.space.section + 24 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          extraData={`${selectionMode}:${selectedIds.join(',')}:${workRate ?? ''}`}
          refreshControl={<RefreshControl refreshing={false} onRefresh={refreshList} tintColor={d.color.mutedInk} />}
          onEndReachedThreshold={0.4}
          onEndReached={loadMore}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: d.space.block, alignItems: 'center' }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Loading more transactions…
                </AppText>
              </View>
            ) : null
          }
          renderItem={renderItem}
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
            setShowFilters(false);
          }}
          onClear={() => {
            setFilters({});
          }}
        />
      ) : null}

      <CompactPeriodSheet
        visible={showPeriod}
        onClose={() => setShowPeriod(false)}
        value={period}
        onChange={(next: PeriodPreset) => {
          updateTransactions('transactions', { recordsPeriod: next });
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
        }}
      />
    </Screen>
  );
}

/* ------------------------------- Header ----------------------------------- */

const RecordsGroupHeader = React.memo(function RecordsGroupHeader({
  label,
  subtitle,
  total,
  showTotal,
}: {
  label: string;
  subtitle: string;
  total: number;
  showTotal: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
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
          {label}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {showTotal ? (
        <MoneyText
          amount={total}
          variant="money"
          tone={total < 0 ? 'negative' : total > 0 ? 'positive' : 'neutral'}
          showSign={total !== 0}
        />
      ) : null}
    </View>
  );
});

/* ------------------------------- Row -------------------------------------- */

const TransactionRow = React.memo(function TransactionRow({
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
  workRate,
}: {
  row: TransactionListItem;
  now: Date;
  showIcon: boolean;
  showDate: boolean;
  selectionMode: boolean;
  selected: boolean;
  onPress: (row: TransactionListItem) => void;
  onLongPress: (row: TransactionListItem) => void;
  onDelete: (row: TransactionListItem) => void;
  onEdit: (row: TransactionListItem) => void;
  onReviewed: (row: TransactionListItem) => void;
  workRate: number | null;
}) {
  const theme = useTheme();
  const d = theme.design;
  const hideAmounts = useSettingsStore((state) => state.security.hideAmounts);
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
  const workTime =
    workRate && !hideAmounts && row.type === 'expense' && row.amount < 0
      ? workTimeForAmount(row.amount, workRate)?.compact ?? null
      : null;

  const statusNode = !row.isReviewed ? (
    <Pressable
      onPress={() => onReviewed(row)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Mark reviewed">
      <StatusLabel label="Needs review" tone="warning" />
    </Pressable>
  ) : captureLabel ? (
    <StatusLabel label={captureLabel} tone="neutral" />
  ) : (
    <Pressable
      onPress={() => onReviewed(row)}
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
        onTrigger: () => onEdit(row),
      }}
      rightAction={{
        icon: 'trash-outline',
        label: 'Delete',
        color: d.color.expense,
        background: d.color.expenseSoft,
        onTrigger: () => onDelete(row),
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
        status={
          workTime ? (
            <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
              {statusNode}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                ≈ {workTime} work
              </AppText>
            </View>
          ) : (
            statusNode
          )
        }
        icon={showIcon ? icon : undefined}
        iconColor={color}
        onPress={() => onPress(row)}
        onLongPress={() => onLongPress(row)}
        selected={selected}
        accessibilityLabel={`${title}, ${row.isTransfer ? 'transfer' : row.amount < 0 ? 'expense' : 'income'}, ${timeLabel}${row.isReviewed ? '' : ', needs review'}${workTime ? `, about ${workTime} of work` : ''}`}
      />
    </SwipeableRow>
  );
});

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
