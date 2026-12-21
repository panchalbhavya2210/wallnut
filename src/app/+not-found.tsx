import React from 'react';
import { View } from 'react-native';
import { Link, Stack } from 'expo-router';

import { useTheme } from '@/theme/theme';
import { Screen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/controls';

/**
 * Friendly 404 (DESIGN.md §11 true empty state): one short heading, one
 * useful sentence and one action. Deep links and stale bookmarks land here
 * instead of a developer error page.
 */
export default function NotFoundScreen() {
  const theme = useTheme();
  const d = theme.design;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Screen edges="top">
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: d.space.block,
            paddingVertical: d.space.empty,
          }}>
          <AppText variant="section" accessibilityRole="header" style={{ textAlign: 'center', color: d.color.ink }}>
            This screen doesn’t exist
          </AppText>
          <AppText variant="body" style={{ textAlign: 'center', maxWidth: 320, color: d.color.mutedInk }}>
            The link you followed doesn’t match anything in Wallnut. Your data is untouched — head back and carry on.
          </AppText>
          <Link href="/" asChild>
            <Button label="Go to dashboard" />
          </Link>
        </View>
      </Screen>
    </>
  );
}
