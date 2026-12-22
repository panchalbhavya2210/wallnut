import React, { useState } from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Chip, LinkRow, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { AmountField, Field, PickerSheet, type PickerItem } from '@/components/ui/sheets';
import { useQuery } from '@/hooks/useQuery';
import { useSettingsStore } from '@/stores/settings.store';
import { listAccounts } from '@/services/accounts.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { CURRENCIES, currencyInfo, type CurrencyCode } from '@/utils/money';

const NONE_ID = '__none';

function ControlBlock({
  label,
  helper,
  children,
}: {
  label?: string;
  helper?: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      {label ? (
        <AppText variant="action" style={{ color: d.color.ink }}>
          {label}
        </AppText>
      ) : null}
      {children}
      {helper ? (
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Finance preferences — Preferences template (DESIGN.md §06/§08): plain
 * grouped rows with the current value on the trailing edge where a picker is
 * used, and controls directly under their section label.
 */
export default function FinanceSettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const general = useSettingsStore((state) => state.general);
  const finance = useSettingsStore((state) => state.finance);
  const updateGeneral = useSettingsStore((state) => state.update);
  const updateFinance = useSettingsStore((state) => state.update);
  const [picker, setPicker] = useState<'account' | 'category' | null>(null);

  const accounts = useQuery(() => listAccounts(), []);
  const categories = useQuery(() => listCategories(), []);

  const monthStartOptions = [1, 5, 10, 15, 20, 25];
  const accountList = accounts.data ?? [];
  const categoryRoots = buildCategoryTree(categories.data ?? []);
  const selectedAccount = accountList.find((account) => account.id === finance.defaultAccountId);
  const selectedCategory = categoryRoots.find((category) => category.id === finance.defaultCategoryId);

  const accountItems: PickerItem[] = [
    { id: NONE_ID, label: 'None' },
    ...accountList.map((account) => ({ id: account.id, label: account.name })),
  ];
  const categoryItems: PickerItem[] = [
    { id: NONE_ID, label: 'None' },
    ...categoryRoots.map((category) => ({ id: category.id, label: category.name })),
  ];

  const handlePick = (item: PickerItem) => {
    const value = item.id === NONE_ID ? null : item.id;
    if (picker === 'account') updateFinance('finance', { defaultAccountId: value });
    if (picker === 'category') updateFinance('finance', { defaultCategoryId: value });
    setPicker(null);
  };

  return (
    <ScrollScreen>
      <ScreenHeader title="Finance" />

      <View style={{ gap: layout.sectionGap }}>
        <ListGroup title="Currency">
          <ControlBlock helper="Amounts are stored as integers in the smallest unit, so switching currencies never re-rounds your data.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
                <Chip
                  key={code}
                  label={`${CURRENCIES[code].symbol} ${code}`}
                  selected={general.currency === code}
                  onPress={() =>
                    updateGeneral('general', {
                      currency: code,
                      numberGrouping: CURRENCIES[code].grouping,
                    })
                  }
                />
              ))}
            </View>
          </ControlBlock>
        </ListGroup>

        <ListGroup title="Number format">
          <ControlBlock label="Grouping">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Indian (₹1,23,456)"
                selected={general.numberGrouping === 'indian'}
                onPress={() => updateGeneral('general', { numberGrouping: 'indian' })}
              />
              <Chip
                label="Western (₹123,456)"
                selected={general.numberGrouping === 'western'}
                onPress={() => updateGeneral('general', { numberGrouping: 'western' })}
              />
            </View>
          </ControlBlock>
          <ControlBlock label="Decimals">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Hide .00"
                selected={!general.showDecimals}
                onPress={() => updateGeneral('general', { showDecimals: false })}
              />
              <Chip
                label="Always show decimals"
                selected={general.showDecimals}
                onPress={() => updateGeneral('general', { showDecimals: true })}
              />
            </View>
          </ControlBlock>
        </ListGroup>

        <ListGroup title="Month start day">
          <ControlBlock helper="Analytics, budgets and “this month” all start on this day — useful if your salary lands mid-month.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {monthStartOptions.map((day) => (
                <Chip
                  key={day}
                  label={day === 1 ? '1st' : `${day}th`}
                  selected={general.monthStartDay === day}
                  onPress={() => updateGeneral('general', { monthStartDay: day })}
                />
              ))}
            </View>
          </ControlBlock>
        </ListGroup>

        <ListGroup title="Safe to spend">
          <ControlBlock helper="Protected buffer kept out of Safe to spend and the forecast warnings. Set 0 to turn it off.">
            <AmountField
              label="Emergency reserve"
              valueMinor={finance.emergencyReserve}
              onChangeMinor={(minor) => updateFinance('finance', { emergencyReserve: Math.max(0, minor) })}
              currencySymbol={currencyInfo(general.currency).symbol.trim()}
            />
          </ControlBlock>
        </ListGroup>

        <ListGroup title="Defaults for new transactions">
          <ControlBlock label="Transaction type">
            <SegmentedControl
              options={[
                { value: 'expense' as const, label: 'Expense' },
                { value: 'income' as const, label: 'Income' },
                { value: 'transfer' as const, label: 'Transfer' },
              ]}
              value={finance.defaultTransactionType}
              onChange={(value) => updateFinance('finance', { defaultTransactionType: value })}
            />
          </ControlBlock>
          <LinkRow
            title="Default account"
            value={selectedAccount?.name ?? 'None'}
            onPress={() => setPicker('account')}
          />
          <LinkRow
            title="Default category"
            value={selectedCategory?.name ?? 'None'}
            onPress={() => setPicker('category')}
          />
        </ListGroup>

        <ListGroup title="Spending rules">
          <SettingSwitch
            title="Transfers are not spending"
            subtitle="Keep this on. Moving money between your own accounts (including credit-card bill payments) should never be counted as spending."
            value={finance.excludeTransfersFromSpending}
            onValueChange={(value) => updateFinance('finance', { excludeTransfersFromSpending: value })}
          />
          <SettingSwitch
            title="Auto-post recurring payments"
            subtitle="When off, due recurring items wait in Upcoming for you to confirm instead of posting automatically."
            value={finance.autoPostRecurring}
            onValueChange={(value) => updateFinance('finance', { autoPostRecurring: value })}
          />
        </ListGroup>

        <ListGroup title="Greeting">
          <ControlBlock>
            <Field
              label="Your name (greeting)"
              value={general.userName}
              onChangeText={(value) => updateGeneral('general', { userName: value })}
              placeholder="Optional"
            />
          </ControlBlock>
        </ListGroup>
      </View>

      <PickerSheet
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={picker === 'category' ? 'Default category' : 'Default account'}
        items={picker === 'category' ? categoryItems : accountItems}
        selectedId={
          picker === 'category'
            ? finance.defaultCategoryId ?? NONE_ID
            : finance.defaultAccountId ?? NONE_ID
        }
        onSelect={handlePick}
        emptyTitle="Nothing here yet"
        emptyMessage={picker === 'category' ? 'Add a category first.' : 'Add an account first.'}
      />
    </ScrollScreen>
  );
}
