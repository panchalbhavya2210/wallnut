import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, IconName, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { Button, Chip, IconButton, SegmentedControl, SettingSwitch } from '@/components/ui/controls';
import { StatusLabel } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import {
  createRule,
  deleteRule,
  describeRule,
  listRules,
  parseActions,
  parseConditions,
  updateRule,
  type RuleAction,
  type RuleActionType,
  type RuleCondition,
  type RuleField,
  type RuleOperator,
} from '@/services/rules.service';
import { buildCategoryTree, listCategories } from '@/services/categories.service';
import { listAccounts } from '@/services/accounts.service';
import { listTags } from '@/services/tags.service';
import type { Rule } from '@/db/schema';

const FIELDS: { value: RuleField; label: string }[] = [
  { value: 'merchant', label: 'Merchant' },
  { value: 'description', label: 'Description' },
  { value: 'amount', label: 'Amount' },
  { value: 'type', label: 'Type' },
];

const OPERATORS: { value: RuleOperator; label: string }[] = [
  { value: 'contains', label: 'contains' },
  { value: 'equals', label: 'is' },
  { value: 'startsWith', label: 'starts with' },
  { value: 'endsWith', label: 'ends with' },
  { value: 'gt', label: 'greater than' },
  { value: 'lt', label: 'less than' },
];

const ACTION_TYPES: [RuleActionType, string][] = [
  ['set_category', 'Set category'],
  ['set_account', 'Set account'],
  ['set_merchant', 'Rename merchant'],
  ['add_tag', 'Add tag'],
  ['mark_review', 'Mark for review'],
  ['mark_recurring', 'Mark recurring'],
];

/**
 * Transaction rules — deterministic, visible, and easy to switch off.
 *
 * Ledger template (§06): each rule shows its name, conditions, target, priority
 * and apply/suggest mode in plain words; the enable switch is a SettingSwitch
 * row. The editor is a contract FormSheet with labelled fields and pickers.
 */
export default function RulesScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [name, setName] = useState('');
  const [matchType, setMatchType] = useState<'all' | 'any'>('all');
  const [conditions, setConditions] = useState<RuleCondition[]>([{ field: 'merchant', operator: 'contains', value: '' }]);
  const [actions, setActions] = useState<RuleAction[]>([{ type: 'set_category', value: '' }]);
  const [mode, setMode] = useState<'apply' | 'suggest'>('apply');
  const [priority, setPriority] = useState('1');
  const [picker, setPicker] = useState<'none' | 'category' | 'account'>('none');
  const [pickerTarget, setPickerTarget] = useState(0);

  const query = useQuery(async () => {
    const [rules, categories, accounts, tags] = await Promise.all([listRules(), listCategories(), listAccounts(), listTags()]);
    return { rules, categories, accounts, tags };
  }, []);

  const rules = useMemo(() => query.data?.rules ?? [], [query.data?.rules]);

  const openEditor = (rule: Rule | null) => {
    const index = rule ? rules.findIndex((entry) => entry.id === rule.id) : -1;
    setEditing(rule);
    setName(rule?.name ?? '');
    setMatchType(rule?.matchType ?? 'all');
    setConditions(rule ? parseConditions(rule) : [{ field: 'merchant', operator: 'contains', value: '' }]);
    setActions(rule ? parseActions(rule) : [{ type: 'set_category', value: '' }]);
    setMode(rule?.mode === 'suggest' ? 'suggest' : 'apply');
    setPriority(String(rule ? (index >= 0 ? index + 1 : rule.sortOrder + 1) : rules.length + 1));
    setEditorOpen(true);
  };

  const reorder = async (targetId: string, targetSortOrder: number, desiredIndex: number) => {
    const entries = rules.map((rule) => ({ id: rule.id, sortOrder: rule.sortOrder }));
    if (!entries.some((entry) => entry.id === targetId)) entries.push({ id: targetId, sortOrder: targetSortOrder });
    const ordered = entries
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter((entry) => entry.id !== targetId);
    ordered.splice(Math.max(0, Math.min(ordered.length, desiredIndex)), 0, { id: targetId, sortOrder: targetSortOrder });
    for (let index = 0; index < ordered.length; index += 1) {
      const entry = entries.find((candidate) => candidate.id === ordered[index]!.id);
      if (!entry || entry.sortOrder !== index) {
        await updateRule(ordered[index]!.id, { sortOrder: index });
      }
    }
  };

  const save = async () => {
    try {
      if (!name.trim()) throw new Error('Give the rule a name.');
      if (conditions.some((condition) => !condition.value.trim())) throw new Error('Fill in every condition value.');
      const parsedPriority = Number(priority.trim());
      if (!Number.isFinite(parsedPriority) || parsedPriority < 1 || Math.floor(parsedPriority) !== parsedPriority) {
        throw new Error('Enter a priority of 1 or more.');
      }
      const desiredIndex = Math.max(0, Math.floor(parsedPriority) - 1);
      if (editing) {
        await updateRule(editing.id, { name, matchType, conditions, actions, mode });
        await reorder(editing.id, editing.sortOrder, Math.min(desiredIndex, Math.max(0, rules.length - 1)));
        toast.success('Rule updated');
      } else {
        const created = await createRule({ name, matchType, conditions, actions, mode });
        await reorder(created.id, created.sortOrder, Math.min(desiredIndex, rules.length));
        toast.success('Rule created');
      }
      setEditorOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the rule');
    }
  };

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Transaction rules"
        subtitle="Categorise, rename and flag new transactions automatically"
        hint={{ id: 'rules', message: 'Rules run on new and imported transactions: match a merchant or amount, then set its category, rename it, or flag it for review.' }}
        right={<IconButton icon="add" onPress={() => openEditor(null)} accessibilityLabel="Add rule" />}
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Loading rules…" />
      ) : query.error && !query.data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : rules.length === 0 ? (
        <EmptyState
          title="No rules yet"
          message='Example: if the merchant contains "Swiggy", set the category to Food & Dining. Rules only run on new and imported transactions.'
          actionLabel="Create a rule"
          onAction={() => openEditor(null)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View>
            {rules.map((rule, index) => (
              <React.Fragment key={rule.id}>
                {index > 0 ? <Divider /> : null}
                <RuleRow
                  rule={rule}
                  index={index}
                  onEdit={() => openEditor(rule)}
                  onDelete={async () => {
                    const ok = await confirm({
                      title: `Delete "${rule.name}"?`,
                      message: 'New transactions will stop matching it. Existing transactions are not changed.',
                      tone: 'danger',
                      confirmLabel: 'Delete',
                    });
                    if (!ok) return;
                    try {
                      await deleteRule(rule.id);
                      toast.show('Rule deleted');
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : 'Could not delete the rule');
                    }
                  }}
                  onToggle={async (value) => {
                    try {
                      await updateRule(rule.id, { isEnabled: value });
                      toast.show(value ? 'Rule enabled' : 'Rule paused');
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : 'Could not update the rule');
                    }
                  }}
                />
              </React.Fragment>
            ))}
          </View>

          <InfoBanner message="Rules run when a transaction is created, edited or imported — never retroactively, so your existing categorisation is never silently rewritten." />
        </View>
      )}

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit rule' : 'New rule'}
        submitLabel={editing ? 'Save rule' : 'Create rule'}
        onSubmit={save}>
        <Field label="Rule name" value={name} onChangeText={setName} placeholder="e.g. Swiggy → Food & Dining" />

        <View style={{ gap: d.space.tight }}>
          <Field label="Priority" value={priority} onChangeText={setPriority} keyboardType="numeric" placeholder="1" />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            Lower numbers run first.
          </AppText>
        </View>

        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Match
          </AppText>
          <SegmentedControl
            options={[
              { value: 'all', label: 'Match all' },
              { value: 'any', label: 'Match any' },
            ]}
            value={matchType}
            onChange={setMatchType}
          />
        </View>

        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Mode
          </AppText>
          <SegmentedControl
            options={[
              { value: 'suggest', label: 'Suggest only' },
              { value: 'apply', label: 'Apply silently' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <AppText variant="meta" style={{ color: d.color.mutedInk }}>
            {mode === 'suggest'
              ? 'Suggest preselects the category on import and names the rule that suggested it. Nothing is written on its own.'
              : 'Apply silently writes the matching action automatically on new, edited and imported transactions.'}
          </AppText>
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Conditions
          </AppText>
          {conditions.map((condition, index) => (
            <View key={index} style={{ gap: d.space.related }}>
              {index > 0 ? <Divider /> : null}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Condition {index + 1}
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                {FIELDS.map((field) => (
                  <Chip
                    key={field.value}
                    size="sm"
                    label={field.label}
                    selected={condition.field === field.value}
                    onPress={() =>
                      setConditions((current) => current.map((entry, i) => (i === index ? { ...entry, field: field.value } : entry)))
                    }
                  />
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                {OPERATORS.map((operator) => (
                  <Chip
                    key={operator.value}
                    size="sm"
                    label={operator.label}
                    selected={condition.operator === operator.value}
                    onPress={() =>
                      setConditions((current) => current.map((entry, i) => (i === index ? { ...entry, operator: operator.value } : entry)))
                    }
                  />
                ))}
              </View>
              <Field
                label="Value"
                value={condition.value}
                onChangeText={(value) =>
                  setConditions((current) => current.map((entry, i) => (i === index ? { ...entry, value } : entry)))
                }
                placeholder={condition.field === 'amount' ? 'e.g. 10000' : 'e.g. swiggy'}
              />
              {conditions.length > 1 ? (
                <Button
                  label="Remove condition"
                  variant="ghost"
                  onPress={() => setConditions((current) => current.filter((_, i) => i !== index))}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
            </View>
          ))}
          <Button
            label="Add condition"
            variant="secondary"
            onPress={() => setConditions((current) => [...current, { field: 'merchant', operator: 'contains', value: '' }])}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>

        <View style={{ gap: d.space.related }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Actions
          </AppText>
          {actions.map((action, index) => (
            <View key={index} style={{ gap: d.space.related }}>
              {index > 0 ? <Divider /> : null}
              <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                Action {index + 1}
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                {ACTION_TYPES.map(([value, label]) => (
                  <Chip
                    key={value}
                    size="sm"
                    label={label}
                    selected={action.type === value}
                    onPress={() =>
                      setActions((current) => current.map((entry, i) => (i === index ? { type: value, value: '' } : entry)))
                    }
                  />
                ))}
              </View>
              {action.type === 'set_category' ? (
                <PickerField
                  label="Category"
                  value={query.data?.categories.find((category) => category.id === action.value)?.name ?? 'Choose category'}
                  icon="pricetag-outline"
                  onPress={() => {
                    setPickerTarget(index);
                    setPicker('category');
                  }}
                />
              ) : action.type === 'set_account' ? (
                <PickerField
                  label="Account"
                  value={query.data?.accounts.find((account) => account.id === action.value)?.name ?? 'Choose account'}
                  icon="wallet-outline"
                  onPress={() => {
                    setPickerTarget(index);
                    setPicker('account');
                  }}
                />
              ) : action.type === 'add_tag' ? (
                (query.data?.tags ?? []).length === 0 ? (
                  <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                    No tags yet. Create one from Tags first.
                  </AppText>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.size.chipGap }}>
                    {(query.data?.tags ?? []).map((tag) => (
                      <Chip
                        key={tag.id}
                        size="sm"
                        label={tag.name}
                        color={tag.color}
                        selected={action.value === tag.name}
                        onPress={() =>
                          setActions((current) => current.map((entry, i) => (i === index ? { ...entry, value: tag.name } : entry)))
                        }
                      />
                    ))}
                  </View>
                )
              ) : action.type === 'set_merchant' ? (
                <Field
                  label="New merchant name"
                  value={action.value}
                  onChangeText={(value) =>
                    setActions((current) => current.map((entry, i) => (i === index ? { ...entry, value } : entry)))
                  }
                  placeholder="e.g. Amazon"
                />
              ) : (
                <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                  No value needed for this action.
                </AppText>
              )}
              {actions.length > 1 ? (
                <Button
                  label="Remove action"
                  variant="ghost"
                  onPress={() => setActions((current) => current.filter((_, i) => i !== index))}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
            </View>
          ))}
          <Button
            label="Add action"
            variant="secondary"
            onPress={() => setActions((current) => [...current, { type: 'set_category', value: '' }])}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      </FormSheet>

      <PickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker('none')}
        title="Category"
        items={buildCategoryTree(query.data?.categories ?? []).flatMap((parent) => [
          { id: parent.id, label: parent.name, icon: parent.icon as IconName, color: parent.color },
          ...parent.children.map((child) => ({ id: child.id, label: child.name, icon: child.icon as IconName, color: child.color, section: parent.name })),
        ])}
        selectedId={actions[pickerTarget]?.value || null}
        onSelect={(item) => {
          setActions((current) => current.map((entry, i) => (i === pickerTarget ? { ...entry, value: item.id } : entry)));
          setPicker('none');
        }}
      />
      <PickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker('none')}
        title="Account"
        items={(query.data?.accounts ?? []).map((account) => ({ id: account.id, label: account.name, icon: 'wallet-outline' as IconName }))}
        selectedId={actions[pickerTarget]?.value || null}
        onSelect={(item) => {
          setActions((current) => current.map((entry, i) => (i === pickerTarget ? { ...entry, value: item.id } : entry)));
          setPicker('none');
        }}
      />
    </ScrollScreen>
  );
}

/* --------------------------------- Rule row -------------------------------- */

function RuleRow({
  rule,
  index,
  onEdit,
  onDelete,
  onToggle,
}: {
  rule: Rule;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: (value: boolean) => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  const description = describeRule(rule);
  return (
    <View style={{ paddingVertical: d.space.tight, gap: d.space.related }}>
      <SettingSwitch
        title={rule.name}
        subtitle={rule.matchType === 'any' ? 'Matches any condition' : 'Matches all conditions'}
        value={rule.isEnabled}
        onValueChange={onToggle}
      />
      <View style={{ gap: d.space.tight }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d.space.related }}>
          <StatusLabel
            label={rule.mode === 'suggest' ? 'Suggests only' : 'Applies silently'}
            tone={rule.mode === 'suggest' ? 'primary' : 'positive'}
          />
          <StatusLabel label={`Priority ${index + 1}`} tone="neutral" />
        </View>
        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
          When {description.when}
        </AppText>
        <AppText variant="body" style={{ color: d.color.ink }}>
          Then {description.then || 'no action'}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.related, marginTop: d.space.tight }}>
          <Button label="Edit" variant="secondary" onPress={onEdit} accessibilityLabel={`Edit rule ${rule.name}`} style={{ flex: 1 }} />
          <IconButton icon="trash-outline" onPress={onDelete} color={d.color.expense} accessibilityLabel={`Delete rule ${rule.name}`} />
        </View>
      </View>
    </View>
  );
}

/* ------------------------------ Picker field ------------------------------- */

function PickerField({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  icon: IconName;
  onPress: () => void;
}) {
  const theme = useTheme();
  const d = theme.design;
  return (
    <View style={{ gap: d.space.tight }}>
      <AppText variant="action" style={{ color: d.color.ink }}>
        {label}
      </AppText>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: d.space.item,
          minHeight: d.size.field,
          paddingHorizontal: d.size.fieldHorizontalInset,
          borderRadius: d.shape.input,
          borderWidth: 1,
          borderColor: d.color.outline,
          backgroundColor: pressed ? d.color.pressed : d.color.mutedSurface,
        })}>
        <Ionicons name={icon} size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
        <AppText variant="body" numberOfLines={2} style={{ flex: 1, color: d.color.ink }}>
          {value}
        </AppText>
        <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
      </Pressable>
    </View>
  );
}
