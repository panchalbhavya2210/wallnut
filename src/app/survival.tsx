import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { useDesignLayout } from '@/hooks/useDesignLayout';
import { PRIVACY_MASK, useMoney, type MoneyFormat } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { useSettingsStore } from '@/stores/settings.store';
import {
  KeyValueRow,
  ListGroup,
  ListRow,
  Row,
  ScrollScreen,
  ScreenHeader,
  type IconName,
} from '@/components/ui/layout';
import { AppText, MoneyText } from '@/components/ui/text';
import { Chip, ProgressBar } from '@/components/ui/controls';
import { TrackSlider } from '@/components/ui/track-slider';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { MetricPanel, Section } from '@/components/ui/primitives';
import { ChartFrame, ChartLegendRow } from '@/components/ui/chart-frame';
import { LineChart } from '@/components/charts';
import { getSurvivalReport, type SurvivalCategoryView } from '@/services/survival.service';
import { formatDayMonth, fromISODate } from '@/utils/date';
import {
  SURVIVAL_BUCKETS,
  SURVIVAL_BUCKET_LABELS,
  SURVIVAL_PROFILES,
  SURVIVAL_PROFILE_LABELS,
  type SurvivalBucket,
  type SurvivalProfile,
  type SurvivalSuggestion,
} from '@/utils/survival';

/**
 * Financial Survival Mode — Analysis template (DESIGN.md §06/§08).
 * Profile selector → focal remaining days + depletion date → emergency fund
 * progress → profile comparison → balance depletion chart → ways to stretch
 * the runway → expense classification (essential / flexible / discretionary)
 * → assumptions. Uses the shared deterministic cash-flow approach with future
 * income disabled; Privacy Mode masks days, dates, amounts and the chart.
 */

const PROFILE_HINTS: Record<SurvivalProfile, string> = {
  current: 'Keeps all your current monthly spending.',
  reduced: 'Keeps flexible spending at 70% and discretionary spending at 50%.',
  essentials: 'Retains only essential expenses and mandatory payments.',
  custom: 'Choose how much flexible and discretionary spending to keep.',
};

function daysLabel(days: number | null, money: MoneyFormat): string {
  if (money.hidden) return PRIVACY_MASK;
  if (days === null) return 'Indefinite';
  return `${days} day${days === 1 ? '' : 's'}`;
}

function dateLabel(iso: string | null, money: MoneyFormat): string {
  if (money.hidden) return PRIVACY_MASK;
  if (!iso) return '—';
  return formatDayMonth(fromISODate(iso) ?? new Date(iso));
}

function extraDaysCopy(days: number | null, money: MoneyFormat): string {
  if (money.hidden) return '';
  if (days === null) return ', removing the projected depletion';
  if (days <= 0) return '';
  return `, adding about ${days} day${days === 1 ? '' : 's'}`;
}

export default function SurvivalModeScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const survival = useSettingsStore((state) => state.survival);
  const update = useSettingsStore((state) => state.update);

  const query = useQuery(
    () => getSurvivalReport(),
    [
      survival.profile,
      survival.customFlexiblePct,
      survival.customDiscretionaryPct,
      JSON.stringify(survival.categoryBuckets ?? {}),
    ],
    {
      scopes: ['transactions', 'accounts', 'categories', 'recurring', 'debts', 'settings', 'shared'],
      name: 'survival.report',
    },
  );

  const report = query.data;
  const plan = report?.plan ?? null;
  const hidden = money.hidden;

  const chartPoints = useMemo(() => {
    if (!plan) return [];
    return plan.timeline.map((point) => ({
      key: `d${point.day}`,
      label: point.day === 0 ? 'Now' : `D${point.day}`,
      fullLabel: `Day ${point.day} · ${formatDayMonth(fromISODate(point.date) ?? new Date(point.date))}`,
      value: point.balance,
    }));
  }, [plan]);

  const setProfile = (profile: SurvivalProfile) => update('survival', { profile });

  const setBucket = (view: SurvivalCategoryView, bucket: SurvivalBucket) => {
    const next = { ...(survival.categoryBuckets ?? {}) };
    if (bucket === view.defaultBucket) delete next[view.storageKey];
    else next[view.storageKey] = bucket;
    update('survival', { categoryBuckets: next });
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Survival mode"
        subtitle="How long your cash lasts without income"
        hint={{
          id: 'survival',
          message:
            'An emergency runway estimate that ignores future income. It counts accessible cash, essential expenses, mandatory EMIs and debts due soon, then compares lifestyle profiles. Classify categories below to match your own definition of essential.',
        }}
      />

      {query.loading && !report ? (
        <LoadingBlock label="Simulating your runway…" />
      ) : query.error && !report ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : !report || !plan ? null : (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: d.space.related }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Survival profile
            </AppText>
            <Row gap="sm" wrap>
              {SURVIVAL_PROFILES.map((profile) => (
                <Chip
                  key={profile}
                  label={SURVIVAL_PROFILE_LABELS[profile]}
                  selected={plan.profile === profile}
                  onPress={() => setProfile(profile)}
                />
              ))}
            </Row>
            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
              {PROFILE_HINTS[plan.profile]}
            </AppText>
            {plan.profile === 'custom' ? (
              <View style={{ gap: d.space.related, paddingTop: d.space.tight }}>
                <TrackSlider
                  label="Flexible spending kept"
                  value={survival.customFlexiblePct}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(value) => update('survival', { customFlexiblePct: value })}
                  formatValue={(value) => `${value}%`}
                />
                <TrackSlider
                  label="Discretionary spending kept"
                  value={survival.customDiscretionaryPct}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(value) => update('survival', { customDiscretionaryPct: value })}
                  formatValue={(value) => `${value}%`}
                />
              </View>
            ) : null}
          </View>

          <MetricPanel
            variant="focal"
            label="You can sustain yourself for"
            value={
              <AppText variant="display" style={{ color: d.color.onFocal }}>
                {hidden
                  ? PRIVACY_MASK
                  : plan.indefinite
                    ? 'Indefinite'
                    : `${plan.daysLasted ?? 0} day${plan.daysLasted === 1 ? '' : 's'}`}
              </AppText>
            }
            qualifier={
              hidden
                ? 'Hidden while privacy mode is on.'
                : plan.indefinite
                  ? 'No monthly burn with this profile'
                  : `Estimated depletion around ${dateLabel(plan.depletionDate, money)} · ${money.format(Math.round(plan.monthlyBurn))}/month`
            }
            supporting={
              hidden ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Amounts and runway estimates are hidden while privacy mode is on.
                </AppText>
              ) : (
                <View style={{ gap: d.space.tight }}>
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    {plan.profile === 'current'
                      ? `Switching to essentials-only spending could extend this to ${daysLabel(plan.profiles.essentials.daysLasted, money)}; reduced spending to ${daysLabel(plan.profiles.reduced.daysLasted, money)}.`
                      : plan.profile === 'essentials'
                        ? `Reduced spending would last ${daysLabel(plan.profiles.reduced.daysLasted, money)}; current lifestyle ${daysLabel(plan.profiles.current.daysLasted, money)}.`
                        : `Essentials-only spending lasts ${daysLabel(plan.profiles.essentials.daysLasted, money)}; current lifestyle ${daysLabel(plan.profiles.current.daysLasted, money)}.`}
                  </AppText>
                  <AppText variant="meta" style={{ color: d.color.onFocal }}>
                    Accessible cash {money.format(plan.startingCash)} · burn {money.format(plan.monthlyBurn)} a month (
                    {money.format(Math.round(plan.dailyBurn))} a day). No future income counted.
                  </AppText>
                </View>
              )
            }
            testID="survival-focal"
          />

          <Section title="Emergency fund progress">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                <KeyValueRow
                  label="Accessible cash"
                  value={
                    <MoneyText amount={plan.startingCash} variant="money" tone="neutral" showSign={false} />
                  }
                />
                <KeyValueRow
                  label="Essential monthly spending"
                  value={
                    <MoneyText amount={plan.essentialMonthly} variant="money" tone="neutral" showSign={false} />
                  }
                />
                <KeyValueRow
                  label={`${plan.emergencyFundTargetMonths}-month essentials target`}
                  value={
                    <MoneyText
                      amount={plan.emergencyFundTarget}
                      variant="money"
                      tone="neutral"
                      showSign={false}
                    />
                  }
                />
              </ListGroup>
              {!hidden ? (
                <ProgressBar
                  progress={Math.max(0, Math.min(100, plan.emergencyFundProgressPercent))}
                  height={d.size.progressTrack}
                  color={plan.emergencyFundProgressPercent >= 100 ? d.color.income : d.color.primary}
                  trackColor={d.color.mutedSurface}
                />
              ) : null}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                {hidden
                  ? 'Amounts and progress are hidden while privacy mode is on.'
                  : plan.essentialMonthly > 0
                    ? `${money.percent(plan.emergencyFundProgressPercent, 0)} of target · covers ${
                        plan.essentialMonthsCovered?.toFixed(1) ?? '0'
                      } months of essentials.`
                    : 'No essential spending recorded yet — the target stays empty.'}
              </AppText>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Accessible cash counts spendable account balances (bank, cash, savings and wallet) only —
                investments, insurance and unused credit limits are excluded.
              </AppText>
            </View>
          </Section>

          <Section title="Profiles at a glance">
            <ListGroup>
              {SURVIVAL_PROFILES.map((profile) => {
                const summary = plan.profiles[profile];
                return (
                  <ListRow
                    key={profile}
                    title={SURVIVAL_PROFILE_LABELS[profile]}
                    subtitle={`${summary.retention.essential * 100}% essential · ${Math.round(
                      summary.retention.flexible * 100,
                    )}% flexible · ${Math.round(summary.retention.discretionary * 100)}% discretionary`}
                    icon="shield-outline"
                    selected={plan.profile === profile}
                    onPress={() => setProfile(profile)}
                    value={
                      <View style={{ alignItems: 'flex-end', gap: d.space.micro }}>
                        <AppText variant="money" style={{ color: d.color.ink }}>
                          {daysLabel(summary.daysLasted, money)}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {money.format(summary.monthlyBurn)}/mo
                        </AppText>
                      </View>
                    }
                  />
                );
              })}
            </ListGroup>
          </Section>

          <Section title="Balance depletion">
            <ChartFrame
              value={
                <MoneyText amount={plan.startingCash} variant="metric" tone="neutral" showSign={false} />
              }
              comparison={
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {hidden
                    ? ''
                    : plan.indefinite
                      ? 'No depletion'
                      : `Hits zero around ${dateLabel(plan.depletionDate, money)}`}
                </AppText>
              }
              legend={<ChartLegendRow color={d.color.primary} name="Projected accessible cash" />}
              dataList={
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  {hidden
                    ? 'Projection hidden while privacy mode is on.'
                    : `${money.format(plan.startingCash)} today${
                        plan.indefinite
                          ? ' · stays flat with no monthly burn.'
                          : ` · reaches zero after about ${plan.daysLasted ?? 0} days (${dateLabel(plan.depletionDate, money)}).`
                      }`}
                </AppText>
              }
              accessibilityLabel="Balance depletion projection">
              <LineChart
                points={chartPoints}
                height={layout.width >= 600 ? d.size.chartHeightWide : d.size.chartHeightPhone}
                showArea
                baseline="auto"
                color={d.color.primary}
              />
            </ChartFrame>
          </Section>

          <Section title="Ways to stretch it">
            <ListGroup>
              {plan.suggestions.map((suggestion, index) => (
                <SuggestionRow
                  key={`${suggestion.kind}-${suggestion.categoryId ?? index}`}
                  suggestion={suggestion}
                  money={money}
                  targetMonths={plan.emergencyFundTargetMonths}
                />
              ))}
            </ListGroup>
          </Section>

          <Section title="Classify your expenses">
            {report.categories.length === 0 ? (
              <EmptyState
                compact
                title="No spending history yet"
                message="Record a few transactions so Wallnut can estimate your essential, flexible and discretionary spending."
              />
            ) : (
              <View style={{ gap: d.space.related }}>
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  Essential expenses are always kept in every profile. Flexible and discretionary spending is reduced
                  by the profiles; changes apply immediately.
                </AppText>
                <View>
                  {report.categories.map((view, index) => (
                    <React.Fragment key={view.storageKey}>
                      {index > 0 ? (
                        <View style={{ height: 1, backgroundColor: d.color.divider }} />
                      ) : null}
                      <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
                        <Row justify="space-between" align="center" gap="md">
                          <Row gap="sm" align="center" style={{ flex: 1, minWidth: 0 }}>
                            <View
                              style={{
                                width: d.space.related,
                                height: d.space.related,
                                borderRadius: d.shape.chip,
                                backgroundColor: view.color || d.color.primary,
                              }}
                            />
                            <AppText variant="row" numberOfLines={1} style={{ color: d.color.ink, flexShrink: 1 }}>
                              {view.name}
                            </AppText>
                          </Row>
                          <Row gap="xs" align="baseline">
                            <MoneyText
                              amount={view.monthlyAmount}
                              variant="money"
                              tone="neutral"
                              showSign={false}
                            />
                            <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                              /mo
                            </AppText>
                          </Row>
                        </Row>
                        <Row gap="sm" wrap>
                          {SURVIVAL_BUCKETS.map((bucket) => (
                            <Chip
                              key={bucket}
                              label={SURVIVAL_BUCKET_LABELS[bucket]}
                              selected={view.bucket === bucket}
                              onPress={() => setBucket(view, bucket)}
                              size="sm"
                            />
                          ))}
                          {view.isOverride ? (
                            <AppText variant="meta" style={{ color: d.color.mutedInk, alignSelf: 'center' }}>
                              custom
                            </AppText>
                          ) : null}
                        </Row>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              </View>
            )}
          </Section>

          <InfoBanner
            message={`Accessible cash counts spendable account balances (${money.format(
              report.startingCash,
            )}); investments, insurance and unused credit limits are excluded. Category estimates start from your ${report.historicalMonths}-month average, with scheduled recurring bills and installments counted once rather than twice. Active installment EMIs (${money.format(
              report.installmentMonthly,
            )}) and open borrowed debts due within 30 days or overdue (${money.format(
              report.debtDueMonthly,
            )}) are always kept as essential. Daily burn assumes a 30-day month and no future income. These are estimates, not predictions.`}
          />
        </View>
      )}
    </ScrollScreen>
  );
}

/* ------------------------------ Suggestion row ------------------------------ */

function suggestionIcon(kind: SurvivalSuggestion['kind']): IconName {
  switch (kind) {
    case 'reduced_profile':
      return 'trending-down-outline';
    case 'essentials_profile':
      return 'shield-outline';
    case 'cut_category':
      return 'remove-circle-outline';
    case 'build_buffer':
      return 'cash-outline';
    default:
      return 'checkmark-circle-outline';
  }
}

function suggestionCopy(
  suggestion: SurvivalSuggestion,
  money: MoneyFormat,
  targetMonths: number,
): { title: string; detail: string } {
  const gain = extraDaysCopy(suggestion.daysGained, money);
  switch (suggestion.kind) {
    case 'reduced_profile':
      return {
        title: 'Switch to reduced spending',
        detail: `Keeping flexible spending at 70% and discretionary at 50% frees ${money.format(
          suggestion.amount,
        )} a month${gain}.`,
      };
    case 'essentials_profile':
      return {
        title: 'Try essentials only',
        detail: `Pausing flexible and discretionary spending frees ${money.format(
          suggestion.amount,
        )} a month${gain}.`,
      };
    case 'cut_category':
      return {
        title: `Pause ${suggestion.categoryName ?? 'a category'}`,
        detail: `Skipping ${suggestion.categoryName ?? 'this category'} saves about ${money.format(
          suggestion.amount,
        )} a month${gain}.`,
      };
    case 'build_buffer':
      return {
        title: 'Build your emergency buffer',
        detail: `Adding ${money.format(suggestion.amount)} to accessible cash would reach ${targetMonths} months of essentials${gain}.`,
      };
    default:
      return {
        title: 'Buffer looks steady',
        detail: 'No profile cut or buffer gap stands out with your current numbers.',
      };
  }
}

function SuggestionRow({
  suggestion,
  money,
  targetMonths,
}: {
  suggestion: SurvivalSuggestion;
  money: MoneyFormat;
  targetMonths: number;
}) {
  const theme = useTheme();
  const d = theme.design;
  const copy = suggestionCopy(suggestion, money, targetMonths);
  const color = suggestion.kind === 'steady' ? d.color.income : d.color.primary;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item, paddingVertical: d.space.item }}>
      <View
        style={{
          width: d.size.ledgerIcon,
          height: d.size.ledgerIcon,
          borderRadius: d.shape.categoryTile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: hexToRgba(color, theme.mode === 'dark' ? 0.22 : 0.12),
        }}>
        <Ionicons name={suggestionIcon(suggestion.kind)} size={d.size.iconRow} color={color} accessible={false} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: d.space.tight }}>
        <AppText variant="row" style={{ color: d.color.ink }}>
          {copy.title}
        </AppText>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          {copy.detail}
        </AppText>
      </View>
    </View>
  );
}
