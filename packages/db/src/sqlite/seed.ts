/** Seed categories matching docs/DATA_MODEL.md with deterministic UUIDv7-format IDs. */
export interface SeedCategoryDefinition {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  icon: string;
  color: string;
}

/** Built-in default categories seeded by migration 0001. */
export const SEED_CATEGORIES: readonly SeedCategoryDefinition[] = [
  // Expense (18)
  {
    id: '0192f0c4-0000-7000-8000-000000000101',
    name: 'Food and Dining',
    kind: 'expense',
    icon: 'utensils',
    color: '#EF4444',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000102',
    name: 'Groceries',
    kind: 'expense',
    icon: 'shopping-basket',
    color: '#22C55E',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000103',
    name: 'Transport',
    kind: 'expense',
    icon: 'car',
    color: '#3B82F6',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000104',
    name: 'Fuel',
    kind: 'expense',
    icon: 'fuel',
    color: '#F59E0B',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000105',
    name: 'Rent',
    kind: 'expense',
    icon: 'home',
    color: '#6366F1',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000106',
    name: 'Utilities',
    kind: 'expense',
    icon: 'zap',
    color: '#EAB308',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000107',
    name: 'Mobile and Internet',
    kind: 'expense',
    icon: 'wifi',
    color: '#06B6D4',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000108',
    name: 'Shopping',
    kind: 'expense',
    icon: 'shopping-bag',
    color: '#EC4899',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000109',
    name: 'Health',
    kind: 'expense',
    icon: 'heart-pulse',
    color: '#14B8A6',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000110',
    name: 'Education',
    kind: 'expense',
    icon: 'graduation-cap',
    color: '#8B5CF6',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000111',
    name: 'Entertainment',
    kind: 'expense',
    icon: 'film',
    color: '#F97316',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000112',
    name: 'Travel',
    kind: 'expense',
    icon: 'plane',
    color: '#0EA5E9',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000113',
    name: 'Subscriptions',
    kind: 'expense',
    icon: 'repeat',
    color: '#A855F7',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000114',
    name: 'Insurance',
    kind: 'expense',
    icon: 'shield',
    color: '#64748B',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000115',
    name: 'EMI and Loans',
    kind: 'expense',
    icon: 'landmark',
    color: '#DC2626',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000116',
    name: 'Gifts and Donations',
    kind: 'expense',
    icon: 'gift',
    color: '#F43F5E',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000117',
    name: 'Personal Care',
    kind: 'expense',
    icon: 'sparkles',
    color: '#D946EF',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000118',
    name: 'Other',
    kind: 'expense',
    icon: 'circle-ellipsis',
    color: '#71717A',
  },
  // Income (5)
  {
    id: '0192f0c4-0000-7000-8000-000000000201',
    name: 'Salary',
    kind: 'income',
    icon: 'briefcase',
    color: '#16A34A',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000202',
    name: 'Business',
    kind: 'income',
    icon: 'building',
    color: '#0D9488',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000203',
    name: 'Interest',
    kind: 'income',
    icon: 'percent',
    color: '#2563EB',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000204',
    name: 'Refunds',
    kind: 'income',
    icon: 'rotate-ccw',
    color: '#059669',
  },
  {
    id: '0192f0c4-0000-7000-8000-000000000205',
    name: 'Other Income',
    kind: 'income',
    icon: 'plus-circle',
    color: '#65A30D',
  },
] as const;

/** Default system device id used for initial seed rows. */
export const SEED_DEVICE_ID = '0192f0c4-0000-7000-8000-000000000000';
