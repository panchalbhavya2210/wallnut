import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { Divider, HeaderScrollScreen, IconName } from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { MetricPanel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { AppHeader, RoundIconButton } from '@/components/AppHeader';
import { ScreenHint } from '@/components/ScreenHint';
import { AmountField, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { useMoney } from '@/hooks/useMoney';
import { useSettingsStore } from '@/stores/settings.store';
import { toast } from '@/stores/ui.store';
import { createBudget, deleteBudget, getBudgetProgressList, updateBudget, type BudgetProgress } from '@/services/budgets.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { toISODate } from '@/utils/date';

/**
 * Budgets — root tab (DESIGN.md §08):
 * toolbar → focal remaining panel + rollover explanation → plain budget rows
 * with one 8 dp track and labeled pace → empty/editor states. Failed saves
 * keep the draft and show the error inline.
 */
type BudgetPeriod = 'weekly' | 'monthly' | 'yearly';

const PERIOD_OPTIONS: { value: BudgetPeriod; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function BudgetsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const defaultPeriod = useSettingsStore((state) => state.budgets.defaultPeriod);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetProgress | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [period, setPeriod] = useState<BudgetPeriod>(
    defaultPeriod === 'weekly' || defaultPeriod === 'yearly' ? defaultPeriod : 'monthly',
  );
  const [rollover, setRollover] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery(() => getBudgetProgressList(), []);
  const categories = useQuery(() => listCategories(), []);
  const budgets = query.data ?? [];

  const totalBudgeted = budgets.reduce((sum, budget) => sum + budget.budget.amount, 0);
  const totalSpent = budgets.reduce((sum, budget) => sum + budget.spent, 0);
  const remaining = totalBudgeted - totalSpent;
  const percentUsed = totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0;

  const openEditor = (budget: BudgetProgress | null) => {
    setEditing(budget);
    setCategoryId(budget?.budget.categoryId ?? null);
    setAmount(budget?.budget.amount ?? 0);
    setPeriod(budget?.budget.period === 'weekly' || budget?.budget.period === 'yearly' ? budget.budget.period : 'monthly');
    setRollover(budget?.budget.rolloverEnabled ?? false);
    setFormError(null);
    setEditorOpen(true);
  };

  const save = async () => {
    setFormError(null);
    try {
      if (amount <= 0) throw new Error('Enter a budget amount.');
      if (editing) {
        await updateBudget(editing.budget.id, { categoryId, amount, period, rolloverEnabled: rollover });
        toast.success('Budget updated');
      } else {
        await createBudget({
          categoryId,
          amount,
          period,
          startDate: toISODate(new Date()),
          rolloverEnabled: rollover,
        });
        toast.success('Budget created');
      }
      setEditorOpen(false);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Couldn't save the budget. Your entries are still here.",
      );
    }
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await confirm({ title: 'Delete this budget?', tone: 'danger', confirmLabel: 'Delete' });
    if (!ok) return;
    await deleteBudget(editing.budget.id);
    setEditorOpen(false);
    toast.show('Budget deleted');
  };

  const selectedCategory = categories.data?.find((category) => category.id === categoryId) ?? null;
  const categoryLabel = categoryId
    ? (selectedCategory?.name ?? editing?.categoryName ?? 'Category')
    : 'All categories (overall budget)';
  const categoryIcon =
    ((selectedCategory?.icon ?? editing?.categoryIcon) as IconName | null | undefined) ?? 'pricetag-outline';
  const categoryColor = selectedCategory?.color ?? editing?.categoryColor ?? d.color.primary;

  return (
    <HeaderScrollScreen
      header={
        <>
          <AppHeader
            title="Budgets"
            subtitle={budgets.length > 0 ? `${money.format(totalSpent)} of ${money.format(totalBudgeted)} used` : 'Set limits that actually adapt'}
            right={<RoundIconButton icon="add" onPress={() => openEditor(null)} label="Add budget" tone="accent" />}
            showBell
          />
          <ScreenHint
            id="budgets"
            message="Budgets track category limits for the period. Tap a budget for its pace and safe-to-spend, edit the amount, or turn on rollover to carry unused money forward."
          />
        </>
      }>
      {query.error && !query.data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading && !query.data ? (
        <LoadingBlock label="Loading budgets…" />
      ) : budgets.length === 0 ? (
        <EmptyState
          title="No budgets yet"
          message="Budgets track category limits with safe-to-spend and end-of-period projections. They never block a transaction."
          actionLabel="Create a budget"
          onAction={() => openEditor(null)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.related }}>
            <MetricPanel
              variant="focal"
              label="Left this period"
              value={
                <MoneyText
                  amount={remaining}
                  variant="display"
                  tone="neutral"
                  style={{ color: d.color.onFocal }}
                />
              }
              qualifier={`of ${money.format(totalBudgeted)} across ${budgets.length} budget${budgets.length === 1 ? '' : 's'} · ${money.percent(percentUsed, 0)} used`}
            />
            <InfoBanner message="Rollover carries unspent money into the next period. Safe-to-spend is what remains divided by the days left — your daily allowance, not a rule." />
          </View>

          <View>
            {budgets.map((budget, index) => (
              <React.Fragment key={budget.budget.id}>
                {index > 0 ? <Divider /> : null}
                <BudgetRow
                  budget={budget}
                  onPress={() => router.push(`/budget/${budget.budget.id}` as never)}
                />
              </React.Fragment>
            ))}
          </View>
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setFormError(null);
        }}
        title={editing ? 'Edit budget' : 'New budget'}
        submitLabel={editing ? 'Save budget' : 'Create budget'}
        onSubmit={save}
        destructive={Boolean(editing)}
        onDelete={editing ? remove : undefined}>
        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Category
          </AppText>
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Category, ${categoryLabel}. Change category`}
            style={({ pressed }) => ({
              minHeight: d.size.field,
              flexDirection: 'row',
              alignItems: 'center',
              gap: d.space.related,
              paddingHorizontal: d.size.fieldHorizontalInset,
              borderRadius: d.shape.input,
              borderWidth: 1,
              borderColor: d.color.outline,
              backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
            })}>
            <Ionicons name={categoryIcon} size={d.size.iconRow} color={categoryColor} accessible={false} />
            <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
              {categoryLabel}
            </AppText>
            <Ionicons name="chevron-down" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
          </Pressable>
        </View>

        <AmountField
          label="Budget amount"
          valueMinor={amount}
          onChangeMinor={(value) => {
            setAmount(value);
            setFormError(null);
          }}
          currencySymbol={money.currency === 'INR' ? '₹' : money.currency}
        />

        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Period
          </AppText>
          <SegmentedControl
            options={PERIOD_OPTIONS}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setFormError(null);
            }}
          />
        </View>

        <View>
          <Divider />
          <SettingSwitch
            title="Rollover unspent money"
            subtitle="Unused budget carries into the next period"
            value={rollover}
            onValueChange={(value) => {
              setRollover(value);
              setFormError(null);
            }}
          />
        </View>

        {formError ? (
          <AppText variant="meta" style={{ color: d.color.expense }} accessibilityLiveRegion="polite">
            {formError}
          </AppText>
        ) : null}
      </FormSheet>

      <PickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Budget category"
        items={[
          { id: '__all__', label: 'All categories', subtitle: 'An overall spending budget', icon: 'apps-outline' as IconName },
          ...buildCategoryTree(categories.data ?? []).flatMap((parent) => [
            { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color, section: 'Categories' },
            ...parent.children.map((child) => ({
              id: child.id,
              label: child.name,
              subtitle: `${parent.name} · includes subcategories`,
              icon: child.icon as IconName,
              color: child.color,
              section: parent.name,
            })),
          ]),
        ]}
        selectedId={categoryId ?? '__all__'}
        onSelect={(item) => {
          setCategoryId(item.id === '__all__' ? null : item.id);
          setFormError(null);
          setPickerOpen(false);
        }}
      />
    </HeaderScrollScreen>
  );
}

/* -------------------------------- Budget row ------------------------------- */

function BudgetRow({ budget, onPress }: { budget: BudgetProgress; onPress: () => void }) {
  const theme = useTheme();
  const d = theme.design;
  const money = useMoney();
  const over = budget.remaining < 0;
  const expectedPercent = budget.daysTotal > 0 ? (budget.daysElapsed / budget.daysTotal) * 100 : 0;
  const tint = budget.categoryColor ?? d.color.primary;
  const icon = (budget.categoryIcon as IconName | null) ?? 'pie-chart-outline';
  const subtitle = `${capitalize(budget.budget.period)} · ${budget.daysRemaining} day${
    budget.daysRemaining === 1 ? '' : 's'
  } left${budget.budget.rolloverEnabled ? ' · rollover' : ''}`;
  const barColor =
    budget.remaining < 0 || budget.percent >= 100
      ? d.color.expense
      : budget.percent >= 85
        ? d.color.warning
        : d.color.primary;
  const statusText = over
    ? `${money.format(Math.abs(budget.remaining))} over budget`
    : `${money.format(budget.remaining)} left · ${money.format(budget.safeToSpendPerDay)}/day safe`;
  const spokenStatus = money.hidden
    ? 'amounts hidden'
    : over
      ? `${money.format(Math.abs(budget.remaining))} over budget`
      : `${money.format(budget.remaining)} left`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${budget.categoryName}, ${subtitle}, ${spokenStatus}, ${money.percent(budget.percent, 0)} used`}
      accessibilityHint="Opens budget details"
      style={({ pressed }) => ({
        gap: d.space.related,
        paddingVertical: d.space.block,
        paddingHorizontal: d.space.related,
        marginHorizontal: -d.space.related,
        minHeight: d.size.touchTarget,
        borderRadius: d.shape.input,
        backgroundColor: pressed ? d.color.pressed : 'transparent',
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.size.ledgerRowGap }}>
        <View
          style={{
            width: d.size.ledgerIcon,
            height: d.size.ledgerIcon,
            borderRadius: d.shape.categoryTile,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: hexToRgba(tint, theme.mode === 'dark' ? 0.22 : 0.12),
          }}>
          <Ionicons name={icon} size={d.size.iconRow} color={tint} accessible={false} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
          <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink }}>
            {budget.categoryName}
          </AppText>
          <AppText variant="meta" tone="muted" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: d.space.related,
          flexWrap: 'wrap',
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.tight, flexWrap: 'wrap' }}>
          <MoneyText amount={budget.spent} variant="money" tone="neutral" showSign={false} />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            of {money.format(budget.budget.amount)}
          </AppText>
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {money.percent(budget.percent, 0)} used
        </AppText>
      </View>

      <PaceBar
        progress={money.hidden ? 0 : budget.percent}
        pacePercent={expectedPercent}
        color={barColor}
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: d.space.related,
          flexWrap: 'wrap',
        }}>
        <AppText
          variant="meta"
          style={{ color: over ? d.color.expense : d.color.mutedInk, flexShrink: 1 }}>
          {statusText}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Even pace {money.percent(expectedPercent, 0)}
        </AppText>
      </View>
    </Pressable>
  );
}

/* -------------------------------- Pace bar --------------------------------- */

function PaceBar({
  progress,
  pacePercent,
  color,
  trackColor,
}: {
  progress: number;
  pacePercent: number;
  color: string;
  trackColor?: string;
}) {
  const theme = useTheme();
  const d = theme.design;
  const clamped = Math.max(0, Math.min(100, pacePercent));
  return (
    <View style={{ paddingVertical: d.space.tight }}>
      <View>
        <ProgressBar progress={progress} color={color} trackColor={trackColor} />
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            left: `${clamped}%` as `${number}%`,
            top: -d.space.tight,
            bottom: -d.space.tight,
            width: d.size.focusRing,
            marginLeft: -d.size.focusRing / 2,
            borderRadius: d.size.focusRing / 2,
            backgroundColor: d.color.ink,
          }}
        />
      </View>
    </View>
  );
}
