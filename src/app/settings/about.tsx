import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Card, ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { useQuery } from '@/hooks/useQuery';
import { getSqlite } from '@/db/client';
import { attachmentsStorageBytes } from '@/services/attachments.service';
import { formatCount } from '@/utils/format';

const ROADMAP = [
  { label: 'Bank SMS import (Android)', detail: 'Bank SMS parsing feeds the same import pipeline CSV uses.' },
  { label: 'XLSX & PDF statements', detail: 'Additional import sources, same normalise → validate → dedupe path.' },
];

function DataRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: d.space.item,
        minHeight: d.size.touchTarget,
        paddingVertical: d.space.item,
      }}>
      <AppText variant="body" style={{ color: d.color.mutedInk, flexShrink: 1 }}>
        {label}
      </AppText>
      <AppText variant="money" style={{ color: d.color.ink }}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * About — Preferences template (DESIGN.md §06/§08): version and local-first
 * privacy statement, real on-device counts, and credits. No decorative
 * metrics or fake claims.
 */
export default function AboutSettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();

  const stats = useQuery(async () => {
    const sqlite = getSqlite();
    const row = await sqlite.getFirstAsync<{ transactions: number; accounts: number; categories: number; budgets: number }>(
      `SELECT
        (SELECT count(*) FROM transactions) AS transactions,
        (SELECT count(*) FROM accounts) AS accounts,
        (SELECT count(*) FROM categories) AS categories,
        (SELECT count(*) FROM budgets) AS budgets`,
    );
    const bytes = await attachmentsStorageBytes();
    return {
      transactions: Number(row?.transactions ?? 0),
      accounts: Number(row?.accounts ?? 0),
      categories: Number(row?.categories ?? 0),
      budgets: Number(row?.budgets ?? 0),
      attachmentBytes: bytes,
    };
  }, []);

  return (
    <ScrollScreen>
      <ScreenHeader title="About Wallnut" />

      <View style={{ gap: layout.sectionGap }}>
        <Card style={{ gap: d.space.block }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.block }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: d.shape.panel,
                backgroundColor: d.color.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppText variant="title" style={{ color: d.color.onPrimary }}>
                W
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
              <AppText variant="title" style={{ color: d.color.ink }}>
                Wallnut
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Version {Constants.expoConfig?.version ?? '1.0.0'} · local-first personal finance
              </AppText>
            </View>
          </View>
          <AppText variant="body" style={{ color: d.color.mutedInk }}>
            Wallnut turns raw transactions into financial intelligence without asking for a login, a server, or your data.
            Everything — accounts, budgets, goals, debts, analytics — is computed locally from a SQLite ledger on this device.
          </AppText>
        </Card>

        <ListGroup title="Your data">
          <DataRow label="Transactions" value={formatCount(stats.data?.transactions ?? 0)} />
          <DataRow label="Accounts" value={formatCount(stats.data?.accounts ?? 0)} />
          <DataRow label="Categories" value={formatCount(stats.data?.categories ?? 0)} />
          <DataRow label="Budgets" value={formatCount(stats.data?.budgets ?? 0)} />
          <DataRow
            label="Receipts on disk"
            value={stats.data ? `${(stats.data.attachmentBytes / 1024 / 1024).toFixed(2)} MB` : '—'}
          />
        </ListGroup>

        <ListGroup title="Built with">
          <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
            <AppText variant="body" style={{ color: d.color.mutedInk }}>
              React Native · Expo SDK · expo-router · SQLite (expo-sqlite) · Drizzle ORM · Zustand · Reanimated ·
              react-native-svg
            </AppText>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Integer minor-unit accounting, tabular numerals, and a hand-tuned dark/light theme. No web fonts are fetched at
              runtime — Inter ships inside the app.
            </AppText>
          </View>
        </ListGroup>

        <ListGroup title="Roadmap">
          <View style={{ paddingVertical: d.space.item, gap: d.space.item }}>
            {ROADMAP.map((item) => (
              <View key={item.label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.related }}>
                <Ionicons
                  name="construct-outline"
                  size={d.size.iconRow}
                  color={d.color.mutedInk}
                  accessible={false}
                  style={{ marginTop: 1 }}
                />
                <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                  <AppText variant="row" style={{ color: d.color.ink }}>
                    {item.label}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    {item.detail}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </ListGroup>

        <AppText variant="meta" style={{ color: d.color.mutedInk, textAlign: 'center' }}>
          Made for one person: you.
        </AppText>
      </View>
    </ScrollScreen>
  );
}
