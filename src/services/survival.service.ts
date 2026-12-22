import { isAccessibleCashAccount, listAccounts } from '@/services/accounts.service';
import { getCategoryMonthlyTrends } from '@/services/analytics.service';
import { listCategories, rootCategoryId } from '@/services/categories.service';
import { listDebts } from '@/services/debts.service';
import { listInstallments } from '@/services/installments.service';
import { listRecurring, monthlyEquivalent } from '@/services/recurring.service';
import { useSettingsStore } from '@/stores/settings.store';
import { addDays, toISODate } from '@/utils/date';
import {
  computeSurvivalPlan,
  defaultSurvivalBucket,
  SURVIVAL_BUCKETS,
  type SurvivalBucket,
  type SurvivalCategoryInput,
  type SurvivalResult,
} from '@/utils/survival';

/**
 * Financial Survival Mode service.
 *
 * Builds the monthly baseline without future employment income:
 *  • accessible liquid cash = spendable account balances shared with the
 *    Financial Sandbox (`isAccessibleCashAccount`, includeInTotalBalance);
 *    investments, insurance, liabilities and unused credit limits are excluded
 *  • category monthly estimates = max(historical 3-cycle average minus
 *    installment EMIs, scheduled recurring cost) + active scheduled costs, so a
 *    recurring bill is never double-counted against historical spending
 *  • mandatory monthly payments = active installment EMIs + open borrowed debts
 *    due within the next 30 days, including overdue (always essential)
 *  • categories are classified essential / flexible / discretionary with
 *    deterministic defaults and user overrides stored in settings.survival
 * All calculations run in the pure engine in `utils/survival.ts`.
 */

export interface SurvivalCategoryView {
  categoryId: string | null;
  storageKey: string;
  name: string;
  color: string | null;
  icon: string | null;
  monthlyAmount: number;
  bucket: SurvivalBucket;
  defaultBucket: SurvivalBucket;
  isOverride: boolean;
  scheduledMonthly: number;
  historicalMonthly: number;
  installmentMonthly: number;
}

export interface SurvivalAccessibleAccount {
  id: string;
  name: string;
  balance: number;
  color: string | null;
}

export interface SurvivalReport {
  plan: SurvivalResult;
  categories: SurvivalCategoryView[];
  startingCash: number;
  accessibleAccounts: SurvivalAccessibleAccount[];
  mandatoryMonthly: number;
  installmentMonthly: number;
  debtDueMonthly: number;
  excludedInvestments: number;
  historicalMonths: number;
}

function rawCategoryKey(categoryId: string | null): string {
  return categoryId ?? '__uncategorised__';
}

export async function getSurvivalReport(now = new Date()): Promise<SurvivalReport> {
  const monthStartDay = useSettingsStore.getState().general.monthStartDay;
  const settings = useSettingsStore.getState().survival;

  const [accounts, recurring, installments, openDebts, categories, trends] = await Promise.all([
    listAccounts(),
    listRecurring(false),
    listInstallments(),
    listDebts(),
    listCategories(),
    getCategoryMonthlyTrends({ months: 4, monthStartDay, anchor: now, grouping: 'exact' }),
  ]);

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const accessibleAccounts: SurvivalAccessibleAccount[] = accounts
    .filter((account) => isAccessibleCashAccount(account))
    .map((account) => ({
      id: account.id,
      name: account.name,
      balance: account.currentBalance,
      color: account.color ?? null,
    }));
  const startingCash = Math.max(
    0,
    accessibleAccounts.reduce((sum, account) => sum + account.balance, 0),
  );
  const excludedInvestments = accounts
    .filter((account) => account.type === 'investment')
    .reduce((sum, account) => sum + account.currentBalance, 0);

  /* ------------------ Scheduled recurring & installment costs --------------- */
  const scheduledByCategory = new Map<string, number>();
  for (const item of recurring) {
    if (item.isPaused || !item.isActive || item.type !== 'expense') continue;
    const key = rawCategoryKey(item.categoryId);
    scheduledByCategory.set(
      key,
      (scheduledByCategory.get(key) ?? 0) + monthlyEquivalent(item.amount, item.frequency, item.interval),
    );
  }

  const installmentByCategory = new Map<string, number>();
  let installmentMonthly = 0;
  for (const plan of installments) {
    if (!plan.isActive || plan.postedCount >= plan.totalCount) continue;
    const amount = Math.max(0, plan.installmentAmount);
    installmentMonthly += amount;
    const key = rawCategoryKey(plan.categoryId);
    installmentByCategory.set(key, (installmentByCategory.get(key) ?? 0) + amount);
  }

  // Open borrowed debts due within the next 30 days, including overdue ones,
  // are treated as mandatory payments this month.
  const debtLimitISO = toISODate(addDays(now, 30));
  const debtDueMonthly = openDebts
    .filter(
      (debt) =>
        debt.direction === 'borrowed' &&
        debt.dueDate !== null &&
        debt.dueDate <= debtLimitISO,
    )
    .reduce((sum, debt) => sum + Math.max(0, debt.remaining), 0);
  const mandatoryMonthly = Math.round(installmentMonthly + debtDueMonthly);

  /* ----------------------- Historical category averages -------------------- */
  const historicalByCategory = new Map<
    string,
    { categoryId: string | null; name: string; color: string | null; icon: string | null; average: number }
  >();
  for (const row of trends.rows) {
    const key = rawCategoryKey(row.categoryId);
    const completed = [row.totals[0] ?? 0, row.totals[1] ?? 0, row.totals[2] ?? 0];
    const average = completed.reduce((sum, value) => sum + value, 0) / 3;
    historicalByCategory.set(key, {
      categoryId: row.categoryId,
      name: row.name,
      color: row.color,
      icon: row.icon,
      average,
    });
  }

  /* -------------------------- Build category views ------------------------- */
  const keys = new Set<string>([
    ...historicalByCategory.keys(),
    ...scheduledByCategory.keys(),
    ...installmentByCategory.keys(),
  ]);
  const overrides = settings.categoryBuckets ?? {};
  const views: SurvivalCategoryView[] = [];
  for (const key of keys) {
    const historical = historicalByCategory.get(key);
    const leaf = historical?.categoryId ? categoryById.get(historical.categoryId) : undefined;
    const root = leaf ? categoryById.get(rootCategoryId(leaf, categoryById)) ?? leaf : undefined;
    const scheduled = Math.round(scheduledByCategory.get(key) ?? 0);
    const installment = Math.round(installmentByCategory.get(key) ?? 0);
    const historicalAverage = Math.round(historical?.average ?? 0);
    const variable = Math.max(0, historicalAverage - scheduled - installment);
    const monthlyAmount = scheduled + variable;
    if (monthlyAmount <= 0) continue; // installment-only rows are covered by mandatoryMonthly
    const displayName = leaf?.name ?? historical?.name ?? 'Uncategorised';
    const rootName = leaf ? (root?.name ?? leaf.name) : (historical?.name ?? null);
    const defaultBucket = defaultSurvivalBucket(displayName, rootName);
    const overrideBucket = overrides[key];
    const isOverride =
      (overrideBucket === 'essential' || overrideBucket === 'flexible' || overrideBucket === 'discretionary') &&
      SURVIVAL_BUCKETS.includes(overrideBucket);
    views.push({
      categoryId: historical?.categoryId ?? leaf?.id ?? null,
      storageKey: key,
      name: displayName,
      color: leaf?.color ?? historical?.color ?? null,
      icon: leaf?.icon ?? historical?.icon ?? null,
      monthlyAmount,
      bucket: isOverride ? (overrideBucket as SurvivalBucket) : defaultBucket,
      defaultBucket,
      isOverride,
      scheduledMonthly: scheduled,
      historicalMonthly: historicalAverage,
      installmentMonthly: installment,
    });
  }
  views.sort((a, b) => b.monthlyAmount - a.monthlyAmount || a.name.localeCompare(b.name));

  const categoryInputs: SurvivalCategoryInput[] = views.map((view) => ({
    categoryId: view.categoryId,
    name: view.name,
    color: view.color,
    icon: view.icon,
    monthlyAmount: view.monthlyAmount,
    bucket: view.bucket,
  }));

  const plan = computeSurvivalPlan({
    startingCash,
    categories: categoryInputs,
    mandatoryMonthly,
    profile: settings.profile,
    customFlexiblePct: settings.customFlexiblePct,
    customDiscretionaryPct: settings.customDiscretionaryPct,
    now,
    horizonDays: 365,
  });

  return {
    plan,
    categories: views,
    startingCash,
    accessibleAccounts,
    mandatoryMonthly,
    installmentMonthly: Math.round(installmentMonthly),
    debtDueMonthly: Math.round(debtDueMonthly),
    excludedInvestments: Math.round(excludedInvestments),
    historicalMonths: 3,
  };
}
