import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { AppText } from './ui/text';
import { BottomSheet } from './ui/sheets';
import { ListRow } from './ui/layout';
import { AccountEditor } from './AccountEditor';
import { useMoney } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { useUiStore } from '@/stores/ui.store';
import { listAccounts } from '@/services/accounts.service';
import type { Account } from '@/db/schema';

/**
 * Home account scope — one tinted pill per account (name + balance), an
 * "All accounts" pill showing the combined balance, and an "Add account" pill.
 *
 * Tap a pill to scope the whole dashboard to that account; long-press opens
 * quick actions (open / adjust / edit). The colour of each pill is the
 * account's own colour, so the scope picker doubles as a legend for the
 * per-account charts.
 */
export function AccountScopeRow() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const selectedId = useUiStore((state) => state.accountScopeId);
  const setScope = useUiStore((state) => state.setAccountScope);

  const accountsQuery = useQuery(() => listAccounts(), []);
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);

  const [actionAccount, setActionAccount] = useState<Account | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);

  // A deleted account must not stay selected.
  React.useEffect(() => {
    if (selectedId && accounts.length > 0 && !accounts.some((account) => account.id === selectedId)) {
      setScope(null);
    }
  }, [selectedId, accounts, setScope]);

  const combinedBalance = useMemo(
    () => accounts.reduce((sum, account) => sum + account.currentBalance, 0),
    [accounts],
  );

  const openEditor = (account: Account | null) => {
    setActionAccount(null);
    setEditing(account);
    setEditorOpen(true);
  };

  const longPress = (account: Account) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }
    setActionAccount(account);
  };

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ height: 48 }}
        contentContainerStyle={{ gap: theme.design.size.chipGap, paddingRight: theme.design.space.related, alignItems: 'center' }}>
        {accounts.length > 0 ? (
          <ScopePill
            label="All accounts"
            balance={money.format(combinedBalance, { decimals: 0 })}
            tone={theme.design.color.primary}
            icon="wallet-outline"
            selected={selectedId === null}
            onPress={() => setScope(null)}
            onLongPress={accounts.length > 1 ? () => router.push('/accounts' as never) : undefined}
          />
        ) : null}
        {accounts.map((account) => (
          <ScopePill
            key={account.id}
            label={account.name}
            balance={money.format(account.currentBalance, { decimals: 0 })}
            tone={account.color ?? theme.design.color.primary}
            liability={account.currentBalance < 0}
            selected={selectedId === account.id}
            onPress={() => setScope(account.id)}
            onLongPress={() => longPress(account)}
          />
        ))}
        <Pressable
          onPress={() => openEditor(null)}
          accessibilityRole="button"
          accessibilityLabel="Add account"
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.design.space.tight,
            height: 48,
            paddingHorizontal: theme.design.space.item,
            borderRadius: theme.design.shape.chip,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: theme.design.color.outline,
            backgroundColor: pressed ? theme.design.color.pressed : 'transparent',
          })}>
          <Ionicons name="add" size={theme.design.size.iconInline} color={theme.design.color.mutedInk} />
          <AppText variant="action" style={{ color: theme.design.color.mutedInk }}>
            Add account
          </AppText>
        </Pressable>
      </ScrollView>

      {/* Long-press quick actions */}
      <BottomSheet
        visible={Boolean(actionAccount)}
        onClose={() => setActionAccount(null)}
        title={actionAccount?.name ?? ''}>
        <View style={{ gap: d.space.micro, paddingBottom: d.space.related }}>
          <ListRow
            title="Open account"
            subtitle="History, statements and reconcile"
            icon="open-outline"
            onPress={() => {
              const account = actionAccount;
              setActionAccount(null);
              if (account) router.push(`/account/${account.id}` as never);
            }}
          />
          <ListRow
            title="Adjust balance"
            subtitle="Match the balance your bank shows"
            icon="options-outline"
            onPress={() => {
              const account = actionAccount;
              setActionAccount(null);
              if (account) router.push(`/adjust?accountId=${account.id}` as never);
            }}
          />
          <ListRow
            title="Edit account"
            subtitle="Name, colour, icon, type and flags"
            icon="create-outline"
            onPress={() => openEditor(actionAccount)}
          />
          {actionAccount && actionAccount.id !== selectedId ? (
            <ListRow
              title="Scope dashboard here"
              subtitle="Every balance and analytic follows this account"
              icon="funnel-outline"
              onPress={() => {
                const account = actionAccount;
                setActionAccount(null);
                if (account) setScope(account.id);
              }}
            />
          ) : null}
        </View>
      </BottomSheet>

      <AccountEditor visible={editorOpen} onClose={() => setEditorOpen(false)} account={editing} />
    </>
  );
}

function ScopePill({
  label,
  balance,
  tone,
  icon,
  liability,
  selected,
  onPress,
  onLongPress,
}: {
  label: string;
  balance: string;
  tone: string;
  icon?: keyof typeof Ionicons.glyphMap;
  liability?: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${balance}`}
      accessibilityHint={onLongPress ? 'Long-press for account actions' : undefined}
      accessibilityState={selected ? { selected: true } : {}}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.related,
        height: 48,
        paddingHorizontal: d.space.item,
        borderRadius: d.shape.chip,
        backgroundColor: selected ? d.color.focal : d.color.surface,
        borderWidth: 1,
        borderColor: selected ? d.color.primary : d.color.outline,
        opacity: pressed ? 0.78 : 1,
      })}>
      {icon ? (
        <Ionicons name={icon} size={d.size.iconInline} color={selected ? d.color.onFocal : tone} />
      ) : (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone }} />
      )}
      <AppText
        variant="action"
        numberOfLines={1}
        style={{ color: selected ? d.color.onFocal : d.color.ink, maxWidth: 120 }}>
        {label}
      </AppText>
      <AppText
        variant="money"
        numberOfLines={1}
        style={{ color: selected ? d.color.onFocal : liability ? d.color.expense : d.color.ink }}>
        {balance}
      </AppText>
    </Pressable>
  );
}
