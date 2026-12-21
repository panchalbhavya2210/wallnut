import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { IconName, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, SegmentedControl } from '@/components/ui/controls';
import { InfoBanner } from '@/components/ui/feedback';
import { AmountField, DatePickerSheet, Field, PickerSheet } from '@/components/ui/sheets';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { toast } from '@/stores/ui.store';
import { createDebt, listPeople } from '@/services/debts.service';
import { listAccounts } from '@/services/accounts.service';
import { formatDayMonth, fromISODate, toISODate } from '@/utils/date';

const DIRECTION_OPTIONS: { value: 'lent' | 'borrowed'; label: string }[] = [
  { value: 'borrowed', label: 'I owe' },
  { value: 'lent', label: 'They owe me' },
];

/** Record money lent or borrowed (creates the cash movement too). */
export default function NewDebtScreen() {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const params = useLocalSearchParams<{
    direction?: string;
    amount?: string;
    person?: string;
    date?: string;
    accountId?: string;
    description?: string;
  }>();
  const [direction, setDirection] = useState<'lent' | 'borrowed'>(params.direction === 'borrowed' ? 'borrowed' : 'lent');
  const [personName, setPersonName] = useState(() => params.person ?? '');
  const [amount, setAmount] = useState(() => {
    const major = Number(params.amount ?? '');
    return Number.isFinite(major) && major > 0 ? Math.round(major * 100) : 0;
  });
  const [date, setDate] = useState(() => fromISODate(params.date ?? '') ?? new Date());
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [accountId, setAccountId] = useState<string | null>(params.accountId ?? null);
  const [description, setDescription] = useState(() => params.description ?? '');
  const [datePicker, setDatePicker] = useState<'none' | 'date' | 'due'>('none');
  const [accountPicker, setAccountPicker] = useState(false);
  const [personPicker, setPersonPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accounts = useQuery(() => listAccounts(), []);
  const people = useQuery(() => listPeople(), []);

  const selectedAccount = accountId ? accounts.data?.find((account) => account.id === accountId) ?? null : null;
  const selectedPersonId = people.data?.find((person) => person.name === personName.trim())?.id;

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!personName.trim()) throw new Error('Who is this with?');
      if (amount <= 0) throw new Error('Enter an amount.');
      await createDebt({
        personName: personName.trim(),
        direction,
        amount,
        date: toISODate(date),
        dueDate: dueDate ? toISODate(dueDate) : null,
        accountId,
        description: description.trim() || null,
      });
      toast.success(direction === 'lent' ? 'Money lent recorded' : 'Borrowing recorded');
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="New debt"
        subtitle={
          direction === 'lent'
            ? 'They owe you — tracked outside income and spending'
            : 'You owe them — tracked outside income and spending'
        }
      />

      <View style={{ gap: d.space.section }}>
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Direction
          </AppText>
          <SegmentedControl
            options={DIRECTION_OPTIONS}
            value={direction}
            onChange={(next) => {
              setDirection(next);
              setError(null);
            }}
          />
        </View>

        <View style={{ gap: d.space.block }}>
          <AmountField
            label="Amount"
            valueMinor={amount}
            onChangeMinor={setAmount}
            currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
          />
          <Field
            label="Person"
            value={personName}
            onChangeText={(value) => {
              setPersonName(value);
              setError(null);
            }}
            placeholder="e.g. Rahul"
          />
          <Button
            label="Choose a saved person"
            variant="secondary"
            icon="people-outline"
            fullWidth
            onPress={() => setPersonPicker(true)}
          />
          <PickerRow
            icon="calendar-outline"
            label="Date"
            value={formatDayMonth(date)}
            onPress={() => setDatePicker('date')}
          />
          <PickerRow
            icon="calendar-outline"
            label="Due date (optional)"
            value={dueDate ? formatDayMonth(dueDate) : 'Not set'}
            placeholder={!dueDate}
            onPress={() => setDatePicker('due')}
          />
          {dueDate ? <Chip label="Clear due date" onPress={() => setDueDate(null)} /> : null}
          <PickerRow
            icon="wallet-outline"
            label={direction === 'lent' ? 'Money leaves from' : 'Money arrives into'}
            value={selectedAccount?.name ?? 'No account — track only'}
            placeholder={!selectedAccount}
            onPress={() => setAccountPicker(true)}
          />
          <Field
            label="What for? (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="e.g. Trip deposit"
          />
        </View>

        <InfoBanner
          message={
            direction === 'lent'
              ? 'Recording this moves the money out of the chosen account and creates a receivable. It is never counted as spending.'
              : 'Recording this adds money to the chosen account and creates a liability. It is never counted as income.'
          }
        />

        {error ? (
          <View accessibilityRole="alert" accessibilityLiveRegion="polite">
            <InfoBanner
              tone="negative"
              title="Couldn't save this debt"
              message={`${error} Your entries are still here.`}
              actionLabel="Retry"
              onAction={() => {
                void save();
              }}
            />
          </View>
        ) : null}

        <View style={{ gap: d.space.related }}>
          <Button label="Cancel" variant="ghost" fullWidth onPress={() => router.back()} />
          <Button
            label={direction === 'lent' ? 'Record lending' : 'Record borrowing'}
            fullWidth
            loading={busy}
            disabled={busy}
            onPress={() => {
              void save();
            }}
          />
        </View>
      </View>

      <DatePickerSheet
        visible={datePicker !== 'none'}
        onClose={() => setDatePicker('none')}
        value={datePicker === 'due' ? dueDate ?? new Date() : date}
        onSelect={(value) => (datePicker === 'due' ? setDueDate(value) : setDate(value))}
        title={datePicker === 'due' ? 'Due date' : 'Date'}
      />
      <PickerSheet
        visible={personPicker}
        onClose={() => setPersonPicker(false)}
        title="Choose a person"
        items={(people.data ?? []).map((person) => ({
          id: person.id,
          label: person.name,
          icon: 'person-outline' as IconName,
        }))}
        selectedId={selectedPersonId}
        emptyTitle="No saved people yet"
        emptyMessage="Type a name above to add someone new."
        onSelect={(item) => {
          setPersonName(item.label);
          setPersonPicker(false);
          setError(null);
        }}
      />
      <PickerSheet
        visible={accountPicker}
        onClose={() => setAccountPicker(false)}
        title="Choose account"
        items={[
          { id: '__none__', label: 'No account (track only)', icon: 'remove-circle-outline' as IconName },
          ...(accounts.data ?? []).map((account) => ({
            id: account.id,
            label: account.name,
            subtitle: money.format(account.currentBalance),
            icon: 'wallet-outline' as IconName,
          })),
        ]}
        selectedId={accountId ?? '__none__'}
        onSelect={(item) => {
          setAccountId(item.id === '__none__' ? null : item.id);
          setAccountPicker(false);
        }}
      />
    </ScrollScreen>
  );
}

function PickerRow({
  icon,
  label,
  value,
  placeholder,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  placeholder?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => ({
        minHeight: d.size.field,
        flexDirection: 'row',
        alignItems: 'center',
        gap: d.space.item,
        paddingHorizontal: d.size.fieldHorizontalInset,
        borderRadius: d.shape.input,
        borderWidth: 1,
        borderColor: d.color.outline,
        backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
      })}>
      <Ionicons name={icon} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {label}
        </AppText>
        <AppText variant="body" numberOfLines={1} style={{ color: placeholder ? d.color.mutedInk : d.color.ink }}>
          {value}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
    </Pressable>
  );
}
