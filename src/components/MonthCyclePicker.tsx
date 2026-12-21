import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Chip } from '@/components/ui/controls';
import { AppText } from '@/components/ui/text';
import { PickerSheet } from '@/components/ui/sheets';
import { useTheme } from '@/theme/theme';
import { monthCycleBuckets } from '@/utils/date';

/**
 * Month-on-month cycle picker (DESIGN.md §04/§08): a pill showing the cycle
 * ("October 2026") that opens a sheet listing the current cycle and the ones
 * before it. `value` is the offset in cycles back from the current one (0 =
 * this cycle); a "This cycle" chip resets whenever a past cycle is selected.
 * Shared by the Category trends page and the category detail MoM card.
 */
export function MonthCyclePicker({
  monthStartDay,
  value,
  onChange,
  label,
  cycles = 25,
}: {
  monthStartDay: number;
  value: number;
  onChange: (offset: number) => void;
  /** Cycle name shown on the pill, e.g. "October 2026". */
  label: string;
  cycles?: number;
}) {
  const theme = useTheme();
  const d = theme.design;
  const [open, setOpen] = useState(false);

  const options = useMemo(() => {
    const buckets = monthCycleBuckets(new Date(), cycles, monthStartDay);
    return buckets
      .slice()
      .reverse()
      .map((bucket, index) => ({
        id: String(index),
        label: bucket.fullLabel,
        subtitle: index === 0 ? 'This cycle' : undefined,
      }));
  }, [cycles, monthStartDay]);

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: d.size.chipGap }}>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Change month — ${label}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: d.space.tight,
            minHeight: d.size.touchTarget,
            paddingHorizontal: d.space.item,
            borderRadius: d.shape.chip,
            borderWidth: 1,
            borderColor: d.color.outline,
            backgroundColor: pressed ? d.color.pressed : d.color.surface,
          })}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            {label}
          </AppText>
          <Ionicons name="chevron-down" size={d.size.iconInline} color={d.color.mutedInk} />
        </Pressable>
        {value > 0 ? <Chip label="This cycle" size="sm" onPress={() => onChange(0)} /> : null}
      </View>

      <PickerSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="View month"
        items={options}
        selectedId={String(value)}
        onSelect={(item) => {
          onChange(Number(item.id));
          setOpen(false);
        }}
      />
    </>
  );
}
