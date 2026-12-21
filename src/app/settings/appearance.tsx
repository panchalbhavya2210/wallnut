import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Font from 'expo-font';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { accents, type AccentName } from '@/theme/colors';
import { FONT_OPTIONS, fontOption } from '@/theme/fonts';
import { ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Chip, SettingSwitch } from '@/components/ui/controls';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { getDevicePaletteSeed, type DevicePaletteResult } from '@/services/device-palette/device-palette.service';

/**
 * Appearance — Preferences template (DESIGN.md §08): plain sections directly
 * on the canvas, controls aligned to the page gutter, no nested cards or
 * doubled inner padding. Theme/type changes apply instantly.
 */
function Swatch({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ flex: 1, minWidth: 0, gap: d.space.tight, alignItems: 'center' }}>
      <View
        style={{
          width: '100%',
          height: 32,
          borderRadius: d.shape.input,
          backgroundColor: value,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: d.color.divider,
        }}
      />
      <AppText variant="meta" numberOfLines={1} style={{ color: d.color.mutedInk }}>
        {label}
      </AppText>
    </View>
  );
}

function OptionTile({
  label,
  icon,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 64,
        alignItems: 'center',
        justifyContent: 'center',
        gap: d.space.tight,
        paddingVertical: d.space.item,
        paddingHorizontal: d.space.related,
        borderRadius: d.shape.input,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? d.color.primary : d.color.outline,
        backgroundColor: selected ? d.color.focal : d.color.surface,
        opacity: pressed ? 0.8 : 1,
      })}>
      {icon ? <Ionicons name={icon} size={d.size.iconToolbar} color={selected ? d.color.onFocal : d.color.mutedInk} /> : null}
      <AppText variant="action" style={{ color: selected ? d.color.onFocal : d.color.ink }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export default function AppearanceSettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const appearance = useSettingsStore((state) => state.appearance);
  const updateAppearance = useSettingsStore((state) => state.update);
  const [devicePalette, setDevicePalette] = useState<DevicePaletteResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getDevicePaletteSeed()
      .then((result) => {
        if (!cancelled) setDevicePalette(result);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Load every family (local assets) so the picker can render each name in its
  // own typeface. The app itself only ever loads the active family.
  const [fontsLoaded, setFontsLoaded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const option of FONT_OPTIONS) {
        try {
          await Font.loadAsync(option.modules);
          if (cancelled) return;
          setFontsLoaded((current) => ({ ...current, [option.id]: true }));
        } catch {
          // The name falls back to the active family; the option still applies.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const themeOptions: { value: 'system' | 'light' | 'dark'; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
    { value: 'light', label: 'Light', icon: 'sunny-outline' },
    { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  ];
  const themeLabel = appearance.theme === 'system' ? 'System' : appearance.theme === 'dark' ? 'Dark' : 'Light';
  const accentLabel = accents[appearance.accent as AccentName]?.label ?? appearance.accent;
  const boxy = appearance.cornerStyle === 'boxy';
  const selectedFontId = appearance.fontFamily ?? 'manrope';

  return (
    <ScrollScreen>
      <ScreenHeader title="Appearance" subtitle={`${themeLabel} · ${accentLabel} · ${boxy ? 'Boxy' : 'Round'} corners`} />

      <View style={{ gap: layout.sectionGap }}>
        {/* Preview — one real ledger-style panel with synthetic values */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Preview
          </AppText>
          <View
            style={{
              padding: d.space.block,
              borderRadius: d.shape.panel,
              backgroundColor: d.color.surface,
              gap: d.space.item,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                Income
              </AppText>
              <MoneyText amount={35_000_00} variant="money" tone="positive" />
            </View>
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                Expense
              </AppText>
              <MoneyText amount={-1_820_50} variant="money" tone="negative" />
            </View>
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: d.color.divider }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                Transfer
              </AppText>
              <MoneyText amount={-2_000_00} variant="money" tone="neutral" />
            </View>
            <View style={{ flexDirection: 'row', gap: d.size.chipGap, marginTop: d.space.tight }}>
              <Chip label="Selected" selected />
              <Chip label="Default" />
            </View>
          </View>
        </View>

        {/* Theme */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Theme
          </AppText>
          <View style={{ flexDirection: 'row', gap: d.space.related }}>
            {themeOptions.map((option) => (
              <OptionTile
                key={option.value}
                label={option.label}
                icon={option.icon}
                selected={appearance.theme === option.value}
                accessibilityLabel={`${option.label} theme`}
                onPress={() => updateAppearance('appearance', { theme: option.value })}
              />
            ))}
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            System follows your device setting automatically.
          </AppText>
          {appearance.theme !== 'light' ? (
            <SettingSwitch
              title="AMOLED black"
              subtitle="True-black canvas on OLED screens — cards keep their separation"
              value={appearance.amoled}
              onValueChange={(value) => updateAppearance('appearance', { amoled: value })}
            />
          ) : null}
        </View>

        {/* Primary colour */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Primary colour
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
            {(Object.keys(accents) as AccentName[]).map((name) => {
              const tokens = theme.mode === 'dark' ? accents[name].dark : accents[name].light;
              const selected = appearance.accent === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => {
                    updateAppearance('appearance', { accent: name });
                    toast.show(`${accents[name].label} accent`);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${accents[name].label} accent`}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => ({
                    width: d.size.touchTarget,
                    height: d.size.touchTarget,
                    borderRadius: d.shape.chip,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? d.color.primary : d.color.divider,
                    backgroundColor: selected ? d.color.focal : 'transparent',
                    opacity: pressed ? 0.75 : 1,
                  })}>
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      backgroundColor: tokens.base,
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {accentLabel} · used for buttons, selected states and charts. Income and expense colours never change.
          </AppText>
        </View>

        {/* Semantic colours */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Semantic colours
          </AppText>
          <View style={{ flexDirection: 'row', gap: d.space.related }}>
            <Swatch label="Primary" value={d.color.primary} />
            <Swatch label="Income" value={d.color.income} />
            <Swatch label="Expense" value={d.color.expense} />
            <Swatch label="Warning" value={d.color.warning} />
            <Swatch label="Canvas" value={d.color.canvas} />
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Income, expense and warning are deliberately fixed so financial meaning stays consistent when you switch themes, accents or
            typefaces.
          </AppText>
        </View>

        {/* Shape */}
        <View style={{ gap: d.space.related }}>
          <AppText variant="section" style={{ color: d.color.ink }}>
            Shape
          </AppText>
          <View style={{ flexDirection: 'row', gap: d.space.related }}>
            {(['round', 'boxy'] as const).map((option) => {
              const selected = (appearance.cornerStyle ?? 'round') === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => updateAppearance('appearance', { cornerStyle: option })}
                  accessibilityRole="button"
                  accessibilityLabel={option === 'boxy' ? 'Boxy corners' : 'Round corners'}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 64,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: d.space.related,
                    paddingVertical: d.space.item,
                    borderRadius: d.shape.input,
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? d.color.primary : d.color.outline,
                    backgroundColor: selected ? d.color.focal : d.color.surface,
                    opacity: pressed ? 0.8 : 1,
                  })}>
                  <View
                    style={{
                      width: 44,
                      height: 28,
                      borderRadius: option === 'boxy' ? d.shape.panel : d.shape.focalPanel * 0.65,
                      borderWidth: 1.5,
                      borderColor: selected ? d.color.onFocal : d.color.mutedInk,
                    }}
                  />
                  <AppText variant="action" style={{ color: selected ? d.color.onFocal : d.color.ink }}>
                    {option === 'boxy' ? 'Boxy' : 'Round'}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Boxy uses moderate 8–12 corners on cards, inputs and sheets; circles stay circular.
          </AppText>
        </View>

        {/* Type & motion */}
        <View style={{ gap: d.space.section }}>
          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Typeface
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
              {FONT_OPTIONS.map((option) => {
                const selected = selectedFontId === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => {
                      updateAppearance('appearance', { fontFamily: option.id });
                      toast.show(`${option.label} typeface`);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${option.label} typeface`}
                    accessibilityState={{ selected }}
                    style={({ pressed }) => ({
                      minHeight: d.size.touchTarget,
                      justifyContent: 'center',
                      paddingHorizontal: d.space.item,
                      borderRadius: d.shape.input,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? d.color.primary : d.color.outline,
                      backgroundColor: selected ? d.color.focal : d.color.surface,
                      opacity: pressed ? 0.8 : 1,
                    })}>
                    <AppText
                      style={{
                        fontFamily: fontsLoaded[option.id] ? option.families.semibold : d.type.action.fontFamily,
                        fontSize: d.type.action.fontSize,
                        lineHeight: d.type.action.lineHeight,
                        color: selected ? d.color.onFocal : d.color.ink,
                      }}>
                      {option.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {fontOption(appearance.fontFamily).note} Each family ships four weights and is stored on-device.
            </AppText>
          </View>

          <View style={{ gap: d.space.related }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Text size
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              {(['default', 'large', 'xlarge'] as const).map((scale) => (
                <Chip
                  key={scale}
                  label={scale === 'default' ? 'Default' : scale === 'large' ? 'Large' : 'Extra large'}
                  selected={appearance.fontScale === scale}
                  onPress={() => updateAppearance('appearance', { fontScale: scale })}
                />
              ))}
            </View>
          </View>

          <SettingSwitch
            title="Reduce motion"
            subtitle="Disables chart reveals, count-up numbers and custom movement"
            value={appearance.reduceMotion}
            onValueChange={(value) => updateAppearance('appearance', { reduceMotion: value })}
          />
        </View>

        {/* Advanced */}
        <View style={{ gap: d.space.section }}>
          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              Advanced
            </AppText>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Colour system
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Material 3 tonal"
                selected={appearance.palette === 'material'}
                onPress={() => updateAppearance('appearance', { palette: 'material' })}
              />
              <Chip
                label="Wallnut contract"
                selected={appearance.palette === 'wallnut'}
                onPress={() => updateAppearance('appearance', { palette: 'wallnut' })}
              />
            </View>
            {appearance.palette === 'material' ? (
              <SettingSwitch
                title="Use device colours"
                subtitle={devicePalette?.detail ?? 'Checking device support…'}
                value={appearance.deviceColors}
                onValueChange={(value) => {
                  if (value && devicePalette && !devicePalette.available) {
                    toast.show(devicePalette.detail);
                  }
                  updateAppearance('appearance', { deviceColors: value });
                }}
              />
            ) : null}
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {appearance.palette === 'wallnut'
                ? 'Wallnut contract uses the warm paper canvas, deep petrol primary and pale mint focal tokens.'
                : appearance.deviceColors
                  ? 'Tonal primary and focal roles follow your wallpaper; surfaces stay on the contract canvas.'
                  : `Tonal primary and focal roles derive from the ${accentLabel.toLowerCase()} accent.`}
            </AppText>
          </View>

          <View style={{ gap: d.space.related }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Motion feel
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
              <Chip
                label="Expressive"
                selected={(appearance.motionScheme ?? 'expressive') === 'expressive'}
                onPress={() => updateAppearance('appearance', { motionScheme: 'expressive' })}
              />
              <Chip
                label="Standard"
                selected={appearance.motionScheme === 'standard'}
                onPress={() => updateAppearance('appearance', { motionScheme: 'standard' })}
              />
            </View>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {(appearance.motionScheme ?? 'expressive') === 'expressive'
                ? 'Springy, physical motion for key interactions.'
                : 'Calmer, minimal movement.'}
            </AppText>
          </View>
        </View>

        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Every screen inherits these tokens from the root provider — spacing, type scale, shape, colour roles and motion.
        </AppText>
      </View>
    </ScrollScreen>
  );
}
