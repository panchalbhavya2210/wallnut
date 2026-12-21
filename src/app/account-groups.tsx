import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, IconName, ListGroup, ListRow, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { IconButton, SettingSwitch } from '@/components/ui/controls';
import { Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import {
  ACCOUNT_TYPE_LABELS,
  createAccountGroup,
  deleteAccountGroup,
  getAccountGroupsSummary,
  moveAccountToGroup,
  updateAccountGroup,
} from '@/services/accounts.service';
import type { AccountGroup } from '@/db/schema';

/**
 * Account groups — Preferences-style plain grouped rows: create, rename,
 * reorder with 48 dp controls, hide/collapse and assign accounts.
 */
export default function AccountGroupsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AccountGroup | null>(null);
  const [name, setName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignAccountId, setAssignAccountId] = useState<string | null>(null);

  const query = useQuery(() => getAccountGroupsSummary(), []);
  const data = query.data;

  const groups = data?.groups.map((entry) => entry.group!).filter(Boolean) ?? [];
  const ungrouped = data?.ungrouped?.accounts ?? [];

  const openEditor = (group: AccountGroup | null) => {
    setEditing(group);
    setName(group?.name ?? '');
    setFormError(null);
    setEditorOpen(true);
  };

  const save = async () => {
    setFormError(null);
    try {
      if (!name.trim()) throw new Error('Give the group a name.');
      if (editing) {
        await updateAccountGroup(editing.id, { name: name.trim() });
        toast.success('Group renamed');
      } else {
        await createAccountGroup({ name: name.trim() });
        toast.success('Group created');
      }
      setEditorOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Couldn't save the group. Your changes are still here.");
    }
  };

  const remove = async (group: AccountGroup) => {
    const ok = await confirm({
      title: `Delete "${group.name}"?`,
      message: 'Accounts inside stay — they just become ungrouped.',
      confirmLabel: 'Delete group',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteAccountGroup(group.id);
    toast.show('Group deleted');
  };

  const move = async (groupId: string, direction: -1 | 1) => {
    const index = groups.findIndex((group) => group.id === groupId);
    const target = groups[index + direction];
    if (!target) return;
    const current = groups[index]!;
    await updateAccountGroup(current.id, { sortOrder: target.sortOrder });
    await updateAccountGroup(target.id, { sortOrder: current.sortOrder });
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Account groups"
        subtitle="Banking, cash, cards, investments, liabilities…"
        right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add group" />}
      />

      {query.loading && !data ? (
        <LoadingBlock label="Loading groups…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {groups.length === 0 ? (
            <EmptyState
              title="No groups yet"
              message="Groups keep your accounts tidy — for example Banking, Cards and Investments."
              actionLabel="Create a group"
              onAction={() => openEditor(null)}
            />
          ) : (
            <ListGroup title="Groups">
              {groups.map((group, index) => {
                const summary = data?.groups.find((entry) => entry.group?.id === group.id);
                const accountCount = summary?.accounts.length ?? 0;
                const tint = group.color ?? d.color.primary;
                const icon = (group.icon as IconName | null) ?? 'folder-outline';
                return (
                  <View key={group.id} style={{ paddingVertical: d.space.tight }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.tight }}>
                      <Pressable
                        onPress={() => openEditor(group)}
                        accessibilityRole="button"
                        accessibilityLabel={`${group.name}, ${accountCount} account${accountCount === 1 ? '' : 's'}${
                          group.isHidden ? ', hidden' : ''
                        }, total ${money.format(summary?.total ?? 0)}. Edit group`}
                        style={({ pressed }) => ({
                          flex: 1,
                          minHeight: d.size.ledgerRowTwoLine,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: d.size.ledgerRowGap,
                          paddingVertical: d.space.item,
                          paddingRight: d.space.tight,
                          borderRadius: d.shape.input,
                          backgroundColor: pressed ? d.color.pressed : 'transparent',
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
                            style={{ color: group.isHidden ? d.color.mutedInk : d.color.ink }}>
                            {group.name}
                          </AppText>
                          <AppText variant="meta" tone="muted" numberOfLines={1}>
                            {accountCount} account{accountCount === 1 ? '' : 's'}
                            {group.isHidden ? ' · hidden' : ''}
                          </AppText>
                          <MoneyText
                            amount={summary?.total ?? 0}
                            variant="money"
                            tone="neutral"
                            style={{ alignSelf: 'flex-start' }}
                          />
                        </View>
                      </Pressable>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <IconButton
                          icon="chevron-up"
                          disabled={index === 0}
                          onPress={() => move(group.id, -1)}
                          accessibilityLabel={`Move ${group.name} up`}
                        />
                        <IconButton
                          icon="chevron-down"
                          disabled={index === groups.length - 1}
                          onPress={() => move(group.id, 1)}
                          accessibilityLabel={`Move ${group.name} down`}
                        />
                      </View>
                    </View>

                    {summary && summary.accounts.length > 0 ? (
                      <View
                        style={{
                          paddingLeft: d.size.ledgerIcon + d.size.ledgerRowGap,
                          paddingBottom: d.space.related,
                          gap: d.space.tight,
                        }}>
                        {summary.accounts.map((account) => (
                          <View
                            key={account.id}
                            accessible
                            accessibilityLabel={`${account.name}, ${
                              money.hidden ? 'Amount hidden' : money.format(account.currentBalance)
                            }`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: d.space.related,
                              paddingVertical: d.space.micro,
                            }}>
                            <View
                              style={{
                                width: d.space.related,
                                height: d.space.related,
                                borderRadius: d.shape.chip,
                                backgroundColor: account.color ?? d.color.primary,
                              }}
                            />
                            <AppText variant="body" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
                              {account.name}
                            </AppText>
                            <MoneyText
                              amount={account.currentBalance}
                              variant="money"
                              tone="muted"
                              style={{ flexShrink: 0 }}
                            />
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ListGroup>
          )}

          {ungrouped.length > 0 ? (
            <ListGroup
              title="Ungrouped"
              footer={
                <AppText variant="meta" tone="muted" style={{ marginTop: d.space.related }}>
                  Tap an account to move it into a group.
                </AppText>
              }>
              {ungrouped.map((account) => (
                <ListRow
                  key={account.id}
                  title={account.name}
                  subtitle={ACCOUNT_TYPE_LABELS[account.type]}
                  icon="wallet-outline"
                  iconColor={account.color ?? undefined}
                  value={
                    <MoneyText amount={account.currentBalance} variant="money" tone="neutral" />
                  }
                  onPress={() => {
                    setAssignAccountId(account.id);
                    setAssignOpen(true);
                  }}
                />
              ))}
            </ListGroup>
          ) : null}

          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Visibility
            </AppText>
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              Hidden groups stay in your data but collapse out of the accounts screen. Per-account visibility
              (net worth, totals, cash flow) is configured inside each account’s editor.
            </AppText>
          </View>
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setFormError(null);
        }}
        title={editing ? 'Edit group' : 'New group'}
        submitLabel={editing ? 'Save' : 'Create'}
        onSubmit={save}
        destructive={Boolean(editing)}
        onDelete={
          editing
            ? () => {
                setEditorOpen(false);
                void remove(editing);
              }
            : undefined
        }>
        <Field
          label="Group name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFormError(null);
          }}
          placeholder="e.g. Banking"
          autoFocus
          error={formError}
        />
        {editing ? (
          <View>
            <Divider />
            <SettingSwitch
              title="Hidden"
              subtitle="Collapse this group out of the accounts screen"
              value={editing.isHidden}
              onValueChange={async (value) => {
                await updateAccountGroup(editing.id, { isHidden: value });
                setEditing({ ...editing, isHidden: value });
              }}
            />
          </View>
        ) : null}
      </FormSheet>

      <PickerSheet
        visible={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Move account into group"
        items={[
          { id: '__none__', label: 'No group', icon: 'remove-circle-outline' as const },
          ...groups.map((group) => ({
            id: group.id,
            label: group.name,
            icon: 'folder-outline' as const,
            color: group.color,
          })),
        ]}
        onSelect={async (item) => {
          if (!assignAccountId) return;
          await moveAccountToGroup(assignAccountId, item.id === '__none__' ? null : item.id);
          setAssignOpen(false);
          toast.success('Account moved');
        }}
      />
    </ScrollScreen>
  );
}

export const GroupStyles = StyleSheet.create({ hidden: { display: 'none' } });
