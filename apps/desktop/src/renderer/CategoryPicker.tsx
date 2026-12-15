import { useState, type KeyboardEvent } from 'react';
import {
  getPrimaryCategories,
  getSubCategoriesForPrimary,
  resolveCategorySelection,
  searchCategoryMatches,
  type Category,
  type CategoryKind,
} from '@tallyo/core';

export interface CategoryPickerProps {
  categories: readonly Category[];
  value: string;
  onChange: (categoryId: string) => void;
  kind?: CategoryKind;
  label?: string;
  searchLabel?: string;
  primaryLabel?: string;
  subLabel?: string;
  emptyLabel?: string;
  compact?: boolean;
  className?: string;
}

/** Two-step Primary -> Sub-category picker with inline search across all category levels. */
export function CategoryPicker({
  categories,
  value,
  onChange,
  kind,
  label = 'Category',
  searchLabel = 'Search category',
  primaryLabel = 'Primary category',
  subLabel = 'Sub-category',
  emptyLabel,
  compact = false,
  className = '',
}: CategoryPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const primaryCategories = getPrimaryCategories(categories, kind);
  const resolved = resolveCategorySelection(categories, value || null, kind);
  const effectivePrimaryId =
    resolved.primaryId || (emptyLabel ? '' : (primaryCategories[0]?.id ?? ''));
  const subCategories = getSubCategoriesForPrimary(categories, effectivePrimaryId, kind);
  const matches = searchCategoryMatches(categories, searchQuery, kind);
  const hasQuery = searchQuery.trim().length > 0;

  const handleSelectSearchMatch = (categoryId: string) => {
    onChange(categoryId);
    setSearchQuery('');
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && hasQuery) {
      e.preventDefault();
      if (matches[0]) {
        handleSelectSearchMatch(matches[0].category.id);
      }
    } else if (e.key === 'Escape' && hasQuery) {
      e.preventDefault();
      setSearchQuery('');
    }
  };

  const selectedLabel = resolved.selectedCategory
    ? resolved.primaryCategory && resolved.primaryCategory.id !== resolved.selectedCategory.id
      ? `${resolved.primaryCategory.name} → ${resolved.selectedCategory.name}`
      : resolved.selectedCategory.name
    : (emptyLabel ?? 'None selected');

  return (
    <div
      role="group"
      aria-label={label}
      className={`space-y-3 rounded-xl border border-line-subtle bg-raised p-3.5 ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">
          {compact ? label : `${label} · 1. Primary → 2. Sub-category`}
        </span>
        <span className="truncate text-xs text-ink-muted" title={selectedLabel}>
          {selectedLabel}
        </span>
      </div>

      <div className="relative flex items-center gap-2">
        <input
          type="search"
          aria-label={searchLabel}
          placeholder="Search category or sub-category..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          className="input flex-1 text-xs"
        />
        {hasQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={`Clear ${searchLabel}`}
            className="btn btn-secondary px-3 py-1.5 text-xs"
          >
            Clear
          </button>
        ) : null}
      </div>

      {hasQuery ? (
        <div
          role="listbox"
          aria-label={`${label} search results`}
          className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line-subtle bg-surface p-1.5"
        >
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-xs text-ink-muted">No matching categories found.</div>
          ) : (
            matches.map((m) => {
              const isSelected = m.category.id === value;
              return (
                <button
                  key={m.category.id}
                  type="button"
                  onClick={() => handleSelectSearchMatch(m.category.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs ${
                    isSelected
                      ? 'bg-accent-muted font-semibold text-accent-text'
                      : 'text-ink hover:bg-raised'
                  }`}
                >
                  <span>{m.displayLabel}</span>
                  <span className="text-[10px] uppercase tracking-wide text-ink-muted">
                    {m.isSubCategory ? 'Sub-category' : 'Primary'}
                    {!kind ? ` · ${m.category.kind}` : ''}
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          {!compact ? (
            <div className="text-[11px] font-medium text-ink-muted">1. Primary category</div>
          ) : null}
          <select
            aria-label={primaryLabel}
            value={effectivePrimaryId}
            onChange={(e) => onChange(e.target.value)}
            className="input w-full text-xs"
          >
            {emptyLabel ? <option value="">{emptyLabel}</option> : null}
            {primaryCategories.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {!kind ? ` (${p.kind})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          {!compact ? (
            <div className="text-[11px] font-medium text-ink-muted">2. Sub-category (optional)</div>
          ) : null}
          <select
            aria-label={subLabel}
            value={resolved.subCategoryId}
            disabled={!effectivePrimaryId || subCategories.length === 0}
            onChange={(e) => onChange(e.target.value || effectivePrimaryId)}
            className="input w-full text-xs disabled:opacity-60"
          >
            {!effectivePrimaryId ? (
              <option value="">Select primary category first</option>
            ) : subCategories.length === 0 ? (
              <option value="">No sub-categories yet</option>
            ) : (
              <>
                <option value="">General ({resolved.primaryCategory?.name ?? 'Primary'})</option>
                {subCategories.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </>
            )}
          </select>
        </div>
      </div>
    </div>
  );
}
