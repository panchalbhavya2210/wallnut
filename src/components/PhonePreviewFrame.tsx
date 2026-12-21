import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { DesignWidthProvider } from '@/hooks/useDesignLayout';

/**
 * Web-only phone viewport (DESIGN.md §03): the web build is the development
 * preview, constrained to a 392 dp phone frame with the rest of the window as
 * a neutral mat. Native platforms render children untouched. The measured
 * frame width feeds `useDesignLayout` so gutters follow the phone, not the mat.
 */
export function PhonePreviewFrame({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const d = theme.design;
  const [frameWidth, setFrameWidth] = useState<number | null>(null);

  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={[styles.outer, { backgroundColor: d.color.mutedSurface }]}>
      <View
        testID="phone-preview-frame"
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.width);
          if (next > 0 && next !== frameWidth) setFrameWidth(next);
        }}
        style={[
          styles.phone,
          {
            backgroundColor: d.color.canvas,
            borderColor: d.color.divider,
          },
        ]}>
        <DesignWidthProvider width={frameWidth}>{children}</DesignWidthProvider>
      </View>
    </View>
  );
}

const PHONE_WIDTH = 392;

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: PHONE_WIDTH,
    overflow: 'hidden',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
});
