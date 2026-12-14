import { useState, type FormEvent } from 'react';
import type { Category, MerchantRule } from '@tallyo/core';
import { useMerchantRules, useTallyoBridge } from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CategoryPicker } from './CategoryPicker.js';

interface MerchantRulesPanelProps {
  categories: readonly Category[];
  onStatus: (message: string) => void;
  onError: (err: unknown) => void;
}

/** Desktop merchant categorization rules manager supporting create, edit, test, priority, and retroactive apply (E-06). */
export function MerchantRulesPanel({ categories, onStatus, onError }: MerchantRulesPanelProps) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const rulesQuery = useMerchantRules();

  const [newPattern, setNewPattern] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editPattern, setEditPattern] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [testMerchant, setTestMerchant] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);

  const rules = rulesQuery.data ?? [];
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const effectiveNewCategoryId = newCategoryId || categories[0]?.id || '';

  async function invalidateAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['merchant-rules'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['canvas'] }),
      qc.invalidateQueries({ queryKey: ['budgets'] }),
    ]);
  }

  async function handleAddRule(e: FormEvent) {
    e.preventDefault();
    if (!newPattern.trim() || !effectiveNewCategoryId) return;
    try {
      await bridge.merchantRules.upsert({
        pattern: newPattern.trim(),
        categoryId: effectiveNewCategoryId,
      });
      setNewPattern('');
      await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
      onStatus('Merchant rule saved.');
    } catch (err) {
      onError(err);
    }
  }

  async function handleSaveEdit(rule: MerchantRule) {
    if (!editPattern.trim() || !editCategoryId) return;
    try {
      await bridge.merchantRules.update(rule.id, {
        pattern: editPattern.trim(),
        categoryId: editCategoryId,
      });
      setEditingRuleId(null);
      await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
      onStatus('Merchant rule updated.');
    } catch (err) {
      onError(err);
    }
  }

  async function handleTestRule() {
    if (!testMerchant.trim()) return;
    try {
      const res = await bridge.ai.suggestCategory(testMerchant.trim(), -10000);
      setTestResult(
        res.categoryId
          ? `Matched: ${res.categoryName ?? res.categoryId} (via ${res.source})`
          : 'No category matched.',
      );
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-4 card" aria-label="Merchant Rules Manager">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-ink">Merchant Rules Manager</h3>
          <p className="text-xs text-ink-muted">
            Higher-hit rules match first. Edit, test a merchant phrase, boost priority, or apply to
            past transactions.
          </p>
        </div>
        <span className="pill">{rules.length} rules</span>
      </div>

      <form onSubmit={handleAddRule} className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label="Rule merchant pattern"
            placeholder="Merchant pattern (e.g. uber, zomato)"
            value={newPattern}
            onChange={(e) => setNewPattern(e.target.value)}
            className="input flex-1"
          />
          <button type="submit" className="btn btn-primary text-sm">
            Add Rule
          </button>
        </div>
        <CategoryPicker
          compact
          categories={categories}
          value={effectiveNewCategoryId}
          label="Rule target category"
          searchLabel="Search rule category"
          primaryLabel="Rule primary category"
          subLabel="Rule sub-category"
          onChange={setNewCategoryId}
        />
      </form>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line-subtle bg-raised p-2.5">
        <input
          type="text"
          aria-label="Test merchant input"
          placeholder="Test phrase (e.g. UBER TRIP BLR)"
          value={testMerchant}
          onChange={(e) => setTestMerchant(e.target.value)}
          className="input flex-1 text-xs"
        />
        <button
          type="button"
          onClick={handleTestRule}
          className="btn btn-secondary text-xs text-accent-text"
        >
          Test Match
        </button>
        {testResult ? <span className="text-xs font-medium text-ink">{testResult}</span> : null}
      </div>

      {rules.length === 0 ? (
        <p className="text-xs text-ink-muted">
          No merchant rules yet. Creating or recategorizing transactions learns rules automatically.
        </p>
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-sm"
            >
              {editingRuleId === rule.id ? (
                <div className="flex flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Edit rule pattern"
                      value={editPattern}
                      onChange={(e) => setEditPattern(e.target.value)}
                      className="input flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(rule)}
                      className="btn btn-primary text-xs"
                    >
                      Save Rule
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingRuleId(null)}
                      className="btn btn-secondary text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                  <CategoryPicker
                    compact
                    categories={categories}
                    value={editCategoryId}
                    label="Edit rule category"
                    searchLabel="Search edit rule category"
                    primaryLabel="Edit rule primary category"
                    subLabel="Edit rule sub-category"
                    onChange={setEditCategoryId}
                  />
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-ink">{rule.pattern}</span>
                    <span className="text-ink-muted">→</span>
                    <span className="pill">
                      {categoryNameById.get(rule.categoryId) ?? rule.categoryId}
                    </span>
                    <span className="text-xs text-ink-muted">priority {rule.hits}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await bridge.merchantRules.update(rule.id, { hits: rule.hits + 10 });
                          await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
                          onStatus(`Boosted priority for "${rule.pattern}".`);
                        } catch (err) {
                          onError(err);
                        }
                      }}
                      className="font-medium text-ink-2 hover:underline"
                    >
                      Boost Priority
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await bridge.merchantRules.applyToPast(rule.id);
                          await invalidateAll();
                          onStatus(
                            `Applied rule "${rule.pattern}" to ${res.matchedCount} past transactions.`,
                          );
                        } catch (err) {
                          onError(err);
                        }
                      }}
                      className="font-semibold text-accent-text hover:underline"
                    >
                      Apply to Past
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRuleId(rule.id);
                        setEditPattern(rule.pattern);
                        setEditCategoryId(rule.categoryId);
                      }}
                      className="font-medium text-ink-2 hover:underline"
                    >
                      Edit Rule
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await bridge.merchantRules.softDelete(rule.id);
                          await qc.invalidateQueries({ queryKey: ['merchant-rules'] });
                          onStatus('Merchant rule deleted.');
                        } catch (err) {
                          onError(err);
                        }
                      }}
                      className="text-danger hover:underline"
                    >
                      Delete Rule
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
