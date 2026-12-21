import React, { createContext, useContext, useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

import { layoutForWidth, type DesignLayout } from '@/theme/design';

/**
 * Measured width of the app viewport. On web the build runs inside a 392 dp
 * `PhonePreviewFrame`; this context carries that real width so gutters and
 * pair decisions follow the reference phone rather than the desktop window
 * behind the mat (§03). Native platforms have no provider and use the window.
 */
export const DesignWidthContext = createContext<number | null>(null);

export function DesignWidthProvider({ width, children }: { width: number | null; children: React.ReactNode }) {
  return React.createElement(DesignWidthContext.Provider, { value: width }, children);
}

/**
 * DESIGN.md §03 responsive layout metrics for the measured window.
 * Recomputes on rotation, split screen and window resize.
 */
export function useDesignLayout(widthOverride?: number): DesignLayout {
  const { width } = useWindowDimensions();
  const contextWidth = useContext(DesignWidthContext);
  const measured = widthOverride ?? (contextWidth && contextWidth > 0 ? contextWidth : width);
  return useMemo(() => layoutForWidth(measured), [measured]);
}
