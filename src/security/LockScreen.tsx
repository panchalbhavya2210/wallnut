import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { useSettingsStore } from '@/stores/settings.store';
import { useLockStore } from '@/stores/lock.store';
import { PIN_LENGTH, verifyPin } from './pin';
import { PinPad } from './PinPad';

/**
 * Full-screen lock overlay (DESIGN.md §11). Opaque surface shown instead of
 * the app whenever the lock is engaged; unlocking keeps the app mounted
 * underneath, so no screen state is lost. No amount is rendered while locked.
 * Biometrics are attempted once when available, with the PIN as the
 * always-available fallback.
 */
export function LockScreen() {
  const theme = useTheme();
  const d = theme.design;
  const security = useSettingsStore((state) => state.security);
  const unlock = useLockStore((state) => state.unlock);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const attemptedRef = useRef(false);

  const tryBiometrics = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web') return false;
    try {
      const LocalAuthentication = await import('expo-local-authentication');
      const [available, enrolled] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
      ]);
      const usable = available && enrolled;
      setBiometricsAvailable(usable);
      if (!usable) return false;
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Wallnut' });
      if (result.success) {
        unlock();
        return true;
      }
    } catch {
      setBiometricsAvailable(false);
    }
    return false;
  }, [unlock]);

  // One automatic attempt per lock, then the PIN pad takes over.
  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;
    if (security.biometrics) void tryBiometrics();
  }, [security.biometrics, tryBiometrics]);

  const submit = useCallback(
    async (candidate: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const ok = await verifyPin(candidate, security.pinHash, security.pinSalt);
        if (ok) {
          unlock();
          return;
        }
        setError('Incorrect PIN — try again');
        setPin('');
      } catch {
        setError('Could not verify PIN — try again');
        setPin('');
      } finally {
        setBusy(false);
      }
    },
    [busy, security.pinHash, security.pinSalt, unlock],
  );

  const handleDigit = (digit: string) => {
    setError('');
    const next = `${pin}${digit}`.slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) void submit(next);
  };

  const mark =
    theme.mode === 'dark'
      ? require('../../assets/images/logo-mark-dark.png')
      : require('../../assets/images/logo-mark-light.png');

  const hasPin = Boolean(security.pinHash);

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: d.color.canvas, zIndex: 100 }]}>
      <View style={{ alignItems: 'center', gap: d.space.related }}>
        <Image source={mark} style={{ width: 64, height: 64 }} resizeMode="contain" />
        <AppText variant="title" accessibilityRole="header" style={{ color: d.color.ink }}>
          Wallnut is locked
        </AppText>
        <AppText variant="body" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
          {hasPin ? 'Enter your PIN to continue' : 'Unlock to continue'}
        </AppText>
      </View>

      {hasPin ? (
        <View style={{ alignItems: 'center', gap: d.space.item }}>
          <View style={{ flexDirection: 'row', gap: d.space.item }} accessible accessibilityLabel={`${pin.length} of ${PIN_LENGTH} PIN digits entered`}>
            {Array.from({ length: PIN_LENGTH }).map((_, index) => {
              const filled = index < pin.length;
              return (
                <View
                  key={index}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    borderWidth: 1.5,
                    borderColor: filled ? d.color.primary : d.color.outline,
                    backgroundColor: filled ? d.color.primary : 'transparent',
                  }}
                />
              );
            })}
          </View>
          <AppText
            variant="meta"
            accessibilityLiveRegion="polite"
            style={{ minHeight: 18, color: error ? d.color.expense : d.color.mutedInk }}>
            {error || ' '}
          </AppText>
        </View>
      ) : null}

      {hasPin ? (
        <PinPad
          onDigit={handleDigit}
          onBackspace={() => setPin((current) => current.slice(0, -1))}
          disabled={busy}
        />
      ) : null}

      <View style={{ alignItems: 'center', gap: d.space.related }}>
        {Platform.OS !== 'web' && security.biometrics && biometricsAvailable ? (
          <Pressable
            onPress={() => void tryBiometrics()}
            accessibilityRole="button"
            accessibilityLabel="Unlock with biometrics"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.space.related,
              minHeight: d.size.touchTarget,
              paddingHorizontal: d.space.item,
              borderRadius: d.shape.input,
              backgroundColor: pressed ? d.color.pressed : 'transparent',
            })}>
            <Ionicons name="finger-print-outline" size={d.size.iconRow} color={d.color.primary} />
            <AppText variant="action" style={{ color: d.color.primary }}>
              Unlock with biometrics
            </AppText>
          </Pressable>
        ) : null}
        {!hasPin ? <Button label="Unlock" onPress={unlock} style={{ minWidth: 160 }} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 32,
    padding: 24,
  },
});
