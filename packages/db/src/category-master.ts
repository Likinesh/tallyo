/** Canonical built-in category catalog. IDs are stable across all Tallyo installations. */
export interface CategoryMasterRecord {
  id: string;
  name: string;
  parentId: string | null;
  kind: 'expense' | 'income';
  icon: string | null;
  color: string | null;
}

const UUID_PREFIX = '0192f0c4-0000-7000-8000-00000000';
const id = (suffix: string): string => `${UUID_PREFIX}${suffix}`;

export const CATEGORY_MASTER: readonly CategoryMasterRecord[] = [
  // Expense Primaries (12) & Sub-categories (29)
  {
    id: id('0101'),
    name: 'Food & Dining',
    parentId: null,
    kind: 'expense',
    icon: 'utensils',
    color: '#EF4444',
  },
  {
    id: id('0315'),
    name: 'Dining Out & Delivery',
    parentId: id('0101'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0312'),
    name: 'Snacks & Beverages',
    parentId: id('0101'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0102'),
    name: 'Groceries & Household',
    parentId: null,
    kind: 'expense',
    icon: 'shopping-basket',
    color: '#22C55E',
  },
  {
    id: id('0318'),
    name: 'Groceries & Produce',
    parentId: id('0102'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0319'),
    name: 'Dairy, Eggs & Meat',
    parentId: id('0102'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0323'),
    name: 'Household & Cleaning',
    parentId: id('0102'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0103'),
    name: 'Transportation',
    parentId: null,
    kind: 'expense',
    icon: 'train-front',
    color: '#3B82F6',
  },
  {
    id: id('0326'),
    name: 'Public Transit (Metro & Bus)',
    parentId: id('0103'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0329'),
    name: 'Cab & Auto',
    parentId: id('0103'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0104'),
    name: 'Fuel & Parking',
    parentId: id('0103'),
    kind: 'expense',
    icon: 'fuel',
    color: '#64748B',
  },

  {
    id: id('0105'),
    name: 'Housing',
    parentId: null,
    kind: 'expense',
    icon: 'home',
    color: '#8B5CF6',
  },
  {
    id: id('0301'),
    name: 'Rent & PG',
    parentId: id('0105'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0303'),
    name: 'Electricity, Water & Gas',
    parentId: id('0105'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0306'),
    name: 'Maintenance & Furnishing',
    parentId: id('0105'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0106'),
    name: 'Utilities & Subscriptions',
    parentId: null,
    kind: 'expense',
    icon: 'wifi',
    color: '#06B6D4',
  },
  {
    id: id('0107'),
    name: 'Mobile & Broadband',
    parentId: id('0106'),
    kind: 'expense',
    icon: 'wifi',
    color: '#64748B',
  },
  {
    id: id('0113'),
    name: 'Digital Subscriptions',
    parentId: id('0106'),
    kind: 'expense',
    icon: 'repeat',
    color: '#64748B',
  },
  {
    id: id('0352'),
    name: 'TV / DTH',
    parentId: id('0106'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0108'),
    name: 'Shopping & Personal Care',
    parentId: null,
    kind: 'expense',
    icon: 'shopping-bag',
    color: '#EC4899',
  },
  {
    id: id('0340'),
    name: 'Clothing & Accessories',
    parentId: id('0108'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0343'),
    name: 'Electronics',
    parentId: id('0108'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0367'),
    name: 'Salon, Laundry & Repairs',
    parentId: id('0108'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0109'),
    name: 'Health & Medical',
    parentId: null,
    kind: 'expense',
    icon: 'heart-pulse',
    color: '#14B8A6',
  },
  {
    id: id('0346'),
    name: 'Medicines & Pharmacy',
    parentId: id('0109'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0347'),
    name: 'Doctor & Tests',
    parentId: id('0109'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0112'),
    name: 'Travel',
    parentId: null,
    kind: 'expense',
    icon: 'plane',
    color: '#0EA5E9',
  },
  {
    id: id('0333'),
    name: 'Flights, Trains & Buses',
    parentId: id('0112'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0336'),
    name: 'Hotels & Stays',
    parentId: id('0112'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0111'),
    name: 'Entertainment & Education',
    parentId: null,
    kind: 'expense',
    icon: 'clapperboard',
    color: '#F97316',
  },
  {
    id: id('0362'),
    name: 'Movies, Events & Games',
    parentId: id('0111'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0371'),
    name: 'Courses & Books',
    parentId: id('0111'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0115'),
    name: 'Finance, Loans & Insurance',
    parentId: null,
    kind: 'expense',
    icon: 'landmark',
    color: '#DC2626',
  },
  {
    id: id('0380'),
    name: 'Loan / EMI',
    parentId: id('0115'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0114'),
    name: 'Insurance',
    parentId: id('0115'),
    kind: 'expense',
    icon: 'shield-check',
    color: '#64748B',
  },
  {
    id: id('0381'),
    name: 'Bank & Card Fees',
    parentId: id('0115'),
    kind: 'expense',
    icon: null,
    color: null,
  },

  {
    id: id('0116'),
    name: 'Gifts, Donations & Work',
    parentId: null,
    kind: 'expense',
    icon: 'gift',
    color: '#F43F5E',
  },
  {
    id: id('0354'),
    name: 'Gifts',
    parentId: id('0116'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0359'),
    name: 'Donations',
    parentId: id('0116'),
    kind: 'expense',
    icon: null,
    color: null,
  },
  {
    id: id('0119'),
    name: 'Work & Office',
    parentId: id('0116'),
    kind: 'expense',
    icon: 'briefcase-business',
    color: '#0F766E',
  },

  {
    id: id('0118'),
    name: 'Miscellaneous',
    parentId: null,
    kind: 'expense',
    icon: 'circle-ellipsis',
    color: '#71717A',
  },

  // Income Primaries (4)
  {
    id: id('0201'),
    name: 'Salary',
    parentId: null,
    kind: 'income',
    icon: 'briefcase',
    color: '#16A34A',
  },
  {
    id: id('0202'),
    name: 'Business & Freelance',
    parentId: null,
    kind: 'income',
    icon: 'building-2',
    color: '#0D9488',
  },
  {
    id: id('0203'),
    name: 'Interest & Investments',
    parentId: null,
    kind: 'income',
    icon: 'percent',
    color: '#2563EB',
  },
  {
    id: id('0204'),
    name: 'Refunds & Other',
    parentId: null,
    kind: 'income',
    icon: 'rotate-ccw',
    color: '#059669',
  },
] as const;

/** Remaps custom sub-categories whose former primary parent became retired or nested. */
export const CONSOLIDATED_PARENT_REMAP: ReadonlyArray<
  readonly [oldParentId: string, newParentId: string]
> = [
  [id('0110'), id('0111')],
  [id('0114'), id('0115')],
  [id('0117'), id('0108')],
  [id('0119'), id('0116')],
];

/** Remaps retired built-in category IDs to surviving consolidated category IDs. */
export const CONSOLIDATED_CATEGORY_REMAP: ReadonlyArray<readonly [oldId: string, newId: string]> = [
  // Retired primaries
  [id('0110'), id('0371')],
  [id('0117'), id('0367')],
  [id('0205'), id('0204')],
  // Housing merges
  [id('0302'), id('0301')],
  [id('0304'), id('0303')],
  [id('0305'), id('0303')],
  [id('0307'), id('0303')],
  [id('0308'), id('0306')],
  // Food & Dining merges
  [id('0309'), id('0315')],
  [id('0310'), id('0315')],
  [id('0311'), id('0315')],
  [id('0314'), id('0315')],
  [id('0317'), id('0315')],
  [id('0337'), id('0315')],
  [id('0316'), id('0312')],
  // Groceries & Household merges
  [id('0313'), id('0319')],
  [id('0320'), id('0319')],
  [id('0321'), id('0318')],
  [id('0322'), id('0318')],
  [id('0325'), id('0318')],
  [id('0324'), id('0323')],
  // Transportation merges
  [id('0327'), id('0326')],
  [id('0330'), id('0326')],
  [id('0332'), id('0326')],
  [id('0328'), id('0329')],
  [id('0338'), id('0329')],
  [id('0331'), id('0104')],
  // Travel merges
  [id('0334'), id('0333')],
  [id('0335'), id('0333')],
  [id('0339'), id('0333')],
  // Shopping & Personal Care merges
  [id('0341'), id('0340')],
  [id('0342'), id('0340')],
  [id('0344'), id('0340')],
  [id('0345'), id('0340')],
  [id('0366'), id('0367')],
  [id('0368'), id('0367')],
  [id('0369'), id('0367')],
  [id('0370'), id('0367')],
  // Health & Medical merges
  [id('0348'), id('0347')],
  [id('0349'), id('0347')],
  [id('0350'), id('0346')],
  // Utilities & Subscriptions merges
  [id('0351'), id('0107')],
  [id('0353'), id('0107')],
  // Gifts, Donations & Work merges
  [id('0355'), id('0354')],
  [id('0356'), id('0354')],
  [id('0357'), id('0354')],
  [id('0358'), id('0354')],
  [id('0361'), id('0354')],
  [id('0360'), id('0359')],
  [id('0384'), id('0119')],
  [id('0385'), id('0119')],
  [id('0386'), id('0119')],
  [id('0387'), id('0119')],
  [id('0388'), id('0119')],
  // Entertainment & Education merges
  [id('0363'), id('0362')],
  [id('0364'), id('0362')],
  [id('0365'), id('0362')],
  [id('0372'), id('0371')],
  [id('0373'), id('0371')],
  [id('0374'), id('0371')],
  // Finance, Loans & Insurance merges
  [id('0375'), id('0114')],
  [id('0376'), id('0114')],
  [id('0377'), id('0114')],
  [id('0378'), id('0114')],
  [id('0379'), id('0380')],
  [id('0383'), id('0380')],
  [id('0382'), id('0381')],
  // Miscellaneous merges
  [id('0389'), id('0118')],
  [id('0390'), id('0118')],
  [id('0391'), id('0118')],
];
