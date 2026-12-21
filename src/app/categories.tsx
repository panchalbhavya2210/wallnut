import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, IconName, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { IconButton, SegmentedControl } from '@/components/ui/controls';
import { LedgerRow } from '@/components/ui/primitives';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet, PickerSheet } from '@/components/ui/sheets';
import { COLOR_CHOICES, ColorField } from '@/components/ui/ColorField';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import { buildCategoryTree, createCategory, deleteCategory, listCategories, updateCategory } from '@/services/categories.service';
import { getCategoryBreakdown } from '@/services/analytics.service';
import { getPeriodRange } from '@/utils/date';
import type { Category } from '@/db/schema';

const DEFAULT_CATEGORY_COLOR = COLOR_CHOICES[0]!;

const ICON_CHOICES: IconName[] = [
  'restaurant-outline', 'cart-outline', 'car-outline', 'bag-handle-outline', 'receipt-outline', 'repeat-outline',
  'home-outline', 'film-outline', 'game-controller-outline', 'medkit-outline', 'barbell-outline', 'airplane-outline',
  'school-outline', 'person-outline', 'people-outline', 'pricetag-outline', 'cash-outline', 'laptop-outline',
  'trending-up-outline', 'gift-outline', 'add-circle-outline', 'ellipsis-horizontal-outline',
];

function iconLabel(icon: string): string {
  const words = icon.replace('-outline', '').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Manage categories and subcategories, with live spend for the current month.
 *
 * Preferences template (§06): type switch → parent/child list with hairline
 * dividers → editor sheet with labelled fields, colour and icon pickers.
 */
export default function CategoriesScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [tab, setTab] = useState<'expense' | 'income'>('expense');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [formType, setFormType] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<IconName>('pricetag-outline');
  const [color, setColor] = useState(DEFAULT_CATEGORY_COLOR);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [parentPickerOpen, setParentPickerOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const query = useQuery(async () => {
    const [categories, breakdown] = await Promise.all([
      listCategories({ includeArchived: true }),
      getCategoryBreakdown({ range: getPeriodRange('thisMonth', {}) }, { limit: 60 }),
    ]);
    return { categories, spendById: new Map(breakdown.rows.map((row) => [row.categoryId ?? 'none', row])) };
  }, []);

  const allCategories = useMemo(() => query.data?.categories ?? [], [query.data?.categories]);

  const categories = useMemo(
    () => allCategories.filter((category) => category.type === tab && !category.isArchived),
    [allCategories, tab],
  );

  const tree = useMemo(() => buildCategoryTree(categories), [categories]);

  const editingHasChildren = Boolean(editing && allCategories.some((category) => category.parentId === editing.id));
  const showParentPicker = !editing || !editingHasChildren;

  const parentOptions = useMemo(
    () =>
      allCategories.filter(
        (category) =>
          !category.parentId &&
          !category.isArchived &&
          category.type === formType &&
          category.id !== editing?.id,
      ),
    [allCategories, editing?.id, formType],
  );

  const parentItems = useMemo(
    () => [
      { id: '__none__', label: 'Top level (no parent)', icon: 'remove-outline' as IconName },
      ...parentOptions.map((category) => ({
        id: category.id,
        label: category.name,
        icon: (category.icon as IconName) || 'pricetag-outline',
        color: category.color,
      })),
    ],
    [parentOptions],
  );

  const selectedParent = parentId ? allCategories.find((category) => category.id === parentId) : undefined;
  const parentLabel = selectedParent?.name ?? 'Top level (no parent)';

  const openEditor = (category: Category | null, parent: string | null) => {
    const parentCategory = parent ? allCategories.find((entry) => entry.id === parent) : undefined;
    setEditing(category);
    setParentId(category?.parentId ?? parent);
    setFormType(category?.type ?? parentCategory?.type ?? tab);
    setName(category?.name ?? '');
    setIcon((category?.icon as IconName) ?? 'pricetag-outline');
    setColor(category?.color ?? DEFAULT_CATEGORY_COLOR);
    setIconPickerOpen(false);
    setParentPickerOpen(false);
    setFormKey((value) => value + 1);
    setEditorOpen(true);
  };

  const handleTypeChange = (next: 'expense' | 'income') => {
    setFormType(next);
    if (parentId) {
      const parentCategory = allCategories.find((category) => category.id === parentId);
      if (!parentCategory || parentCategory.type !== next) setParentId(null);
    }
  };

  const save = async () => {
    try {
      if (!name.trim()) throw new Error('Give the category a name.');
      if (editing) {
        await updateCategory(editing.id, {
          name: name.trim(),
          icon,
          color,
          ...(showParentPicker ? { parentId } : {}),
        });
        toast.success('Category updated');
      } else {
        await createCategory({ name: name.trim(), icon, color, parentId, type: formType });
        toast.success('Category created');
      }
      setEditorOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save category');
    }
  };

  const remove = async (category: Category) => {
    const ok = await confirm({
      title: `Delete "${category.name}"?`,
      message: 'Transactions move to the parent category (or Other) — nothing is lost.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const result = await deleteCategory(category.id);
      toast.show(`Category deleted · ${result.reassigned} transaction${result.reassigned === 1 ? '' : 's'} reassigned`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete category');
    }
  };

  const subcategoryCount = tree.reduce((sum, entry) => sum + entry.children.length, 0);
  const childInset = d.space.roomy + d.size.ledgerIcon + d.size.ledgerRowGap;

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Categories"
        subtitle={query.data ? `${tree.length} top-level · ${subcategoryCount} subcategories` : 'Spending and income categories'}
        right={<IconButton icon="add" onPress={() => openEditor(null, null)} accessibilityLabel="Add category" />}
      />

      <View style={{ gap: layout.sectionGap }}>
        <SegmentedControl
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {query.loading && !query.data ? (
          <LoadingBlock label="Loading categories…" />
        ) : query.error && !query.data ? (
          <ErrorBlock message={query.error.message} onRetry={query.refresh} />
        ) : tree.length === 0 ? (
          <EmptyState
            title="No categories"
            message={
              tab === 'income'
                ? 'Create your first income category to organise where money comes from.'
                : 'Create your first category to organise spending.'
            }
            actionLabel="Add category"
            onAction={() => openEditor(null, null)}
          />
        ) : (
          <View>
            {tree.map((parent, parentIndex) => {
              const spend = query.data?.spendById.get(parent.id);
              const parentMeta = `${parent.type === 'income' ? 'Income' : 'Expense'} · ${
                spend ? `${spend.count} transaction${spend.count === 1 ? '' : 's'} this month` : 'No spending this month'
              }`;

              return (
                <View key={parent.id}>
                  {parentIndex > 0 ? <Divider /> : null}
                  <LedgerRow
                    title={parent.name}
                    subtitle={parentMeta}
                    amountMinor={spend?.total}
                    amountTone="neutral"
                    showSign={false}
                    icon={(parent.icon as IconName) || 'pricetag-outline'}
                    iconColor={parent.color}
                    onPress={() => openEditor(parent, null)}
                    accessibilityHint="Opens the category editor"
                  />
                  {parent.children.map((child) => {
                    const childSpend = query.data?.spendById.get(child.id);
                    const childMeta = `${child.type === 'income' ? 'Income' : 'Expense'} · ${
                      childSpend ? `${childSpend.count} transaction${childSpend.count === 1 ? '' : 's'} this month` : 'No spending this month'
                    }`;
                    return (
                      <React.Fragment key={child.id}>
                        <Divider inset={childInset} />
                        <LedgerRow
                          title={child.name}
                          subtitle={childMeta}
                          amountMinor={childSpend?.total}
                          amountTone="neutral"
                          showSign={false}
                          icon={(child.icon as IconName) || 'pricetag-outline'}
                          iconColor={child.color}
                          onPress={() => openEditor(child, parent.id)}
                          accessibilityHint="Opens the category editor"
                          style={{ paddingLeft: d.space.roomy }}
                        />
                      </React.Fragment>
                    );
                  })}
                  <Divider inset={childInset} />
                  <Pressable
                    onPress={() => openEditor(null, parent.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Add subcategory under ${parent.name}`}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: d.size.ledgerRowGap,
                      paddingLeft: d.space.roomy,
                      paddingVertical: d.space.related,
                      minHeight: d.size.touchTarget + d.space.related,
                      backgroundColor: pressed ? d.color.pressed : 'transparent',
                    })}>
                    <View style={{ width: d.size.ledgerIcon, height: d.size.ledgerIcon, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="add" size={d.size.iconRow} color={d.color.primary} accessible={false} />
                    </View>
                    <AppText variant="action" style={{ color: d.color.primary }}>
                      Add subcategory
                    </AppText>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        <InfoBanner message="Subcategories roll up into their parent everywhere: dashboards, budgets and reports. Drill into a parent to see the breakdown." />
      </View>

      <FormSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit category' : parentId ? 'New subcategory' : 'New category'}
        submitLabel={editing ? 'Save' : 'Create'}
        onSubmit={save}
        destructive={Boolean(editing)}
        onDelete={editing ? () => { setEditorOpen(false); void remove(editing); } : undefined}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Groceries" autoFocus />

        {!editing ? (
          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Type
            </AppText>
            <SegmentedControl
              options={[
                { value: 'expense', label: 'Expense' },
                { value: 'income', label: 'Income' },
              ]}
              value={formType}
              onChange={handleTypeChange}
            />
          </View>
        ) : null}

        {showParentPicker ? (
          <View style={{ gap: d.space.tight }}>
            <AppText variant="action" style={{ color: d.color.ink }}>
              Parent category
            </AppText>
            <Pressable
              onPress={() => setParentPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Parent category: ${parentLabel}`}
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
              <Ionicons name="folder-outline" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
              <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: d.color.ink }}>
                {parentLabel}
              </AppText>
              <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
            </Pressable>
          </View>
        ) : null}

        <View style={{ gap: d.space.tight }}>
          <AppText variant="action" style={{ color: d.color.ink }}>
            Icon
          </AppText>
          <Pressable
            onPress={() => setIconPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Icon: ${iconLabel(icon)}. Change icon`}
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
            <View
              style={{
                width: d.size.ledgerIcon,
                height: d.size.ledgerIcon,
                borderRadius: d.shape.categoryTile,
                backgroundColor: d.color.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name={icon} size={d.size.iconRow} color={color} accessible={false} />
            </View>
            <AppText variant="body" style={{ flex: 1, color: d.color.ink }}>
              Tap to change icon
            </AppText>
            <Ionicons name="chevron-forward" size={d.size.iconRow} color={d.color.mutedInk} accessible={false} />
          </Pressable>
        </View>

        <ColorField
          key={formKey}
          label="Colour"
          value={color}
          onChange={setColor}
          hint="Pick a swatch or paste any 6-digit hex — the colour follows the category through charts, lists and budgets."
        />
      </FormSheet>

      <PickerSheet
        visible={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        title="Choose icon"
        items={ICON_CHOICES.map((choice) => ({
          id: choice,
          label: iconLabel(choice),
          icon: choice,
          color,
        }))}
        selectedId={icon}
        onSelect={(item) => {
          setIcon(item.id as IconName);
          setIconPickerOpen(false);
        }}
      />

      <PickerSheet
        visible={parentPickerOpen}
        onClose={() => setParentPickerOpen(false)}
        title="Parent category"
        items={parentItems}
        selectedId={parentId ?? '__none__'}
        onSelect={(item) => {
          setParentId(item.id === '__none__' ? null : item.id);
          setParentPickerOpen(false);
        }}
      />
    </ScrollScreen>
  );
}
