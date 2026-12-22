import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useQuery } from '@/hooks/useQuery';
import { useTheme } from '@/theme/theme';
import { Divider, ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, LinkRow, SettingSwitch } from '@/components/ui/controls';
import { InfoBanner } from '@/components/ui/feedback';
import { BottomSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { PinPad } from '@/security/PinPad';
import { PIN_LENGTH, hashPin, verifyPin } from '@/security/pin';
import { useSettingsStore } from '@/stores/settings.store';
import { useLockStore } from '@/stores/lock.store';
import { toast } from '@/stores/ui.store';
import {
  abandonImportBatch,
  deleteAllStagedImportData,
  getStatementDataSummary,
  listStagedImportBatches,
  purgeImportHistory,
} from '@/services/import/staging.service';

const LOCK_TIMEOUT_OPTIONS = [
  { id: '0', label: 'Immediately', subtitle: 'Lock as soon as the app leaves the screen' },
  { id: '1', label: 'After 1 minute' },
  { id: '5', label: 'After 5 minutes' },
  { id: '15', label: 'After 15 minutes' },
];

const NEVER_DONE = [
  'No bank logins or account credentials',
  'No cloud sync or remote backup',
  'No transaction data in logs or crash reports',
  'No third-party analytics or advertising SDKs',
];

function timeoutLabel(minutes: number): string {
  if (minutes <= 0) return 'Immediately';
  if (minutes === 1) return 'After 1 minute';
  return `After ${minutes} minutes`;
}

/**
 * Security & privacy — Preferences template (DESIGN.md §06/§08). App lock is
 * real here: enabling it requires a 4-digit PIN (the fallback), biometrics can
 * be layered on top on devices that support them, and the auto-lock timeout is
 * enforced by the root layout.
 */
export default function SecuritySettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const security = useSettingsStore((state) => state.security);
  const update = useSettingsStore((state) => state.update);
  const pdfTemplates = useSettingsStore((state) => state.statements?.pdfTemplates ?? []);
  const lock = useLockStore((state) => state.lock);
  const [hardware, setHardware] = useState<{ available: boolean; enrolled: boolean; types: string[] } | null>(null);
  const [pinSheet, setPinSheet] = useState<'none' | 'setup' | 'change'>('none');
  const [timeoutSheet, setTimeoutSheet] = useState(false);
  const [statementBusy, setStatementBusy] = useState(false);

  const statementQuery = useQuery(async () => {
    const [summary, staged] = await Promise.all([getStatementDataSummary(), listStagedImportBatches()]);
    return { summary, staged };
  }, []);
  const statementSummary = statementQuery.data?.summary ?? { stagedBatches: 0, stagedDrafts: 0, committedBatches: 0 };
  const statementStaged = statementQuery.data?.staged ?? [];

  const deleteStagedBatch = async (batchId: string, label: string) => {
    const ok = await confirm({
      title: `Delete staged data for ${label}?`,
      message: 'Every staged row and its extracted statement text are deleted. Nothing is added to or removed from your ledger.',
      confirmLabel: 'Delete staged data',
      tone: 'danger',
    });
    if (!ok) return;
    setStatementBusy(true);
    try {
      await abandonImportBatch(batchId);
      toast.show('Staged statement data deleted');
      statementQuery.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the staged data');
    } finally {
      setStatementBusy(false);
    }
  };

  const deleteAllStaged = async () => {
    const ok = await confirm({
      title: 'Delete all staged statement data?',
      message: 'Every staged draft, its extracted text and pending reconciliation metadata are deleted. Nothing is added to or removed from your ledger.',
      confirmLabel: 'Delete all staged data',
      tone: 'danger',
    });
    if (!ok) return;
    setStatementBusy(true);
    try {
      await deleteAllStagedImportData();
      toast.show('Staged statement data deleted');
      statementQuery.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the staged data');
    } finally {
      setStatementBusy(false);
    }
  };

  const deleteLayouts = async () => {
    const ok = await confirm({
      title: 'Delete saved statement layouts?',
      message: 'Saved PDF column layouts are removed. Future PDF statements ask you to confirm the columns again.',
      confirmLabel: 'Delete layouts',
      tone: 'danger',
    });
    if (!ok) return;
    update('statements', { pdfTemplates: [] });
    toast.show('Saved statement layouts deleted');
  };

  const deleteHistory = async () => {
    const ok = await confirm({
      title: 'Delete statement import history?',
      message: 'Completed import batches and their reconciliation metadata are deleted. Transactions you already saved stay in your ledger and keep their imported label.',
      confirmLabel: 'Delete history',
      tone: 'danger',
    });
    if (!ok) return;
    setStatementBusy(true);
    try {
      await purgeImportHistory();
      toast.show('Statement import history deleted');
      statementQuery.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the import history');
    } finally {
      setStatementBusy(false);
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    void (async () => {
      try {
        const LocalAuthentication = await import('expo-local-authentication');
        const [available, enrolled, types] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
          LocalAuthentication.supportedAuthenticationTypesAsync(),
        ]);
        if (!cancelled) {
          setHardware({
            available,
            enrolled,
            types: types.map((type) =>
              type === LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION ? 'Face' : 'Fingerprint',
            ),
          });
        }
      } catch {
        if (!cancelled) setHardware({ available: false, enrolled: false, types: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const disableLock = () => {
    update('security', { appLock: false, biometrics: false, pinHash: null, pinSalt: null });
    useLockStore.getState().unlock();
    toast.show('App lock disabled');
  };

  const enableBiometrics = async (value: boolean) => {
    if (!value) {
      update('security', { biometrics: false });
      return;
    }
    if (Platform.OS === 'web') {
      toast.error('Browsers cannot offer trustworthy biometrics — use the PIN instead.');
      return;
    }
    try {
      const LocalAuthentication = await import('expo-local-authentication');
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm biometrics for Wallnut' });
      if (!result.success) {
        toast.error('Authentication cancelled');
        return;
      }
      update('security', { biometrics: true });
      toast.success('Biometric unlock enabled');
    } catch {
      toast.error('Biometric authentication unavailable');
    }
  };

  const biometricsSwitchVisible = Platform.OS !== 'web' && Boolean(hardware?.available && hardware?.enrolled);

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Security & privacy"
        subtitle="App lock, privacy mode and statement data controls"
      />

      <View style={{ gap: layout.sectionGap }}>
        <InfoBanner
          icon="shield-checkmark-outline"
          tone="accent"
          title="Local-first by design"
          message="Your ledger lives in a SQLite database inside this app. There is no account, no server and no analytics — nothing to leak and nothing to sync."
        />

        <ListGroup title="App lock">
          <SettingSwitch
            title="Require unlock to open Wallnut"
            subtitle={
              security.appLock
                ? security.pinHash
                  ? `PIN set${security.biometrics ? ' · biometrics on' : ''}`
                  : 'No PIN set'
                : 'Locks the app on launch and after time in the background'
            }
            value={security.appLock}
            onValueChange={(value) => {
              if (value) {
                setPinSheet('setup');
              } else {
                disableLock();
              }
            }}
          />
          {security.appLock && biometricsSwitchVisible ? (
            <SettingSwitch
              title="Unlock with biometrics"
              subtitle={`Uses ${hardware?.types.join(' or ') || 'device biometrics'} · PIN always works as fallback`}
              value={security.biometrics}
              onValueChange={enableBiometrics}
            />
          ) : null}
          {security.appLock ? <LinkRow title="Change PIN" onPress={() => setPinSheet('change')} /> : null}
          {security.appLock ? (
            <LinkRow
              title="Lock after leaving the app"
              subtitle={timeoutLabel(security.lockAfterMinutes)}
              onPress={() => setTimeoutSheet(true)}
            />
          ) : null}
          {security.appLock ? (
            <View style={{ paddingVertical: d.space.item }}>
              <Button
                label="Lock now"
                variant="secondary"
                icon="lock-closed-outline"
                onPress={() => {
                  lock();
                  toast.show('Locked');
                }}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          ) : null}
        </ListGroup>

        <ListGroup title="Privacy mode">
          <SettingSwitch
            title="Hide all amounts"
            subtitle="Replace every amount with •••• — the eye toggle on Home flips it quickly"
            value={security.hideAmounts}
            onValueChange={(value) => update('security', { hideAmounts: value })}
          />
        </ListGroup>

        <ListGroup title="Statement imports">
          <View style={{ paddingVertical: d.space.item, gap: d.space.tight }}>
            <AppText variant="row" style={{ color: d.color.ink }}>
              Originals are never kept
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              PDF, OFX and CSV files are read on this device and discarded after extraction. Original files are never
              copied into Wallnut, PDF passwords are never stored or logged, and statement data is never uploaded.
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Staged drafts live only in this app’s database until you confirm or abandon them. They are deleted the
              moment every row is resolved, excluded from backups, and account numbers are dropped from completed
              import metadata.
            </AppText>
          </View>
          <Divider />
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <View style={{ gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                Staged statement data
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {statementSummary.stagedBatches === 0
                  ? 'Nothing staged right now.'
                  : `${statementSummary.stagedDrafts} staged row${statementSummary.stagedDrafts === 1 ? '' : 's'} waiting in ${statementSummary.stagedBatches} statement${statementSummary.stagedBatches === 1 ? '' : 's'}.`}
              </AppText>
            </View>
            {statementStaged.length > 0 ? (
              <View>
                {statementStaged.map((batch, index) => {
                  const label = batch.fileName ?? `${batch.source.toUpperCase()} statement`;
                  return (
                    <React.Fragment key={batch.id}>
                      {index > 0 ? <Divider /> : null}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: d.space.related,
                          paddingVertical: d.space.item,
                        }}>
                        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                          <AppText variant="body" numberOfLines={1} style={{ color: d.color.ink }}>
                            {label}
                          </AppText>
                          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                            {batch.pending} staged row{batch.pending === 1 ? '' : 's'} · delete everything from this import
                          </AppText>
                        </View>
                        <Button
                          label="Delete"
                          variant="ghost"
                          disabled={statementBusy}
                          onPress={() => void deleteStagedBatch(batch.id, label)}
                        />
                      </View>
                    </React.Fragment>
                  );
                })}
              </View>
            ) : null}
            {statementSummary.stagedBatches > 0 ? (
              <Button
                label="Delete all staged data"
                variant="secondary"
                icon="trash-outline"
                disabled={statementBusy}
                onPress={() => void deleteAllStaged()}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
          <Divider />
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <View style={{ gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                Saved PDF layouts
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {pdfTemplates.length === 0
                  ? 'No bank column layouts saved.'
                  : `${pdfTemplates.length} bank layout${pdfTemplates.length === 1 ? '' : 's'}: ${pdfTemplates.map((template) => template.name).join(', ')}.`}
              </AppText>
            </View>
            {pdfTemplates.length > 0 ? (
              <Button
                label="Delete saved layouts"
                variant="secondary"
                icon="trash-outline"
                onPress={() => void deleteLayouts()}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
          <Divider />
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <View style={{ gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                Import history
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {statementSummary.committedBatches === 0
                  ? 'No completed import batches kept.'
                  : `${statementSummary.committedBatches} completed batch${statementSummary.committedBatches === 1 ? '' : 'es'} kept for reconciliation — balances and periods only, no raw statement text.`}
              </AppText>
            </View>
            {statementSummary.committedBatches > 0 ? (
              <Button
                label="Delete import history"
                variant="secondary"
                icon="trash-outline"
                disabled={statementBusy}
                onPress={() => void deleteHistory()}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        </ListGroup>

        <ListGroup title="What Wallnut never does">
          <View style={{ paddingVertical: d.space.item, gap: d.space.item }}>
            {NEVER_DONE.map((line) => (
              <View key={line} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
                <Ionicons
                  name="close-circle-outline"
                  size={d.size.iconRow}
                  color={d.color.mutedInk}
                  accessible={false}
                  style={{ marginTop: 1 }}
                />
                <AppText variant="body" style={{ color: d.color.mutedInk, flex: 1 }}>
                  {line}
                </AppText>
              </View>
            ))}
          </View>
        </ListGroup>

        <ListGroup title="Device storage">
          <View style={{ paddingVertical: d.space.item }}>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              The database file and any receipts you attach are stored in the app's private storage. Uninstalling the app
              removes them; export a backup first if you want a copy.
            </AppText>
          </View>
          <LinkRow
            title="Backup & export"
            subtitle="Open import, export and restore"
            onPress={() => router.push('/data')}
          />
        </ListGroup>
      </View>

      <PinSetupSheet
        mode={pinSheet}
        onClose={() => setPinSheet('none')}
        currentHash={security.pinHash}
        currentSalt={security.pinSalt}
        onSaved={() => {
          setPinSheet('none');
          toast.success('App lock is on');
        }}
      />

      <PickerSheet
        visible={timeoutSheet}
        onClose={() => setTimeoutSheet(false)}
        title="Lock after leaving the app"
        items={LOCK_TIMEOUT_OPTIONS.map((option) => ({ id: option.id, label: option.label, subtitle: option.subtitle }))}
        selectedId={String(security.lockAfterMinutes)}
        onSelect={(item) => {
          update('security', { lockAfterMinutes: Number(item.id) });
          setTimeoutSheet(false);
        }}
      />
    </ScrollScreen>
  );
}

/* ------------------------------- PIN sheet --------------------------------- */

function PinSetupSheet({
  mode,
  onClose,
  currentHash,
  currentSalt,
  onSaved,
}: {
  mode: 'none' | 'setup' | 'change';
  onClose: () => void;
  currentHash: string | null;
  currentSalt: string | null;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const update = useSettingsStore((state) => state.update);
  const [step, setStep] = useState<'current' | 'enter' | 'confirm'>('enter');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = useCallback(() => {
    setStep(mode === 'change' && currentHash ? 'current' : 'enter');
    setPin('');
    setFirstPin('');
    setError('');
    setBusy(false);
  }, [mode, currentHash]);

  useEffect(() => {
    if (mode !== 'none') reset();
  }, [mode, reset]);

  const finish = useCallback(
    async (candidate: string) => {
      setBusy(true);
      try {
        const { hash, salt } = await hashPin(candidate);
        update('security', { appLock: true, pinHash: hash, pinSalt: salt });
        onSaved();
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : 'Could not save the PIN');
        setBusy(false);
      }
    },
    [onSaved, update],
  );

  const complete = useCallback(
    async (candidate: string) => {
      if (step === 'current') {
        let ok = false;
        try {
          ok = await verifyPin(candidate, currentHash, currentSalt);
        } catch {
          ok = false;
        }
        if (!ok) {
          setError('Incorrect current PIN');
          setPin('');
          return;
        }
        setStep('enter');
        setPin('');
        setError('');
        return;
      }
      if (step === 'enter') {
        setFirstPin(candidate);
        setStep('confirm');
        setPin('');
        setError('');
        return;
      }
      if (candidate !== firstPin) {
        setError('PINs did not match — start again');
        setFirstPin('');
        setStep('enter');
        setPin('');
        return;
      }
      await finish(candidate);
    },
    [currentHash, currentSalt, finish, firstPin, step],
  );

  const handleDigit = (digit: string) => {
    setError('');
    const next = `${pin}${digit}`.slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) void complete(next);
  };

  const title = step === 'current' ? 'Enter your current PIN' : step === 'enter' ? 'Choose a 4-digit PIN' : 'Confirm your PIN';

  return (
    <BottomSheet visible={mode !== 'none'} onClose={onClose} title={title}>
      <View style={{ alignItems: 'center', gap: d.space.block, paddingBottom: d.space.block }}>
        <AppText variant="body" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
          {step === 'enter'
            ? 'The PIN is stored as a salted hash on this device — it is never written anywhere else.'
            : step === 'confirm'
              ? 'Enter the same PIN once more.'
              : 'Verify it is you before changing the PIN.'}
        </AppText>
        <View style={{ flexDirection: 'row', gap: d.space.item }}>
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const filled = index < pin.length;
            return (
              <View
                key={index}
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: filled ? d.color.primary : d.color.outline,
                  backgroundColor: filled ? d.color.primary : 'transparent',
                }}
              />
            );
          })}
        </View>
        <AppText
          variant="meta"
          style={{ color: error ? d.color.expense : d.color.mutedInk, minHeight: d.space.roomy, textAlign: 'center' }}
          accessibilityLiveRegion={error ? 'polite' : undefined}>
          {error || ' '}
        </AppText>
        <PinPad onDigit={handleDigit} onBackspace={() => setPin((current) => current.slice(0, -1))} disabled={busy} />
      </View>
    </BottomSheet>
  );
}
