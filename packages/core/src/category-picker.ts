import type { Category, CategoryKind } from './types.js';

export interface ResolvedCategorySelection {
  primaryId: string;
  subCategoryId: string;
  primaryCategory: Category | null;
  selectedCategory: Category | null;
}

export interface CategorySearchMatch {
  category: Category;
  primary: Category | null;
  displayLabel: string;
  isSubCategory: boolean;
}

function filterByKind(categories: readonly Category[], kind?: CategoryKind): Category[] {
  return kind ? categories.filter((c) => c.kind === kind) : [...categories];
}

/** Returns top-level primary categories (plus orphan sub-categories whose parent is missing). */
export function getPrimaryCategories(
  categories: readonly Category[],
  kind?: CategoryKind,
): Category[] {
  const pool = filterByKind(categories, kind);
  const byId = new Set(pool.map((c) => c.id));
  return pool.filter((c) => !c.parentId || !byId.has(c.parentId));
}

/** Returns sub-categories belonging to the specified primary category. */
export function getSubCategoriesForPrimary(
  categories: readonly Category[],
  primaryId: string,
  kind?: CategoryKind,
): Category[] {
  if (!primaryId) return [];
  const pool = filterByKind(categories, kind);
  return pool.filter((c) => c.parentId === primaryId);
}

/** Resolves a selected category ID into its primary parent ID and optional sub-category ID. */
export function resolveCategorySelection(
  categories: readonly Category[],
  selectedId: string | null | undefined,
  kind?: CategoryKind,
): ResolvedCategorySelection {
  if (!selectedId) {
    return {
      primaryId: '',
      subCategoryId: '',
      primaryCategory: null,
      selectedCategory: null,
    };
  }
  const pool = filterByKind(categories, kind);
  const byId = new Map(pool.map((c) => [c.id, c]));
  const selected = byId.get(selectedId) ?? null;
  if (!selected) {
    return {
      primaryId: '',
      subCategoryId: '',
      primaryCategory: null,
      selectedCategory: null,
    };
  }
  if (selected.parentId) {
    const parent = byId.get(selected.parentId) ?? null;
    if (parent) {
      return {
        primaryId: parent.id,
        subCategoryId: selected.id,
        primaryCategory: parent,
        selectedCategory: selected,
      };
    }
  }
  return {
    primaryId: selected.id,
    subCategoryId: '',
    primaryCategory: selected,
    selectedCategory: selected,
  };
}

/** Searches primary and sub-categories case-insensitively by category or parent name. */
export function searchCategoryMatches(
  categories: readonly Category[],
  query: string,
  kind?: CategoryKind,
): CategorySearchMatch[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const pool = filterByKind(categories, kind);
  const byId = new Map(pool.map((c) => [c.id, c]));
  const scored: Array<{ score: number; match: CategorySearchMatch }> = [];

  for (const cat of pool) {
    const parent = cat.parentId ? (byId.get(cat.parentId) ?? null) : null;
    const catName = cat.name.toLowerCase();
    const parentName = parent?.name.toLowerCase() ?? '';
    const directMatch = catName.includes(normalized);
    const parentMatch = parentName.includes(normalized);
    if (!directMatch && !parentMatch) continue;

    const score = catName.startsWith(normalized) ? 0 : directMatch ? (parent ? 2 : 1) : 3;

    scored.push({
      score,
      match: {
        category: cat,
        primary: parent,
        displayLabel: parent ? `${parent.name} → ${cat.name}` : cat.name,
        isSubCategory: Boolean(parent),
      },
    });
  }

  scored.sort(
    (a, b) => a.score - b.score || a.match.displayLabel.localeCompare(b.match.displayLabel),
  );
  return scored.map((entry) => entry.match);
}
