import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Screen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, ProgressBar } from '@/components/ui/controls';
import { AppBar } from '@/components/ui/primitives';
import { InfoBanner } from '@/components/ui/feedback';
import { Field } from '@/components/ui/sheets';
import { ACCOUNT_TYPE_LABELS, createAccount } from '@/services/accounts.service';
import { seedDefaultCategories } from '@/services/categories.service';
import { seedDefaultMerchantAliases } from '@/services/merchant.service';
import { seedDefaultDashboardWidgets } from '@/services/seed.service';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { CURRENCIES, type CurrencyCode } from '@/utils/money';
import type { AccountType } from '@/db/schema';

/**
 * First launch: currency → name → first account → done. Deliberately short —
 * every later decision has a sane default and can be changed in Settings.
 */
export default function OnboardingScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const insets = useSafeAreaInsets();
  const updateGeneral = useSettingsStore((state) => state.update);
  const userName = useSettingsStore((state) => state.general.userName);
  const currency = useSettingsStore((state) => state.general.currency);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(userName);
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(currency as CurrencyCode);
  const [accountName, setAccountName] = useState('Kotak Bank');
  const [accountType, setAccountType] = useState<AccountType>('bank');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async () => {
    setError(null);
    setBusy(true);
    try {
      await seedDefaultCategories();
      await seedDefaultMerchantAliases();
      await seedDefaultDashboardWidgets();
      updateGeneral('general', {
        onboarded: true,
        userName: name.trim(),
        currency: selectedCurrency,
        numberGrouping: CURRENCIES[selectedCurrency].grouping,
      });
      const balance = Math.round(Number(openingBalance.replace(/[^0-9.]/g, '') || '0') * 100);
      if (accountName.trim()) {
        await createAccount({
          name: accountName.trim(),
          type: accountType,
          currency: selectedCurrency,
          initialBalance: balance,
        });
      }
      toast.success('Welcome to Wallnut');
      router.replace('/');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not finish setup';
      toast.error(caught instanceof Error ? caught.message : 'Could not finish setup');
      setError(message);
      setBusy(false);
    }
  };

  const steps = [
    <WelcomeStep key="welcome" />,
    <CurrencyStep
      key="currency"
      currency={selectedCurrency}
      onCurrency={setSelectedCurrency}
      name={name}
      onName={setName}
    />,
    <AccountStep
      key="account"
      accountName={accountName}
      onAccountName={setAccountName}
      accountType={accountType}
      onAccountType={setAccountType}
      openingBalance={openingBalance}
      onOpeningBalance={setOpeningBalance}
      currencySymbol={CURRENCIES[selectedCurrency].symbol}
    />,
  ];

  const goBack = () => {
    if (busy || step === 0) return;
    setError(null);
    setStep(step - 1);
  };

  const goNext = () => {
    if (busy) return;
    setError(null);
    if (step === steps.length - 1) void finish();
    else setStep(step + 1);
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <AppBar
            title="Set up Wallnut"
            leading={
              step > 0 ? (
                <Pressable
                  onPress={goBack}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  accessibilityState={{ disabled: busy }}
                  android_ripple={{ color: d.color.ripple, borderless: true }}
                  style={({ pressed }) => ({
                    width: d.size.touchTarget,
                    height: d.size.touchTarget,
                    borderRadius: d.shape.input,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: pressed ? d.color.pressed : 'transparent',
                    opacity: busy ? 0.38 : 1,
                  })}>
                  <Ionicons name="arrow-back" size={d.size.iconToolbar} color={d.color.ink} accessible={false} />
                </Pressable>
              ) : undefined
            }
          />

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingTop: d.space.block,
              paddingBottom: d.space.section,
              gap: layout.sectionGap,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={{ gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.mutedInk }}>
                Step {step + 1} of {steps.length}
              </AppText>
              <ProgressBar progress={((step + 1) / steps.length) * 100} />
            </View>

            {steps[step]}
          </ScrollView>

          <View
            style={{
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: d.color.divider,
              paddingTop: d.space.item,
              paddingBottom: Math.max(insets.bottom, d.space.item),
              gap: d.space.related,
            }}>
            {error ? (
              <View accessibilityRole="alert">
                <InfoBanner
                  tone="negative"
                  title="Couldn’t finish setup"
                  message={`${error} Your entries are still here — try again.`}
                />
              </View>
            ) : null}

            <Button
              label={step === steps.length - 1 ? (busy ? 'Setting up…' : 'Start using Wallnut') : 'Continue'}
              fullWidth
              loading={busy}
              onPress={goNext}
            />

            {step > 0 && step < steps.length - 1 ? (
              <Button
                label="Skip for now"
                variant="ghost"
                fullWidth
                onPress={() => {
                  setError(null);
                  setStep(step + 1);
                }}
              />
            ) : null}

            {step === steps.length - 1 ? (
              <Button
                label="Skip account"
                variant="ghost"
                fullWidth
                disabled={busy}
                onPress={() => {
                  setAccountName('');
                  void finish();
                }}
              />
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function WelcomeStep() {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.item }}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          backgroundColor: d.color.focal,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Ionicons name="wallet-outline" size={d.size.iconRow} color={d.color.onFocal} accessible={false} />
      </View>
      <AppText variant="title" style={{ color: d.color.ink }}>
        Your money, private by default
      </AppText>
      <AppText variant="body" style={{ color: d.color.mutedInk }}>
        Wallnut keeps your ledger on this device. Nothing leaves this phone unless you turn on an AI feature in
        Settings.
      </AppText>
    </View>
  );
}

function CurrencyStep({
  currency,
  onCurrency,
  name,
  onName,
}: {
  currency: CurrencyCode;
  onCurrency: (currency: CurrencyCode) => void;
  name: string;
  onName: (name: string) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.section }}>
      <View style={{ gap: d.space.tight }}>
        <AppText variant="title" style={{ color: d.color.ink }}>
          Set your currency
        </AppText>
        <AppText variant="body" style={{ color: d.color.mutedInk }}>
          Amounts are stored exactly, so they round-trip without losing precision. You can change this later in
          Settings.
        </AppText>
      </View>

      <View style={{ gap: d.space.block }}>
        <View style={{ gap: d.space.item }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Currency
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
              <Chip
                key={code}
                label={`${CURRENCIES[code].symbol} ${code}`}
                selected={currency === code}
                onPress={() => onCurrency(code)}
                accessibilityLabel={`${CURRENCIES[code].name}, ${code}`}
              />
            ))}
          </View>
        </View>

        <Field label="Your name (optional)" value={name} onChangeText={onName} placeholder="Used for the greeting only" />
      </View>
    </View>
  );
}

function AccountStep({
  accountName,
  onAccountName,
  accountType,
  onAccountType,
  openingBalance,
  onOpeningBalance,
  currencySymbol,
}: {
  accountName: string;
  onAccountName: (value: string) => void;
  accountType: AccountType;
  onAccountType: (value: AccountType) => void;
  openingBalance: string;
  onOpeningBalance: (value: string) => void;
  currencySymbol: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const types: AccountType[] = ['bank', 'cash', 'credit_card', 'savings'];
  return (
    <View style={{ gap: d.space.section }}>
      <View style={{ gap: d.space.tight }}>
        <AppText variant="title" style={{ color: d.color.ink }}>
          Add your first account
        </AppText>
        <AppText variant="body" style={{ color: d.color.mutedInk }}>
          Balances are derived from your ledger, starting from this opening balance. You can add more accounts later.
        </AppText>
      </View>

      <View style={{ gap: d.space.block }}>
        <Field label="Account name" value={accountName} onChangeText={onAccountName} placeholder="e.g. Kotak Bank" />

        <View style={{ gap: d.space.item }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Account type
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
            {types.map((type) => (
              <Chip
                key={type}
                label={ACCOUNT_TYPE_LABELS[type]}
                selected={accountType === type}
                onPress={() => onAccountType(type)}
              />
            ))}
          </View>
        </View>

        <Field
          label="Opening balance"
          value={openingBalance}
          onChangeText={onOpeningBalance}
          keyboardType="decimal-pad"
          prefix={currencySymbol}
          placeholder="0"
          money
        />

        {Platform.OS === 'web' ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
            <Ionicons
              name="information-circle-outline"
              size={d.size.iconInline}
              color={d.color.mutedInk}
              accessible={false}
              style={{ marginTop: 1 }}
            />
            <AppText variant="meta" style={{ color: d.color.mutedInk, flex: 1 }}>
              Development note: in the browser the database lives in memory unless SharedArrayBuffer headers are
              active; the Android build persists normally.
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}
