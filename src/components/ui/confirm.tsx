import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { useTheme } from '@/theme/theme';
import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';
import { BottomSheet } from '@/components/ui/sheets';

/**
 * Imperative confirmation sheet (DESIGN.md §07).
 *
 *   const ok = await confirm({ title: 'Delete transaction?', tone: 'danger' });
 *
 * Rendered once in the root layout so every screen gets consistent, safe
 * destructive actions. The caller names the affected object and supplies an
 * explicit destructive verb; cancel is always the safe path.
 */

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
}

interface ConfirmState {
  visible: boolean;
  options: ConfirmOptions | null;
  resolver: ((value: boolean) => void) | null;
  open: (options: ConfirmOptions, resolver: (value: boolean) => void) => void;
  close: (value: boolean) => void;
}

const useConfirmStore = create<ConfirmState>((set, get) => ({
  visible: false,
  options: null,
  resolver: null,
  open: (options, resolver) => set({ visible: true, options, resolver }),
  close: (value) => {
    const { resolver } = get();
    resolver?.(value);
    set({ visible: false, resolver: null });
  },
}));

export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    useConfirmStore.getState().open(options, resolve);
  });
}

export function ConfirmHost() {
  const theme = useTheme();
  const d = theme.design;
  const { visible, options, close } = useConfirmStore();
  // Keep options mounted during the closing animation.
  const [cached, setCached] = useState<ConfirmOptions | null>(null);
  useEffect(() => {
    if (options) setCached(options);
  }, [options]);

  const current = options ?? cached;
  if (!current) return null;

  return (
    <BottomSheet visible={visible} onClose={() => close(false)} maxHeightRatio={0.5}>
      <View style={{ gap: d.space.item, paddingBottom: d.space.related }} accessibilityRole="alert">
        <AppText variant="title" style={{ color: d.color.ink }}>
          {current.title}
        </AppText>
        {current.message ? (
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            {current.message}
          </AppText>
        ) : null}
        <View style={{ flexDirection: 'row', gap: d.space.related, marginTop: d.space.item, flexWrap: 'wrap' }}>
          <Button
            label={current.cancelLabel ?? 'Cancel'}
            variant="secondary"
            onPress={() => close(false)}
            style={{ flexGrow: 1, flexBasis: 120 }}
          />
          <Button
            label={current.confirmLabel ?? 'Confirm'}
            variant={current.tone === 'danger' ? 'danger' : 'primary'}
            onPress={() => close(true)}
            style={{ flexGrow: 1, flexBasis: 120 }}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

/** Small helper used by list rows: a pressed state without the default opacity flash. */
export function PressableRow({
  children,
  onPress,
  onLongPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: object;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        style,
        pressed ? { backgroundColor: d.color.pressed, borderRadius: d.shape.input } : null,
      ]}>
      {children}
    </Pressable>
  );
}

export const confirmStyles = StyleSheet.create({
  hidden: { display: 'none' },
});
