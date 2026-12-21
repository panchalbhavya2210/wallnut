import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton, ProgressBar } from '@/components/ui/controls';
import { MetricPanel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { AccountEditor } from '@/components/AccountEditor';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import {
  ACCOUNT_TYPE_LABELS,
  getAccountGroupsSummary,
  isInvestment,
  isLiability,
} from '@/services/accounts.service';
import type { Account, AccountGroup } from '@/db/schema';

/**
 * Accounts — Overview template (DESIGN.md §08):
 * canonical net worth focal panel with a plain breakdown → collapsible account
 * groups (48 dp headers with totals) → plain account rows with signed balance
 * and one thin utilisation track for cards → secondary Manage groups action.
 */
export default function AccountsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [editing, setEditing] = useState<Account | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const query = useQuery(() => getAccountGroupsSummary(), []);
  const data = query.data;

  const sections = useMemo(() => {
    if (!data) return [];
    const list: { key: string; group: AccountGroup | null; accounts: Account[]; total: number }[] = [];
    for (const summary of data.groups) {
      if (summary.accounts.length === 0) continue;
      list.push({ key: summary.group?.id ?? 'ungrouped', group: summary.group, accounts: summary.accounts, total: summary.total });
    }
    if (data.ungrouped) {
      list.push({ key: 'ungrouped', group: null, accounts: data.ungrouped.accounts, total: data.ungrouped.total });
    }
    return list;
  }, [data]);

  const openEditor = (account: Account | null) => {
    setEditing(account);
    setEditorOpen(true);
  };

  return (
    <>
      <ScrollScreen>
        <ScreenHeader
          title="Accounts"
          subtitle={
            data
              ? `${sections.reduce((sum, section) => sum + section.accounts.length, 0)} accounts · ${money.format(data.liquidTotal, { compact: true })} spendable`
              : 'Balances, groups and cards'
          }
          hint={{ id: 'accounts', message: 'Balances are derived from your transactions. Tap an account for history and reconcile; use visibility flags to keep cards or old accounts off the dashboard.' }}
          right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add account" />}
        />

        {query.loading && !data ? (
          <LoadingBlock label="Loading accounts…" />
        ) : query.error && !data ? (
          <ErrorBlock message={query.error.message} onRetry={query.refresh} />
        ) : sections.length === 0 ? (
          <EmptyState
            title="No accounts yet"
            message="Add your bank, cash, card or investment accounts. Balances are derived from your transactions."
            actionLabel="Add account"
            onAction={() => openEditor(null)}
          />
        ) : (
          <View style={{ gap: layout.sectionGap }}>
            <MetricPanel
              variant="focal"
              label="Net worth"
              value={
                <MoneyText
                  amount={data?.netWorth ?? 0}
                  variant="display"
                  tone="neutral"
                  style={{ color: d.color.onFocal }}
                />
              }
              qualifier="Assets · Liabilities · Spendable"
              supporting={
                <View style={{ gap: d.space.tight }}>
                  <FocalBreakdownRow label="Assets" amount={data?.assetsTotal ?? 0} />
                  <FocalBreakdownRow label="Liabilities" amount={data?.liabilitiesTotal ?? 0} />
                  <FocalBreakdownRow label="Spendable" amount={data?.liquidTotal ?? 0} />
                </View>
              }
            />

            <View>
              {sections.map((section, sectionIndex) => {
                const isCollapsed = section.group ? collapsed[section.group.id] : false;
                return (
                  <View key={section.key} style={{ marginTop: sectionIndex > 0 ? layout.sectionGap - d.space.related : 0 }}>
                    <GroupHeader
                      name={section.group?.name ?? 'Ungrouped'}
                      total={section.total}
                      hidden={Boolean(section.group?.isHidden)}
                      collapsible={Boolean(section.group)}
                      collapsed={isCollapsed}
                      onPress={() => {
                        if (!section.group) return;
                        const groupId = section.group.id;
                        setCollapsed((current) => ({ ...current, [groupId]: !current[groupId] }));
                      }}
                    />
                    {!isCollapsed ? (
                      <View>
                        {section.accounts.map((account, index) => (
                          <React.Fragment key={account.id}>
                            {index > 0 ? <Divider /> : null}
                            <AccountRow
                              account={account}
                              onPress={() => router.push(`/account/${account.id}` as never)}
                            />
                          </React.Fragment>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <Button
              label="Manage groups"
              variant="secondary"
              icon="folder-outline"
              fullWidth
              onPress={() => router.push('/account-groups')}
            />
          </View>
        )}
      </ScrollScreen>

      <AccountEditor visible={editorOpen} onClose={() => setEditorOpen(false)} account={editing} />
    </>
  );
}

/* --------------------------- Focal breakdown rows -------------------------- */

function FocalBreakdownRow({ label, amount }: { label: string; amount: number }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: d.space.related,
        paddingVertical: d.space.micro,
      }}>
      <AppText variant="body" style={{ color: d.color.onFocal }}>
        {label}
      </AppText>
      <MoneyText
        amount={amount}
        variant="money"
        tone="neutral"
        style={{ color: d.color.onFocal, flexShrink: 0 }}
      />
    </View>
  );
}

/* ------------------------------- Group header ------------------------------ */

function GroupHeader({
  name,
  total,
  hidden,
  collapsible,
  collapsed,
  onPress,
}: {
  name: string;
  total: number;
  hidden: boolean;
  collapsible: boolean;
  collapsed: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const rowStyle = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: d.space.related,
    minHeight: d.size.touchTarget,
    paddingVertical: d.space.tight,
    paddingHorizontal: d.space.related,
    marginHorizontal: -d.space.related,
    borderRadius: d.shape.input,
  };
  const content = (
    <>
      {collapsible ? (
        <Ionicons
          name={collapsed ? 'chevron-forward' : 'chevron-down'}
          size={d.size.iconRow}
          color={d.color.mutedInk}
          accessible={false}
        />
      ) : null}
      <AppText
        variant="section"
        numberOfLines={2}
        style={{ flex: 1, color: hidden ? d.color.mutedInk : d.color.ink }}>
        {name}
      </AppText>
      {hidden ? (
        <Ionicons name="eye-off-outline" size={d.size.iconInline} color={d.color.mutedInk} accessible={false} />
      ) : null}
      <MoneyText
        amount={total}
        variant="money"
        tone={total < 0 ? 'negative' : 'muted'}
        style={{ flexShrink: 0 }}
      />
    </>
  );

  if (!collapsible) {
    return <View style={{ ...rowStyle, paddingHorizontal: 0, marginHorizontal: 0 }}>{content}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}${hidden ? ', hidden' : ''}, total ${money.format(total)}`}
      accessibilityState={{ expanded: !collapsed }}
      style={({ pressed }) => ({ ...rowStyle, backgroundColor: pressed ? d.color.pressed : 'transparent' })}>
      {content}
    </Pressable>
  );
}

/* ------------------------------- Account row ------------------------------- */

function AccountRow({ account, onPress }: { account: Account; onPress: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const liability = isLiability(account.type);
  const investment = isInvestment(account.type);

  const icon: IconName =
    (account.icon as IconName | null) ??
    (account.type === 'credit_card'
      ? 'card-outline'
      : account.type === 'cash'
        ? 'cash-outline'
        : account.type === 'wallet'
          ? 'wallet-outline'
          : account.type === 'savings'
            ? 'lock-closed-outline'
            : investment
              ? 'trending-up-outline'
              : account.type === 'loan'
                ? 'document-outline'
                : account.type === 'mortgage'
                  ? 'home-outline'
                  : account.type === 'insurance'
                    ? 'shield-checkmark-outline'
                    : 'business-outline');

  const cardUtilisation =
    account.type === 'credit_card' && account.creditLimit
      ? Math.abs(Math.min(0, account.currentBalance)) / account.creditLimit
      : null;
  const utilisationPercent = cardUtilisation !== null ? cardUtilisation * 100 : null;

  const detail =
    investment && account.costBasis
      ? `${money.format(account.currentBalance - account.costBasis, { sign: 'always' })} gain`
      : cardUtilisation !== null
        ? `${money.format(Math.max(0, (account.creditLimit ?? 0) - Math.abs(Math.min(0, account.currentBalance))), { compact: true })} available`
        : null;

  const subtitle = [
    ACCOUNT_TYPE_LABELS[account.type],
    account.institution || null,
    detail,
    account.isArchived ? 'archived' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const tint = account.color ?? d.color.primary;
  const spokenBalance = money.hidden ? 'Amount hidden' : `balance ${money.format(account.currentBalance)}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${account.name}${account.isArchived ? ', archived' : ''}, ${subtitle}, ${spokenBalance}`}
      accessibilityHint="Opens account details"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.size.ledgerRowGap,
        paddingVertical: d.space.item,
        minHeight: d.size.ledgerRowTwoLine,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
        opacity: account.isArchived ? 0.62 : 1,
      })}>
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
        <AppText
          variant="row"
          numberOfLines={2}
          style={{ color: account.isArchived ? d.color.mutedInk : d.color.ink }}>
          {account.name}
        </AppText>
        <AppText variant="meta" tone="muted" numberOfLines={2}>
          {subtitle}
        </AppText>
        {utilisationPercent !== null ? (
          <View style={{ gap: d.space.tight, marginTop: d.space.tight }}>
            <AppText variant="meta" tone="muted">
              {money.percent(utilisationPercent, 0)} of limit used
            </AppText>
            <ProgressBar
              progress={money.hidden ? 0 : utilisationPercent}
              color={
                utilisationPercent >= 100
                  ? d.color.expense
                  : utilisationPercent > 70
                    ? d.color.warning
                    : d.color.primary
              }
            />
          </View>
        ) : null}
      </View>

      <MoneyText
        amount={account.currentBalance}
        variant="money"
        tone={liability && account.currentBalance < 0 ? 'negative' : 'neutral'}
        style={{ flexShrink: 0 }}
      />
    </Pressable>
  );
}
