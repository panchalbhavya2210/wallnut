import React, { useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useDesignLayout } from '@/hooks/useDesignLayout';
import { useTheme } from '@/theme/theme';
import { Divider, ScrollScreen, ScreenHeader } from '@/components/ui/layout';
import { AppText } from '@/components/ui/text';
import { IconButton } from '@/components/ui/controls';
import { EmptyState, ErrorBlock, InfoBanner, LoadingBlock } from '@/components/ui/feedback';
import { Field, FormSheet } from '@/components/ui/sheets';
import { COLOR_CHOICES, ColorField } from '@/components/ui/ColorField';
import { confirm } from '@/components/ui/confirm';
import { useQuery } from '@/hooks/useQuery';
import { toast } from '@/stores/ui.store';
import { createTag, deleteTag, listTags, tagUsageCounts } from '@/services/tags.service';
import type { Tag } from '@/db/schema';

const DEFAULT_TAG_COLOR = COLOR_CHOICES[15]!;

/** Tags — cross-cutting labels that sit beside categories. */
export default function TagsScreen() {
  const theme = useTheme();
  const d = theme.design;
  const layout = useDesignLayout();
  const [editorOpen, setEditorOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_TAG_COLOR);

  const query = useQuery(async () => {
    const [tags, counts] = await Promise.all([listTags(), tagUsageCounts()]);
    return { tags, counts };
  }, []);

  const save = async () => {
    try {
      if (!name.trim()) throw new Error('Give the tag a name.');
      await createTag(name, color);
      setEditorOpen(false);
      setName('');
      toast.success('Tag created');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the tag');
    }
  };

  const remove = async (tag: Tag) => {
    const count = query.data?.counts[tag.id] ?? 0;
    const ok = await confirm({
      title: `Delete "${tag.name}"?`,
      message:
        count > 0
          ? `The tag is removed from ${count} transaction${count === 1 ? '' : 's'}. The transactions themselves stay in the ledger.`
          : 'The tag is removed from all transactions. Nothing uses it right now.',
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await deleteTag(tag.id);
      toast.show('Tag deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the tag');
    }
  };

  const tags = query.data?.tags ?? [];

  return (
    <ScrollScreen>
      <ScreenHeader
        title="Tags"
        subtitle="Trips, work, family, tax — anything that cuts across categories"
        hint={{ id: 'tags', message: 'Tags cut across categories — Trip, Work, Family, Tax. Tag transactions in the composer and filter by them anywhere.' }}
        right={<IconButton icon="add" onPress={() => setEditorOpen(true)} accessibilityLabel="Add tag" />}
      />

      {query.loading && !query.data ? (
        <LoadingBlock label="Loading tags…" />
      ) : query.error && !query.data ? (
        <ErrorBlock message={query.error.message} onRetry={query.refresh} />
      ) : tags.length === 0 ? (
        <EmptyState
          title="No tags yet"
          message="Tags travel with a transaction in addition to its category — perfect for a trip that spans flights, food and hotels."
          actionLabel="Create a tag"
          onAction={() => setEditorOpen(true)}
        />
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View>
            {tags.map((tag, index) => {
              const count = query.data?.counts[tag.id] ?? 0;
              const usageLabel = count === 0 ? 'Not used yet' : `${count} transaction${count === 1 ? '' : 's'}`;
              return (
                <React.Fragment key={tag.id}>
                  {index > 0 ? <Divider /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: d.space.item }}>
                    <View
                      accessible
                      accessibilityLabel={`${tag.name}, ${usageLabel}`}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: d.size.ledgerRowGap,
                        paddingVertical: d.space.item,
                        minHeight: d.size.ledgerRowTwoLine,
                      }}>
                      <View
                        style={{
                          width: d.size.ledgerIcon,
                          height: d.size.ledgerIcon,
                          borderRadius: d.shape.categoryTile,
                          backgroundColor: d.color.mutedSurface,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: tag.color }} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: d.space.micro }}>
                        <AppText variant="row" numberOfLines={2} style={{ color: d.color.ink }}>
                          {tag.name}
                        </AppText>
                        <AppText variant="meta" style={{ color: d.color.mutedInk }}>
                          {usageLabel}
                        </AppText>
                      </View>
                    </View>
                    <IconButton
                      icon="trash-outline"
                      onPress={() => void remove(tag)}
                      color={d.color.expense}
                      accessibilityLabel={`Delete tag ${tag.name}`}
                    />
                  </View>
                </React.Fragment>
              );
            })}
          </View>

          <View style={{ gap: d.space.related }}>
            <AppText variant="section" style={{ color: d.color.ink }}>
              How tags differ from categories
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
              <Ionicons
                name="pricetag-outline"
                size={d.size.iconRow}
                color={d.color.mutedInk}
                style={{ marginTop: d.space.micro }}
                accessible={false}
              />
              <AppText variant="body" style={{ flex: 1, color: d.color.mutedInk }}>
                A category answers “what was this?” — one per transaction (or per split).
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: d.space.item }}>
              <Ionicons
                name="pricetags-outline"
                size={d.size.iconRow}
                color={d.color.mutedInk}
                style={{ marginTop: d.space.micro }}
                accessible={false}
              />
              <AppText variant="body" style={{ flex: 1, color: d.color.mutedInk }}>
                Tags answer “what was it part of?” — many per transaction, reused across categories.
              </AppText>
            </View>
          </View>

          <InfoBanner message="Use the delete button beside a tag to remove it. Filter any list by tags from the Transactions filter sheet." />
        </View>
      )}

      <FormSheet visible={editorOpen} onClose={() => setEditorOpen(false)} title="New tag" submitLabel="Create tag" onSubmit={save}>
        <Field label="Tag name" value={name} onChangeText={setName} placeholder="e.g. Goa trip" autoFocus />
        <ColorField
          value={color}
          onChange={setColor}
          hint="Pick a swatch or paste any 6-digit hex. The colour marks this tag in lists and filters."
        />
      </FormSheet>
    </ScrollScreen>
  );
}
