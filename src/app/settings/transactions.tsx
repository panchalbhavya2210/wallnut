import React from 'react';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { LinkRow, SettingSwitch } from '@/components/ui/controls';
import { useSettingsStore } from '@/stores/settings.store';

/**
 * Transaction preferences — Preferences template (DESIGN.md §06/§08):
 * plain grouped switch rows with automation destinations as link rows.
 */
export default function TransactionSettings() {
  const layout = useDesignLayout();
  const transactions = useSettingsStore((state) => state.transactions);
  const update = useSettingsStore((state) => state.update);

  return (
    <ScrollScreen>
      <ScreenHeader title="Transactions" />

      <ListGroup title="List behaviour" style={{ marginBottom: layout.sectionGap }}>
        <SettingSwitch
          title="Group by date"
          subtitle="Show today and yesterday headers with daily totals"
          value={transactions.groupByDate}
          onValueChange={(value) => update('transactions', { groupByDate: value })}
        />
        <SettingSwitch
          title="Show category icons"
          subtitle="Colour-coded icon tiles in the list"
          value={transactions.showIcons}
          onValueChange={(value) => update('transactions', { showIcons: value })}
        />
        <SettingSwitch
          title="Confirm before deleting"
          subtitle="Swipe-to-delete asks first"
          value={transactions.confirmDeletion}
          onValueChange={(value) => update('transactions', { confirmDeletion: value })}
        />
      </ListGroup>

      <ListGroup title="Entry" style={{ marginBottom: layout.sectionGap }}>
        <SettingSwitch
          title="Remember merchant"
          subtitle="Prefill the merchant from your recent activity"
          value={transactions.rememberMerchant}
          onValueChange={(value) => update('transactions', { rememberMerchant: value })}
        />
        <SettingSwitch
          title="Smart dates"
          subtitle="Default new entries to today, yesterday when backfilling"
          value={transactions.smartDate}
          onValueChange={(value) => update('transactions', { smartDate: value })}
        />
      </ListGroup>

      <ListGroup title="Review" style={{ marginBottom: layout.sectionGap }}>
        <SettingSwitch
          title="Flag imported transactions"
          subtitle="Imports land in the review queue until you approve them"
          value={transactions.autoReviewImports}
          onValueChange={(value) => update('transactions', { autoReviewImports: value })}
        />
        <SettingSwitch
          title="Flag unusually large expenses"
          subtitle="Anything far above your average is surfaced for review"
          value={transactions.flagLargeExpenses}
          onValueChange={(value) => update('transactions', { flagLargeExpenses: value })}
        />
      </ListGroup>

      <ListGroup title="Automation">
        <LinkRow
          title="Transaction rules"
          subtitle="Categorise and flag new transactions automatically"
          value="Manage"
          onPress={() => router.push('/rules')}
        />
        <LinkRow
          title="Quick templates"
          subtitle="Reusable one-tap transactions"
          value="Manage"
          onPress={() => router.push('/templates')}
        />
      </ListGroup>
    </ScrollScreen>
  );
}
