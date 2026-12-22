import { asc, desc, eq } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { sandboxScenarios, type SandboxScenario } from '@/db/schema';
import { getAccountGroupsSummary, listAccounts } from '@/services/accounts.service';
import { getPeriodSummary } from '@/services/analytics.service';
import { listBudgets } from '@/services/budgets.service';
import { listCategories, rootCategoryId } from '@/services/categories.service';
import { getGoalsProgress } from '@/services/goals.service';
import { monthlyInstallmentBurden } from '@/services/installments.service';
import { listRecurring, monthlyEquivalent } from '@/services/recurring.service';
import { notifyDbChanged } from '@/stores/db.store';
import { useSettingsStore } from '@/stores/settings.store';
import { getPeriodRange, toISODate } from '@/utils/date';
import { createId } from '@/utils/id';
import {
  budgetMonthlyEquivalent,
  SANDBOX_EVENT_INFO,
  type SandboxBaseline,
  type SandboxEvent,
  type SandboxEventType,
} from '@/utils/sandbox';

/**
 * Financial Sandbox service — reads the real financial position to build the
 * baseline for the pure simulation engine, and persists scenario configurations
 * separately from the ledger (`sandbox_scenarios`). Nothing here ever writes a
 * transaction: the sandbox only reads and projects.
 */

export interface SandboxScenarioRecord {
  id: string;
  name: string;
  events: SandboxEvent[];
  createdAt: number;
  updatedAt: number;
}

export interface SandboxDetail {
  baseline: SandboxBaseline;
  scenario: SandboxScenarioRecord;
}

const VALID_EVENT_TYPES = new Set(Object.keys(SANDBOX_EVENT_INFO) as SandboxEventType[]);

function sanitizeEvent(raw: unknown): SandboxEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const type = value.type as SandboxEventType;
  if (!VALID_EVENT_TYPES.has(type)) return null;
  const amount = Math.round(Number(value.amount ?? 0));
  if (!Number.isFinite(amount)) return null;
  const startMonth = Math.max(0, Math.min(119, Math.round(Number(value.startMonth ?? 0))));
  const rawDuration = value.durationMonths;
  const durationMonths =
    rawDuration === null || rawDuration === undefined || rawDuration === 0
      ? null
      : Math.max(1, Math.min(120, Math.round(Number(rawDuration))));
  const oneTimeAmount =
    value.oneTimeAmount === null || value.oneTimeAmount === undefined
      ? undefined
      : Math.max(0, Math.round(Number(value.oneTimeAmount) || 0));
  return {
    id: typeof value.id === 'string' && value.id.trim() ? value.id.trim() : createId('sev'),
    type,
    amount,
    startMonth,
    durationMonths,
    ...(oneTimeAmount !== undefined ? { oneTimeAmount } : {}),
  };
}

function sanitizeEvents(raw: unknown): SandboxEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: SandboxEvent[] = [];
  for (const entry of raw) {
    const sanitized = sanitizeEvent(entry);
    if (sanitized) events.push(sanitized);
  }
  return events.slice(0, 30);
}

function parseStoredEvents(raw: string): SandboxEvent[] {
  try {
    return sanitizeEvents(JSON.parse(raw));
  } catch {
    return [];
  }
}

function toRecord(row: SandboxScenario): SandboxScenarioRecord {
  return {
    id: row.id,
    name: row.name,
    events: parseStoredEvents(row.events),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Current financial position used as the baseline:
 *  • starting cash = spendable balances (bank/cash/savings/wallet included in totals)
 *  • net worth = canonical net worth (accounts + receivables − payables)
 *  • monthly income = active recurring income schedules (falls back to the
 *    six-month historical average when no income schedule exists)
 *  • fixed expenses = active recurring expense schedules (subscriptions are a
 *    labelled subset, never added twice) + active installment EMIs
 *  • variable spending = monthly equivalent of budgets whose categories are not
 *    already covered by a recurring expense schedule (prevents double counting)
 *  • planned savings = required monthly goal contributions
 *  • investment contributions = recurring transfers into investment accounts
 */
export async function getSandboxBaseline(now = new Date()): Promise<SandboxBaseline> {
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const emergencyReserve = Math.max(0, Math.round(useSettingsStore.getState().finance.emergencyReserve ?? 0));

  const [accounts, summary, recurring, installmentBurden, budgets, categories, goals] = await Promise.all([
    listAccounts(),
    getAccountGroupsSummary(),
    listRecurring(false),
    monthlyInstallmentBurden(),
    listBudgets(),
    listCategories(),
    getGoalsProgress(),
  ]);

  const startingCash = accounts
    .filter(
      (account) =>
        account.includeInTotalBalance &&
        (account.type === 'bank' || account.type === 'cash' || account.type === 'savings' || account.type === 'wallet'),
    )
    .reduce((sum, account) => sum + account.currentBalance, 0);

  const activeRecurring = recurring.filter((item) => item.isActive);
  let monthlyIncome = 0;
  let recurringExpenses = 0;
  let subscriptions = 0;
  let investmentContributions = 0;
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const recurringExpenseRoots = new Set<string>();

  for (const item of activeRecurring) {
    const monthly = monthlyEquivalent(item.amount, item.frequency, item.interval);
    if (item.type === 'income') {
      monthlyIncome += monthly;
    } else if (item.type === 'expense') {
      recurringExpenses += monthly;
      if (item.isSubscription) subscriptions += monthly;
      if (item.categoryId) {
        const category = categoryById.get(item.categoryId);
        if (category) recurringExpenseRoots.add(rootCategoryId(category, categoryById));
      }
    } else if (item.type === 'transfer' && item.autoPost) {
      const destination = accounts.find((account) => account.id === item.transferAccountId);
      if (destination && destination.type === 'investment') investmentContributions += monthly;
    }
  }

  if (monthlyIncome <= 0) {
    // No recurring income schedule: use the last six months' average income.
    const range = getPeriodRange('6m', { monthStartDay, anchor: now });
    const summary6m = await getPeriodSummary({ range });
    monthlyIncome = Math.max(0, Math.round(summary6m.totals.income / 6));
  }

  const todayISO = toISODate(now);
  let budgetSpending = 0;
  for (const budget of budgets) {
    if (budget.isArchived) continue;
    if (budget.endDate && budget.endDate < todayISO) continue;
    const category = budget.categoryId ? categoryById.get(budget.categoryId) : undefined;
    const root = category ? rootCategoryId(category, categoryById) : null;
    if (root && recurringExpenseRoots.has(root)) continue; // already counted as a recurring expense
    budgetSpending += budgetMonthlyEquivalent({
      amount: budget.amount,
      period: budget.period,
      startDate: budget.startDate,
      endDate: budget.endDate,
    });
  }

  const plannedSavings = goals.reduce(
    (sum, goal) => sum + (!goal.isComplete && goal.requiredMonthly ? Math.max(0, goal.requiredMonthly) : 0),
    0,
  );

  return {
    startingCash: Math.round(startingCash),
    startingNetWorth: Math.round(summary.netWorth),
    monthlyIncome: Math.round(monthlyIncome),
    fixedExpenses: Math.round(recurringExpenses + installmentBurden),
    subscriptions: Math.round(subscriptions),
    budgetSpending: Math.round(budgetSpending),
    plannedSavings: Math.round(plannedSavings),
    investmentContributions: Math.round(investmentContributions),
    emergencyReserve,
  };
}

export async function listSandboxScenarios(): Promise<SandboxScenarioRecord[]> {
  const db = getDb();
  const rows = await db.select().from(sandboxScenarios).orderBy(desc(sandboxScenarios.updatedAt), asc(sandboxScenarios.name));
  return rows.map(toRecord);
}

export async function getSandboxScenario(id: string): Promise<SandboxScenarioRecord | null> {
  const db = getDb();
  const rows = await db.select().from(sandboxScenarios).where(eq(sandboxScenarios.id, id)).limit(1);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function getSandboxDetail(id: string): Promise<SandboxDetail | null> {
  const [baseline, scenario] = await Promise.all([getSandboxBaseline(), getSandboxScenario(id)]);
  return scenario ? { baseline, scenario } : null;
}

export async function createSandboxScenario(input: { name: string; events: SandboxEvent[] }): Promise<SandboxScenarioRecord> {
  const db = getDb();
  const name = input.name.trim();
  if (!name) throw new Error('Give this scenario a name.');
  const events = sanitizeEvents(input.events);
  const now = Date.now();
  const row: SandboxScenario = {
    id: createId('sbx'),
    name,
    events: JSON.stringify(events),
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(sandboxScenarios).values(row);
  notifyDbChanged(['sandbox']);
  return toRecord(row);
}

export async function updateSandboxScenario(
  id: string,
  patch: { name?: string; events?: SandboxEvent[] },
): Promise<SandboxScenarioRecord> {
  const db = getDb();
  const current = await getSandboxScenario(id);
  if (!current) throw new Error('Scenario not found.');
  const name = patch.name === undefined ? current.name : patch.name.trim();
  if (!name) throw new Error('Give this scenario a name.');
  const events = patch.events === undefined ? current.events : sanitizeEvents(patch.events);
  const updatedAt = Date.now();
  await db
    .update(sandboxScenarios)
    .set({ name, events: JSON.stringify(events), updatedAt })
    .where(eq(sandboxScenarios.id, id));
  notifyDbChanged(['sandbox']);
  return { ...current, name, events, updatedAt };
}

export async function deleteSandboxScenario(id: string): Promise<void> {
  const db = getDb();
  await db.delete(sandboxScenarios).where(eq(sandboxScenarios.id, id));
  notifyDbChanged(['sandbox']);
}
