import { getSqlite } from '@/db/client';
import { listMerchantAliases } from '@/services/merchant.service';
import { listRecurring, updateRecurring } from '@/services/recurring.service';
import { addMonths, toISODate } from '@/utils/date';
import {
  computeSubscriptionIntelligence,
  type SubscriptionCharge,
  type SubscriptionIntelligence,
  type SubscriptionSchedule,
} from '@/utils/subscriptions';

/**
 * Subscription intelligence service — loads the recurring schedules and the
 * ledger charges they should be compared against, then hands both to the pure
 * engine in `utils/subscriptions.ts`.
 *
 * On-ledger only: nothing leaves the device and no catalog price is fetched.
 * Writes go through `updateRecurring`, so balances, notifications and every
 * other recurring surface stay in sync.
 */

export async function getSubscriptionIntelligence(now = new Date()): Promise<SubscriptionIntelligence> {
  const [recurring, aliases] = await Promise.all([listRecurring(true), listMerchantAliases()]);
  const subscriptions = recurring.filter((item) => item.isSubscription && item.type === 'expense' && item.isActive);

  const schedules: SubscriptionSchedule[] = subscriptions.map((item) => ({
    id: item.id,
    merchant: item.merchant,
    amount: item.amount,
    frequency: item.frequency,
    interval: item.interval,
    isPaused: item.isPaused,
    nextDate: item.nextDate,
    accountId: item.accountId,
    categoryId: item.categoryId,
  }));

  if (schedules.length === 0) {
    return computeSubscriptionIntelligence({ schedules: [], charges: [], aliases, now });
  }

  const sqlite = getSqlite();
  const cutoff = toISODate(addMonths(now, -24));
  const ids = schedules.map((item) => item.id);
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await sqlite.getAllAsync<{
    id: string;
    merchant: string | null;
    amount: number;
    date: string;
    recurring_id: string | null;
  }>(
    `SELECT id, merchant, amount, date, recurring_id
     FROM transactions
     WHERE type = 'expense' AND is_transfer = 0 AND (date >= ? OR recurring_id IN (${placeholders}))
     ORDER BY date ASC, created_at ASC, id ASC`,
    [cutoff, ...ids],
  );

  const charges: SubscriptionCharge[] = rows.map((row) => ({
    id: row.id,
    merchant: row.merchant,
    amount: Number(row.amount),
    date: row.date,
    recurringId: row.recurring_id,
  }));

  return computeSubscriptionIntelligence({
    schedules,
    charges,
    aliases: aliases.map((alias) => ({ pattern: alias.pattern, displayName: alias.displayName })),
    now,
  });
}

/** Updates the schedule's expected amount to match a newer (or corrected) charge. */
export async function updateSubscriptionAmount(id: string, amountMinor: number): Promise<void> {
  const magnitude = Math.abs(Math.round(amountMinor));
  if (!Number.isFinite(magnitude) || magnitude <= 0) throw new Error('Enter an amount.');
  await updateRecurring(id, { amount: magnitude });
}

export async function setSubscriptionPaused(id: string, paused: boolean): Promise<void> {
  await updateRecurring(id, { isPaused: paused });
}

export async function untrackSubscription(id: string): Promise<void> {
  await updateRecurring(id, { isSubscription: false });
}
