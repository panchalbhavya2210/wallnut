import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { AppText, MoneyText } from './ui/text';
import { Card, IconName, Row } from './ui/layout';
import { Button, ProgressBar } from './ui/controls';
import { BottomSheet } from './ui/sheets';
import { MetricPanel } from './ui/primitives';
import { EmptyState, LoadingBlock } from './ui/feedback';
import { BarChart, FlowBars, LineChart, MiniLineChart } from './charts';
import { Gauge } from './Gauge';
import { PeriodPill } from './PeriodPicker';
import { useChartColors } from '@/hooks/useChartColors';
import { useChartSettings } from '@/hooks/useChartSettings';
import { useQuery as useBaseQuery, type QueryOptions } from '@/hooks/useQuery';
import { PRIVACY_MASK, useMoney } from '@/hooks/useMoney';
import { useTimeCurrency } from '@/hooks/useTimeCurrency';
import { workTimeForAmount } from '@/utils/time-currency';
import { useTodayKey } from '@/hooks/useToday';
import { useSettingsStore } from '@/stores/settings.store';
import type { DbDomain } from '@/stores/db.store';

/** Domain scopes shared by financial dashboard widget queries. */
const WIDGET_SCOPES: DbDomain[] = [
  'transactions',
  'accounts',
  'categories',
  'budgets',
  'debts',
  'recurring',
  'investments',
  'goals',
  'shared',
  'merchants',
];

/** Widget queries subscribe only to financial domains (not settings/rules/tags). */
function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = [], options: QueryOptions = {}) {
  return useBaseQuery(fn, deps, { scopes: WIDGET_SCOPES, ...options });
}
import { getPeriodRange, daysInRange, formatDayMonth, previousRange, type PeriodPreset } from '@/utils/date';
import { percentageChange, formatPercent } from '@/utils/money';
import { shortCategoryLabel } from '@/utils/format';
import {
  getAccountBalanceTrend,
  getAccountScopeSummary,
  getCategoryBreakdown,
  getCategoryMonthlyTrends,
  getDailySpendingStats,
  getLargestExpenses,
  getNetWorthChanges,
  getNetWorthSummary,
  getNetWorthTrend,
  getPeriodSummary,
  getRecentLedgerTransactions,
  getSpendingVelocity,
  getTopMerchants,
  getTrend,
} from '@/services/analytics.service';
import { getBudgetProgressList } from '@/services/budgets.service';
import { getGoalsProgress } from '@/services/goals.service';
import { getSafeToSpend } from '@/services/safe-to-spend.service';
import { getDebtOverview } from '@/services/debts.service';
import { getSubscriptionSummary, getUpcoming } from '@/services/recurring.service';
import { getFinancialHealth, getReminders } from '@/services/reports.service';
import { getReviewQueue } from '@/services/review.service';
import { isSpendable } from '@/services/accounts.service';
import { getSurvivalReport } from '@/services/survival.service';
import type { DashboardWidget } from '@/db/schema';

/**
 * Dashboard widget registry. Each widget is independent: it reads its own
 * configuration (period/accounts/categories) and queries the database directly,
 * so one global filter never silently changes every card.
 */

export interface WidgetConfig {
  period?: PeriodPreset;
  accountIds?: string[];
  categoryIds?: string[];
  showAverage?: boolean;
  showGrid?: boolean;
  chart?: 'line' | 'bar' | 'area';
  compactNumbers?: boolean;
}

export interface WidgetProps {
  widget: DashboardWidget;
  config: WidgetConfig;
  onNavigate: (href: string) => void;
  editing?: boolean;
  /** Only the first visible eligible large summary gets focal styling. */
  focal?: boolean;
}

export interface WidgetDefinition {
  type: string;
  title: string;
  description: string;
  icon: IconName;
  defaultWidth: 'full' | 'half';
  defaultHeight: 'compact' | 'medium' | 'tall';
  Component: React.FC<WidgetProps>;
}

/* ------------------------------- Shared shell ------------------------------- */

export function WidgetCard({
  title,
  subtitle,
  actionLabel,
  onAction,
  children,
  onPress,
  right,
}: {
  title?: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
  onPress?: () => void;
  /** @deprecated focal styling lives in MetricPanel; cards never use gradients. */
  bare?: boolean;
  /** Extra header content (period pill, toggles). */
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  const d = theme.design;
  const header = title ? (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: d.space.item,
        gap: d.space.related,
      }}>
      <View style={{ flex: 1, gap: d.space.micro }}>
        <AppText variant="section" style={{ color: d.color.ink }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={{ minHeight: d.size.touchTarget, justifyContent: 'center' }}>
          <AppText variant="action" style={{ color: d.color.primary }}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  ) : right ? (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: d.space.related }}>{right}</View>
  ) : null;

  const body = (
    <Pressable onPress={onPress} disabled={!onPress}>
      {children}
    </Pressable>
  );

  return (
    <Card style={{ gap: 0 }}>
      {header}
      {body}
    </Card>
  );
}

function WidgetEmpty({ message, icon }: { message: string; icon?: IconName }) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ paddingVertical: d.space.section, alignItems: 'center', gap: d.space.related }}>
      <Ionicons name={icon ?? 'analytics-outline'} size={d.size.iconRow} color={d.color.mutedInk} />
      <AppText variant="meta" style={{ textAlign: 'center', maxWidth: 240, color: d.color.mutedInk }}>
        {message}
      </AppText>
    </View>
  );
}

function WidgetLoading() {
  return <LoadingBlock />;
}

function useWidgetPeriod(config: WidgetConfig): PeriodPreset {
  const defaultPeriod = useSettingsStore((state) => state.dashboard.defaultPeriod);
  return config.period ?? defaultPeriod;
}

function useRange(config: WidgetConfig) {
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const period = useWidgetPeriod(config);
  const todayKey = useTodayKey();
  // todayKey keeps the range fresh across midnight without changing the
  // period/monthStartDay semantics.
  return React.useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay, todayKey]);
}

/* ------------------------------- Money widgets ------------------------------ */

const NetWorthWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate, focal }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const defaultPeriod = useSettingsStore((state) => state.dashboard.defaultPeriod);
  const updateSettings = useSettingsStore((state) => state.update);
  const scopeAccountId = config.accountIds?.[0] ?? null;
  const period: PeriodPreset = config.period ?? defaultPeriod;
  const todayKey = useTodayKey();
  const range = React.useMemo(() => getPeriodRange(period, { monthStartDay }), [period, monthStartDay, todayKey]);
  const granularity: 'day' | 'week' | 'month' = React.useMemo(() => {
    const days = daysInRange(range);
    return days <= 45 ? 'day' : days <= 200 ? 'week' : 'month';
  }, [range]);

  const { data, loading } = useQuery(async () => {
    if (scopeAccountId) {
      const [scope, trend] = await Promise.all([
        getAccountScopeSummary(scopeAccountId, monthStartDay),
        getAccountBalanceTrend(scopeAccountId, range, granularity),
      ]);
      return { summary: null, scope, trend };
    }
    const [summary, trend] = await Promise.all([getNetWorthSummary(), getNetWorthTrend(range, granularity)]);
    return { summary, scope: null, trend };
  }, [monthStartDay, scopeAccountId, range.start.getTime(), range.end.getTime(), granularity], { cacheKey: 'widget.netWorth', name: 'widget.netWorth' });

  const periodControl = (
    <PeriodPill
      value={period}
      monthStartDay={monthStartDay}
      onChange={(next) => updateSettings('dashboard', { defaultPeriod: next })}
    />
  );

  if (loading || !data) {
    return (
      <WidgetCard title={scopeAccountId ? 'Account balance' : 'Net Worth'} right={periodControl}>
        <WidgetLoading />
      </WidgetCard>
    );
  }

  const scoped = data.scope;
  const balance = scoped ? scoped.balance : (data.summary?.netWorth ?? 0);
  const trend = data.trend;
  const opening = trend[0]?.value ?? balance;
  const change = balance - opening;
  const changePercent = opening !== 0 ? (change / Math.abs(opening)) * 100 : null;
  const trendLabel =
    period === 'thisMonth' || period === 'lastMonth' ? 'vs last month' : period === 'thisYear' ? 'this year' : `vs ${trend[0]?.label ?? 'period start'}`;
  const deltaText = `${change >= 0 ? '+' : '−'}${money.format(Math.abs(change), { compact: true })}${
    changePercent !== null ? ` (${Math.abs(changePercent).toFixed(1)}%)` : ''
  } ${trendLabel}`;
  const title = scoped ? (scoped.account?.name ?? 'Account') : 'Net worth';
  const assetsText = scoped
    ? `${scoped.account?.type?.replace('_', ' ') ?? 'Account'}${trend.length > 1 ? ` · ${trend[0]?.label ?? ''} – ${trend[trend.length - 1]?.label ?? ''}` : ''}`
    : `Assets ${money.format(data.summary?.assetsTotal ?? 0, { compact: true })} · Liabilities ${money.format(Math.abs(data.summary?.liabilitiesTotal ?? 0), { compact: true })}`;
  const openAccounts = () => onNavigate(scoped?.account ? `/account/${scoped.account.id}` : '/accounts');

  if (focal) {
    return (
      <MetricPanel
        variant="focal"
        label={title}
        value={<AppText variant="display" style={{ color: d.color.onFocal }}>{money.format(balance)}</AppText>}
        qualifier={deltaText}
        supporting={<AppText variant="body" style={{ color: d.color.onFocal }}>{assetsText}</AppText>}
        linkLabel="View accounts"
        onLink={openAccounts}
        testID="net-worth-focal"
      />
    );
  }

  return (
    <WidgetCard title={title} right={periodControl} onPress={openAccounts}>
      <View style={{ gap: d.space.related }}>
        <MoneyText amount={balance} variant="metric" tone="neutral" showSign={false} />
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {deltaText}
        </AppText>
        {widget.height === 'tall' && trend.length > 1 ? (
          <View style={{ marginTop: d.space.tight }} accessible accessibilityLabel="Balance trend for the selected period">
            <MiniLineChart
              points={trend.map((point) => ({
                key: point.key,
                label: point.label,
                fullLabel: point.fullLabel,
                value: point.value,
              }))}
              height={62}
              color={theme.chart.series[0]}
            />
          </View>
        ) : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {assetsText}
        </AppText>
      </View>
    </WidgetCard>
  );
};

const SafeToSpendWidget: React.FC<WidgetProps> = ({ config, onNavigate, focal }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const emergencyReserve = useSettingsStore((state) => state.finance.emergencyReserve);
  const scopedAccountId = config.accountIds?.[0] ?? null;
  const { data, loading } = useQuery(
    () => getSafeToSpend(monthStartDay, emergencyReserve),
    [monthStartDay, emergencyReserve],
    { cacheKey: 'widget.safeToSpend', name: 'widget.safeToSpend' },
  );
  const [calcOpen, setCalcOpen] = React.useState(false);
  if (loading || !data) {
    return (
      <WidgetCard title="Safe to spend">
        <WidgetLoading />
      </WidgetCard>
    );
  }

  const boundary =
    data.nextIncomeDate && data.nextIncomeLabel
      ? `Until ${data.nextIncomeLabel} · ${formatDayMonth(new Date(data.nextIncomeDate))}`
      : `For the next ${data.days} days`;
  const allRows: { label: string; amount: number; kind: 'balance' | 'add' | 'deduct' }[] = [
    { label: 'Available cash', amount: data.available, kind: 'balance' },
    { label: 'Confirmed expected income', amount: data.expectedIncome, kind: 'add' },
    { label: 'Emergency reserve', amount: data.emergencyReserve, kind: 'deduct' },
    { label: 'Upcoming bills', amount: data.upcomingBills, kind: 'deduct' },
    { label: 'Credit-card payments due', amount: data.creditCardObligations, kind: 'deduct' },
    { label: 'Planned savings', amount: data.plannedSavings, kind: 'deduct' },
    { label: 'Budget commitments', amount: data.budgetCommitments, kind: 'deduct' },
  ];
  const rows = allRows.filter((row) => row.kind === 'balance' || row.amount > 0);

  const calculationSheet = (
    <BottomSheet visible={calcOpen} onClose={() => setCalcOpen(false)} title="Safe to spend calculation">
      <View style={{ gap: d.space.section }}>
        <View style={{ gap: d.space.micro }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            {scopedAccountId ? 'All accounts' : 'All accounts'}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {scopedAccountId ? 'Commitments cannot honor single-account scope — showing All accounts.' : 'Every included account and commitment.'}
          </AppText>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {boundary}
          </AppText>
        </View>
        <View>
          {rows.map((row, index) => (
            <Row
              key={row.label}
              justify="space-between"
              style={{
                minHeight: 48,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: d.color.divider,
              }}>
              <AppText variant="body" style={{ color: d.color.mutedInk }}>
                {row.label}
              </AppText>
              <MoneyText
                amount={row.kind === 'deduct' ? -Math.abs(row.amount) : row.amount}
                variant="money"
                tone="neutral"
                showSign={row.kind !== 'balance'}
              />
            </Row>
          ))}
          <Row justify="space-between" style={{ minHeight: 56, borderTopWidth: 1, borderTopColor: d.color.outline }}>
            <AppText variant="row" style={{ color: d.color.ink }}>
              Safe to spend
            </AppText>
            <MoneyText amount={data.safe} variant="title" tone={data.safe < 0 ? 'negative' : 'neutral'} showSign={false} />
          </Row>
          <Row justify="space-between" style={{ minHeight: 40 }}>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              Per day for {data.days} day{data.days === 1 ? '' : 's'}
            </AppText>
            <MoneyText amount={data.perDay} variant="money" tone="neutral" showSign={false} />
          </Row>
        </View>
        <Button
          label="Open budgets"
          variant="secondary"
          onPress={() => {
            setCalcOpen(false);
            onNavigate('/budgets');
          }}
        />
      </View>
    </BottomSheet>
  );

  if (focal) {
    return (
      <>
        <MetricPanel
          variant="focal"
          label={scopedAccountId ? 'Safe to spend · All accounts' : 'Safe to spend'}
          value={<AppText variant="display" style={{ color: d.color.onFocal }}>{money.format(data.safe)}</AppText>}
          qualifier={boundary}
          supporting={
            <View style={{ gap: d.space.tight }}>
              <AppText variant="body" style={{ color: d.color.onFocal }}>
                ≈ {money.format(data.perDay)} per day
              </AppText>
              {data.safe <= 0 ? (
                <AppText variant="meta" style={{ color: d.color.onFocal }}>
                  Emergency reserve and commitments cover your available cash for this period.
                </AppText>
              ) : null}
            </View>
          }
          linkLabel="View calculation"
          onLink={() => setCalcOpen(true)}
          testID="safe-to-spend-focal"
        />
        {calculationSheet}
      </>
    );
  }

  return (
    <>
      <WidgetCard title="Safe to spend" subtitle={boundary} actionLabel="View calculation" onAction={() => setCalcOpen(true)} onPress={() => setCalcOpen(true)}>
        <View style={{ gap: d.space.related }}>
          <MoneyText amount={data.safe} variant="metric" tone={data.safe < 0 ? 'negative' : 'neutral'} showSign={false} />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            ≈ {money.format(data.perDay)} per day · {scopedAccountId ? 'All accounts' : 'All accounts'}
          </AppText>
        </View>
      </WidgetCard>
      {calculationSheet}
    </>
  );
};

const TotalBalanceWidget: React.FC<WidgetProps> = ({ config, onNavigate }) => {  const money = useMoney();
  const scopeAccountId = config.accountIds?.[0] ?? null;
  const { data, loading } = useQuery(() => getNetWorthSummary(config.accountIds), [config.accountIds?.join(',')], { cacheKey: 'widget.netWorthSummary', name: 'widget.netWorthSummary' });
  if (loading || !data) return <WidgetCard title="Total balance"><WidgetLoading /></WidgetCard>;
  const liquid = data.accounts
    .filter((account) => account.includeInTotalBalance && isSpendable(account.type))
    .reduce((sum, account) => sum + account.currentBalance, 0);
  const count = data.accounts.filter((account) => account.includeInTotalBalance).length;
  return (
    <WidgetCard title="Total balance" actionLabel="Accounts" onAction={() => onNavigate('/accounts')} onPress={() => onNavigate('/accounts')}>
      <AppText variant="numericMedium">{money.format(liquid)}</AppText>
      <AppText variant="caption" tone="muted" style={{ marginTop: 4 }}>
        {scopeAccountId ? 'This account' : `Across ${count} account${count === 1 ? '' : 's'}`}
      </AppText>
    </WidgetCard>
  );
};

const QuickActionsWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const actions: { label: string; icon: IconName; href: string }[] = [
    { label: 'Add expense', icon: 'add', href: '/transaction/new?type=expense' },
    { label: 'Add income', icon: 'arrow-down', href: '/transaction/new?type=income' },
    { label: 'Transfer', icon: 'swap-horizontal', href: '/transaction/new?type=transfer' },
    { label: 'Import', icon: 'cloud-upload-outline', href: '/data' },
  ];
  return (
    <Card style={{ paddingVertical: d.space.item }}>
      <Row gap="sm" align="stretch">
        {actions.map((action) => (
          <Pressable
            key={action.label}
            onPress={() => onNavigate(action.href)}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            android_ripple={{ color: d.color.ripple, borderless: true }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 72,
              alignItems: 'center',
              justifyContent: 'center',
              gap: d.space.tight,
              opacity: pressed ? 0.72 : 1,
            })}>
            <View
              style={{
                width: d.size.touchTarget,
                height: d.size.touchTarget,
                borderRadius: d.shape.input,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: d.color.mutedSurface,
              }}>
              <Ionicons name={action.icon} size={d.size.iconToolbar} color={d.color.ink} />
            </View>
            <AppText variant="action" style={{ color: d.color.ink }} numberOfLines={1}>
              {action.label}
            </AppText>
          </Pressable>
        ))}
      </Row>
    </Card>
  );
};

const IncomeExpenseWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const range = useRange(config);
  const { data, loading } = useQuery(
    async () => {
      const [summary, trend] = await Promise.all([
        getPeriodSummary({ range, accountIds: config.accountIds }),
        getTrend({ range, accountIds: config.accountIds }),
      ]);
      return { summary, trend };
    },
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
  );
  if (loading || !data) {
    return (
      <WidgetCard title="Cash flow">
        <WidgetLoading />
      </WidgetCard>
    );
  }
  const { totals, previous } = data.summary;

  if (totals.income === 0 && totals.expenses === 0) {
    return (
      <WidgetCard title="Cash flow">
        <WidgetEmpty message="No income or spending recorded in this period." icon="swap-vertical-outline" />
      </WidgetCard>
    );
  }

  const incomeSeries = data.trend.points.map((point) => point.income);
  const expenseSeries = data.trend.points.map((point) => point.expense);
  const incomeChange = percentageChange(totals.income, previous.income);
  const expenseChange = percentageChange(totals.netExpense, previous.netExpense);

  return (
    <WidgetCard title="Cash flow" onPress={() => onNavigate('/reports/cashflow')}>
      <View style={{ flexDirection: 'row', gap: d.space.item }}>
        <FlowTile
          label="Income"
          amount={totals.income}
          tone="positive"
          icon="arrow-down"
          change={incomeChange}
          series={incomeSeries}
          showBars={widget.height !== 'compact'}
        />
        <FlowTile
          label="Expenses"
          amount={-totals.netExpense}
          tone="negative"
          icon="arrow-up"
          change={expenseChange}
          changeInverts
          series={expenseSeries}
          showBars={widget.height !== 'compact'}
        />
      </View>
      {widget.height !== 'compact' ? (
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: d.space.item,
          paddingTop: d.space.item,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: d.color.divider,
        }}>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Saved
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
          <MoneyText amount={totals.savings} variant="money" tone="positive-negative" showSign />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {formatPercent(totals.savingsRate, 0)} of income
          </AppText>
        </View>
      </View>
      ) : null}
    </WidgetCard>
  );
};

/** One half of the cash-flow card: label, amount, change pill and a mini chart. */
function FlowTile({
  label,
  amount,
  tone,
  icon,
  change,
  changeInverts,
  series,
  showBars = true,
}: {
  label: string;
  amount: number;
  tone: 'positive' | 'negative';
  icon: IconName;
  change: number | null;
  changeInverts?: boolean;
  series: number[];
  showBars?: boolean;
}) {
  const theme = useTheme();
  const d = theme.design;
  const color = tone === 'positive' ? d.color.income : d.color.expense;
  // More spending is not "good", so the expense pill flips its colour.
  const improving = change === null ? null : changeInverts ? change <= 0 : change >= 0;
  const changeTone = improving === null ? 'muted' : improving ? 'positive' : 'negative';

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        gap: d.space.related,
        padding: d.space.item,
        borderRadius: d.shape.input,
        backgroundColor: tone === 'positive' ? d.color.incomeSoft : d.color.expenseSoft,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: d.shape.chip,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: color,
          }}>
          <Ionicons name={icon} size={d.size.iconInline} color={tone === 'positive' ? d.color.onIncome : d.color.onExpense} />
        </View>
        <AppText variant="action" style={{ color: d.color.ink }}>
          {label}
        </AppText>
      </View>
      <MoneyText amount={amount} variant="money" tone="neutral" absolute showSign={false} numberOfLines={1} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: d.space.related }}>
        {change !== null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.micro }}>
            <Ionicons name={change >= 0 ? 'arrow-up' : 'arrow-down'} size={12} color={improving ? d.color.income : d.color.expense} />
            <AppText variant="meta" style={{ color: changeTone === 'positive' ? d.color.income : changeTone === 'negative' ? d.color.expense : d.color.mutedInk }}>
              {formatPercent(Math.abs(change), 1)}
            </AppText>
          </View>
        ) : (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            new
          </AppText>
        )}
        {showBars ? <MiniBars values={series} color={`${color}88`} /> : null}
      </View>
    </View>
  );
}

/** Tiny bar series for the cash-flow tiles (spending/income shape at a glance). */
function MiniBars({ values, color, height = 26 }: { values: number[]; color: string; height?: number }) {
  const max = Math.max(1, ...values.map((value) => Math.abs(value)));
  const visible = values.slice(-12);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height, flexShrink: 1 }}>
      {visible.map((value, index) => (
        <View
          key={index}
          style={{
            width: 3,
            borderRadius: 1.5,
            height: Math.max(2, (Math.abs(value) / max) * height),
            backgroundColor: color,
          }}
        />
      ))}
    </View>
  );
}

const SpendingTotalWidget: React.FC<WidgetProps> = ({ config, onNavigate }) => {
  const money = useMoney();
  const range = useRange(config);
  const { data, loading } = useQuery(() => getPeriodSummary({ range, accountIds: config.accountIds }), [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')], { cacheKey: 'widget.periodSummary', name: 'widget.periodSummary' });
  if (loading || !data) return <WidgetCard title="Spending"><WidgetLoading /></WidgetCard>;
  const change = percentageChange(data.totals.netExpense, data.previous.netExpense);
  return (
    <WidgetCard title="Spending" onPress={() => onNavigate('/analytics')}>
      <AppText variant="numericMedium">{money.format(data.totals.netExpense)}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
        {change === null ? (
          <AppText variant="caption" tone="muted">
            No previous data
          </AppText>
        ) : (
          <>
            <Ionicons name={change > 0 ? 'arrow-up' : 'arrow-down'} size={12} color={change > 0 ? undefined : undefined} />
            <AppText variant="caption" tone={change > 0 ? 'negative' : 'positive'}>
              {formatPercent(Math.abs(change), 0)} vs previous
            </AppText>
          </>
        )}
      </View>
    </WidgetCard>
  );
};

const SavingsRateWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getPeriodSummary({ range, accountIds: config.accountIds }),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
    { cacheKey: 'widget.periodSummary', name: 'widget.periodSummary' },
  );
  if (loading || !data) return <WidgetCard title="Savings rate"><WidgetLoading /></WidgetCard>;
  const rate = data.totals.savingsRate;
  const tone = rate >= 20 ? 'positive' : rate >= 0 ? 'accent' : 'negative';
  const caption = data.totals.income > 0 ? `${money.format(data.totals.savings, { compact: true })} kept` : 'No income';
  if (widget.height === 'compact') {
    return (
      <WidgetCard title="Savings rate" onPress={() => onNavigate('/reports/monthly')}>
        <AppText variant="metric" tone={tone === 'accent' ? 'primary' : (tone as 'positive' | 'negative')}>
          {Math.round(rate)}%
        </AppText>
        <AppText variant="meta" tone="muted" style={{ marginTop: 4 }}>
          {caption}
        </AppText>
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Savings rate" onPress={() => onNavigate('/reports/monthly')}>
      <View style={{ alignItems: 'center', gap: d.space.related }}>
        <Gauge
          progress={rate}
          size={124}
          thickness={11}
          tone={tone as never}
          label={`${Math.round(rate)}%`}
          caption={caption}
        />
      </View>
    </WidgetCard>
  );
};

const SpendingPaceWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const money = useMoney();
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getSpendingVelocity({ range, accountIds: config.accountIds }),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
    { cacheKey: 'widget.spendingPace', name: 'widget.spendingPace' },
  );
  if (loading || !data) return <WidgetCard title="Spending pace"><WidgetLoading /></WidgetCard>;
  const expectedPerDay = data.daysInPeriod > 0 ? data.previousTotal / data.daysInPeriod : 0;
  const diff = data.currentPerDay - expectedPerDay;
  return (
    <WidgetCard title="Spending pace" onPress={() => onNavigate('/analytics')}>
      <AppText variant="numericMedium">
        {money.format(data.currentPerDay)}
        <AppText variant="caption" tone="muted">
          /day
        </AppText>
      </AppText>
      <AppText variant="caption" tone="muted" style={{ marginTop: 6 }}>
        Day {data.daysElapsed} of {data.daysInPeriod} · previous {money.format(data.previousPerDay)}/day
      </AppText>
      {widget.height !== 'compact' ? (
        <>
          <AppText variant="bodySmall" tone={diff > 0 ? 'negative' : 'positive'} style={{ marginTop: 10 }}>
            {diff >= 0
              ? `You are spending ${money.format(Math.abs(diff))} more per day`
              : `You are spending ${money.format(Math.abs(diff))} less per day`}
          </AppText>
          <AppText variant="caption" tone="muted" style={{ marginTop: 6 }}>
            Projected month-end · {money.format(data.projectedTotal)}
          </AppText>
        </>
      ) : null}
    </WidgetCard>
  );
};

const SpendingTrendWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const money = useMoney();
  const chartSettings = useChartSettings();
  const chartStyle = config.chart ?? chartSettings.trendStyle;
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getTrend({ range, accountIds: config.accountIds }, undefined, ['expense']),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
    { cacheKey: 'widget.spendingTrend', name: 'widget.spendingTrend' },
  );
  if (loading || !data) return <WidgetCard title="Spending trend"><WidgetLoading /></WidgetCard>;
  const points = data.points.filter((point) => point.net > 0);
  if (points.length === 0) {
    return (
      <WidgetCard title="Spending trend">
        <WidgetEmpty message="No spending data yet. Add a few transactions to see your trend." icon="trending-up-outline" />
      </WidgetCard>
    );
  }
  if (widget.height === 'compact') {
    return (
      <WidgetCard title="Spending trend" subtitle={`Average ${money.format(data.average)}`} onPress={() => onNavigate('/analytics')}>
        <AppText variant="metric">
          {money.format(data.average)}
        </AppText>
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Spending trend" subtitle={`Average ${money.format(data.average)}`} onPress={() => onNavigate('/analytics')}>
      {chartStyle === 'bar' ? (
        <BarChart
          points={data.points.map((point) => ({ key: point.key, label: point.label, fullLabel: point.fullLabel, value: point.net }))}
          height={150}
          showGrid={config.showGrid}
        />
      ) : (
        <LineChart
          points={data.points.map((point) => ({ key: point.key, label: point.label, fullLabel: point.fullLabel, value: point.net }))}
          height={150}
          showArea={chartStyle !== 'line'}
          showAverage={typeof config.showAverage === 'boolean' ? config.showAverage : undefined}
          showGrid={config.showGrid}
        />
      )}
    </WidgetCard>
  );
};

const CategoryBreakdownWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const chart = useChartColors();
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getCategoryBreakdown({ range, accountIds: config.accountIds }),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
    { cacheKey: 'widget.categoryBreakdown', name: 'widget.categoryBreakdown' },
  );
  if (loading || !data) {
    return (
      <WidgetCard title="Spending by category">
        <WidgetLoading />
      </WidgetCard>
    );
  }
  if (data.rows.length === 0) {
    return (
      <WidgetCard title="Spending by category">
        <WidgetEmpty message="No categories to show for this period." icon="pie-chart-outline" />
      </WidgetCard>
    );
  }

  // Three named categories plus an "Others" roll-up — the reference layout.
  const top = data.rows.slice(0, 3);
  const rest = data.rows.slice(3);
  const restTotal = rest.reduce((sum, row) => sum + row.total, 0);
  const rows = [
    ...top.map((row, index) => ({ ...row, color: chart.slice(index, row.color) })),
    ...(rest.length > 0
      ? [
          {
            categoryId: null as string | null,
            name: `Others (${rest.length})`,
            icon: 'ellipsis-horizontal',
            color: d.color.mutedInk,
            total: restTotal,
            share: data.total > 0 ? (restTotal / data.total) * 100 : 0,
          },
        ]
      : []),
  ];
  const max = Math.max(...rows.map((row) => row.total), 1);
  const visibleRows = rows.slice(0, widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5);

  return (
    <WidgetCard title="Spending by category" actionLabel="View all" onAction={() => onNavigate('/analytics')}>
      <View style={{ gap: d.space.item }}>
        {visibleRows.map((row) => (
          <Pressable
            key={row.categoryId ?? 'others'}
            onPress={() => (row.categoryId ? onNavigate(`/category/${row.categoryId}`) : onNavigate('/analytics'))}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.size.ledgerRowGap,
              opacity: pressed ? 0.75 : 1,
            })}>
            <View
              style={{
                width: d.size.ledgerIcon,
                height: d.size.ledgerIcon,
                borderRadius: d.shape.categoryTile,
                backgroundColor: `${row.color}22`,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name={row.icon as IconName} size={d.size.iconRow} color={row.color} />
            </View>
            <View style={{ flex: 1, gap: d.space.tight, minWidth: 0 }}>
              <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                {row.name}
              </AppText>
              <ProgressBar progress={(row.total / max) * 100} height={6} color={row.color} />
            </View>
            <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
              <MoneyText amount={row.total} variant="money" tone="neutral" showSign={false} numberOfLines={1} />
              <AppText variant="caption" style={{ color: d.color.mutedInk }}>
                {formatPercent(row.share, 0)}
              </AppText>
            </View>
          </Pressable>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Total spending
          </AppText>
          <MoneyText amount={data.total} variant="money" tone="neutral" showSign={false} />
        </View>
      </View>
    </WidgetCard>
  );
};

const BudgetProgressWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const { data, loading } = useQuery(() => getBudgetProgressList(), []);
  if (loading || !data) return <WidgetCard title="Budgets"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) {
    return (
      <WidgetCard title="Budgets" actionLabel="Set up" onAction={() => onNavigate('/budgets')}>
        <WidgetEmpty message="No budgets yet. Create one to track category spending limits." icon="wallet-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Budgets" subtitle={`${data.length} active`} actionLabel="All" onAction={() => onNavigate('/budgets')}>
      <View style={{ gap: d.space.block }}>
        {data.slice(0, limit).map((budget) => (
          <Pressable key={budget.budget.id} onPress={() => onNavigate(`/budget/${budget.budget.id}`)} style={{ gap: d.space.related }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: d.space.related }}>
              <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                {budget.categoryName}
              </AppText>
              <AppText variant="money" style={{ color: budget.percent > 100 ? d.color.expense : d.color.ink }}>
                {money.format(budget.spent)}
              </AppText>
            </View>
            <ProgressBar
              progress={budget.percent}
              height={8}
              color={
                budget.percent >= 100
                  ? d.color.expense
                  : budget.percent >= 85
                    ? d.color.warning
                    : d.color.primary
              }
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: d.space.related }}>
              <AppText variant="meta" style={{ color: budget.remaining >= 0 ? d.color.mutedInk : d.color.expense }}>
                {budget.remaining >= 0 ? `${money.format(budget.remaining)} left` : `${money.format(Math.abs(budget.remaining))} over budget`} of {money.format(budget.budget.amount)}
              </AppText>
              {budget.remaining >= 0 ? (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {money.format(budget.safeToSpendPerDay)}/day safe
                </AppText>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const RecentTransactionsWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const range = React.useMemo(() => getPeriodRange('30d', {}), []);
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const { data, loading } = useQuery(
    () => getRecentLedgerTransactions({ range, accountIds: config.accountIds }, 5, true),
    [config.accountIds?.join(','), range.start.getTime(), range.end.getTime()],
  );
  if (loading || !data) {
    return (
      <WidgetCard title="Recent activity">
        <WidgetLoading />
      </WidgetCard>
    );
  }
  if (data.length === 0) {
    return (
      <WidgetCard title="Recent activity">
        <WidgetEmpty message="No transactions yet." icon="receipt-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Recent activity" actionLabel="View all" onAction={() => onNavigate('/transactions')}>
      <View>
        {data.slice(0, limit).map((row, index) => {
          const color = row.categoryColor ?? d.color.mutedInk;
          const title = row.merchant ?? row.description ?? row.categoryName ?? 'Transaction';
          return (
            <Pressable
              key={`${row.id}-${row.categoryId ?? 'none'}`}
              onPress={() => onNavigate(`/transaction/${row.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${formatDayMonth(new Date(row.date))}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: d.space.item,
                paddingVertical: d.space.item,
                minHeight: 56,
                borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: d.color.divider,
                opacity: pressed ? 0.72 : 1,
              })}>
              <View
                style={{
                  width: d.size.ledgerIcon,
                  height: d.size.ledgerIcon,
                  borderRadius: d.shape.categoryTile,
                  backgroundColor: `${color}22`,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Ionicons name={(row.categoryIcon as IconName) ?? 'pricetag-outline'} size={d.size.iconRow} color={color} />
              </View>
              <View style={{ flex: 1, gap: d.space.micro, minWidth: 0 }}>
                <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                  {title}
                </AppText>
                <AppText variant="meta" style={{ color: d.color.mutedInk }} numberOfLines={1}>
                  {[row.categoryName ?? 'Uncategorised', formatDayMonth(new Date(row.date))].filter(Boolean).join(' · ')}
                </AppText>
              </View>
              <MoneyText amount={row.amount} variant="money" tone={row.isTransfer ? 'neutral' : 'auto'} numberOfLines={1} />
            </Pressable>
          );
        })}
      </View>
    </WidgetCard>
  );
};

const TopMerchantsWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const range = useRange(config);
  const { data, loading } = useQuery(() => getTopMerchants({ range, accountIds: config.accountIds }, 5), [range.start.getTime(), range.end.getTime()]);
  if (loading || !data) return <WidgetCard title="Top merchants"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) {
    return (
      <WidgetCard title="Top merchants">
        <WidgetEmpty message="No merchant data for this period." icon="storefront-outline" />
      </WidgetCard>
    );
  }
  const max = Math.max(...data.map((row) => row.total), 1);
  return (
    <WidgetCard title="Top merchants">
      <View style={{ gap: d.space.item }}>
        {data.slice(0, limit).map((row) => (
          <Pressable key={row.name} onPress={() => onNavigate(`/merchant/${encodeURIComponent(row.name)}`)} style={{ gap: d.space.related }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: d.space.related }}>
              <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                {row.name}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {money.format(row.total)} · {row.count}×
              </AppText>
            </View>
            <ProgressBar progress={(row.total / max) * 100} height={6} color={d.color.primary} />
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const LargestExpensesWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getLargestExpenses({ range, accountIds: config.accountIds }, 5),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
  );
  if (loading || !data) return <WidgetCard title="Largest expenses"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) {
    return (
      <WidgetCard title="Largest expenses">
        <WidgetEmpty message="Nothing to show for this period." icon="podium-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Largest expenses">
      <View style={{ gap: 2 }}>
        {data.slice(0, limit).map((row) => (
          <Pressable
            key={row.id}
            onPress={() => onNavigate(`/transaction/${row.id}`)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodySmall" numberOfLines={1}>
                {row.merchant ?? row.description ?? row.categoryName ?? 'Expense'}
              </AppText>
              <AppText variant="caption" tone="muted">
                {formatDayMonth(new Date(row.date))} · {row.categoryName ?? 'Uncategorised'}
              </AppText>
            </View>
            <MoneyText amount={-Math.abs(row.amount)} variant="numericCaption" />
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const AccountBalancesWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const scopeAccountId = config.accountIds?.[0] ?? null;
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const { data, loading } = useQuery(() => getNetWorthSummary(config.accountIds), [config.accountIds?.join(',')], { cacheKey: 'widget.netWorthSummary', name: 'widget.netWorthSummary' });
  if (loading || !data) return <WidgetCard title="Accounts"><WidgetLoading /></WidgetCard>;
  const visible = data.accounts.filter((account) => account.visibleOnDashboard);
  if (visible.length === 0) {
    return (
      <WidgetCard title="Accounts" actionLabel="Add" onAction={() => onNavigate('/accounts')}>
        <WidgetEmpty message="No accounts yet." icon="wallet-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Accounts" actionLabel="All" onAction={() => onNavigate('/accounts')}>
      <View style={{ gap: 2 }}>
        {visible.slice(0, scopeAccountId ? 1 : limit).map((account) => (
          <Pressable
            key={account.id}
            onPress={() => onNavigate(`/account/${account.id}`)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingVertical: d.space.related }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: account.color ?? d.color.primary }} />
              <AppText variant="row" style={{ color: d.color.ink }}>
                {account.name}
              </AppText>
            </View>
            <MoneyText amount={account.currentBalance} variant="money" tone="neutral" showSign={false} />
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const NetWorthTrendWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const money = useMoney();
  const chartSettings = useChartSettings();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const period = config.period ?? '1y';
  const chartStyle = config.chart ?? chartSettings.trendStyle;
  const scopeAccountId = config.accountIds?.[0] ?? null;
  const { data, loading } = useQuery(async () => {
    if (scopeAccountId) return getAccountBalanceTrend(scopeAccountId, getPeriodRange(period, { monthStartDay }), 'month');
    return getNetWorthTrend(getPeriodRange(period, { monthStartDay }), 'month');
  }, [period, monthStartDay, scopeAccountId]);
  if (loading || !data) return <WidgetCard title="Net worth trend"><WidgetLoading /></WidgetCard>;
  if (data.length < 2) {
    return (
      <WidgetCard title="Net worth trend">
        <WidgetEmpty message="Add more history to see your net worth trend." icon="trending-up-outline" />
      </WidgetCard>
    );
  }
  const first = data[0]!.value;
  const last = data[data.length - 1]!.value;
  const change = percentageChange(last, first);
  const changeLabel = change === null ? undefined : `${change >= 0 ? '+' : '−'}${formatPercent(Math.abs(change), 1)} over the period`;
  if (widget.height === 'compact') {
    return (
      <WidgetCard
        title={scopeAccountId ? 'Balance trend' : 'Net worth trend'}
        subtitle={changeLabel}
        onPress={() => onNavigate(scopeAccountId ? `/account/${scopeAccountId}` : '/reports/health')}>
        <MoneyText amount={last} variant="metric" tone="neutral" showSign={false} />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard
      title={scopeAccountId ? 'Balance trend' : 'Net worth trend'}
      subtitle={change === null ? undefined : `${change >= 0 ? '+' : '−'}${formatPercent(Math.abs(change), 1)} over the period`}
      onPress={() => onNavigate(scopeAccountId ? `/account/${scopeAccountId}` : '/reports/health')}>
      {chartStyle === 'bar' ? (
        <BarChart
          points={data.map((point) => ({ key: point.key, label: point.label, fullLabel: point.fullLabel, value: point.value }))}
          height={150}
          compactLabels
          showGrid={config.showGrid}
        />
      ) : (
        <LineChart
          points={data.map((point) => ({ key: point.key, label: point.label, fullLabel: point.fullLabel, value: point.value }))}
          height={150}
          baseline="auto"
          showArea={chartStyle !== 'line'}
          showGrid={config.showGrid}
        />
      )}
    </WidgetCard>
  );
};

const MonthlyComparisonWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 5;
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const { data, loading } = useQuery(async () => {
    const range = getPeriodRange('thisMonth', { monthStartDay });
    const prev = previousRange(range);
    const [current, previous] = await Promise.all([
      getCategoryBreakdown({ range, accountIds: config.accountIds }),
      getCategoryBreakdown({ range: prev, accountIds: config.accountIds }),
    ]);
    return { current, previous };
  }, [monthStartDay, config.accountIds?.join(',')]);
  if (loading || !data) return <WidgetCard title="Monthly comparison"><WidgetLoading /></WidgetCard>;
  const previousMap = new Map(data.previous.rows.map((row) => [row.categoryId ?? 'none', row.total]));
  const comparisons = data.current.rows.slice(0, limit).map((row) => {
    const previous = previousMap.get(row.categoryId ?? 'none') ?? 0;
    return { ...row, previous, change: percentageChange(row.total, previous) };
  });
  if (comparisons.length === 0) {
    return (
      <WidgetCard title="Monthly comparison">
        <WidgetEmpty message="No spending to compare yet." icon="calendar-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Monthly comparison" subtitle="This month vs last" actionLabel="Review" onAction={() => onNavigate('/reports/monthly')}>
      <View style={{ gap: 2 }}>
        {comparisons.map((row) => (
          <Pressable
            key={row.categoryId ?? 'none'}
            onPress={() => (row.categoryId ? onNavigate(`/category/${row.categoryId}`) : undefined)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: d.space.related, minHeight: 48, paddingVertical: d.space.related }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, flex: 1, minWidth: 0 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: row.color }} />
              <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                {row.name}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related }}>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {money.format(row.previous, { compact: true })}
              </AppText>
              <Ionicons name="arrow-forward" size={12} color={d.color.mutedInk} />
              <AppText variant="money" style={{ color: d.color.ink }}>
                {money.format(row.total, { compact: true })}
              </AppText>
              {row.change !== null ? (
                <AppText variant="meta" style={{ minWidth: 44, textAlign: 'right', color: row.change > 0 ? d.color.expense : d.color.income }}>
                  {row.change > 0 ? '+' : '−'}
                  {formatPercent(Math.abs(row.change), 0)}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const DailySpendingWidget: React.FC<WidgetProps> = ({ config, onNavigate }) => {
  const money = useMoney();
  const range = useRange(config);
  const { data, loading } = useQuery(
    () => getDailySpendingStats({ range, accountIds: config.accountIds }),
    [range.start.getTime(), range.end.getTime(), config.accountIds?.join(',')],
  );
  if (loading || !data) return <WidgetCard title="Daily spending"><WidgetLoading /></WidgetCard>;
  return (
    <WidgetCard title="Daily spending" onPress={() => onNavigate('/analytics')}>
      <Row gap="lg">
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            Today
          </AppText>
          <AppText variant="numericSmall">{money.format(data.today)}</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            7-day avg
          </AppText>
          <AppText variant="numericSmall">{money.format(data.average7)}</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            30-day avg
          </AppText>
          <AppText variant="numericSmall">{money.format(data.average30)}</AppText>
        </View>
      </Row>
      <Row gap="lg" style={{ marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            Highest day
          </AppText>
          <AppText variant="bodySmall">{data.highest ? money.format(data.highest.amount) : '—'}</AppText>
          <AppText variant="caption" tone="muted">
            {data.highest ? formatDayMonth(new Date(data.highest.date)) : ''}
          </AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            Lowest day
          </AppText>
          <AppText variant="bodySmall">{data.lowest ? money.format(data.lowest.amount) : '—'}</AppText>
          <AppText variant="caption" tone="muted">
            {data.lowest ? formatDayMonth(new Date(data.lowest.date)) : ''}
          </AppText>
        </View>
      </Row>
    </WidgetCard>
  );
};

const RecurringUpcomingWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 3;
  const { data, loading } = useQuery(() => getUpcoming(3), []);
  if (loading || !data) return <WidgetCard title="Upcoming"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) {
    return (
      <WidgetCard title="Upcoming" actionLabel="Add" onAction={() => onNavigate('/recurring')}>
        <WidgetEmpty message="No upcoming recurring payments." icon="repeat-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Upcoming" actionLabel="Manage" onAction={() => onNavigate('/recurring')}>
      <View style={{ gap: 2 }}>
        {data.slice(0, limit).map((item, index) => (
          <Pressable
            key={item.recurring.id}
            onPress={() => onNavigate('/recurring')}
            accessibilityRole="button"
            accessibilityLabel={`${item.recurring.merchant}, ${formatDayMonth(item.nextDate)}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              paddingVertical: 12,
              minHeight: 56,
              borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: d.color.divider,
            }}>
            <View style={{ flex: 1 }}>
              <AppText variant="row" numberOfLines={1}>
                {item.recurring.merchant}
              </AppText>
              <AppText variant="meta" tone="muted">
                {formatDayMonth(item.nextDate)}
                {item.recurring.isSubscription ? ' · Subscription' : ''}
              </AppText>
            </View>
            <MoneyText
              amount={item.recurring.type === 'income' ? item.recurring.amount : -item.recurring.amount}
              variant="money"
              tone="auto"
              showSign
            />
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const CashFlowWidget: React.FC<WidgetProps> = ({ config, onNavigate }) => {
  const money = useMoney();
  const chart = useChartColors();
  const range = useRange(config);
  const { data, loading } = useQuery(() => getCategoryBreakdown({ range, accountIds: config.accountIds }, { limit: 6 }), [range.start.getTime(), range.end.getTime()]);
  if (loading || !data) return <WidgetCard title="Money flow"><WidgetLoading /></WidgetCard>;
  if (data.rows.length === 0) {
    return (
      <WidgetCard title="Money flow">
        <WidgetEmpty message="No outflow data for this period." icon="git-branch-outline" />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Money flow" onPress={() => onNavigate('/reports/cashflow')}>
      <FlowBars
        totalLabel="Money out"
        totalValue={data.total}
        items={data.rows.map((row, index) => ({
          id: row.categoryId ?? 'none',
          label: row.name,
          value: row.total,
          color: chart.slice(index, row.color),
          onPress: row.categoryId ? () => onNavigate(`/category/${row.categoryId}`) : undefined,
        }))}
      />
    </WidgetCard>
  );
};

const ReviewQueueWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 3;
  const { data, loading } = useQuery(() => getReviewQueue(3), []);
  if (loading) return <WidgetCard title="Review"><WidgetLoading /></WidgetCard>;
  const items = data ?? [];
  if (items.length === 0) return null; // Nothing to review → no widget.
  return (
    <WidgetCard title="Review" subtitle={`${items.length} need${items.length === 1 ? 's' : ''} attention`} actionLabel="Review all" onAction={() => onNavigate('/review')}>
      <View style={{ gap: 2 }}>
        {items.slice(0, limit).map((item) => (
          <Pressable
            key={item.id}
            onPress={() => onNavigate(`/transaction/${item.id}`)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodySmall" numberOfLines={1}>
                {item.merchant ?? item.description ?? 'Transaction'}
              </AppText>
              <AppText variant="caption" tone="warning">
                {item.reasons[0]==='duplicate' ? 'Possible duplicate' : item.reasons[0] === 'uncategorised' ? 'Category unknown' : item.reasons[0] === 'large' ? 'Unusual amount' : 'Not reviewed'}
              </AppText>
            </View>
            <MoneyText amount={item.amount} variant="numericCaption" tone="neutral" />
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const GoalsWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 3;
  const { data, loading } = useQuery(() => getGoalsProgress(), []);
  if (loading || !data) return <WidgetCard title="Goals"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) {
    return (
      <WidgetCard title="Goals" actionLabel="Create" onAction={() => onNavigate('/goals')}>
        <EmptyState
          compact
          icon="flag-outline"
          title="No goals yet"
          message="Set aside money for something you actually care about."
          actionLabel="Create your first goal"
          onAction={() => onNavigate('/goals')}
        />
      </WidgetCard>
    );
  }
  return (
    <WidgetCard title="Goals" actionLabel="All" onAction={() => onNavigate('/goals')}>
      <View style={{ gap: 14 }}>
        {data.slice(0, limit).map((progress) => (
          <Pressable key={progress.goal.id} onPress={() => onNavigate(`/goal/${progress.goal.id}`)} style={{ gap: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="bodySmall">{progress.goal.name}</AppText>
              <AppText variant="numericCaption" tone="secondary">
                {money.format(progress.saved)} / {money.format(progress.goal.targetAmount)}
              </AppText>
            </View>
            <ProgressBar progress={progress.percent} height={6} color={progress.goal.color} />
            {progress.requiredMonthly !== null && !progress.isComplete ? (
              <AppText variant="caption" tone="muted">
                {money.format(progress.requiredMonthly)}/month to hit {progress.goal.targetDate ? formatDayMonth(new Date(progress.goal.targetDate)) : 'target'}
              </AppText>
            ) : null}
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const DebtSummaryWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const money = useMoney();
  const { data, loading } = useQuery(() => getDebtOverview(), []);
  if (loading || !data) return <WidgetCard title="Money owed"><WidgetLoading /></WidgetCard>;
  const isEmpty = data.theyOweYou === 0 && data.youOwe === 0;
  const net = data.theyOweYou - data.youOwe;
  return (
    <WidgetCard
      title="Money owed"
      actionLabel={isEmpty ? 'Add' : undefined}
      onAction={isEmpty ? () => onNavigate('/debts') : undefined}
      onPress={() => onNavigate('/debts')}>
      <View style={{ gap: 4 }}>
        <AppText variant="numericMedium" tone={isEmpty ? 'muted' : net >= 0 ? 'positive' : 'negative'}>
          {money.format(net)}
        </AppText>
        <AppText variant="caption" tone="muted">
          {isEmpty ? 'Nothing owed right now' : net >= 0 ? 'Net due to you' : 'Net you owe'}
        </AppText>
      </View>

      {isEmpty ? (
        <AppText variant="caption" tone="muted" style={{ marginTop: 10 }}>
          Track money you lend or borrow.
        </AppText>
      ) : (
        <View style={{ gap: 4, marginTop: 10 }}>
          <Row justify="space-between">
            <AppText variant="caption" tone="muted">
              They owe you
            </AppText>
            <AppText variant="numericCaption" tone={data.theyOweYou > 0 ? 'positive' : 'muted'}>
              {money.format(data.theyOweYou)}
            </AppText>
          </Row>
          <Row justify="space-between">
            <AppText variant="caption" tone="muted">
              You owe
            </AppText>
            <AppText variant="numericCaption" tone={data.youOwe > 0 ? 'negative' : 'muted'}>
              {money.format(data.youOwe)}
            </AppText>
          </Row>
          {data.overdueCount > 0 ? (
            <AppText variant="caption" tone="warning">
              {data.overdueCount} overdue
            </AppText>
          ) : null}
        </View>
      )}
    </WidgetCard>
  );
};

const TimeCurrencyWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const timeConfig = useTimeCurrency();
  const { data, loading } = useQuery(
    () => getPeriodSummary({ range: getPeriodRange('thisMonth', { monthStartDay }) }),
    [monthStartDay],
    { cacheKey: 'widget.timeCurrency', name: 'widget.timeCurrency' },
  );
  if (!timeConfig || loading || !data) {
    return (
      <WidgetCard title="Working time">
        <WidgetLoading />
      </WidgetCard>
    );
  }
  if (!timeConfig.canCalculate) {
    return (
      <WidgetCard
        title="Working time"
        actionLabel="Set up"
        onAction={() => onNavigate('/settings/time')}
        onPress={() => onNavigate('/settings/time')}>
        <AppText variant="caption" tone="muted">
          Add income and work hours to convert spending into working time.
        </AppText>
      </WidgetCard>
    );
  }
  const work = workTimeForAmount(data.totals.netExpense, timeConfig.effectiveHourlyRate);
  const hidden = money.hidden;
  return (
    <WidgetCard
      title="Working time"
      actionLabel="Open"
      onAction={() => onNavigate('/time')}
      onPress={() => onNavigate('/time')}>
      <View style={{ gap: 4 }}>
        <AppText variant="numericMedium" tone={hidden ? 'muted' : 'primary'}>
          {hidden ? PRIVACY_MASK : work?.compact ?? '0m'}
        </AppText>
        <AppText variant="caption" tone="muted">
          {hidden
            ? 'Amounts hidden'
            : `of work this cycle · ${money.format(Math.round(timeConfig.effectiveHourlyRate))}/hour`}
        </AppText>
      </View>
    </WidgetCard>
  );
};

const SurvivalWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const money = useMoney();
  const survival = useSettingsStore((state) => state.survival);
  const { data, loading, error } = useQuery(
    () => getSurvivalReport(),
    [
      survival.profile,
      survival.customFlexiblePct,
      survival.customDiscretionaryPct,
      JSON.stringify(survival.categoryBuckets ?? {}),
    ],
    { name: 'widget.survival' },
  );
  if (loading || !data) {
    return (
      <WidgetCard title="Survival mode">
        {error ? (
          <AppText variant="caption" tone="muted">
            Runway could not be estimated right now.
          </AppText>
        ) : (
          <WidgetLoading />
        )}
      </WidgetCard>
    );
  }
  const plan = data.plan;
  const hidden = money.hidden;
  const daysText = plan.indefinite
    ? 'Indefinite'
    : `${plan.daysLasted ?? 0} day${plan.daysLasted === 1 ? '' : 's'}`;
  const essentials = plan.profiles.essentials;
  return (
    <WidgetCard
      title="Survival mode"
      actionLabel="Open"
      onAction={() => onNavigate('/survival')}
      onPress={() => onNavigate('/survival')}>
      <View style={{ gap: 4 }}>
        <AppText variant="numericMedium" tone={hidden ? 'muted' : 'primary'}>
          {hidden ? PRIVACY_MASK : daysText}
        </AppText>
        <AppText variant="caption" tone="muted">
          {hidden
            ? 'Amounts hidden'
            : plan.indefinite
              ? 'No monthly burn with current spending'
              : `of accessible cash · essentials only ${
                  essentials.indefinite ? 'indefinite' : `${essentials.daysLasted ?? 0} days`
                }`}
        </AppText>
      </View>
    </WidgetCard>
  );
};

const SubscriptionsWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const money = useMoney();
  const { data, loading } = useQuery(() => getSubscriptionSummary(), []);
  if (loading || !data) return <WidgetCard title="Subscriptions"><WidgetLoading /></WidgetCard>;
  const isEmpty = data.activeCount === 0;
  return (
    <WidgetCard
      title="Subscriptions"
      actionLabel={isEmpty ? 'Add' : 'Manage'}
      onAction={() => onNavigate('/recurring')}
      onPress={() => onNavigate('/recurring')}>
      <View style={{ gap: 4 }}>
        <Row align="baseline" gap="xs">
          <AppText variant="numericMedium" tone={isEmpty ? 'muted' : 'primary'}>
            {money.format(data.monthlyTotal)}
          </AppText>
          <AppText variant="caption" tone="muted">
            /mo
          </AppText>
        </Row>
        <AppText variant="caption" tone="muted">
          {isEmpty ? 'No subscriptions yet' : `${data.activeCount} active · ${money.format(data.annualTotal)}/yr`}
        </AppText>
      </View>

      {isEmpty ? (
        <AppText variant="caption" tone="muted" style={{ marginTop: 10 }}>
          Add a recurring payment to track it.
        </AppText>
      ) : (
        <View style={{ gap: 8, marginTop: 10 }}>
          {data.items.slice(0, 2).map((item) => (
            <Row key={item.recurring.id} justify="space-between">
              <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1, marginRight: 8 }}>
                {item.recurring.merchant}
              </AppText>
              <AppText variant="numericCaption" tone="secondary">
                {money.format(item.monthlyAmount)}/mo
              </AppText>
            </Row>
          ))}
        </View>
      )}
    </WidgetCard>
  );
};

const InsightsWidget: React.FC<WidgetProps> = ({ config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const range = useRange(config);
  const currency = useSettingsStore((state) => state.general.currency);
  const grouping = useSettingsStore((state) => state.general.numberGrouping);
  const showDecimals = useSettingsStore((state) => state.general.showDecimals);
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);

  const { data, loading } = useQuery(async () => {
    const { getTopInsights } = await import('@/services/insights.service');
    return getTopInsights({ range, accountIds: config.accountIds }, monthStartDay, {
      currency,
      grouping,
      decimals: showDecimals ? 2 : 'auto',
    }, 3);
  }, [range.start.getTime(), range.end.getTime(), currency, grouping, showDecimals, monthStartDay]);

  if (loading || !data) return <WidgetCard title="Insights"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) return null;

  const toneColors: Record<string, string> = {
    positive: d.color.income,
    negative: d.color.expense,
    warning: d.color.warning,
    neutral: d.color.mutedInk,
  };

  return (
    <WidgetCard title="Insights">
      <View style={{ gap: d.space.item }}>
        {data.map((insight) => (
          <Pressable
            key={insight.id}
            onPress={() => insight.href && onNavigate(insight.href)}
            style={{ flexDirection: 'row', gap: d.space.item }}>
            <Ionicons name={insight.icon as IconName} size={d.size.iconInline} color={toneColors[insight.tone]} style={{ marginTop: 3 }} />
            <View style={{ flex: 1, gap: d.space.micro }}>
              <AppText variant="row" style={{ color: d.color.ink }}>
                {insight.title}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {insight.detail}
              </AppText>
            </View>
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

const FinancialHealthWidget: React.FC<WidgetProps> = ({ onNavigate }) => {
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const { data, loading } = useQuery(() => getFinancialHealth(monthStartDay), [monthStartDay]);
  if (loading || !data) return <WidgetCard title="Financial health"><WidgetLoading /></WidgetCard>;
  return (
    <WidgetCard title="Financial health" actionLabel="Details" onAction={() => onNavigate('/reports/health')}>
      <View style={{ gap: 10 }}>
        <Row justify="space-between">
          <AppText variant="bodySmall" tone="secondary">Savings rate</AppText>
          <AppText variant="numericSmall">{formatPercent(data.savingsRate, 0)}</AppText>
        </Row>
        <Row justify="space-between">
          <AppText variant="bodySmall" tone="secondary">Emergency reserve</AppText>
          <AppText variant="numericSmall">{data.emergencyReserveMonths.toFixed(1)} months</AppText>
        </Row>
        <Row justify="space-between">
          <AppText variant="bodySmall" tone="secondary">Recurring commitments</AppText>
          <AppText variant="numericSmall">{money.format(data.monthlyRecurringCommitments)}/mo</AppText>
        </Row>
        <Row justify="space-between">
          <AppText variant="bodySmall" tone="secondary">Net worth growth (1y)</AppText>
          <AppText variant="numericSmall" tone={data.netWorthGrowthPercent !== null && data.netWorthGrowthPercent < 0 ? 'negative' : 'positive'}>
            {data.netWorthGrowthPercent === null ? '—' : `${data.netWorthGrowthPercent >= 0 ? '+' : '−'}${formatPercent(Math.abs(data.netWorthGrowthPercent), 1)}`}
          </AppText>
        </Row>
      </View>
    </WidgetCard>
  );
};

const InstallmentsWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 3;
  const { data, loading } = useQuery(() => import('@/services/installments.service').then((m) => m.listInstallmentProgress()), []);
  if (loading || !data) return <WidgetCard title="Installments"><WidgetLoading /></WidgetCard>;
  if (data.length === 0) return null;
  return (
    <WidgetCard title="Installments" actionLabel="Manage" onAction={() => onNavigate('/installments')}>
      <View style={{ gap: 14 }}>
        {data.slice(0, limit).map((plan) => (
          <View key={plan.plan.id} style={{ gap: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="bodySmall">{plan.plan.name}</AppText>
              <AppText variant="numericCaption" tone="secondary">
                {plan.plan.postedCount}/{plan.plan.totalCount}
              </AppText>
            </View>
            <ProgressBar progress={plan.percent} height={6} />
            <AppText variant="caption" tone="muted">
              {money.format(plan.nextAmount)} next{plan.nextDate ? ` · ${formatDayMonth(new Date(plan.nextDate))}` : ''} · {money.format(plan.remainingAmount)} left
            </AppText>
          </View>
        ))}
      </View>
    </WidgetCard>
  );
};

const UpcomingPaymentsWidget: React.FC<WidgetProps> = ({ widget, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 4;
  const notifications = useSettingsStore((state) => state.notifications);
  const { data, loading } = useQuery(
    () =>
      getReminders({
        recurring: notifications.recurringReminders,
        debt: notifications.debtReminders,
        budget: notifications.budgetAlerts,
        goal: notifications.goalReminders,
        card: notifications.cardReminders,
        installment: notifications.installmentReminders,
        shared: notifications.sharedReminders,
      }),
    [
      notifications.recurringReminders,
      notifications.debtReminders,
      notifications.budgetAlerts,
      notifications.goalReminders,
      notifications.cardReminders,
      notifications.installmentReminders,
      notifications.sharedReminders,
    ],
  );
  if (loading) return <WidgetCard title="Reminders"><WidgetLoading /></WidgetCard>;
  const items = (data ?? []).slice(0, limit);
  if (items.length === 0) return null;
  return (
    <WidgetCard title="Reminders" actionLabel="Settings" onAction={() => onNavigate('/settings/notifications')}>
      <View style={{ gap: d.space.item }}>
        {items.map((reminder) => (
          <Pressable
            key={reminder.id}
            onPress={() => reminder.href && onNavigate(reminder.href)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item, minHeight: 48 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor:
                  reminder.severity === 'negative'
                    ? d.color.expense
                    : reminder.severity === 'warning'
                      ? d.color.warning
                      : d.color.primary,
              }}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
                {reminder.title}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {reminder.detail}
                {reminder.date ? ` · ${formatDayMonth(new Date(reminder.date))}` : ''}
              </AppText>
            </View>
            {reminder.amount !== null ? (
              <MoneyText amount={reminder.amount} variant="money" tone="neutral" />
            ) : null}
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

// ------------------- Category trends (month on month) ----------------------

/**
 * Month-on-month spending per category. Grouped bars compare the current cycle
 * with the one before it; the list underneath spells out the change, and every
 * row opens the category's own detail screen.
 */
const CategoryMonthlyWidget: React.FC<WidgetProps> = ({ widget, config, onNavigate }) => {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const chart = useChartColors();
  const limit = widget.height === 'compact' ? 1 : widget.height === 'medium' ? 2 : 4;
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const { data, loading } = useQuery(
    () => getCategoryMonthlyTrends({ months: 6, monthStartDay, accountIds: config.accountIds }),
    [config.accountIds?.join(','), monthStartDay],
  );

  if (loading || !data) return <WidgetCard title="Category trends"><WidgetLoading /></WidgetCard>;

  const current = data.months[data.months.length - 1];
  const previous = data.months[data.months.length - 2];
  const rows = data.rows.filter((row) => row.current > 0 || row.previous > 0).slice(0, limit);
  if (rows.length === 0) {
    return (
      <WidgetCard title="Category trends" actionLabel="Analytics" onAction={() => onNavigate('/analytics')}>
        <WidgetEmpty message="No spending in the last cycles to compare yet." icon="analytics-outline" />
      </WidgetCard>
    );
  }

  return (
    <WidgetCard
      title="Category trends"
      subtitle={current && previous ? `${current.fullLabel} vs ${previous.fullLabel}` : 'Month on month'}
      actionLabel="All"
      onAction={() => onNavigate('/category-trends')}>
      <View style={{ marginHorizontal: -6 }}>
        <BarChart
          points={rows.map((row) => ({
            key: row.categoryId ?? row.name,
            label: shortCategoryLabel(row.name),
            fullLabel: `${row.name} · ${current?.fullLabel ?? 'This cycle'}`,
            value: row.current,
          }))}
          secondary={rows.map((row) => ({
            key: `${row.categoryId ?? row.name}-previous`,
            label: shortCategoryLabel(row.name),
            fullLabel: `${row.name} · ${previous?.fullLabel ?? 'Previous cycle'}`,
            value: row.previous,
          }))}
          height={150}
          color={chart.slice(0, d.color.primary)}
          secondaryColor={d.color.mutedInk}
          compactLabels
        />
      </View>

      <View style={{ gap: d.space.item, marginTop: d.space.item }}>
        {rows.slice(0, 4).map((row, index) => (
          <Pressable
            key={row.categoryId ?? row.name}
            onPress={() => (row.categoryId ? onNavigate(`/category/${row.categoryId}`) : undefined)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item, minHeight: 40 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: chart.slice(index, row.color) }} />
            <AppText variant="row" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
              {row.name}
            </AppText>
            <AppText variant="money" style={{ color: d.color.ink }}>
              {money.format(row.current, { compact: true })}
            </AppText>
            {row.change !== null ? (
              <Row gap="xs" align="center" style={{ minWidth: 52, justifyContent: 'flex-end' }}>
                <Ionicons
                  name={row.change > 0 ? 'arrow-up' : 'arrow-down'}
                  size={12}
                  color={row.change > 0 ? d.color.expense : d.color.income}
                />
                <AppText
                  variant="meta"
                  style={{ color: row.change > 0 ? d.color.expense : d.color.income }}>
                  {formatPercent(Math.abs(row.change), 0)}
                </AppText>
              </Row>
            ) : (
              <AppText variant="meta" style={{ color: d.color.mutedInk, minWidth: 52, textAlign: 'right' }}>
                new
              </AppText>
            )}
          </Pressable>
        ))}
      </View>
    </WidgetCard>
  );
};

/* ------------------------------- Registry -------------------------------- */

const REGISTRY: Record<string, WidgetDefinition> = {
  net_worth: { type: 'net_worth', title: 'Net Worth', description: 'Your wealth with month-over-month change', icon: 'trending-up-outline', defaultWidth: 'full', defaultHeight: 'tall', Component: NetWorthWidget },
  quick_actions: { type: 'quick_actions', title: 'Quick Actions', description: 'Add expense, income, transfer, import', icon: 'flash-outline', defaultWidth: 'full', defaultHeight: 'compact', Component: QuickActionsWidget },
  safe_to_spend: { type: 'safe_to_spend', title: 'Safe to Spend', description: 'Cash minus bills, savings and budget commitments', icon: 'shield-checkmark-outline', defaultWidth: 'full', defaultHeight: 'tall', Component: SafeToSpendWidget },
  total_balance: { type: 'total_balance', title: 'Total Balance', description: 'Spendable balance across accounts', icon: 'wallet-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: TotalBalanceWidget },
  income_expense: { type: 'income_expense', title: 'Cash Flow', description: 'Income vs expenses this period', icon: 'swap-vertical-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: IncomeExpenseWidget },
  spending_total: { type: 'spending_total', title: 'Spending', description: 'Total spending this period', icon: 'card-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: SpendingTotalWidget },
  savings_rate: { type: 'savings_rate', title: 'Savings Rate', description: 'Share of income kept', icon: 'shield-checkmark-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: SavingsRateWidget },
  spending_pace: { type: 'spending_pace', title: 'Spending Pace', description: 'Daily pace vs previous period', icon: 'speedometer-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: SpendingPaceWidget },
  spending_trend: { type: 'spending_trend', title: 'Spending Trend', description: 'Chart of spending over time', icon: 'analytics-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: SpendingTrendWidget },
  category_breakdown: { type: 'category_breakdown', title: 'Spending Categories', description: 'Donut with category shares', icon: 'pie-chart-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: CategoryBreakdownWidget },
  category_monthly: { type: 'category_monthly', title: 'Category Trends', description: 'Month-on-month spending per category', icon: 'analytics-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: CategoryMonthlyWidget },
  budget_progress: { type: 'budget_progress', title: 'Budgets', description: 'Progress of your active budgets', icon: 'wallet-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: BudgetProgressWidget },
  recent_transactions: { type: 'recent_transactions', title: 'Recent Transactions', description: 'Your latest activity', icon: 'receipt-outline', defaultWidth: 'full', defaultHeight: 'tall', Component: RecentTransactionsWidget },
  top_merchants: { type: 'top_merchants', title: 'Top Merchants', description: 'Where the money goes', icon: 'storefront-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: TopMerchantsWidget },
  largest_expenses: { type: 'largest_expenses', title: 'Largest Expenses', description: 'Biggest single transactions', icon: 'podium-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: LargestExpensesWidget },
  account_balances: { type: 'account_balances', title: 'Account Balances', description: 'Balances of your accounts', icon: 'wallet-outline', defaultWidth: 'half', defaultHeight: 'medium', Component: AccountBalancesWidget },
  net_worth_trend: { type: 'net_worth_trend', title: 'Net Worth Trend', description: 'Historical net worth chart', icon: 'trending-up-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: NetWorthTrendWidget },
  monthly_comparison: { type: 'monthly_comparison', title: 'Monthly Comparison', description: 'This month vs last month by category', icon: 'calendar-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: MonthlyComparisonWidget },
  daily_spending: { type: 'daily_spending', title: 'Daily Spending', description: 'Today, averages, highs and lows', icon: 'today-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: DailySpendingWidget },
  recurring_upcoming: { type: 'recurring_upcoming', title: 'Upcoming', description: 'Next recurring payments', icon: 'repeat-outline', defaultWidth: 'full', defaultHeight: 'tall', Component: RecurringUpcomingWidget },
  cash_flow: { type: 'cash_flow', title: 'Money Flow', description: 'Where money flows out (flow bars)', icon: 'git-branch-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: CashFlowWidget },
  review_queue: { type: 'review_queue', title: 'Review', description: 'Transactions needing attention', icon: 'checkmark-done-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: ReviewQueueWidget },
  goals: { type: 'goals', title: 'Goals', description: 'Savings goal progress', icon: 'flag-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: GoalsWidget },
  debt_summary: { type: 'debt_summary', title: 'Money Owed', description: 'Receivables and payables', icon: 'people-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: DebtSummaryWidget },
  subscriptions: { type: 'subscriptions', title: 'Subscriptions', description: 'Monthly and annual subscription cost', icon: 'repeat-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: SubscriptionsWidget },
  time_currency: { type: 'time_currency', title: 'Working Time', description: 'This cycle’s spending in hours of work', icon: 'time-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: TimeCurrencyWidget },
  survival_mode: { type: 'survival_mode', title: 'Survival Mode', description: 'How long accessible cash lasts without income', icon: 'shield-outline', defaultWidth: 'half', defaultHeight: 'compact', Component: SurvivalWidget },
  insights: { type: 'insights', title: 'Insights', description: 'Deterministic observations from your data', icon: 'bulb-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: InsightsWidget },
  financial_health: { type: 'financial_health', title: 'Financial Health', description: 'Savings, reserves, commitments', icon: 'heart-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: FinancialHealthWidget },
  installments: { type: 'installments', title: 'Installments', description: 'Active installment plans', icon: 'layers-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: InstallmentsWidget },
  upcoming_payments: { type: 'upcoming_payments', title: 'Reminders', description: 'Bills, debts and due dates coming up', icon: 'alarm-outline', defaultWidth: 'full', defaultHeight: 'medium', Component: UpcomingPaymentsWidget },
};

export function getWidgetDefinition(type: string): WidgetDefinition | null {
  return REGISTRY[type] ?? null;
}

export function listWidgetDefinitions(): WidgetDefinition[] {
  return Object.values(REGISTRY);
}

export function renderWidget(
  widget: DashboardWidget,
  onNavigate: (href: string) => void,
  scopeAccountId?: string | null,
  focal?: boolean,
): React.ReactNode {
  const definition = getWidgetDefinition(widget.type);
  if (!definition) return null;
  // Parsing is cached per widget row (rows keep identity between renders), so
  // re-renders never re-parse JSON on the dashboard hot path.
  let config = configCache.get(widget);
  if (!config) {
    try {
      config = JSON.parse(widget.configuration || '{}') as WidgetConfig;
    } catch {
      config = {};
    }
    configCache.set(widget, config);
  }
  // A Home account scope overrides (never silences) each widget's own filter.
  const scopedConfig: WidgetConfig = scopeAccountId ? { ...config, accountIds: [scopeAccountId] } : config;
  return <definition.Component widget={widget} config={scopedConfig} onNavigate={onNavigate} focal={focal} />;
}

const configCache = new WeakMap<DashboardWidget, WidgetConfig>();

export const WIDGET_PRESETS: Record<string, { label: string; description: string; widgets: string[] }> = {
  overview: {
    label: 'Overview',
    description: 'Safe to spend, upcoming obligations and recent activity',
    widgets: ['safe_to_spend', 'recurring_upcoming', 'recent_transactions', 'net_worth', 'quick_actions', 'income_expense', 'category_breakdown'],
  },
  cash_flow: {
    label: 'Cash Flow',
    description: 'Focus on money in and out, pace and forecasting',
    widgets: ['cash_flow', 'income_expense', 'spending_pace', 'upcoming_payments', 'daily_spending', 'recurring_upcoming', 'recent_transactions'],
  },
  spending: {
    label: 'Spending',
    description: 'Deep dive into where money goes',
    widgets: ['spending_total', 'spending_pace', 'category_breakdown', 'category_monthly', 'top_merchants', 'largest_expenses', 'spending_trend', 'monthly_comparison'],
  },
  budget: {
    label: 'Budget',
    description: 'Budgets, pace and pending transactions',
    widgets: ['budget_progress', 'spending_pace', 'spending_total', 'review_queue', 'recent_transactions'],
  },
  net_worth: {
    label: 'Net Worth',
    description: 'Wealth tracking and account balances',
    widgets: ['net_worth', 'net_worth_trend', 'account_balances', 'total_balance', 'debt_summary', 'financial_health'],
  },
  planning: {
    label: 'Planning',
    description: 'Goals, debts, subscriptions and reminders',
    widgets: ['goals', 'debt_summary', 'subscriptions', 'upcoming_payments', 'installments', 'recurring_upcoming'],
  },
  minimal: {
    label: 'Minimal',
    description: 'Just the essentials',
    widgets: ['net_worth', 'spending_total', 'recent_transactions'],
  },
  power: {
    label: 'Power User',
    description: 'Everything at a glance',
    widgets: ['net_worth', 'income_expense', 'spending_pace', 'budget_progress', 'goals', 'debt_summary', 'subscriptions', 'net_worth_trend', 'insights', 'review_queue', 'recent_transactions'],
  },
};
