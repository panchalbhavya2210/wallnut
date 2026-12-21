import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { Card, Divider, IconName, ListGroup, ListRow, Row, ScrollScreen, ScreenHeader, SectionHeader } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Button, Chip, IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { BottomSheet, Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { listAccounts, ACCOUNT_TYPE_LABELS } from '@/services/accounts.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import {
  addShoppingListItem,
  convertShoppingListToTransaction,
  createShoppingList,
  deleteShoppingList,
  getShoppingList,
  listShoppingLists,
  removeShoppingListItem,
  renameShoppingList,
  reopenShoppingList,
  shoppingListTotal,
  updateShoppingListItem,
} from '@/services/shopping.service';
import type { ShoppingListItem } from '@/db/schema';

/**
 * Shopping lists — plan items with prices, tick them off while shopping, then
 * create ONE itemised transaction from the whole list (each item becomes a
 * split, so the ledger counts the purchase once).
 */
export default function ShoppingScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newListOpen, setNewListOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [convertOpen, setConvertOpen] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);

  const listsQuery = useQuery(() => listShoppingLists(true), []);
  const detailQuery = useQuery(() => (selectedId ? getShoppingList(selectedId) : Promise.resolve(null)), [selectedId]);
  const accountsQuery = useQuery(() => listAccounts(), [convertOpen]);
  const categoriesQuery = useQuery(() => listCategories(), [convertOpen]);

  const activeLists = (listsQuery.data ?? []).filter((list) => list.status === 'active');
  const completedLists = (listsQuery.data ?? []).filter((list) => list.status === 'completed');
  const detail = detailQuery.data;
  const items = useMemo(() => detail?.items ?? [], [detail]);
  const total = useMemo(() => shoppingListTotal(items), [items]);
  const checkedCount = items.filter((item) => item.isChecked).length;

  const refresh = () => {
    listsQuery.refresh();
    detailQuery.refresh();
  };

  const parsedPrice = (value: string) => Math.round(Number(value.replace(/[^0-9.]/g, '') || '0') * 100);
  const parsedQuantity = (value: string) => Math.max(1, Math.round(Number(value.replace(/[^0-9]/g, '') || '1')));

  const createList = async () => {
    setFormError(null);
    try {
      const list = await createShoppingList(nameDraft);
      setNewListOpen(false);
      setNameDraft('');
      setSelectedId(list.id);
      refresh();
      toast.success('List created');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not create the list');
    }
  };

  const addItem = async () => {
    if (!detail) return;
    if (!itemName.trim()) {
      setItemError('Enter the item name.');
      return;
    }
    setItemError(null);
    try {
      await addShoppingListItem(detail.list.id, {
        name: itemName,
        price: parsedPrice(itemPrice),
        quantity: parsedQuantity(itemQuantity),
      });
      setItemName('');
      setItemPrice('');
      setItemQuantity('1');
      refresh();
    } catch (error) {
      setItemError(error instanceof Error ? error.message : 'Could not add the item');
    }
  };

  return (
    <>
      <ScrollScreen>
        <ScreenHeader
          title="Shopping lists"
          subtitle={activeLists.length > 0 ? `${activeLists.length} active list${activeLists.length === 1 ? '' : 's'}` : 'Plan, shop, then record once'}
          hint={{ id: 'shopping', message: 'Add items with prices as you plan. When you finish shopping, "Create transaction" writes the whole list as one expense with a split per item.' }}
          right={
            <IconButton
              icon="add"
              accessibilityLabel="New list"
              onPress={() => {
                setNameDraft('');
                setFormError(null);
                setNewListOpen(true);
              }}
            />
          }
        />

        {listsQuery.error && !listsQuery.data ? (
          <ErrorBlock message={listsQuery.error.message} onRetry={listsQuery.refresh} />
        ) : listsQuery.loading && !listsQuery.data ? (
          <LoadingBlock label="Loading lists…" />
        ) : activeLists.length === 0 && completedLists.length === 0 ? (
          <EmptyState
            title="No shopping lists yet"
            message="Create a list, add items with prices, then turn the whole list into one itemised transaction."
            actionLabel="New list"
            onAction={() => {
              setNameDraft('');
              setFormError(null);
              setNewListOpen(true);
            }}
          />
        ) : (
          <View style={{ gap: layout.sectionGap }}>
            {activeLists.length > 0 ? (
              <View style={{ gap: d.space.related }}>
                <SectionHeader title="Active lists" />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                  {activeLists.map((list) => (
                    <Chip
                      key={list.id}
                      label={list.name}
                      selected={selectedId === list.id}
                      onPress={() => setSelectedId(list.id)}
                      accessibilityLabel={`Open ${list.name}`}
                    />
                  ))}
                </View>
              </View>
            ) : (
              <AppText variant="meta" tone="muted">
                No active lists — create one with the add button.
              </AppText>
            )}

            {detail && detail.list.status === 'active' ? (
              <View style={{ gap: layout.sectionGap }}>
                {/* Create record — at the top, one transaction for the whole list */}
                <Card style={{ gap: d.space.block }}>
                  <Row justify="space-between" align="flex-start" gap="md">
                    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                      <AppText variant="section" style={{ color: d.color.ink }}>
                        {detail.list.name}
                      </AppText>
                      <AppText variant="meta" tone="muted">
                        {items.length} item{items.length === 1 ? '' : 's'}
                        {checkedCount > 0 ? ` · ${checkedCount} ticked` : ''}
                      </AppText>
                    </View>
                    <Row gap="xs">
                      <IconButton
                        icon="create-outline"
                        accessibilityLabel="Rename list"
                        size={d.size.touchTarget}
                        background={d.color.mutedSurface}
                        color={d.color.ink}
                        onPress={() => {
                          setNameDraft(detail.list.name);
                          setFormError(null);
                          setRenameOpen(true);
                        }}
                      />
                      <IconButton
                        icon="trash-outline"
                        accessibilityLabel="Delete list"
                        size={d.size.touchTarget}
                        background={d.color.expenseSoft}
                        color={d.color.expense}
                        onPress={async () => {
                          const ok = await confirm({
                            title: 'Delete this list?',
                            message: 'The plan is removed. Any transaction already created from it stays in your ledger.',
                            confirmLabel: 'Delete',
                            tone: 'danger',
                          });
                          if (!ok) return;
                          await deleteShoppingList(detail.list.id);
                          setSelectedId(null);
                          refresh();
                        }}
                      />
                    </Row>
                  </Row>

                  <View style={{ gap: d.space.micro }}>
                    <AppText variant="meta" tone="muted">
                      List total
                    </AppText>
                    <MoneyText amount={total} variant="metric" tone="neutral" showSign={false} />
                  </View>

                  <View style={{ gap: d.space.related }}>
                    <Button
                      label="Create transaction"
                      icon="checkmark-circle-outline"
                      fullWidth
                      disabled={items.length === 0 || total <= 0}
                      onPress={() => {
                        setConvertError(null);
                        setConvertOpen(true);
                      }}
                    />
                    <AppText variant="meta" tone="muted">
                      Creates one expense with a split for every item. Nothing is saved until you confirm.
                    </AppText>
                  </View>
                </Card>

                {/* Add item */}
                <View style={{ gap: d.space.block }}>
                  <SectionHeader title="Add item" />
                  <Field
                    label="Item"
                    value={itemName}
                    onChangeText={(value) => {
                      setItemName(value);
                      setItemError(null);
                    }}
                    placeholder="e.g. Milk 1L"
                  />
                  <Row gap="sm" align="flex-end">
                    <View style={{ flex: 1 }}>
                      <Field
                        label="Unit price"
                        value={itemPrice}
                        onChangeText={setItemPrice}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        prefix={money.currency === 'INR' ? '₹' : money.currency}
                        money
                      />
                    </View>
                    <View style={{ width: 96 }}>
                      <Field label="Quantity" value={itemQuantity} onChangeText={setItemQuantity} keyboardType="numeric" placeholder="1" />
                    </View>
                  </Row>
                  {itemError ? (
                    <AppText variant="meta" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
                      {itemError}
                    </AppText>
                  ) : null}
                  <Button label="Add item" variant="secondary" icon="add" onPress={addItem} style={{ alignSelf: 'flex-start' }} />
                </View>

                {/* Items */}
                <View style={{ gap: d.space.related }}>
                  <SectionHeader title={`Items (${items.length})`} />
                  {items.length === 0 ? (
                    <AppText variant="body" tone="muted">
                      No items yet — add the first one above.
                    </AppText>
                  ) : (
                    <View>
                      {items.map((item, index) => (
                        <React.Fragment key={item.id}>
                          {index > 0 ? <Divider /> : null}
                          <ItemRow
                            item={item}
                            onToggle={() => {
                              void updateShoppingListItem(item.id, { isChecked: !item.isChecked }).then(refresh);
                            }}
                            onRemove={() => {
                              void removeShoppingListItem(item.id).then(refresh);
                            }}
                          />
                        </React.Fragment>
                      ))}
                      <Divider />
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: d.space.related,
                          minHeight: d.size.ledgerRowOneLine,
                          paddingVertical: d.space.item,
                        }}>
                        <AppText variant="row" style={{ color: d.color.ink }}>
                          Total
                        </AppText>
                        <MoneyText amount={total} variant="money" tone="neutral" showSign={false} />
                      </View>
                    </View>
                  )}
                </View>
              </View>
            ) : null}

            {completedLists.length > 0 ? (
              <ListGroup title="Completed">
                {completedLists.map((list) => (
                  <View key={list.id} style={{ gap: d.space.related, paddingVertical: d.space.item }}>
                    <View style={{ gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
                        {list.name}
                      </AppText>
                      <AppText variant="meta" tone="muted">
                        {list.completedAt ? `Recorded ${new Date(list.completedAt).toLocaleDateString()}` : 'Completed'}
                      </AppText>
                    </View>
                    <Row gap="sm" wrap>
                      {list.transactionId ? (
                        <Button
                          label="View transaction"
                          variant="ghost"
                          onPress={() => router.push(`/transaction/${list.transactionId}` as never)}
                        />
                      ) : null}
                      <Button
                        label="Reopen"
                        variant="secondary"
                        onPress={async () => {
                          await reopenShoppingList(list.id);
                          setSelectedId(list.id);
                          refresh();
                        }}
                      />
                    </Row>
                  </View>
                ))}
              </ListGroup>
            ) : null}

            <InfoBanner
              icon="basket-outline"
              message="Lists live on this device with your ledger. They never move money until you create the transaction."
            />
          </View>
        )}
      </ScrollScreen>

      <FormSheet
        visible={newListOpen}
        onClose={() => setNewListOpen(false)}
        title="New shopping list"
        submitLabel="Create list"
        submitDisabled={!nameDraft.trim()}
        onSubmit={createList}>
        {formError ? (
          <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
        <Field
          label="List name"
          value={nameDraft}
          onChangeText={(value) => {
            setNameDraft(value);
            setFormError(null);
          }}
          placeholder="e.g. Weekly groceries"
          autoFocus
        />
      </FormSheet>

      <FormSheet
        visible={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename list"
        submitLabel="Save"
        submitDisabled={!nameDraft.trim()}
        onSubmit={async () => {
          if (!detail) return;
          setFormError(null);
          try {
            await renameShoppingList(detail.list.id, nameDraft);
            setRenameOpen(false);
            refresh();
          } catch (error) {
            setFormError(error instanceof Error ? error.message : 'Could not rename the list');
          }
        }}>
        {formError ? (
          <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
        <Field
          label="List name"
          value={nameDraft}
          onChangeText={(value) => {
            setNameDraft(value);
            setFormError(null);
          }}
          autoFocus
        />
      </FormSheet>

      {detail ? (
        <ConvertSheet
          visible={convertOpen}
          onClose={() => setConvertOpen(false)}
          listName={detail.list.name}
          total={total}
          itemCount={items.length}
          items={items}
          accounts={(accountsQuery.data ?? []).map((account) => ({
            id: account.id,
            name: account.name,
            subtitle: ACCOUNT_TYPE_LABELS[account.type],
            color: account.color,
          }))}
          categories={buildCategoryTree(categoriesQuery.data ?? []).flatMap((parent) => [
            { id: parent.id, label: parent.name, section: undefined as string | undefined },
            ...parent.children.map((child) => ({ id: child.id, label: child.name, section: parent.name })),
          ])}
          busy={busy}
          error={convertError}
          onCreate={async (accountId, categoryId, merchant) => {
            setBusy(true);
            setConvertError(null);
            try {
              const result = await convertShoppingListToTransaction(detail.list.id, { accountId, categoryId, merchant });
              setConvertOpen(false);
              refresh();
              toast.success(money.hidden ? 'Transaction created' : `Transaction created · ${money.format(result.total)}`);
            } catch (error) {
              setConvertError(error instanceof Error ? error.message : 'Could not create the transaction');
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </>
  );
}

/* --------------------------------- Item row --------------------------------- */

function ItemRow({ item, onToggle, onRemove }: { item: ShoppingListItem; onToggle: () => void; onRemove: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const lineTotal = item.price * item.quantity;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.related,
        minHeight: d.size.ledgerRowTwoLine,
        paddingVertical: d.space.item,
      }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityLabel={item.name}
        accessibilityState={{ checked: item.isChecked }}
        style={({ pressed }) => ({
          width: d.size.touchTarget,
          height: d.size.touchTarget,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: d.shape.input,
          backgroundColor: pressed ? d.color.pressed : 'transparent',
        })}>
        <Ionicons
          name={item.isChecked ? 'checkmark-circle' : 'ellipse-outline'}
          size={d.size.iconToolbar}
          color={item.isChecked ? d.color.income : d.color.outline}
          accessible={false}
        />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
        <AppText
          variant="row"
          numberOfLines={2}
          style={{
            color: item.isChecked ? d.color.mutedInk : d.color.ink,
            textDecorationLine: item.isChecked ? 'line-through' : 'none',
          }}>
          {item.name}
        </AppText>
        <Row gap="xs" align="baseline" wrap>
          <AppText variant="meta" tone="muted">
            {item.quantity} ×
          </AppText>
          <MoneyText amount={item.price} variant="meta" tone="muted" showSign={false} />
        </Row>
      </View>
      <MoneyText amount={lineTotal} variant="money" tone={item.isChecked ? 'muted' : 'neutral'} showSign={false} />
      <IconButton
        icon="trash-outline"
        onPress={onRemove}
        size={d.size.touchTarget}
        color={d.color.mutedInk}
        accessibilityLabel={`Remove ${item.name}`}
      />
    </View>
  );
}

/* ------------------------------ Convert sheet ------------------------------- */

function ConvertSheet({
  visible,
  onClose,
  listName,
  total,
  itemCount,
  items,
  accounts,
  categories,
  busy,
  error,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  listName: string;
  total: number;
  itemCount: number;
  items: ShoppingListItem[];
  accounts: { id: string; name: string; subtitle: string; color: string | null }[];
  categories: { id: string; label: string; section?: string }[];
  busy: boolean;
  error?: string | null;
  onCreate: (accountId: string, categoryId: string, merchant: string | null) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState(listName);
  const [picker, setPicker] = useState<'none' | 'account' | 'category'>('none');

  const account = accounts.find((entry) => entry.id === accountId);
  const category = categories.find((entry) => entry.id === categoryId);

  return (
    <>
      <BottomSheet visible={visible} onClose={onClose} title="Create transaction">
        <View style={{ gap: d.space.section, paddingBottom: d.space.related }}>
          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              One expense, itemised
            </AppText>
            <AppText variant="body" tone="secondary">
              Creates a single expense dated today. Each line becomes a split, so the purchase is counted once.
            </AppText>
            <View>
              {items.map((item, index) => (
                <React.Fragment key={item.id}>
                  {index > 0 ? <Divider /> : null}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: d.space.item,
                      paddingVertical: d.space.related,
                    }}>
                    <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                      <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
                        {item.name}
                      </AppText>
                      <Row gap="xs" align="baseline" wrap>
                        <AppText variant="meta" tone="muted">
                          {item.quantity} ×
                        </AppText>
                        <MoneyText amount={item.price} variant="meta" tone="muted" showSign={false} />
                      </Row>
                    </View>
                    <MoneyText amount={item.price * item.quantity} variant="money" tone="neutral" showSign={false} />
                  </View>
                </React.Fragment>
              ))}
              <Divider />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: d.space.related,
                  paddingVertical: d.space.item,
                }}>
                <AppText variant="row" style={{ color: d.color.ink }}>
                  Total · {itemCount} item{itemCount === 1 ? '' : 's'}
                </AppText>
                <MoneyText amount={total} variant="money" tone="negative" showSign={false} />
              </View>
            </View>
          </View>

          <View>
            <ListRow
              title="Paid from"
              subtitle={account?.name ?? 'Choose account'}
              onPress={() => setPicker('account')}
              chevron
            />
            <Divider />
            <ListRow
              title="Category"
              subtitle={category?.label ?? 'Choose category'}
              onPress={() => setPicker('category')}
              chevron
            />
          </View>

          <Field label="Merchant (optional)" value={merchant} onChangeText={setMerchant} placeholder={listName} />

          {error ? (
            <AppText variant="body" style={{ color: d.color.expense }} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {error}
            </AppText>
          ) : null}

          <View style={{ gap: d.space.related }}>
            <Button
              label="Create expense"
              loading={busy}
              disabled={!accountId || !categoryId}
              onPress={() => onCreate(accountId!, categoryId!, merchant.trim() || null)}
              fullWidth
            />
            <AppText variant="meta" tone="muted">
              {!accountId || !categoryId
                ? 'Choose an account and category to create the expense.'
                : `Adds one expense to your ledger dated today, split into ${itemCount} item${itemCount === 1 ? '' : 's'}.`}
            </AppText>
          </View>
        </View>
      </BottomSheet>

      <PickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker('none')}
        title="Paid from"
        items={accounts.map((entry) => ({
          id: entry.id,
          label: entry.name,
          subtitle: entry.subtitle,
          icon: 'wallet-outline' as IconName,
          color: entry.color ?? undefined,
        }))}
        selectedId={accountId}
        onSelect={(item) => {
          setAccountId(item.id);
          setPicker('none');
        }}
      />

      <PickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker('none')}
        title="Category"
        items={categories.map((entry) => ({ id: entry.id, label: entry.label, section: entry.section, icon: 'pricetag-outline' as IconName }))}
        selectedId={categoryId}
        onSelect={(item) => {
          setCategoryId(item.id);
          setPicker('none');
        }}
      />
    </>
  );
}
