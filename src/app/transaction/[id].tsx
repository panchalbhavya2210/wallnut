import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, KeyValueRow, ScrollScreen, ScreenHeader, SectionHeader, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { MetricPanel, StatusLabel } from '@/components/ui/primitives';
import { ErrorBlock, LoadingBlock } from '@/components/ui/feedback';
import { PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useTimeCurrency } from '@/hooks/useTimeCurrency';
import { workTimeForAmount } from '@/utils/time-currency';
import { toast } from '@/stores/ui.store';
import { addAttachment, deleteAttachment, listAttachments } from '@/services/attachments.service';
import { ACCOUNT_TYPE_LABELS, getAccount } from '@/services/accounts.service';
import { getCategory } from '@/services/categories.service';
import { listTags, setTransactionTags } from '@/services/tags.service';
import {
  deleteTransaction,
  getTransactionDetail,
  markReviewed,
} from '@/services/transactions.service';
import { formatDayLabel, fromISODate } from '@/utils/date';

/**
 * Transaction detail — DESIGN.md §08 Detail template.
 * Identity → exact figure and status → explanation → related records
 * (splits, tags, receipts) → secondary actions and a separated delete.
 */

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

const TYPE_LABELS: Record<string, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  refund: 'Refund',
  adjustment: 'Adjustment',
  lending: 'Lending',
  borrowing: 'Borrowing',
  debt_payment: 'Debt payment',
};

export default function TransactionDetailScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const timeCurrency = useTimeCurrency();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tagPickerOpen, setTagPickerOpen] = useState(false);

  const query = useQuery(async () => {
    if (!id) return null;
    const detail = await getTransactionDetail(id);
    if (!detail) return null;
    const [account, category, tags, attachments] = await Promise.all([
      getAccount(detail.accountId),
      detail.categoryId ? getCategory(detail.categoryId) : Promise.resolve(null),
      listTags(),
      listAttachments(id),
    ]);
    return { detail, account, category, tags, attachments };
  }, [id]);

  if (query.loading) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Transaction" />
        <LoadingBlock label="Loading transaction…" />
      </ScrollScreen>
    );
  }

  if (query.error || !query.data) {
    return (
      <ScrollScreen>
        <ScreenHeader title="Transaction" />
        <ErrorBlock message={query.error?.message ?? 'This transaction no longer exists.'} onRetry={query.refresh} />
        <Button
          label="Back"
          variant="secondary"
          onPress={() => router.back()}
          style={{ marginTop: d.space.block, alignSelf: 'flex-start' }}
        />
      </ScrollScreen>
    );
  }

  const { detail, account, category, tags, attachments } = query.data;
  const isTransfer = detail.isTransfer;
  const sign = detail.type === 'income' || detail.type === 'refund' ? 1 : -1;
  const signedAmount = sign * Math.abs(detail.amount);
  const typeLabel = TYPE_LABELS[detail.type] ?? 'Transaction';
  const title = detail.merchant || detail.description || category?.name || 'Transaction';
  const parsedDate = fromISODate(detail.date);
  const dateLabel = parsedDate ? formatDayLabel(parsedDate) : detail.date;
  const captureLabel =
    detail.captureSource && detail.captureSource !== 'manual'
      ? CAPTURE_SOURCE_LABELS[detail.captureSource] ?? 'Imported'
      : null;
  const workTime =
    detail.type === 'expense' && !isTransfer && timeCurrency?.canCalculate && !money.hidden
      ? workTimeForAmount(Math.abs(signedAmount), timeCurrency.effectiveHourlyRate)
      : null;
  const iconColor = isTransfer ? d.color.primary : (category?.color ?? d.color.primary);
  const iconName = ((isTransfer ? 'swap-horizontal-outline' : category?.icon) as IconName) ?? 'pricetag-outline';

  const accountLine = isTransfer
    ? `${account?.name ?? detail.accountName ?? 'From account'} → ${detail.transferAccountName ?? 'Destination account'}`
    : account
      ? `${account.name} · ${ACCOUNT_TYPE_LABELS[account.type]}`
      : detail.accountName;

  const detailRows: { key: string; label: string; value: string; stacked?: boolean }[] = [];
  if (isTransfer) {
    detailRows.push({
      key: 'transfer',
      label: 'Transfer',
      value: `${account?.name ?? detail.accountName ?? 'From account'} → ${detail.transferAccountName ?? 'Destination account'}`,
    });
  } else {
    detailRows.push({
      key: 'category',
      label: 'Category',
      value: category?.name ?? detail.categoryName ?? 'Uncategorised',
    });
    detailRows.push({
      key: 'account',
      label: 'Account',
      value: account ? `${account.name} · ${ACCOUNT_TYPE_LABELS[account.type]}` : detail.accountName,
    });
  }
  if (detail.merchant) detailRows.push({ key: 'merchant', label: 'Merchant', value: detail.merchant });
  if (detail.description) detailRows.push({ key: 'description', label: 'Description', value: detail.description, stacked: true });
  if (detail.reference) detailRows.push({ key: 'reference', label: 'Reference', value: detail.reference });
  if (detail.notes) detailRows.push({ key: 'notes', label: 'Notes', value: detail.notes, stacked: true });
  detailRows.push({ key: 'recorded', label: 'Recorded', value: new Date(detail.createdAt).toLocaleString() });

  const splitTotal = detail.splits.reduce((sum, split) => sum + Math.abs(split.amount), 0);
  const splitRemainder = Math.abs(detail.amount) - splitTotal;

  const toggleReviewed = async () => {
    await markReviewed([detail.id], !detail.isReviewed);
    toast.show(detail.isReviewed ? 'Marked as needing review' : 'Marked reviewed');
  };

  const attachReceipt = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true, multiple: true });
      if (result.canceled) return;
      for (const asset of result.assets) {
        await addAttachment(detail.id, {
          uri: asset.uri,
          name: asset.name ?? 'receipt',
          mimeType: asset.mimeType,
          size: asset.size,
        });
      }
      toast.success('Receipt attached');
    } catch {
      toast.error('Could not attach that file');
    }
  };

  const removeAttachment = async (attachmentId: string) => {
    const ok = await confirm({ title: 'Remove this attachment?', tone: 'danger', confirmLabel: 'Remove' });
    if (!ok) return;
    await deleteAttachment(attachmentId);
    toast.show('Attachment removed');
  };

  const removeTransaction = async () => {
    const ok = await confirm({
      title: 'Delete this transaction?',
      message: attachments.length > 0 ? 'Its receipts will be removed too.' : undefined,
      confirmLabel: 'Delete transaction',
      tone: 'danger',
    });
    if (!ok) return;
    const { deleteAttachmentsForTransaction } = await import('@/services/attachments.service');
    await deleteAttachmentsForTransaction(detail.id);
    await deleteTransaction(detail.id);
    toast.show('Transaction deleted');
    router.back();
  };

  const duplicate = async () => {
    const ok = await confirm({ title: 'Duplicate this transaction?', confirmLabel: 'Duplicate' });
    if (!ok) return;
    const { createTransaction } = await import('@/services/transactions.service');
    await createTransaction({
      accountId: detail.accountId,
      categoryId: detail.categoryId,
      amount: detail.amount,
      type: detail.type,
      merchant: detail.merchant,
      description: detail.description,
      date: detail.date,
      notes: detail.notes,
      reference: detail.reference,
      transferAccountId: detail.transferAccountId,
      isReviewed: detail.isReviewed,
      splits: detail.splits.map((split) => ({ categoryId: split.categoryId, amount: split.amount, note: split.note })),
      tagIds: detail.tagIds,
      applyRules: false,
    });
    toast.success('Duplicated');
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title={title}
        right={
          <IconButton
            icon="create-outline"
            onPress={() => router.push(`/transaction/new?id=${detail.id}` as never)}
            accessibilityLabel="Edit transaction"
          />
        }
      />

      <View style={{ gap: layout.sectionGap }}>
        {/* Identity + focal exact figure */}
        <View style={{ gap: d.space.item }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item }}>
            <View
              style={{
                width: d.size.ledgerIcon,
                height: d.size.ledgerIcon,
                borderRadius: d.shape.categoryTile,
                backgroundColor: hexToRgba(iconColor, theme.mode === 'dark' ? 0.22 : 0.12),
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name={iconName} size={d.size.iconRow} color={iconColor} accessible={false} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
              <AppText variant="section" style={{ color: d.color.ink }}>
                {title}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {isTransfer ? typeLabel : `${category?.name ?? detail.categoryName ?? 'Uncategorised'} · ${typeLabel}`}
              </AppText>
            </View>
          </View>

          <MetricPanel
            variant="focal"
            label={typeLabel}
            value={
              <MoneyText
                amount={signedAmount}
                variant="display"
                tone="neutral"
                showSign={detail.type === 'income' || detail.type === 'refund' ? true : undefined}
                style={{ color: d.color.onFocal }}
              />
            }
            qualifier={dateLabel}
            supporting={
              <View style={{ gap: d.space.tight }}>
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  {isTransfer ? `Transfer · ${accountLine}` : `Account · ${accountLine}`}
                </AppText>
                {workTime ? (
                  <AppText variant="meta" style={{ color: d.color.onFocal }}>
                    ≈ {workTime.long} of work at your effective hourly rate
                  </AppText>
                ) : null}
              </View>
            }
          />

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
            <StatusLabel
              label={detail.isReviewed ? 'Reviewed' : 'Needs review'}
              tone={detail.isReviewed ? 'positive' : 'warning'}
              icon={detail.isReviewed ? 'checkmark-circle-outline' : 'alert-circle-outline'}
            />
            {detail.isRecurring ? <StatusLabel label="Recurring" tone="neutral" icon="repeat-outline" /> : null}
            {detail.installmentId ? <StatusLabel label="Installment" tone="neutral" icon="layers-outline" /> : null}
            {captureLabel ? <StatusLabel label={captureLabel} tone="neutral" /> : null}
          </View>
        </View>

        {/* Explanation / details */}
        <View style={{ gap: d.space.related }}>
          <SectionHeader title="Details" />
          <View>
            {detailRows.map((row, index) => (
              <React.Fragment key={row.key}>
                {index > 0 ? <Divider /> : null}
                {row.stacked ? (
                  <View style={{ paddingVertical: d.space.related, gap: d.space.tight }}>
                    <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                      {row.label}
                    </AppText>
                    <AppText variant="body" style={{ color: d.color.ink }}>
                      {row.value}
                    </AppText>
                  </View>
                ) : (
                  <KeyValueRow
                    label={row.label}
                    value={
                      <AppText variant="row" style={{ color: d.color.ink, flexShrink: 1, textAlign: 'right' }}>
                        {row.value}
                      </AppText>
                    }
                  />
                )}
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* Splits */}
        {detail.splits.length > 0 ? (
          <View style={{ gap: d.space.related }}>
            <SectionHeader title="Splits" />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Across {detail.splits.length} {detail.splits.length === 1 ? 'category' : 'categories'}
            </AppText>
            <View>
              {detail.splits.map((split, index) => (
                <React.Fragment key={split.id}>
                  {index > 0 ? <Divider /> : null}
                  <KeyValueRow
                    label={split.categoryName}
                    value={<MoneyText amount={Math.abs(split.amount)} variant="money" tone="neutral" showSign={false} />}
                  />
                </React.Fragment>
              ))}
              <Divider />
              <KeyValueRow
                label="Total split"
                value={<MoneyText amount={splitTotal} variant="money" tone="neutral" showSign={false} />}
              />
              {splitRemainder !== 0 ? (
                <>
                  <Divider />
                  <KeyValueRow
                    label="Remainder"
                    value={
                      <MoneyText
                        amount={Math.abs(splitRemainder)}
                        variant="money"
                        tone={splitRemainder < 0 ? 'negative' : 'neutral'}
                        showSign={false}
                      />
                    }
                  />
                </>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Tags */}
        <View style={{ gap: d.space.related }}>
          <SectionHeader
            title="Tags"
            actionLabel={detail.tagIds.length > 0 ? 'Edit' : 'Add'}
            onAction={() => setTagPickerOpen(true)}
          />
          {detail.tagIds.length === 0 ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              No tags yet — useful for trips, work or tax.
            </AppText>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
              {detail.tagIds.map((tagId) => {
                const tag = tags.find((entry) => entry.id === tagId);
                if (!tag) return null;
                return (
                  <Chip
                    key={tagId}
                    label={tag.name}
                    size="sm"
                    selected
                    color={tag.color}
                    onPress={() => setTagPickerOpen(true)}
                    accessibilityLabel={`Tag ${tag.name}. Edit tags`}
                  />
                );
              })}
            </View>
          )}
        </View>

        {/* Receipts */}
        <View style={{ gap: d.space.related }}>
          <SectionHeader title="Receipts" actionLabel="Attach" onAction={() => void attachReceipt()} />
          {attachments.length === 0 ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              No receipts attached. Stored locally on this device only.
            </AppText>
          ) : (
            <View>
              {attachments.map((attachment, index) => {
                const name = attachment.name ?? 'Receipt';
                return (
                  <React.Fragment key={attachment.id}>
                    {index > 0 ? <Divider /> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item, minHeight: 56 }}>
                      <Pressable
                        onLongPress={() => void removeAttachment(attachment.id)}
                        accessible={false}
                        style={({ pressed }) => ({
                          width: 56,
                          height: 56,
                          borderRadius: d.shape.input,
                          backgroundColor: d.color.mutedSurface,
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          opacity: pressed ? 0.8 : 1,
                        })}>
                        {attachment.kind === 'image' ? (
                          <Image source={{ uri: attachment.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                        ) : (
                          <Ionicons
                            name={attachment.kind === 'pdf' ? 'document-text-outline' : 'attach-outline'}
                            size={d.size.iconRow}
                            color={d.color.mutedInk}
                            accessible={false}
                          />
                        )}
                      </Pressable>
                      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                        <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                          {name}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {attachment.kind === 'image' ? 'Image receipt' : attachment.kind === 'pdf' ? 'PDF receipt' : 'Attachment'}
                        </AppText>
                      </View>
                      <IconButton
                        icon="trash-outline"
                        onPress={() => void removeAttachment(attachment.id)}
                        accessibilityLabel={`Remove ${name}`}
                      />
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          )}
          {attachments.length > 0 ? (
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Receipts stay on this device. Remove one with its remove button.
            </AppText>
          ) : null}
        </View>

        {/* Actions */}
        <View style={{ gap: d.space.item }}>
          <Button
            label={detail.isReviewed ? 'Mark unreviewed' : 'Mark reviewed'}
            variant="secondary"
            fullWidth
            onPress={() => void toggleReviewed()}
          />
          <Button label="Duplicate" variant="secondary" fullWidth onPress={() => void duplicate()} />
          <View style={{ marginTop: d.space.related, gap: d.space.related }}>
            <Divider />
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {attachments.length > 0
                ? 'Deleting removes this entry and its receipts from your ledger. This cannot be undone.'
                : 'Deleting removes this entry from your ledger. This cannot be undone.'}
            </AppText>
            <Button label="Delete transaction" variant="danger" fullWidth onPress={() => void removeTransaction()} />
          </View>
        </View>
      </View>

      <PickerSheet
        visible={tagPickerOpen}
        onClose={() => setTagPickerOpen(false)}
        title="Tags"
        selectedIds={detail.tagIds}
        items={tags.map((tag) => ({ id: tag.id, label: tag.name, icon: 'pricetag-outline' as IconName, color: tag.color }))}
        createLabel="New tag"
        onCreate={async () => {
          const { createTag } = await import('@/services/tags.service');
          await createTag(`Tag ${tags.length + 1}`);
        }}
        onSelect={async (item) => {
          const next = detail.tagIds.includes(item.id)
            ? detail.tagIds.filter((tagId) => tagId !== item.id)
            : [...detail.tagIds, item.id];
          await setTransactionTags(detail.id, next);
          await query.refresh();
        }}
      />
    </ScrollScreen>
  );
}
