import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { ListGroup, ScreenHeader, ScrollScreen } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, SettingSwitch } from '@/components/ui/controls';
import { InfoBanner } from '@/components/ui/feedback';
import { useSettingsStore } from '@/stores/settings.store';
import { syncReminderNotifications, type SyncResult } from '@/services/notifications.service';

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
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
        paddingVertical: d.space.related,
      }}>
      <AppText variant="body" style={{ color: d.color.mutedInk, flexShrink: 1 }}>
        {label}
      </AppText>
      <View style={{ flexShrink: 1 }}>{children}</View>
    </View>
  );
}

/**
 * Reminder notifications — Preferences template (DESIGN.md §06/§08).
 * Wallnut schedules real local notifications at 9:00 on each reminder date —
 * no push service, no network, nothing leaves the device. The same reminders
 * stay visible inside the app.
 */
export default function NotificationSettings() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const notifications = useSettingsStore((state) => state.notifications);
  const update = useSettingsStore((state) => state.update);
  const [sync, setSync] = useState<SyncResult | null>(null);
  const [syncing, setSyncing] = useState(false);

  const runSync = React.useCallback(async () => {
    setSyncing(true);
    try {
      setSync(await syncReminderNotifications());
    } finally {
      setSyncing(false);
    }
  }, []);

  // Re-schedule whenever a category is toggled.
  useEffect(() => {
    // Defer the permission/scheduling pass off the effect body so toggling a
    // switch never causes a synchronous render cascade.
    const timer = setTimeout(() => void runSync(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    notifications.budgetAlerts,
    notifications.recurringReminders,
    notifications.installmentReminders,
    notifications.debtReminders,
    notifications.cardReminders,
    notifications.goalReminders,
    notifications.sharedReminders,
    notifications.dailyReminder,
    notifications.dailyReminderTime,
  ]);

  const toggle = (key: keyof typeof notifications) => (value: boolean) => update('notifications', { [key]: value });
  const dailyStatus = notifications.dailyReminder
    ? sync?.daily
      ? `Scheduled · ${notifications.dailyReminderTime}`
      : 'Not scheduled'
    : 'Off';
  const dailyTone = sync?.daily && notifications.dailyReminder ? 'positive' : notifications.dailyReminder ? 'warning' : 'muted';

  return (
    <ScrollScreen>
      <ScreenHeader title="Notifications" />

      <View style={{ gap: layout.sectionGap }}>
        <InfoBanner
          icon="notifications-outline"
          message="Wallnut posts local notifications at 9:00 on each reminder date, plus a daily check-in at the time you choose. Everything is scheduled on this device — no push service, no network."
        />

        <ListGroup title="Daily check-in">
          <SettingSwitch
            title="Remind me to add expenses"
            subtitle="One quiet nudge a day so today's spending does not get lost"
            value={notifications.dailyReminder}
            onValueChange={toggle('dailyReminder')}
          />
          {notifications.dailyReminder ? (
            <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
              <AppText variant="action" style={{ color: d.color.ink }}>
                Reminder time
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                {['09:00', '18:00', '20:00', '21:00', '22:00'].map((time) => (
                  <Chip
                    key={time}
                    label={time}
                    selected={notifications.dailyReminderTime === time}
                    onPress={() => update('notifications', { dailyReminderTime: time })}
                  />
                ))}
              </View>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                This is a repeating local notification. It does not depend on an internet connection.
              </AppText>
            </View>
          ) : null}
        </ListGroup>

        <ListGroup title="Notify me about">
          <SettingSwitch
            title="Budget alerts"
            subtitle="When a category budget passes 85%"
            value={notifications.budgetAlerts}
            onValueChange={toggle('budgetAlerts')}
          />
          <SettingSwitch
            title="Recurring payments"
            subtitle="Bills and subscriptions, per their reminder setting"
            value={notifications.recurringReminders}
            onValueChange={toggle('recurringReminders')}
          />
          <SettingSwitch
            title="Installments"
            subtitle="Upcoming installment charges"
            value={notifications.installmentReminders}
            onValueChange={toggle('installmentReminders')}
          />
          <SettingSwitch
            title="Debt reminders"
            subtitle="Money you owe coming due"
            value={notifications.debtReminders}
            onValueChange={toggle('debtReminders')}
          />
          <SettingSwitch
            title="Shared money owed"
            subtitle="A quiet nudge when someone has owed you for 2+ weeks (in-app only)"
            value={notifications.sharedReminders}
            onValueChange={toggle('sharedReminders')}
          />
          <SettingSwitch
            title="Credit card due dates"
            subtitle="Cards with a balance and a due date this month"
            value={notifications.cardReminders}
            onValueChange={toggle('cardReminders')}
          />
          <SettingSwitch
            title="Goal deadlines"
            subtitle="Goals approaching their target date"
            value={notifications.goalReminders}
            onValueChange={toggle('goalReminders')}
          />
        </ListGroup>

        <ListGroup
          title="Scheduled"
          footer={
            <AppText variant="meta" style={{ color: d.color.mutedInk, marginTop: d.space.related }}>
              Reminders refresh on every launch and whenever you finish editing a schedule. Nothing here affects your data —
              the same reminders stay visible on Home.
            </AppText>
          }>
          <InfoRow label="Notifications queued">
            <AppText variant="money" style={{ color: d.color.ink }}>
              {sync ? sync.scheduled : '—'}
            </AppText>
          </InfoRow>
          <InfoRow label="Daily check-in">
            <AppText
              variant="action"
              style={{
                color:
                  dailyTone === 'positive'
                    ? d.color.income
                    : dailyTone === 'warning'
                      ? d.color.warning
                      : d.color.mutedInk,
              }}>
              {dailyStatus}
            </AppText>
          </InfoRow>
          {sync && !sync.permission ? (
            <View style={{ paddingVertical: d.space.item }}>
              <InfoBanner
                tone="warning"
                message="Android/iOS still needs permission. Enable notifications for Wallnut in your system settings, then tap refresh."
              />
            </View>
          ) : null}
          <View style={{ paddingVertical: d.space.item }}>
            <Button
              label={syncing ? 'Refreshing…' : 'Refresh reminders'}
              variant="secondary"
              onPress={() => void runSync()}
              disabled={syncing}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        </ListGroup>
      </View>
    </ScrollScreen>
  );
}
