import { describe, expect, it } from 'vitest';
import {
  getPrimaryCategories,
  getSubCategoriesForPrimary,
  resolveCategorySelection,
  searchCategoryMatches,
  type Category,
} from '../index.js';

function makeCategory(
  id: string,
  name: string,
  kind: 'expense' | 'income' = 'expense',
  parentId: string | null = null,
): Category {
  return {
    id,
    name,
    kind,
    parentId,
    icon: null,
    color: null,
    updatedAt: 1,
    deletedAt: null,
    deviceId: 'test-device',
    version: 1,
  };
}

const SAMPLE_CATEGORIES: Category[] = [
  makeCategory('c-food', 'Food & Dining', 'expense', null),
  makeCategory('c-coffee', 'Coffee & Tea', 'expense', 'c-food'),
  makeCategory('c-street', 'Street Food', 'expense', 'c-food'),
  makeCategory('c-transport', 'Transportation', 'expense', null),
  makeCategory('c-fuel', 'Fuel', 'expense', 'c-transport'),
  makeCategory('c-metro', 'Metro & Bus', 'expense', 'c-transport'),
  makeCategory('c-salary', 'Salary', 'income', null),
  makeCategory('c-bonus', 'Bonus', 'income', 'c-salary'),
];

describe('category-picker helpers', () => {
  it('lists primary categories filtered by kind', () => {
    expect(getPrimaryCategories(SAMPLE_CATEGORIES, 'expense').map((c) => c.name)).toEqual([
      'Food & Dining',
      'Transportation',
    ]);
    expect(getPrimaryCategories(SAMPLE_CATEGORIES, 'income').map((c) => c.name)).toEqual([
      'Salary',
    ]);
  });

  it('lists only sub-categories under the chosen primary category', () => {
    expect(
      getSubCategoriesForPrimary(SAMPLE_CATEGORIES, 'c-food', 'expense').map((c) => c.name),
    ).toEqual(['Coffee & Tea', 'Street Food']);
    expect(
      getSubCategoriesForPrimary(SAMPLE_CATEGORIES, 'c-transport', 'expense').map((c) => c.name),
    ).toEqual(['Fuel', 'Metro & Bus']);
  });

  it('resolves primaryId and subCategoryId from either a primary or sub-category selection', () => {
    expect(resolveCategorySelection(SAMPLE_CATEGORIES, 'c-food', 'expense')).toMatchObject({
      primaryId: 'c-food',
      subCategoryId: '',
    });

    expect(resolveCategorySelection(SAMPLE_CATEGORIES, 'c-street', 'expense')).toMatchObject({
      primaryId: 'c-food',
      subCategoryId: 'c-street',
    });

    expect(resolveCategorySelection(SAMPLE_CATEGORIES, 'c-salary', 'expense')).toMatchObject({
      primaryId: '',
      subCategoryId: '',
    });
  });

  it('searches across both primary and sub-category names with parent context', () => {
    const fuelMatches = searchCategoryMatches(SAMPLE_CATEGORIES, 'fuel', 'expense');
    expect(fuelMatches).toHaveLength(1);
    expect(fuelMatches[0]?.category.id).toBe('c-fuel');
    expect(fuelMatches[0]?.primary?.id).toBe('c-transport');
    expect(fuelMatches[0]?.displayLabel).toBe('Transportation → Fuel');

    const foodMatches = searchCategoryMatches(SAMPLE_CATEGORIES, 'food', 'expense');
    expect(foodMatches.map((m) => m.displayLabel)).toEqual([
      'Food & Dining',
      'Food & Dining → Street Food',
      'Food & Dining → Coffee & Tea',
    ]);

    expect(searchCategoryMatches(SAMPLE_CATEGORIES, '   ', 'expense')).toEqual([]);
  });
});
