import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText, MoneyText } from './ui/text';
import { Row } from './ui/layout';
import { Button } from './ui/controls';
import { AmountField, BottomSheet, PickerSheet } from './ui/sheets';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { listSelectableAccounts } from '@/services/accounts.service';
import { recordSettlement } from '@/services/shared.service';
import type { PersonBalance } from '@/utils/split';

/**
 * Records a settlement with one person (DESIGN.md §08). Direction is decided
 * by the balance — you cannot "pay" someone who owes you — and the amount is
 * capped at the outstanding net. The cash movement is written as a
 * `debt_payment`, so it is never income and never an expense.
 */
export function SettleSheet({
  visible,
  onClose,
  personId,
  personName,
  balance,
  groupId = null,
  onSettled,
}: {
  visible: boolean;
  onClose: () => void;
  personId: string | null;
  personName: string;
  balance: PersonBalance;
  groupId?: string | null;
  onSettled?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const accountsQuery = useQuery(() => listSelectableAccounts(), []);
  const defaultAccountId = useSettingsStore((state) => state.finance.defaultAccountId);
  const [amount, setAmount] = useState(() => Math.max(0, Math.abs(balance.net)));
  /** undefined = not chosen yet (falls back to the default), null = track without an account. */
  const [accountChoice, setAccountChoice] = useState<string | null | undefined>(undefined);
  const [pickingAccount, setPickingAccount] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const direction = balance.net >= 0 ? ('received' as const) : ('paid' as const);
  const max = Math.abs(balance.net);
  const remaining = Math.max(0, max - amount);
  const accountId = accountChoice === undefined ? (defaultAccountId ?? accountsQuery.data?.[0]?.id ?? null) : accountChoice;

  const account = useMemo(
    () => accountsQuery.data?.find((entry) => entry.id === accountId) ?? null,
    [accountsQuery.data, accountId],
  );

  const save = async () => {
    if (!personId || working) return;
    setWorking(true);
    setError(null);
    try {
      await recordSettlement({
        // 'received' means they paid you; 'paid' means you paid them.
        fromPersonId: direction === 'received' ? personId : null,
        toPersonId: direction === 'received' ? null : personId,
        amount,
        accountId: accountId ?? null,
        groupId,
      });
      toast.success('Settlement recorded');
      onSettled?.();
      onClose();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Could not record the settlement';
      setError(message);
      toast.error(message, { title: 'Not recorded' });
    } finally {
      setWorking(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Settle up"
      footer={
        <Button
          label={working ? 'Recording…' : 'Record settlement'}
          fullWidth
          loading={working}
          disabled={!personId || amount <= 0 || amount > max}
          onPress={() => void save()}
        />
      }>
      <View style={{ gap: d.space.block, paddingBottom: d.space.related }}>
        <View
          style={{
            padding: d.space.block,
            borderRadius: d.shape.panel,
            backgroundColor: direction === 'received' ? d.color.incomeSoft : d.color.expenseSoft,
            gap: d.space.tight,
          }}>
          <AppText variant="action" style={{ color: direction === 'received' ? d.color.income : d.color.expense }}>
            {direction === 'received' ? `${personName} owes you` : `You owe ${personName}`}
          </AppText>
          <MoneyText
            amount={max}
            variant="metric"
            tone={direction === 'received' ? 'positive' : 'negative'}
            showSign={false}
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Settlements move cash and reduce the balance — they are never income or spending.
          </AppText>
        </View>

        <AmountField
          label="Amount"
          valueMinor={amount}
          onChangeMinor={(next) => {
            setAmount(next);
            setError(null);
          }}
          currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
        />

        <Row gap="sm" wrap>
          <Button label={`Full ${money.format(max)}`} size="sm" variant="secondary" onPress={() => setAmount(max)} />
          <Button label="Half" size="sm" variant="secondary" onPress={() => setAmount(Math.round(max / 2))} />
        </Row>

        <Pressable
          onPress={() => setPickingAccount(true)}
          accessibilityRole="button"
          accessibilityLabel={`Settlement account: ${account?.name ?? 'Track without an account'}`}
          style={{
            gap: d.space.tight,
          }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Account
          </AppText>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.space.item,
              minHeight: d.size.field,
              paddingHorizontal: d.size.fieldHorizontalInset,
              borderRadius: d.shape.input,
              borderWidth: 1,
              borderColor: d.color.outline,
              backgroundColor: d.color.mutedSurface,
            }}>
            <Ionicons name="wallet-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
            <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
              {account?.name ?? 'Track without an account'}
            </AppText>
            <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
          </View>
        </Pressable>

        {remaining > 0 ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {money.format(remaining)} will remain outstanding.
          </AppText>
        ) : (
          <AppText variant="meta" style={{ color: d.color.income }}>
            This settles the balance in full.
          </AppText>
        )}

        {error ? (
          <View
            accessibilityRole="alert"
            style={{
              gap: d.space.related,
              padding: d.space.item,
              borderRadius: d.shape.panel,
              backgroundColor: d.color.expenseSoft,
            }}>
            <AppText variant="meta" style={{ color: d.color.ink }}>
              {error} Your amount and account are still here.
            </AppText>
            <Button label="Try again" variant="secondary" onPress={() => void save()} />
          </View>
        ) : null}
      </View>

      <PickerSheet
        visible={pickingAccount}
        onClose={() => setPickingAccount(false)}
        title="Settlement account"
        items={[
          { id: '__none__', label: 'Track without an account', subtitle: 'No cash movement is recorded', icon: 'eye-off-outline' as const },
          ...(accountsQuery.data ?? []).map((entry) => ({
            id: entry.id,
            label: entry.name,
            subtitle: money.format(entry.currentBalance),
            icon: 'wallet-outline' as const,
            color: entry.color ?? undefined,
          })),
        ]}
        selectedId={accountId ?? '__none__'}
        onSelect={(item) => {
          setAccountChoice(item.id === '__none__' ? null : item.id);
          setPickingAccount(false);
        }}
      />
    </BottomSheet>
  );
}

export const settleStyles = StyleSheet.create({
  hidden: { display: 'none' },
});
