import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { Row, type IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, IconButton } from '@/components/ui/controls';
import { AmountField, BottomSheet, PickerSheet } from '@/components/ui/sheets';
import { useMoney } from '@/hooks/useMoney';
import type { TransactionSplitInput } from '@/services/transactions.service';

/**
 * Split editor (DESIGN.md §08) shared by the composer and the statement review
 * sheet. Splits must add up to the full amount — the primary action stays
 * disabled until they do.
 */
export function SplitSheet({
  visible,
  onClose,
  total,
  splits,
  onSplits,
  categories,
}: {
  visible: boolean;
  onClose: () => void;
  total: number;
  splits: TransactionSplitInput[];
  onSplits: (splits: TransactionSplitInput[]) => void;
  categories: { id: string; label: string; icon: IconName; color: string; section?: string }[];
}) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const [picking, setPicking] = useState(false);
  const [draftMinor, setDraftMinor] = useState(0);
  const [draftCategory, setDraftCategory] = useState<string | null>(null);
  const remaining = total - splits.reduce((sum, split) => sum + Math.round(split.amount), 0);
  const draftCategoryEntry = categories.find((entry) => entry.id === draftCategory);
  const canAdd = Boolean(draftCategory) && draftMinor > 0;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Split transaction"
      footer={
        <Button
          label={remaining === 0 ? 'Done' : 'Allocate the full amount'}
          fullWidth
          disabled={remaining !== 0}
          onPress={onClose}
        />
      }>
      <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
        <View style={{ gap: d.space.related }}>
          <Row justify="space-between" align="center" gap="sm">
            <AppText variant="section" style={{ color: d.color.ink }}>
              Splits
            </AppText>
            <AppText
              variant="action"
              style={{
                color: remaining === 0 ? d.color.income : remaining > 0 ? d.color.warning : d.color.expense,
              }}>
              {remaining === 0
                ? 'Balanced'
                : remaining > 0
                  ? `${money.format(remaining)} unallocated`
                  : `${money.format(Math.abs(remaining))} over total`}
            </AppText>
          </Row>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Split {money.format(total)} across categories. Analytics use the split amounts.
          </AppText>
        </View>

        {splits.length > 0 ? (
          <View>
            {splits.map((split, index) => {
              const category = categories.find((entry) => entry.id === split.categoryId);
              return (
                <React.Fragment key={index}>
                  {index > 0 ? (
                    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
                  ) : null}
                  <Row justify="space-between" gap="sm" style={{ minHeight: d.size.ledgerRowOneLine }}>
                    <Row gap="sm" style={{ flex: 1, minWidth: 0 }}>
                      <View
                        style={{
                          width: d.size.ledgerIcon,
                          height: d.size.ledgerIcon,
                          borderRadius: d.shape.categoryTile,
                          backgroundColor: `${category?.color ?? d.color.primary}1F`,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Ionicons
                          name={(category?.icon as IconName) ?? 'pricetag-outline'}
                          size={d.size.iconRow}
                          color={category?.color ?? d.color.primary}
                        />
                      </View>
                      <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                        {category?.label ?? 'Category'}
                      </AppText>
                    </Row>
                    <MoneyText amount={split.amount} variant="money" tone="neutral" showSign={false} />
                    <IconButton
                      icon="close-circle-outline"
                      accessibilityLabel={`Remove ${category?.label ?? 'split'}`}
                      onPress={() => onSplits(splits.filter((_, i) => i !== index))}
                      color={d.color.mutedInk}
                    />
                  </Row>
                </React.Fragment>
              );
            })}
          </View>
        ) : null}

        <View style={{ gap: d.space.block }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Add a split
          </AppText>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`Split category: ${draftCategoryEntry?.label ?? 'Choose category'}`}
            style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Category
            </AppText>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.related,
                minHeight: d.size.field,
                paddingHorizontal: d.size.fieldHorizontalInset,
                borderRadius: d.shape.input,
                borderWidth: 1,
                borderColor: d.color.outline,
                backgroundColor: d.color.mutedSurface,
              }}>
              <Ionicons
                name={(draftCategoryEntry?.icon as IconName) ?? 'pricetag-outline'}
                size={d.size.iconRow}
                color={draftCategoryEntry?.color ?? d.color.mutedInk}
              />
              <AppText
                variant="body"
                numberOfLines={1}
                style={{ flex: 1, color: draftCategoryEntry ? d.color.ink : d.color.mutedInk }}>
                {draftCategoryEntry?.label ?? 'Choose category'}
              </AppText>
              <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} />
            </View>
          </Pressable>
          <AmountField
            label="Amount"
            valueMinor={draftMinor}
            onChangeMinor={setDraftMinor}
            currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
          />
          <Button
            label="Add split"
            variant="secondary"
            disabled={!canAdd}
            onPress={() => {
              if (!draftCategory || draftMinor <= 0) return;
              onSplits([...splits, { categoryId: draftCategory, amount: Math.round(draftMinor) }]);
              setDraftCategory(null);
              setDraftMinor(0);
            }}
          />
        </View>
      </View>

      <PickerSheet
        visible={picking}
        onClose={() => setPicking(false)}
        title="Split category"
        items={categories}
        selectedId={draftCategory}
        onSelect={(item) => {
          setDraftCategory(item.id);
          setPicking(false);
        }}
      />
    </BottomSheet>
  );
}
