import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { useMoney } from '@/hooks/useMoney';
import { AppText } from './ui/text';
import { Chip, IconButton } from './ui/controls';
import { commandAmountMinor } from '@/ai/commands/resolve';
import { commandSummary } from '@/ai/commands/schema';
import type { QuickEntryBatchItem } from '@/ai/commands';
import { formatDayLabel, fromISODate, toISODate } from '@/utils/date';
import type { IconName } from './ui/layout';

/**
 * One row of the bulk quick-entry verification screen (DESIGN.md §08 AI Quick
 * Entry: readable rows with amount, account and type; distinguish proposed,
 * saved and failed rows). Everything the user may need to fix before saving is
 * one tap away: the title renames, the amount is editable in place, and the
 * chips open the category, date and account sheets.
 */

export type BatchEditField = 'name' | 'amount' | 'category' | 'date' | 'account' | 'toAccount';

export function BatchRow({
  item,
  issue,
  disabled,
  onEdit,
  onDelete,
}: {
  item: QuickEntryBatchItem;
  /** Why this row cannot be saved yet (from `batchRowIssue`), or null. */
  issue: string | null;
  disabled?: boolean;
  onEdit: (itemId: string, field: BatchEditField) => void;
  onDelete: (itemId: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const { command, resolved } = item.analysis;
  const amountMinor = commandAmountMinor(command);
  const isTransfer = command.intent === 'CREATE_TRANSFER';
  const isIncome = command.intent === 'CREATE_INCOME' || command.transactionType === 'INCOME';

  const title = isTransfer
    ? `${resolved.account?.name ?? command.account ?? '?'} → ${resolved.toAccount?.name ?? command.toAccount ?? '?'}`
    : (command.merchant ?? commandSummary(command));

  const icon: IconName =
    (resolved.category?.icon as IconName | undefined) ??
    (isTransfer ? 'swap-horizontal-outline' : isIncome ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline');
  const iconColor =
    resolved.category?.color ?? (isTransfer ? d.color.primary : isIncome ? d.color.income : d.color.expense);
  const amountColor = isTransfer ? d.color.mutedInk : isIncome ? d.color.income : d.color.expense;

  const dateISO = command.date ?? toISODate(new Date());
  const parsedDate = fromISODate(dateISO);
  const dateLabel = parsedDate ? formatDayLabel(parsedDate) : dateISO;

  return (
    <View
      style={{
        backgroundColor: issue ? d.color.warningSoft : d.color.surface,
        borderRadius: d.shape.panel,
        padding: d.space.block,
        gap: d.space.related,
      }}>
      {/* Title + amount */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.size.ledgerRowGap }}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            backgroundColor: `${iconColor}1F`,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={iconColor} accessible={false} />
        </View>

        <Pressable
          disabled={disabled || isTransfer}
          onPress={() => onEdit(item.id, 'name')}
          accessibilityRole={isTransfer ? undefined : 'button'}
          accessibilityLabel={isTransfer ? undefined : `Rename ${title}`}
          style={{ flex: 1, minWidth: 0, minHeight: d.size.touchTarget, flexDirection: 'row', alignItems: 'center', gap: d.space.tight }}>
          <AppText variant="row" numberOfLines={1} style={{ flexShrink: 1, color: d.color.ink }}>
            {title}
          </AppText>
          {!isTransfer ? <Ionicons name="chevron-down" size={d.size.iconInline} color={d.color.mutedInk} accessible={false} /> : null}
        </Pressable>

        <Pressable
          disabled={disabled}
          onPress={() => onEdit(item.id, 'amount')}
          accessibilityRole="button"
          accessibilityLabel={amountMinor !== null ? `Amount ${money.format(amountMinor)}. Edit amount` : 'Set amount'}
          style={{ minHeight: d.size.touchTarget, flexDirection: 'row', alignItems: 'center', gap: d.space.tight }}>
          <AppText variant="money" style={{ color: amountMinor !== null ? amountColor : d.color.mutedInk }}>
            {amountMinor !== null ? money.format(amountMinor) : 'Set amount'}
          </AppText>
          <Ionicons name="pencil-outline" size={d.size.iconInline} color={d.color.mutedInk} accessible={false} />
        </Pressable>
      </View>

      {/* Editable chips */}
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: d.size.chipGap }}>
        {!isTransfer ? (
          <Chip
            size="sm"
            label={resolved.category?.name ?? 'Category'}
            icon={resolved.category ? undefined : 'add'}
            onPress={() => onEdit(item.id, 'category')}
            accessibilityLabel={resolved.category ? `Category: ${resolved.category.name}` : 'Choose a category'}
          />
        ) : null}
        <Chip
          size="sm"
          label={dateLabel}
          icon="calendar-outline"
          onPress={() => onEdit(item.id, 'date')}
          accessibilityLabel={`Date: ${dateLabel}`}
        />
        {isTransfer ? (
          <>
            <Chip
              size="sm"
              label={resolved.account?.name ?? 'From'}
              icon="arrow-up-outline"
              onPress={() => onEdit(item.id, 'account')}
              accessibilityLabel="Edit source account"
            />
            <Chip
              size="sm"
              label={resolved.toAccount?.name ?? 'To'}
              icon="arrow-down-outline"
              onPress={() => onEdit(item.id, 'toAccount')}
              accessibilityLabel="Edit destination account"
            />
          </>
        ) : (
          <Chip
            size="sm"
            label={resolved.account?.name ?? 'Account'}
            icon="wallet-outline"
            onPress={() => onEdit(item.id, 'account')}
            accessibilityLabel={resolved.account ? `Account: ${resolved.account.name}` : 'Choose an account'}
          />
        )}
        <View style={{ flex: 1 }} />
        <IconButton
          icon="trash-outline"
          color={d.color.mutedInk}
          onPress={() => onDelete(item.id)}
          accessibilityLabel="Remove this row"
          disabled={disabled}
        />
      </View>

      {issue ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={d.size.iconInline} color={d.color.warning} accessible={false} />
          <AppText variant="meta" style={{ color: d.color.warning, flex: 1 }}>
            {issue}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
