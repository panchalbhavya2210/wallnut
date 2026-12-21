import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, KeyValueRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { LedgerRow } from '@/components/ui/primitives';
import { InfoBanner } from '@/components/ui/feedback';
import { Field, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { ACCOUNT_TYPE_LABELS, adjustBalance, getAccount, getReconcileInfo, listAccounts } from '@/services/accounts.service';
import { formatDayMonth, toISODate } from '@/utils/date';

/**
 * Reconcile / adjust balance — Editor template (DESIGN.md §06–§08):
 * account chooser → actual balance → plain difference panel with the signed
 * adjustment and its consequence → reason → possible causes → largest recent
 * items → InfoBanner → one primary commit action at the bottom. A failed save
 * keeps the draft and surfaces the error inline.
 */
export default function AdjustScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const params = useLocalSearchParams<{ accountId?: string }>();

  const [accountId, setAccountId] = useState<string | null>(params.accountId ?? null);
  const [actualText, setActualText] = useState('');
  const [reason, setReason] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const accounts = useQuery(() => listAccounts(), []);
  const selected = accounts.data?.find((entry) => entry.id === accountId) ?? null;

  const info = useQuery(async () => {
    if (!accountId) return null;
    const actual = actualText ? Math.round(Number(actualText.replace(/[^0-9.-]/g, '') || '0') * 100) : null;
    return getReconcileInfo(accountId, actual);
  }, [accountId, actualText]);

  const difference = info.data?.difference ?? null;
  const likelyCauses = useMemo(() => {
    if (difference === null || difference === 0) return [];
    const causes = ['Missing transaction', 'Incorrect transaction amount', 'Bank fee or charge', 'Pending transaction'];
    if (difference > 0) causes.unshift('Money in you have not recorded yet');
    else causes.unshift('Money out you have not recorded yet');
    return causes.slice(0, 4);
  }, [difference]);

  const formatDifference = (value: number) => {
    if (money.hidden) return money.format(0);
    return `${value < 0 ? '−' : ''}${money.format(Math.abs(value))}`;
  };

  const apply = async () => {
    setSaveError(null);
    if (!accountId) {
      setSaveError('Choose an account first.');
      return;
    }
    if (difference === null || difference === 0) {
      setSaveError('Enter the balance your bank shows.');
      return;
    }
    const ok = await confirm({
      title: 'Create adjustment?',
      message: `${formatDifference(difference)} will be recorded as a balance adjustment transaction.`,
      confirmLabel: 'Create adjustment',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const actual = Math.round(Number(actualText.replace(/[^0-9.-]/g, '') || '0') * 100);
      const result = await adjustBalance({
        accountId,
        actualBalance: actual,
        reason: reason.trim() || 'Reconciliation adjustment',
        date: toISODate(new Date()),
      });
      toast.success(`Adjusted by ${money.format(result.delta, { sign: 'always' })}`);
      router.back();
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Couldn't record the adjustment. Your entries are still here.",
      );
    } finally {
      setBusy(false);
    }
  };

  const differenceTone =
    difference === null || difference === 0 || money.hidden
      ? 'neutral'
      : difference > 0
        ? 'positive'
        : 'negative';
  const differenceBackground =
    money.hidden || difference === null || difference === 0
      ? d.color.surface
      : difference > 0
        ? d.color.incomeSoft
        : d.color.expenseSoft;
  const differenceMessage =
    difference === null
      ? 'Enter the balance your bank shows to compare it with Wallnut.'
      : difference === 0
        ? 'Your balances match. Nothing to adjust.'
        : 'This will be recorded as an adjustment — excluded from income and expense analytics.';

  return (
    <ScrollScreen>
      <ScreenHeader title="Reconcile account" subtitle="Compare Wallnut with your bank, then record the difference" />

      <View style={{ gap: layout.sectionGap }}>
        {/* Task inputs */}
        <View style={{ gap: d.space.block }}>
          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Account
            </AppText>
            <Pressable
              onPress={() => setPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Account, ${selected?.name ?? 'Choose an account'}. Change account`}
              style={({ pressed }) => ({
                minHeight: d.size.field,
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                paddingHorizontal: d.size.fieldHorizontalInset,
                paddingVertical: d.space.tight,
                borderRadius: d.shape.input,
                borderWidth: 1,
                borderColor: d.color.outline,
                backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
              })}>
              <Ionicons name="wallet-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText
                  variant="row"
                  numberOfLines={1}
                  style={{ color: selected ? d.color.ink : d.color.mutedInk }}>
                  {selected?.name ?? 'Choose an account'}
                </AppText>
                {selected ? (
                  <AppText variant="meta" tone="muted" numberOfLines={1}>
                    {ACCOUNT_TYPE_LABELS[selected.type]}
                  </AppText>
                ) : null}
              </View>
              <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
            </Pressable>
          </View>

          {selected ? (
            <View style={{ gap: d.space.block }}>
              <KeyValueRow
                label="Wallnut balance"
                value={<MoneyText amount={selected.currentBalance} variant="money" tone="neutral" />}
              />

              <Field
                label="Actual balance (as your bank shows)"
                value={actualText}
                onChangeText={(value) => {
                  setActualText(value);
                  setSaveError(null);
                }}
                keyboardType="decimal-pad"
                prefix={money.currency === 'INR' ? '₹' : money.currency}
                autoFocus
                money
              />

              <View
                style={{
                  gap: d.space.tight,
                  padding: d.space.block,
                  borderRadius: d.shape.panel,
                  backgroundColor: differenceBackground,
                }}>
                <AppText variant="action" style={{ color: d.color.mutedInk }}>
                  Difference
                </AppText>
                {difference === null ? (
                  <AppText variant="metric" style={{ color: d.color.mutedInk }}>
                    —
                  </AppText>
                ) : (
                  <MoneyText
                    amount={difference}
                    variant="metric"
                    tone={differenceTone}
                    showSign={difference !== 0}
                  />
                )}
                <AppText variant="body" style={{ color: d.color.ink }}>
                  {differenceMessage}
                </AppText>
              </View>

              <Field
                label="Reason (optional)"
                value={reason}
                onChangeText={(value) => {
                  setReason(value);
                  setSaveError(null);
                }}
                placeholder="e.g. Bank service charge, missed UPI"
              />
            </View>
          ) : null}
        </View>

        {/* Possible causes — plain list */}
        {likelyCauses.length > 0 ? (
          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Possible causes
            </AppText>
            <View style={{ gap: d.space.related }}>
              {likelyCauses.map((cause) => (
                <View
                  key={cause}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
                  <Ionicons name="ellipse" size={6} color={d.color.mutedInk} accessible={false} />
                  <AppText variant="body" style={{ color: d.color.mutedInk, flex: 1 }}>
                    {cause}
                  </AppText>
                </View>
              ))}
            </View>
            <Button
              label="Review recent transactions"
              variant="secondary"
              onPress={() => router.push('/transactions')}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        ) : null}

        {/* Largest recent items — plain ledger rows */}
        {info.data?.largeGaps?.length ? (
          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Largest recent items
            </AppText>
            <View>
              {info.data.largeGaps.map((row, index) => (
                <React.Fragment key={row.id}>
                  {index > 0 ? <Divider /> : null}
                  <LedgerRow
                    title={row.merchant ?? row.description ?? 'Transaction'}
                    subtitle={formatDayMonth(new Date(row.date))}
                    amountMinor={row.amount}
                    amountTone="auto"
                    showSign
                  />
                </React.Fragment>
              ))}
            </View>
          </View>
        ) : null}

        <InfoBanner message="Wallnut never edits balances directly. Every correction is a visible adjustment transaction you can find, edit or delete later." />

        {/* Commit */}
        <View style={{ gap: d.space.related }}>
          {saveError ? (
            <AppText
              variant="meta"
              style={{ color: d.color.expense }}
              accessibilityLiveRegion="polite">
              {saveError}
            </AppText>
          ) : null}
          <Button
            label={
              difference !== null && difference !== 0
                ? `Record adjustment of ${formatDifference(difference)}`
                : 'No difference to record'
            }
            fullWidth
            disabled={difference === null || difference === 0}
            loading={busy}
            onPress={apply}
          />
        </View>
      </View>

      <PickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Choose account"
        items={(accounts.data ?? []).map((account) => ({
          id: account.id,
          label: account.name,
          subtitle: `${ACCOUNT_TYPE_LABELS[account.type]} · ${money.format(account.currentBalance)}`,
          icon: 'wallet-outline' as const,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          setSaveError(null);
          setPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}
