import React from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { toast, useUiStore } from '@/stores/ui.store';

/**
 * The single drawer affordance (DESIGN.md §06): 48×48 leading action on root
 * toolbars and a trailing 48×48 action on pushed Screens. Long-press toggles
 * Privacy Mode so masking stays reachable without adding another toolbar
 * action. Always opens the one root-level overlay drawer.
 */
export function HeaderMenuButton({ size: _size = 20, compact: _compact }: { size?: number; compact?: boolean }) {
  const theme = useTheme();
  const d = theme.design;
  const hideAmounts = useSettingsStore((state) => state.security.hideAmounts);
  const updateSettings = useSettingsStore((state) => state.update);
  void _size;
  void _compact;

  const open = () => {
    const ui = useUiStore.getState();
    if (ui.drawerOpen) ui.closeDrawer();
    else ui.openDrawer();
  };

  return (
    <Pressable
      onPress={open}
      onLongPress={() => {
        const next = !hideAmounts;
        updateSettings('security', { hideAmounts: next });
        toast.show(next ? 'Amounts hidden — long-press again to show' : 'Amounts visible again');
      }}
      delayLongPress={280}
      accessibilityRole="button"
      accessibilityLabel={hideAmounts ? 'Open menu. Amounts are hidden' : 'Open menu'}
      accessibilityHint="Long-press to hide or show amounts"
      accessibilityState={{ checked: hideAmounts }}
      style={({ pressed }) => ({
        width: d.size.touchTarget,
        height: d.size.touchTarget,
        borderRadius: d.shape.input,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: hideAmounts ? d.color.focal : pressed ? d.color.pressed : 'transparent',
      })}>
      <Ionicons name="menu" size={d.size.iconToolbar} color={hideAmounts ? d.color.onFocal : d.color.ink} />
    </Pressable>
  );
}
