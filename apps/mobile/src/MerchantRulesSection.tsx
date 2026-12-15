import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Category, MerchantRule } from '@tallyo/core';
import { useMerchantRules, useTallyoBridge } from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { MobileCategoryPicker } from './MobileCategoryPicker';

interface MobilePalette {
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  expense: string;
}

interface MerchantRulesSectionProps {
  categories: readonly Category[];
  palette: MobilePalette;
  onStatus: (message: string) => void;
  onError: (err: unknown) => void;
}

/** Mobile Merchant Rules Manager card inside Categories tab (E-06). */
export function MerchantRulesSection({
  categories,
  palette,
  onStatus,
  onError,
}: MerchantRulesSectionProps) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const rulesQuery = useMerchantRules();

  const [newPattern, setNewPattern] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [editingRule, setEditingRule] = useState<MerchantRule | null>(null);
  const [editPattern, setEditPattern] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [testPhrase, setTestPhrase] = useState('');
  const [testOutcome, setTestOutcome] = useState<string | null>(null);

  const rules = rulesQuery.data ?? [];
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const targetCatId = newCategoryId || categories[0]?.id || '';

  async function invalidateAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['merchant-rules'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['canvas'] }),
      qc.invalidateQueries({ queryKey: ['budgets'] }),
    ]);
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 8 },
      ]}
    >
      <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 6 }}>
        Merchant Rules ({rules.length})
      </Text>
      <TextInput
        placeholder="Pattern (e.g. uber, zomato)"
        placeholderTextColor={palette.textMuted}
        value={newPattern}
        onChangeText={setNewPattern}
        style={[styles.input, { borderColor: palette.border, color: palette.text }]}
      />
      <MobileCategoryPicker
        categories={categories}
        value={targetCatId}
        onChange={setNewCategoryId}
        palette={palette}
        label="Assign category"
      />
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          if (!newPattern.trim() || !targetCatId) return;
          try {
            await bridge.merchantRules.upsert({
              pattern: newPattern.trim(),
              categoryId: targetCatId,
            });
            setNewPattern('');
            await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
            onStatus('Merchant rule added.');
          } catch (err) {
            onError(err);
          }
        }}
        style={[styles.primaryBtn, { backgroundColor: palette.primary, marginBottom: 10 }]}
      >
        <Text style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}>
          Add Rule
        </Text>
      </Pressable>

      <View style={styles.inlineRow}>
        <TextInput
          placeholder="Test merchant phrase..."
          placeholderTextColor={palette.textMuted}
          value={testPhrase}
          onChangeText={setTestPhrase}
          style={[
            styles.input,
            styles.flex1,
            { borderColor: palette.border, color: palette.text, marginBottom: 0 },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            if (!testPhrase.trim()) return;
            try {
              const res = await bridge.ai.suggestCategory(testPhrase.trim(), -10000);
              setTestOutcome(
                res.categoryId
                  ? `${res.categoryName ?? res.categoryId} (${res.source})`
                  : 'No match',
              );
            } catch (err) {
              onError(err);
            }
          }}
          style={[
            styles.chip,
            { backgroundColor: palette.surfaceMuted, borderColor: palette.border, marginRight: 0 },
          ]}
        >
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>Test</Text>
        </Pressable>
      </View>
      {testOutcome ? (
        <Text style={{ color: palette.primary, fontSize: 12, marginBottom: 8 }}>
          Test Result: {testOutcome}
        </Text>
      ) : null}

      {rules.map((rule) => (
        <View
          key={rule.id}
          style={[
            styles.ruleRow,
            { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
          ]}
        >
          {editingRule?.id === rule.id ? (
            <View style={{ gap: 6 }}>
              <TextInput
                value={editPattern}
                onChangeText={setEditPattern}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <MobileCategoryPicker
                categories={categories}
                value={editCategoryId}
                onChange={setEditCategoryId}
                palette={palette}
                label="Category"
              />
              <View style={styles.inlineRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    if (!editPattern.trim() || !editCategoryId) return;
                    try {
                      await bridge.merchantRules.update(rule.id, {
                        pattern: editPattern.trim(),
                        categoryId: editCategoryId,
                      });
                      setEditingRule(null);
                      await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
                      onStatus('Merchant rule updated.');
                    } catch (err) {
                      onError(err);
                    }
                  }}
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontSize: 12, fontWeight: '700' }}>
                    Save
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditingRule(null)}
                  style={[
                    styles.chip,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Text style={{ color: palette.text, fontSize: 12 }}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.rowBetween}>
                <Text style={{ color: palette.text, fontWeight: '600' }}>
                  {rule.pattern} → {categoryNameById.get(rule.categoryId) ?? rule.categoryId}
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>p:{rule.hits}</Text>
              </View>
              <View style={[styles.inlineRow, { marginTop: 6, marginBottom: 0 }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      await bridge.merchantRules.update(rule.id, { hits: rule.hits + 10 });
                      await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
                    } catch (err) {
                      onError(err);
                    }
                  }}
                >
                  <Text style={{ color: palette.text, fontSize: 11 }}>Boost</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const res = await bridge.merchantRules.applyToPast(rule.id);
                      await invalidateAll();
                      onStatus(`Applied rule to ${res.matchedCount} past transactions.`);
                    } catch (err) {
                      onError(err);
                    }
                  }}
                >
                  <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>
                    Apply Past
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setEditingRule(rule);
                    setEditPattern(rule.pattern);
                    setEditCategoryId(rule.categoryId);
                  }}
                >
                  <Text style={{ color: palette.textMuted, fontSize: 11 }}>Edit</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      await bridge.merchantRules.softDelete(rule.id);
                      await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
                    } catch (err) {
                      onError(err);
                    }
                  }}
                >
                  <Text style={{ color: palette.expense, fontSize: 11 }}>Delete</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 14 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  flex1: { flex: 1 },
  inlineRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', marginVertical: 6 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
    justifyContent: 'center',
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleRow: { padding: 12, borderRadius: 10, borderWidth: 1, marginTop: 8 },
});
