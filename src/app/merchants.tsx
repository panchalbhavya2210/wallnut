import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, Divider, ScrollScreen, ScreenHeader, SectionHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Chip, IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { deleteMerchantAlias, listMerchantAliases, upsertMerchantAlias } from '@/services/merchant.service';
import { getMerchantOverview, type MerchantRow } from '@/services/analytics.service';
import { getPeriodRange, type PeriodPreset } from '@/utils/date';
import type { MerchantAlias } from '@/db/schema';

const PERIOD_OPTIONS: { value: PeriodPreset; label: string }[] = [
  { value: '30d', label: '30 days' },
  { value: '3m', label: '3 months' },
  { value: '6m', label: '6 months' },
  { value: '1y', label: '1 year' },
  { value: 'all', label: 'All time' },
];

/**
 * Merchant normalisation. Raw strings like "AMZN Mktp IN" and "Amazon Pay
 * India" collapse into one canonical merchant, which cleans up reports, rules,
 * search and subscription detection.
 *
 * Ledger template (§06): period → search → ranked merchant rows → alias
 * cleanup panel.
 */
export default function MerchantsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const [period, setPeriod] = useState<PeriodPreset>('6m');
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<MerchantAlias | null>(null);
  const [pattern, setPattern] = useState('');
  const [displayName, setDisplayName] = useState('');

  const range = useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay]);

  const query = useQuery(async () => {
    const [aliases, merchants] = await Promise.all([
      listMerchantAliases(),
      getMerchantOverview({ range }, 100),
    ]);
    return { aliases, merchants };
  }, [range.start.getTime(), range.end.getTime()]);

  const visibleMerchants = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const rows = query.data?.merchants.rows ?? [];
    return needle ? rows.filter((row) => row.name.toLowerCase().includes(needle)) : rows;
  }, [query.data?.merchants.rows, search]);

  const openEditor = (alias: MerchantAlias | null) => {
    setEditing(alias);
    setPattern(alias?.pattern ?? '');
    setDisplayName(alias?.displayName ?? '');
    setEditorOpen(true);
  };

  const save = async () => {
    try {
      await upsertMerchantAlias(pattern, displayName);
      setEditorOpen(false);
      toast.success('Merchant alias saved');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save');
    }
  };

  const remove = async (alias: MerchantAlias) => {
    const ok = await confirm({ title: `Remove "${alias.pattern}"?`, message: 'Raw merchant names will show again in reports.', tone: 'danger', confirmLabel: 'Remove' });
    if (!ok) return;
    try {
      await deleteMerchantAlias(alias.id);
      toast.show('Alias removed');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove alias');
    }
  };

  const aliases = query.data?.aliases ?? [];
  const attributedPercent =
    ((query.data?.merchants.attributedSpending ?? 0) / Math.max(1, query.data?.merchants.totalSpending ?? 1)) * 100;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Merchants"
        subtitle="Where your money goes — and how bank names are cleaned up"
        hint={{ id: 'merchants', message: 'A merchant is the shop or recipient (Amazon, Swiggy). A category is what the money was for (groceries, dining). Merchant aliases merge messy bank descriptions into one name.' }}
      />

      <View style={{ gap: layout.sectionGap }}>
        {/* Period + search */}
        <View style={{ gap: d.space.item }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {PERIOD_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={period === option.value}
                onPress={() => setPeriod(option.value)}
              />
            ))}
          </View>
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
              paddingRight: search ? d.space.tight : d.size.fieldHorizontalInset,
              minHeight: d.size.field,
            }}>
            <Ionicons name="search-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search merchants…"
              placeholderTextColor={d.color.mutedInk}
              accessibilityLabel="Search merchants"
              autoCorrect={false}
              style={{ flex: 1, minWidth: 0, paddingVertical: 0, margin: 0, color: d.color.ink, ...d.type.body }}
            />
            {search ? (
              <Pressable
                onPress={() => setSearch('')}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                style={{ width: d.size.touchTarget, height: d.size.touchTarget, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close-circle" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {query.loading && !query.data ? (
          <LoadingBlock label="Loading merchants…" />
        ) : query.error && !query.data ? (
          <ErrorBlock message={query.error.message} onRetry={query.refresh} />
        ) : (
          <>
            {/* Ranked merchants */}
            <View style={{ gap: d.space.related }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: d.space.related }}>
                <AppText variant="section" style={{ color: d.color.ink }}>
                  Spending by merchant
                </AppText>
                {query.data ? (
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {money.percent(attributedPercent, 0)} attributed
                  </AppText>
                ) : null}
              </View>

              {visibleMerchants.length === 0 ? (
                <EmptyState
                  title={search ? 'No matching merchants' : 'No merchant data yet'}
                  message={
                    search
                      ? 'Try a different name or clear the search.'
                      : 'Add a merchant name when you record a transaction, then it appears here with its spending history.'
                  }
                  actionLabel={search ? 'Clear search' : 'Add transaction'}
                  onAction={() => {
                    if (search) setSearch('');
                    else router.push('/transaction/new' as never);
                  }}
                />
              ) : (
                <View>
                  {visibleMerchants.map((merchant, index) => (
                    <React.Fragment key={merchant.name}>
                      {index > 0 ? <Divider inset={d.size.ledgerIcon + d.size.ledgerRowGap} /> : null}
                      <MerchantRankRow
                        rank={index + 1}
                        merchant={merchant}
                        onPress={() => router.push(`/merchant/${encodeURIComponent(merchant.name)}` as never)}
                      />
                    </React.Fragment>
                  ))}
                </View>
              )}

              {query.data && query.data.merchants.unattributedSpending > 0 ? (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {money.format(query.data.merchants.unattributedSpending)} of spending has no merchant name. Add a merchant when recording those transactions to include them here.
                </AppText>
              ) : null}
            </View>

            {/* Alias cleanup */}
            <Card>
              <View style={{ gap: d.space.related }}>
                <SectionHeader
                  title="Merchant name cleanup"
                  actionLabel="Add alias"
                  onAction={() => openEditor(null)}
                  style={{ marginBottom: 0 }}
                />
                <AppText variant="body" style={{ color: d.color.mutedInk }}>
                  Banks write the same shop many ways. An alias maps a raw pattern to one display name everywhere, including history.
                </AppText>
                {aliases.length === 0 ? (
                  <AppText variant="body" style={{ color: d.color.mutedInk }}>
                    No aliases yet — add one to group messy merchant strings.
                  </AppText>
                ) : (
                  <View>
                    {aliases.map((alias, index) => (
                      <React.Fragment key={alias.id}>
                        {index > 0 ? <Divider /> : null}
                        <AliasRow
                          alias={alias}
                          onEdit={() => openEditor(alias)}
                          onDelete={() => void remove(alias)}
                        />
                      </React.Fragment>
                    ))}
                  </View>
                )}
              </View>
            </Card>

            <InfoBanner message="Patterns match anywhere in the raw merchant string (case-insensitive). The longest matching pattern wins, so add specific patterns for tricky names." />
          </>
        )}
      </View>

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit alias' : 'New merchant alias'}
        submitLabel="Save alias"
        onSubmit={save}
        destructive={Boolean(editing)}
        onDelete={editing ? () => { setEditorOpen(false); void remove(editing); } : undefined}>
        <Field label="Pattern (lowercase text to match)" value={pattern} onChangeText={setPattern} placeholder="e.g. amzn" autoFocus />
        <Field label="Display name" value={displayName} onChangeText={setDisplayName} placeholder="e.g. Amazon" />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Example: patterns “amzn”, “amazon” and “amazon pay” can all display as “Amazon”.
        </AppText>
      </FormSheet>
    </ScrollScreen>
  );
}

/* ------------------------------ Merchant row ------------------------------- */

function MerchantRankRow({ rank, merchant, onPress }: { rank: number; merchant: MerchantRow; onPress: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const meta = `${merchant.count} transaction${merchant.count === 1 ? '' : 's'} · avg ${money.format(merchant.average)} · ${money.percent(merchant.share, 1)} of spending`;
  const spokenTotal = money.hidden ? 'Amount hidden' : money.format(merchant.total);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${merchant.name}, rank ${rank}, ${meta}, ${spokenTotal}`}
      accessibilityHint="Opens merchant details"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          backgroundColor: d.color.mutedSurface,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <AppText variant="action" style={{ color: d.color.ink }}>
          {rank}
        </AppText>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
          {merchant.name}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {meta}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.micro, flexShrink: 0 }}>
        <MoneyText amount={merchant.total} variant="money" tone="neutral" showSign={false} />
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </View>
    </Pressable>
  );
}

/* -------------------------------- Alias row -------------------------------- */

function AliasRow({ alias, onEdit, onDelete }: { alias: MerchantAlias; onEdit: () => void; onDelete: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
      <Pressable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={`Edit alias for ${alias.pattern}`}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.size.ledgerRowGap,
          minHeight: d.size.ledgerRowTwoLine,
          paddingVertical: d.space.item,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            backgroundColor: d.color.mutedSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Ionicons name="pricetag-outline" size={d.size.iconRow} color={d.color.primary} accessible={false} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
            {alias.displayName}
          </AppText>
          <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
            matches “{alias.pattern}”
          </AppText>
        </View>
      </Pressable>
      <IconButton
        icon="trash-outline"
        onPress={onDelete}
        color={d.color.expense}
        accessibilityLabel={`Delete alias ${alias.pattern}`}
      />
    </View>
  );
}
