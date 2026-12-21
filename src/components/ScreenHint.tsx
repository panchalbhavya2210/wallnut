import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { useSettingsStore } from '@/stores/settings.store';
import { AppText } from './ui/text';

/**
 * First-visit explainer.
 *
 * Shown once per screen/feature (dismissal is stored in settings), it says what
 * the screen is for and what the user can actually do there — the in-app
 * equivalent of onboarding, without a modal parade. Uses the focal tint role.
 */
export function ScreenHint({ id, message }: { id: string; message: string }) {
  const theme = useTheme();
  const d = theme.design;
  const dismissed = useSettingsStore((state) => state.hints.dismissed);
  const update = useSettingsStore((state) => state.update);
  if (dismissed.includes(id)) return null;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: d.space.item,
        paddingLeft: d.space.block,
        paddingVertical: d.space.item,
        paddingRight: d.space.tight,
        borderRadius: d.shape.panel,
        backgroundColor: d.color.focal,
        marginBottom: d.space.section,
      }}>
      <Ionicons name="bulb-outline" size={d.size.iconInline} color={d.color.onFocal} style={{ marginTop: 3 }} />
      <AppText variant="body" style={{ flex: 1, color: d.color.onFocal }}>
        {message}
      </AppText>
      <Pressable
        onPress={() => update('hints', { dismissed: [...useSettingsStore.getState().hints.dismissed, id] })}
        accessibilityRole="button"
        accessibilityLabel="Dismiss hint"
        style={({ pressed }) => ({
          width: d.size.touchTarget,
          height: d.size.touchTarget,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: d.shape.input,
          backgroundColor: pressed ? d.color.ripple : 'transparent',
        })}>
        <Ionicons name="close" size={d.size.iconRow} color={d.color.onFocal} />
      </Pressable>
    </View>
  );
}
