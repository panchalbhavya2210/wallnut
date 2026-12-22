import React from 'react';
import { View } from 'react-native';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { hexToRgba } from '@/theme/design';
import { KeyValueRow, ListGroup, Row, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { MetricPanel, Section, StatusLabel, type StatusTone } from '@/components/ui/primitives';
import { AppText, MoneyText } from '@/components/ui/text';
import { ProgressBar } from '@/components/ui/controls';
import { ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { PRIVACY_MASK, useMoney, type MoneyFormat } from '@/hooks/useMoney';
import { useQuery } from '@/hooks/useQuery';
import { useSettingsStore } from '@/stores/settings.store';
import { getFinancialHealth, type FinancialHealth } from '@/services/reports.service';
import type {
  HealthBand,
  HealthComponentKey,
  HealthComponentScore,
  HealthComponentStatus,
} from '@/utils/health-score';

/**
 * Financial health — Analysis template (DESIGN.md §06/§08) with a transparent
 * deterministic score: five visible component scores, each with its weight,
 * plain-language rule and the metrics behind it, followed by the descriptive
 * six-month figures. No AI, no advice, no hidden weighting; Privacy Mode masks
 * the score, bands and bars because they are amount-derived.
 */

const COMPONENT_LABELS: Record<HealthComponentKey, string> = {
  savings: 'Savings',
  reserve: 'Emergency reserve',
  budgets: 'Budget adherence',
  debt: 'Debt load',
  commitments: 'Recurring commitments',
};

const STATUS_LABELS: Record<HealthComponentStatus, string> = {
  strong: 'Strong',
  steady: 'Steady',
  needs_attention: 'Needs attention',
  no_data: 'Not enough data',
};

const STATUS_TONES: Record<HealthComponentStatus, StatusTone> = {
  strong: 'positive',
  steady: 'primary',
  needs_attention: 'warning',
  no_data: 'neutral',
};

const BAND_LABELS: Record<HealthBand, string> = {
  strong: 'Strong',
  steady: 'Steady',
  mixed: 'Mixed',
  needs_attention: 'Needs attention',
};

function componentDetail(key: HealthComponentKey, health: FinancialHealth, money: MoneyFormat): string {
  switch (key) {
    case 'savings':
      return money.hidden
        ? 'Share of income kept over the last six months.'
        : `Share of income kept over the last six months · ${money.percent(health.savingsRate, 0)}.`;
    case 'reserve':
      return money.hidden
        ? 'Months of spending covered by liquid balances.'
        : `${health.emergencyReserveMonths.toFixed(1)} months of spending covered by liquid balances.`;
    case 'budgets':
      return health.budgetsTotalCount === 0
        ? 'Add budgets to include this component.'
        : `${health.budgetsWithinCount} of ${health.budgetsTotalCount} budgets within their limit last period. Each percent over the limit costs one point.`;
    case 'debt':
      return 'Money you owe against a year of income. 0 at half a year’s income or more.';
    case 'commitments':
    default:
      return 'Recurring bills against monthly income. 0 at half your income or more.';
  }
}

export default function FinancialHealthScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const money = useMoney();
  const monthStartDay = useSettingsStore((state) => state.general.monthStartDay);
  const query = useQuery(() => getFinancialHealth(monthStartDay), [monthStartDay]);
  const health = query.data;

  const signedPercent = (value: number, digits: number) => {
    if (money.hidden) return money.percent(value, digits);
    if (value > 0) return `+${money.percent(value, digits)}`;
    if (value < 0) return `−${money.percent(Math.abs(value), digits)}`;
    return money.percent(0, digits);
  };

  return (
    <ScrollScreen>
      <ScreenHeader title="Financial health" subtitle="Score and six-month view" />

      {query.error && !health ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : query.loading || !health ? (
        <LoadingBlock label="Measuring…" />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <MetricPanel
            variant="focal"
            label="Financial health"
            value={
              <Row gap="xs" align="baseline">
                <AppText variant="display" style={{ color: d.color.onFocal }}>
                  {money.hidden ? PRIVACY_MASK : health.score === null ? '—' : String(health.score)}
                </AppText>
                {!money.hidden && health.score !== null ? (
                  <AppText variant="body" style={{ color: d.color.onFocal }}>
                    / 100
                  </AppText>
                ) : null}
              </Row>
            }
            qualifier={
              money.hidden
                ? 'Hidden while privacy mode is on.'
                : health.scoreBand
                  ? `Weighted score · ${BAND_LABELS[health.scoreBand]}`
                  : 'Not enough data to score yet.'
            }
            supporting={
              money.hidden ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Scores and derived figures are masked while privacy mode is on.
                </AppText>
              ) : health.score === null ? (
                <AppText variant="body" style={{ color: d.color.onFocal }}>
                  Add income, budgets or balances to see components.
                </AppText>
              ) : (
                <View style={{ gap: d.space.tight }}>
                  <ProgressBar
                    progress={Math.max(0, Math.min(100, health.score))}
                    height={d.size.progressTrack}
                    color={d.color.primary}
                    trackColor={hexToRgba(d.color.onFocal, 0.16)}
                  />
                  <AppText variant="meta" style={{ color: d.color.onFocal }}>
                    Transparent weighted average of the components below.
                  </AppText>
                </View>
              )
            }
            testID="financial-health-score"
          />

          <Section title="Score components">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                {health.scoreComponents.map((component) => (
                  <HealthComponentRow key={component.key} component={component} health={health} money={money} />
                ))}
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Weights: savings 25 · reserve 20 · budgets 15 · debt 20 · commitments 20. Missing components are
                skipped and their weight is shared across the rest.
              </AppText>
            </View>
          </Section>

          <Section title="Reserves and commitments">
            <View style={{ gap: d.space.related }}>
              <ListGroup>
                <KeyValueRow
                  label="Emergency reserve"
                  value={
                    <AppText variant="money" style={{ color: d.color.ink }}>
                      {money.hidden ? PRIVACY_MASK : `${health.emergencyReserveMonths.toFixed(1)} months`}
                    </AppText>
                  }
                />
                <KeyValueRow
                  label="Recurring commitments"
                  value={
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                      <MoneyText amount={health.monthlyRecurringCommitments} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        /month
                      </AppText>
                    </View>
                  }
                />
                <KeyValueRow
                  label="Subscriptions"
                  value={
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: d.space.micro }}>
                      <MoneyText amount={health.subscriptionAnnualCost} variant="money" tone="neutral" showSign={false} />
                      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                        /year
                      </AppText>
                    </View>
                  }
                />
              </ListGroup>
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Reserve = spendable balances ÷ your average monthly spending.
              </AppText>
            </View>
          </Section>

          <Section title="Debt and receivables">
            <ListGroup>
              <KeyValueRow
                label="Money you owe"
                value={<MoneyText amount={-health.totalDebt} variant="money" tone="negative" />}
              />
              <KeyValueRow
                label="Money owed to you"
                value={<MoneyText amount={health.receivables} variant="money" tone="positive" />}
              />
            </ListGroup>
          </Section>

          <Section title="Wealth">
            <ListGroup>
              <KeyValueRow
                label="Net worth"
                value={<MoneyText amount={health.netWorth} variant="money" tone="neutral" />}
              />
              <KeyValueRow
                label="Net worth growth (1 year)"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.netWorthGrowthPercent === null ? '—' : signedPercent(health.netWorthGrowthPercent, 1)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Investment value"
                value={<MoneyText amount={health.investmentValue} variant="money" tone="neutral" showSign={false} />}
              />
              <KeyValueRow
                label="Investment gain"
                value={<MoneyText amount={health.investmentGain} variant="money" tone="positive-negative" showSign />}
              />
            </ListGroup>
          </Section>

          <Section title="Budgets and goals">
            <ListGroup>
              <KeyValueRow
                label="Average budget used"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.budgetAdherencePercent === null ? 'No budgets' : money.percent(health.budgetAdherencePercent, 0)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Budgets over limit"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {String(health.budgetsOverCount)}
                  </AppText>
                }
              />
              <KeyValueRow
                label="Goal progress"
                value={
                  <AppText variant="money" style={{ color: d.color.ink }}>
                    {health.goalProgressPercent === null ? 'No goals' : money.percent(health.goalProgressPercent, 0)}
                  </AppText>
                }
              />
            </ListGroup>
          </Section>

          <InfoBanner message="The score is a transparent weighted average of the five components above, calculated on this device from your own numbers. It describes your data — it is not advice." />
        </View>
      )}
    </ScrollScreen>
  );
}

/* ----------------------------- Component row ----------------------------- */

function HealthComponentRow({
  component,
  health,
  money,
}: {
  component: HealthComponentScore;
  health: FinancialHealth;
  money: MoneyFormat;
}) {
  const d = useTheme().design;
  const score = component.score;
  const showScore = score !== null && !money.hidden;

  return (
    <View style={{ paddingVertical: d.space.item, gap: d.space.related }}>
      <Row justify="space-between" align="baseline" gap="md">
        <AppText variant="row" style={{ color: d.color.ink, flex: 1 }}>
          {COMPONENT_LABELS[component.key]}
        </AppText>
        {score !== null ? (
          <Row gap="xs" align="baseline">
            <AppText variant="money" style={{ color: d.color.ink }}>
              {money.hidden ? PRIVACY_MASK : String(score)}
            </AppText>
            {!money.hidden ? (
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                /100
              </AppText>
            ) : null}
          </Row>
        ) : (
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            No data
          </AppText>
        )}
      </Row>
      {showScore ? (
        <ProgressBar
          progress={Math.max(0, Math.min(100, score ?? 0))}
          height={d.size.progressTrack}
          color={d.color.primary}
          trackColor={d.color.mutedSurface}
        />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: d.space.related }}>
        {!money.hidden ? <StatusLabel label={STATUS_LABELS[component.status]} tone={STATUS_TONES[component.status]} /> : null}
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          Weight {component.weight}%
        </AppText>
      </View>
      <AppText variant="meta" style={{ color: d.color.mutedInk }}>
        {componentDetail(component.key, health, money)}
      </AppText>
    </View>
  );
}
