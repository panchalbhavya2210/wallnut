import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText } from './text';
import { Field as InputField } from './primitives';

/**
 * Shared colour picker (DESIGN.md §05/§07): 48 dp touch targets, palette
 * swatches as a neutral grid (colour never sits behind text), plus a custom
 * 6-digit hex field using the contract Field primitive.
 * Used by accounts and categories so colour choices feel identical everywhere.
 */

export const COLOR_CHOICES = [
  '#FF3D8B', '#FF647C', '#FF8FA8', '#F472B6', '#E879F9',
  '#FF9F0A', '#F5B84B', '#FFD60A', '#FFB547',
  '#42D392', '#22C55E', '#6EE7A8', '#5EDBA6', '#14B8A6',
  '#5E9BFF', '#6FB4FF', '#3B82F6', '#8B8CFF', '#B79CFF', '#C4A9FF', '#8B5CF6', '#929AA8',
];

export function ColorField({
  label = 'Colour',
  value,
  onChange,
  hint,
}: {
  label?: string;
  value: string;
  onChange: (color: string) => void;
  hint?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [draft, setDraft] = React.useState(value);

  return (
    <View style={{ gap: d.space.related }}>
      <AppText variant="action" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.tight }}>
        {COLOR_CHOICES.map((choice) => {
          const selected = value.toUpperCase() === choice.toUpperCase();
          return (
            <Pressable
              key={choice}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${choice}`}
              accessibilityState={{ selected }}
              onPress={() => {
                setDraft(choice);
                onChange(choice);
              }}
              style={({ pressed }) => ({
                width: d.size.touchTarget,
                height: d.size.touchTarget,
                borderRadius: d.shape.chip,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: selected ? d.color.primary : 'transparent',
                backgroundColor: selected ? d.color.focal : 'transparent',
                opacity: pressed ? 0.78 : 1,
              })}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: choice,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {selected ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: d.space.related }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <InputField
            label="Custom colour"
            value={draft}
            onChangeText={(next) => {
              setDraft(next);
              const clean = next.trim().replace('#', '');
              if (/^[0-9a-fA-F]{6}$/.test(clean)) onChange(`#${clean.toUpperCase()}`);
            }}
            placeholder="#FF3D8B"
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </View>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: d.shape.input,
            backgroundColor: /^#[0-9a-fA-F]{6}$/.test(value) ? value : d.color.mutedSurface,
            borderWidth: 1,
            borderColor: d.color.divider,
          }}
        />
      </View>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {hint ?? 'Pick a swatch or paste any 6-digit hex. The colour follows this account through lists, charts and analytics.'}
      </AppText>
    </View>
  );
}
