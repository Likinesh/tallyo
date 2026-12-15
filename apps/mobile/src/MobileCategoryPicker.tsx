import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  getPrimaryCategories,
  getSubCategoriesForPrimary,
  resolveCategorySelection,
  searchCategoryMatches,
  type Category,
  type CategoryKind,
} from '@tallyo/core';

export interface MobileCategoryPickerPalette {
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
}

export interface MobileCategoryPickerProps {
  categories: readonly Category[];
  value: string;
  onChange: (categoryId: string) => void;
  palette: MobileCategoryPickerPalette;
  fontScale?: number;
  kind?: CategoryKind;
  allowEmpty?: boolean;
  emptyLabel?: string;
  label?: string;
  testIDPrefix?: string;
}

/** Accessible searchable two-step (Primary -> Sub-category) selector for React Native. */
export function MobileCategoryPicker({
  categories,
  value,
  onChange,
  palette,
  fontScale = 1,
  kind,
  allowEmpty = false,
  emptyLabel = 'All categories',
  label = 'Category',
  testIDPrefix = 'category-picker',
}: MobileCategoryPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const primaries = useMemo(() => getPrimaryCategories(categories, kind), [categories, kind]);
  const resolved = useMemo(
    () => resolveCategorySelection(categories, value, kind),
    [categories, value, kind],
  );
  const subCategories = useMemo(
    () =>
      resolved.primaryId ? getSubCategoriesForPrimary(categories, resolved.primaryId, kind) : [],
    [categories, resolved.primaryId, kind],
  );
  const searchMatches = useMemo(
    () => searchCategoryMatches(categories, searchQuery, kind),
    [categories, searchQuery, kind],
  );

  const selectedLabel = resolved.selectedCategory
    ? resolved.primaryCategory && resolved.subCategoryId
      ? `${resolved.primaryCategory.name} -> ${resolved.selectedCategory.name}`
      : resolved.selectedCategory.name
    : allowEmpty
      ? emptyLabel
      : 'None selected';

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text
          style={{
            color: palette.text,
            fontWeight: '700',
            fontSize: 13 * fontScale,
          }}
        >
          {label}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: palette.primary,
            fontWeight: '600',
            fontSize: 12 * fontScale,
            flexShrink: 1,
            textAlign: 'right',
          }}
          numberOfLines={1}
        >
          {selectedLabel}
        </Text>
      </View>

      <View style={styles.searchRow}>
        <TextInput
          testID={`${testIDPrefix}-search`}
          accessibilityLabel={`Search ${label.toLowerCase()}`}
          placeholder="Search category (e.g. coffee, rent, groceries)..."
          placeholderTextColor={palette.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[
            styles.searchInput,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.text,
              fontSize: 14 * fontScale,
            },
          ]}
        />
        {searchQuery.trim() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear category search"
            onPress={() => setSearchQuery('')}
            style={[
              styles.clearBtn,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 * fontScale }}>
              Clear
            </Text>
          </Pressable>
        ) : null}
      </View>

      {searchQuery.trim().length > 0 ? (
        <View style={styles.stepSection}>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: 12 * fontScale,
              fontWeight: '600',
              marginBottom: 4,
            }}
          >
            Search matches ({searchMatches.length})
          </Text>
          {searchMatches.length === 0 ? (
            <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
              No matching category. Clear search or pick a primary category below.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
              {searchMatches.map((match) => {
                const active = value === match.category.id;
                return (
                  <Pressable
                    key={match.category.id}
                    testID={`${testIDPrefix}-match-${match.category.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={match.displayLabel}
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onChange(match.category.id);
                      setSearchQuery('');
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.primary : palette.surfaceMuted,
                        borderColor: active ? palette.primary : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? palette.primaryText : palette.text,
                        fontWeight: active ? '700' : '600',
                        fontSize: 13 * fontScale,
                      }}
                    >
                      {match.displayLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : null}

      <View style={styles.stepSection}>
        <Text
          style={{
            color: palette.textMuted,
            fontSize: 12 * fontScale,
            fontWeight: '600',
            marginBottom: 4,
          }}
        >
          1. Primary category
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {allowEmpty ? (
            <Pressable
              testID={`${testIDPrefix}-all`}
              accessibilityRole="button"
              accessibilityLabel={emptyLabel}
              accessibilityState={{ selected: value === '' }}
              onPress={() => onChange('')}
              style={[
                styles.chip,
                {
                  backgroundColor: value === '' ? palette.primary : palette.surfaceMuted,
                  borderColor: value === '' ? palette.primary : palette.border,
                },
              ]}
            >
              <Text
                style={{
                  color: value === '' ? palette.primaryText : palette.text,
                  fontWeight: value === '' ? '700' : '600',
                  fontSize: 13 * fontScale,
                }}
              >
                {emptyLabel}
              </Text>
            </Pressable>
          ) : null}
          {primaries.map((primary) => {
            const active = resolved.primaryId === primary.id;
            return (
              <Pressable
                key={primary.id}
                testID={`${testIDPrefix}-primary-${primary.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Primary category ${primary.name}`}
                accessibilityState={{ selected: active }}
                onPress={() => onChange(primary.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.primary : palette.surfaceMuted,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? palette.primaryText : palette.text,
                    fontWeight: active ? '700' : '600',
                    fontSize: 13 * fontScale,
                  }}
                >
                  {primary.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {resolved.primaryId && subCategories.length > 0 ? (
        <View style={styles.stepSection}>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: 12 * fontScale,
              fontWeight: '600',
              marginBottom: 4,
            }}
          >
            2. Sub-category (optional)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <Pressable
              testID={`${testIDPrefix}-sub-general`}
              accessibilityRole="button"
              accessibilityLabel={`All under ${resolved.primaryCategory?.name ?? 'primary'}`}
              accessibilityState={{ selected: !resolved.subCategoryId }}
              onPress={() => onChange(resolved.primaryId)}
              style={[
                styles.chip,
                {
                  backgroundColor: !resolved.subCategoryId ? palette.primary : palette.surfaceMuted,
                  borderColor: !resolved.subCategoryId ? palette.primary : palette.border,
                },
              ]}
            >
              <Text
                style={{
                  color: !resolved.subCategoryId ? palette.primaryText : palette.text,
                  fontWeight: !resolved.subCategoryId ? '700' : '600',
                  fontSize: 13 * fontScale,
                }}
              >
                General ({resolved.primaryCategory?.name ?? 'Primary'})
              </Text>
            </Pressable>
            {subCategories.map((sub) => {
              const active = resolved.subCategoryId === sub.id;
              return (
                <Pressable
                  key={sub.id}
                  testID={`${testIDPrefix}-sub-${sub.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Sub-category ${sub.name}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => onChange(sub.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? palette.primaryText : palette.text,
                      fontWeight: active ? '700' : '600',
                      fontSize: 13 * fontScale,
                    }}
                  >
                    {sub.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 8 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  clearBtn: {
    minHeight: 44,
    minWidth: 56,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepSection: { marginTop: 4 },
  chipRow: { flexDirection: 'row', paddingVertical: 2 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
