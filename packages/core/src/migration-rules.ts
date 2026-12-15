import { z } from 'zod';

/** Action recommended for a legacy category or historical transaction candidate. */
export type LegacyMigrationAction =
  | 'map_category'
  | 'movement_investment'
  | 'movement_deposit'
  | 'split_required'
  | 'review_required';

/** Structured classification proposal for legacy categories and historical transactions. */
export interface LegacyClassificationSuggestion {
  legacyCategoryName: string;
  action: LegacyMigrationAction;
  targetCategoryId: string | null;
  targetCategoryLabel: string;
  confidence: 'high' | 'medium' | 'low';
  needsReview: boolean;
  reason: string;
}

/** Historical housing agreement preset parsed from 06_housing_agreement_import.json. */
export interface HousingAgreementPreset {
  key: 'HOUSING_GGN_1RK_2026' | 'HOUSING_NOIDA_PG_2026';
  propertyName: string;
  occupancyType: 'rental' | 'pg';
  status: 'active' | 'vacated';
  startOn: string | null;
  endOn: string | null;
  monthlyRentMinor: number;
  securityDepositDueMinor: number;
  electricityRateMinor: number;
  lockInMonths: number | null;
  noticePeriodDays: number | null;
  minimumStayMonths: number | null;
  billingCycleMode: 'month_start_previous_utilities' | 'unconfigured';
  billingIssueTiming: 'month_start' | 'month_end';
  billingIssueDay: number | null;
  meteredPeriodOffsetMonths: number;
  billingCycleConfirmed: boolean;
  notes: string;
}

/** Preserved Gurugram payment/meter reconciliation row awaiting user confirmation (06d). */
export interface HousingReconciliationCandidate {
  id: string;
  paymentDate: string;
  propertyName: string;
  sourceType: string;
  rentAmountMinor: number;
  recordedUtilityMinor: number;
  calculatedUtilityMinor: number | null;
  meterStartMilli: number | null;
  meterEndMilli: number | null;
  amountPaidMinor: number;
  paidBy: string;
  candidateUtilityPaymentDate: string | null;
  reviewStatus: 'REVIEW_REQUIRED' | 'CYCLE_PATTERN_MATCH_PENDING_CONFIRMATION' | 'ALLOCATED';
  note: string;
}

const UUID_PREFIX = '0192f0c4-0000-7000-8000-00000000';

/** Canonical parent/subcategory IDs referenced by legacy migration rules. */
export const CANONICAL_IDS = {
  FOOD_PARENT: `${UUID_PREFIX}0101`,
  FOOD_DAIRY: `${UUID_PREFIX}0319`,
  FOOD_FASTFOOD: `${UUID_PREFIX}0315`,
  FOOD_DINNER: `${UUID_PREFIX}0315`,
  FOOD_SNACKS: `${UUID_PREFIX}0312`,
  FOOD_RESTAURANTS: `${UUID_PREFIX}0315`,
  GROCERIES_PARENT: `${UUID_PREFIX}0102`,
  GROCERY_EGGS: `${UUID_PREFIX}0319`,
  GROCERY_MEAT: `${UUID_PREFIX}0319`,
  GROCERY_FRUITS: `${UUID_PREFIX}0318`,
  GROCERY_ONLINE: `${UUID_PREFIX}0318`,
  HOUSEHOLD_DAILY: `${UUID_PREFIX}0323`,
  TRANSPORT_PARENT: `${UUID_PREFIX}0103`,
  TRANS_FUEL: `${UUID_PREFIX}0104`,
  TRANS_METRO: `${UUID_PREFIX}0326`,
  TRANS_LOCAL: `${UUID_PREFIX}0326`,
  HOUSING_PARENT: `${UUID_PREFIX}0105`,
  HOUSING_RENT: `${UUID_PREFIX}0301`,
  HOUSING_PG: `${UUID_PREFIX}0301`,
  HOUSING_ELECTRICITY: `${UUID_PREFIX}0303`,
  UTILITIES_PARENT: `${UUID_PREFIX}0106`,
  UTIL_MOBILE_INTERNET: `${UUID_PREFIX}0107`,
  UTIL_SUBSCRIPTIONS: `${UUID_PREFIX}0113`,
  UTIL_BROADBAND: `${UUID_PREFIX}0107`,
  SHOPPING_PARENT: `${UUID_PREFIX}0108`,
  HEALTH_PARENT: `${UUID_PREFIX}0109`,
  HEALTH_MEDICINE: `${UUID_PREFIX}0346`,
  HEALTH_CHECKUPS: `${UUID_PREFIX}0347`,
  EDUCATION_PARENT: `${UUID_PREFIX}0371`,
  ENTERTAINMENT_PARENT: `${UUID_PREFIX}0111`,
  ENTER_MOVIE: `${UUID_PREFIX}0362`,
  ENTER_EVENTS: `${UUID_PREFIX}0362`,
  INTERCITY_PARENT: `${UUID_PREFIX}0112`,
  TRAVEL_TRAIN: `${UUID_PREFIX}0333`,
  TRAVEL_STAY: `${UUID_PREFIX}0336`,
  INSURANCE_PARENT: `${UUID_PREFIX}0114`,
  DEBT_PARENT: `${UUID_PREFIX}0115`,
  GIFTS_PARENT: `${UUID_PREFIX}0116`,
  GIFTS_FAMILY: `${UUID_PREFIX}0354`,
  GIFTS_FRIENDS: `${UUID_PREFIX}0354`,
  GIFTS_FESTIVAL: `${UUID_PREFIX}0354`,
  GIFTS_BIRTHDAY: `${UUID_PREFIX}0354`,
  GIFTS_TEMPLE: `${UUID_PREFIX}0359`,
  SERVICES_PARENT: `${UUID_PREFIX}0367`,
  SERVICE_LAUNDRY: `${UUID_PREFIX}0367`,
  SERVICE_SALON: `${UUID_PREFIX}0367`,
  SERVICE_TAILOR: `${UUID_PREFIX}0367`,
  MISC_UNCLASSIFIED: `${UUID_PREFIX}0118`,
  WORK_PARENT: `${UUID_PREFIX}0119`,
  WORK_PRINTING: `${UUID_PREFIX}0119`,
} as const;

/** Default category-name mapping table derived from 03_legacy_category_mapping.csv. */
export const LEGACY_CATEGORY_MAP: Readonly<
  Record<
    string,
    {
      targetCategoryId: string | null;
      label: string;
      action: LegacyMigrationAction;
      confidence: 'high' | 'medium' | 'low';
    }
  >
> = {
  food: {
    targetCategoryId: CANONICAL_IDS.FOOD_PARENT,
    label: 'Food & Dining',
    action: 'map_category',
    confidence: 'high',
  },
  train: {
    targetCategoryId: CANONICAL_IDS.TRAVEL_TRAIN,
    label: 'Intercity Travel > Train Tickets',
    action: 'map_category',
    confidence: 'high',
  },
  hotel: {
    targetCategoryId: CANONICAL_IDS.TRAVEL_STAY,
    label: 'Intercity Travel > Hotels & Accommodation',
    action: 'map_category',
    confidence: 'high',
  },
  travel: {
    targetCategoryId: CANONICAL_IDS.TRANSPORT_PARENT,
    label: 'Transportation',
    action: 'map_category',
    confidence: 'medium',
  },
  '1rk ggn': {
    targetCategoryId: CANONICAL_IDS.HOUSING_RENT,
    label: 'Housing > Rent (Gurugram 1RK)',
    action: 'map_category',
    confidence: 'high',
  },
  'noida pg': {
    targetCategoryId: CANONICAL_IDS.HOUSING_PG,
    label: 'Housing > PG Accommodation',
    action: 'map_category',
    confidence: 'high',
  },
  'groceries & misc': {
    targetCategoryId: CANONICAL_IDS.GROCERIES_PARENT,
    label: 'Groceries & Household',
    action: 'map_category',
    confidence: 'medium',
  },
  gift: {
    targetCategoryId: CANONICAL_IDS.GIFTS_PARENT,
    label: 'Gifts & Social',
    action: 'map_category',
    confidence: 'high',
  },
  savings: {
    targetCategoryId: null,
    label: 'Investment transfer (not an expense)',
    action: 'movement_investment',
    confidence: 'high',
  },
  extra: {
    targetCategoryId: CANONICAL_IDS.MISC_UNCLASSIFIED,
    label: 'Miscellaneous > Unclassified (Review)',
    action: 'review_required',
    confidence: 'low',
  },
  subscriptions: {
    targetCategoryId: CANONICAL_IDS.UTIL_SUBSCRIPTIONS,
    label: 'Utilities & Connectivity > Digital Subscriptions',
    action: 'map_category',
    confidence: 'high',
  },
  fuel: {
    targetCategoryId: CANONICAL_IDS.TRANS_FUEL,
    label: 'Transportation > Fuel',
    action: 'map_category',
    confidence: 'high',
  },
  'mobile and internet': {
    targetCategoryId: CANONICAL_IDS.UTIL_MOBILE_INTERNET,
    label: 'Utilities & Connectivity > Mobile & Internet',
    action: 'map_category',
    confidence: 'high',
  },
  rent: {
    targetCategoryId: CANONICAL_IDS.HOUSING_RENT,
    label: 'Housing > Rent',
    action: 'map_category',
    confidence: 'high',
  },
  transport: {
    targetCategoryId: CANONICAL_IDS.TRANSPORT_PARENT,
    label: 'Transportation',
    action: 'map_category',
    confidence: 'high',
  },
  shopping: {
    targetCategoryId: CANONICAL_IDS.SHOPPING_PARENT,
    label: 'Shopping & Personal',
    action: 'map_category',
    confidence: 'high',
  },
  health: {
    targetCategoryId: CANONICAL_IDS.HEALTH_PARENT,
    label: 'Health & Medical',
    action: 'map_category',
    confidence: 'high',
  },
  entertainment: {
    targetCategoryId: CANONICAL_IDS.ENTERTAINMENT_PARENT,
    label: 'Entertainment',
    action: 'map_category',
    confidence: 'high',
  },
  'personal care': {
    targetCategoryId: CANONICAL_IDS.SERVICES_PARENT,
    label: 'Personal Services',
    action: 'map_category',
    confidence: 'high',
  },
  other: {
    targetCategoryId: CANONICAL_IDS.MISC_UNCLASSIFIED,
    label: 'Miscellaneous > Unclassified',
    action: 'map_category',
    confidence: 'medium',
  },
  education: {
    targetCategoryId: CANONICAL_IDS.EDUCATION_PARENT,
    label: 'Education & Learning',
    action: 'map_category',
    confidence: 'high',
  },
  insurance: {
    targetCategoryId: CANONICAL_IDS.INSURANCE_PARENT,
    label: 'Insurance & Protection',
    action: 'map_category',
    confidence: 'high',
  },
  'emi and loans': {
    targetCategoryId: CANONICAL_IDS.DEBT_PARENT,
    label: 'Debt & Loan Payments',
    action: 'map_category',
    confidence: 'medium',
  },
};

export const LegacyClassificationInputSchema = z.object({
  legacyCategoryName: z.string(),
  description: z.string().default(''),
  amountMinor: z.number().int().safe(),
});

interface DescriptionRule {
  test: (desc: string, legacy: string) => boolean;
  action: LegacyMigrationAction;
  targetCategoryId: string | null;
  label: string;
  confidence: 'high' | 'medium' | 'low';
  needsReview: boolean;
  reason: string;
}

const DESCRIPTION_RULES: readonly DescriptionRule[] = [
  {
    test: (d) => d.includes('pg rent + deposit') || d.includes('noida boys pg rent + deposit'),
    action: 'split_required',
    targetCategoryId: CANONICAL_IDS.HOUSING_PG,
    label: 'Split: PG Accommodation ₹8,000 + Refundable Deposit ₹4,000',
    confidence: 'high',
    needsReview: true,
    reason: 'Requires split group separating PG rent expense from refundable deposit asset.',
  },
  {
    test: (d) => d.includes('rent + deposit') || d.includes('rent+deposit'),
    action: 'split_required',
    targetCategoryId: CANONICAL_IDS.HOUSING_RENT,
    label: 'Split required: Rent + Deposit + Utility',
    confidence: 'medium',
    needsReview: true,
    reason: 'Combined housing payment needs explicit split allocation before recategorizing.',
  },
  {
    test: (d) => d.includes('room advance'),
    action: 'review_required',
    targetCategoryId: null,
    label: 'Asset review: Prepaid rent or Refundable deposit',
    confidence: 'low',
    needsReview: true,
    reason: 'Confirm whether this advance is prepaid rent or a refundable deposit.',
  },
  {
    test: (d) => d.includes('movie + travel'),
    action: 'split_required',
    targetCategoryId: CANONICAL_IDS.ENTER_MOVIE,
    label: 'Split: Movie + Travel',
    confidence: 'high',
    needsReview: true,
    reason: 'Confirm separate movie and commute amounts before splitting.',
  },
  {
    test: (d) => d.includes('phonepe gold') || /\bsip\b/.test(d),
    action: 'movement_investment',
    targetCategoryId: null,
    label: 'Investment transfer (not expense)',
    confidence: 'high',
    needsReview: false,
    reason: 'Digital gold and SIP contributions belong in investment account transfers.',
  },
  {
    test: (d) => d.includes('metro stay'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.TRAVEL_STAY,
    label: 'Intercity Travel > Hotels & Accommodation',
    confidence: 'high',
    needsReview: false,
    reason: 'Hotel/short stay booking matched.',
  },
  {
    test: (d) => d.includes('metro virtual card') || d.includes('metro recharge'),
    action: 'review_required',
    targetCategoryId: CANONICAL_IDS.TRANS_METRO,
    label: 'Transportation > Metro (Wallet top-up review)',
    confidence: 'medium',
    needsReview: true,
    reason: 'Confirm whether virtual card recharge is wallet top-up or transit spend.',
  },
  {
    test: (d) => d.includes('metro'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.TRANS_METRO,
    label: 'Transportation > Metro',
    confidence: 'high',
    needsReview: false,
    reason: 'Metro commute matched.',
  },
  {
    test: (d) => d.includes('office journey') || d.includes('gurgaon journey'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.TRANS_LOCAL,
    label: 'Transportation > Local Commute',
    confidence: 'high',
    needsReview: false,
    reason: 'Office commute description matched.',
  },
  {
    test: (d) => /\btrain\b/.test(d) || d.includes('bza'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.TRAVEL_TRAIN,
    label: 'Intercity Travel > Train Tickets',
    confidence: 'high',
    needsReview: false,
    reason: 'Rail travel keyword matched.',
  },
  {
    test: (d) => d.includes('curd'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.FOOD_DAIRY,
    label: 'Food & Dining > Dairy & Curd',
    confidence: 'high',
    needsReview: false,
    reason: 'Dairy item matched.',
  },
  {
    test: (d) => d.includes('pizza'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.FOOD_FASTFOOD,
    label: 'Food & Dining > Fast Food',
    confidence: 'high',
    needsReview: false,
    reason: 'Fast food keyword matched.',
  },
  {
    test: (d) => d.includes('biryani'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.FOOD_DINNER,
    label: 'Food & Dining > Dinner',
    confidence: 'high',
    needsReview: false,
    reason: 'Meal description matched.',
  },
  {
    test: (d) => d.includes('samosa') || d.includes('chikki'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.FOOD_SNACKS,
    label: 'Food & Dining > Snacks',
    confidence: 'high',
    needsReview: false,
    reason: 'Snack item matched.',
  },
  {
    test: (d) => d.includes('eggs') || /\begg\b/.test(d),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.GROCERY_EGGS,
    label: 'Groceries & Household > Eggs & Dairy',
    confidence: 'high',
    needsReview: false,
    reason: 'Grocery egg/dairy description matched.',
  },
  {
    test: (d) => d.includes('banana'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.GROCERY_FRUITS,
    label: 'Groceries & Household > Fruits & Vegetables',
    confidence: 'medium',
    needsReview: false,
    reason: 'Fruit item matched.',
  },
  {
    test: (d) => d.includes('zepto') || d.includes('instamart'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.GROCERY_ONLINE,
    label: 'Groceries & Household > Online Groceries',
    confidence: 'medium',
    needsReview: false,
    reason: 'Quick-commerce grocery delivery matched.',
  },
  {
    test: (d) => d.includes('reliance store'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.HOUSEHOLD_DAILY,
    label: 'Groceries & Household > Daily Essentials',
    confidence: 'medium',
    needsReview: false,
    reason: 'Retail daily needs store matched.',
  },
  {
    test: (d) => d.includes('chicken'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.GROCERY_MEAT,
    label: 'Groceries & Household > Meat & Poultry',
    confidence: 'medium',
    needsReview: false,
    reason: 'Poultry description matched.',
  },
  {
    test: (d) => d.includes('laundry'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.SERVICE_LAUNDRY,
    label: 'Personal Services > Laundry',
    confidence: 'high',
    needsReview: false,
    reason: 'Laundry service matched.',
  },
  {
    test: (d) => d.includes('saloon') || d.includes('salon'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.SERVICE_SALON,
    label: 'Personal Services > Salon & Grooming',
    confidence: 'high',
    needsReview: false,
    reason: 'Salon service matched.',
  },
  {
    test: (d) => d.includes('sewing'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.SERVICE_TAILOR,
    label: 'Personal Services > Tailoring',
    confidence: 'medium',
    needsReview: false,
    reason: 'Tailoring service matched.',
  },
  {
    test: (d) => d.includes('medicine'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.HEALTH_MEDICINE,
    label: 'Health & Medical > Medicines',
    confidence: 'high',
    needsReview: false,
    reason: 'Medicine keyword matched.',
  },
  {
    test: (d) => d.includes('eye checkup'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.HEALTH_CHECKUPS,
    label: 'Health & Medical > Tests & Checkups',
    confidence: 'high',
    needsReview: false,
    reason: 'Medical checkup matched.',
  },
  {
    test: (d) => d.includes('jio recharge'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.UTIL_MOBILE_INTERNET,
    label: 'Utilities & Connectivity > Mobile & Internet',
    confidence: 'high',
    needsReview: false,
    reason: 'Mobile recharge matched.',
  },
  {
    test: (d) => d.includes('xerox'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.WORK_PRINTING,
    label: 'Work & Professional > Printing & Xerox',
    confidence: 'medium',
    needsReview: false,
    reason: 'Printing/xerox matched.',
  },
  {
    test: (d) => d.includes('trade fair ticket'),
    action: 'map_category',
    targetCategoryId: CANONICAL_IDS.ENTER_EVENTS,
    label: 'Entertainment > Events & Exhibitions',
    confidence: 'high',
    needsReview: false,
    reason: 'Event ticket matched.',
  },
];

/** Classify a legacy transaction deterministically without mutating historical data blindly. */
export function classifyLegacyTransactionCandidate(
  rawInput: z.input<typeof LegacyClassificationInputSchema>,
): LegacyClassificationSuggestion {
  const input = LegacyClassificationInputSchema.parse(rawInput);
  const descLower = input.description.trim().toLowerCase();
  const legacyLower = input.legacyCategoryName.trim().toLowerCase();

  for (const rule of DESCRIPTION_RULES) {
    if (rule.test(descLower, legacyLower)) {
      return {
        legacyCategoryName: input.legacyCategoryName,
        action: rule.action,
        targetCategoryId: rule.targetCategoryId,
        targetCategoryLabel: rule.label,
        confidence: rule.confidence,
        needsReview: rule.needsReview,
        reason: rule.reason,
      };
    }
  }

  const mapped = LEGACY_CATEGORY_MAP[legacyLower];
  if (mapped) {
    return {
      legacyCategoryName: input.legacyCategoryName,
      action: mapped.action,
      targetCategoryId: mapped.targetCategoryId,
      targetCategoryLabel: mapped.label,
      confidence: mapped.confidence,
      needsReview: mapped.action !== 'map_category' || mapped.confidence === 'low',
      reason: `Matched legacy category "${input.legacyCategoryName}".`,
    };
  }

  return {
    legacyCategoryName: input.legacyCategoryName,
    action: 'review_required',
    targetCategoryId: CANONICAL_IDS.MISC_UNCLASSIFIED,
    targetCategoryLabel: 'Miscellaneous > Unclassified (Review)',
    confidence: 'low',
    needsReview: true,
    reason: 'No deterministic description or legacy category mapping matched.',
  };
}

/** Return the two suggested agreement presets from 06_housing_agreement_import.json (unconfirmed until approved). */
export function buildHousingAgreementImportPresets(): HousingAgreementPreset[] {
  return [
    {
      key: 'HOUSING_GGN_1RK_2026',
      propertyName: 'Gurugram 1RK',
      occupancyType: 'rental',
      status: 'active',
      startOn: null,
      endOn: null,
      monthlyRentMinor: 1_600_000,
      securityDepositDueMinor: 1_600_000,
      electricityRateMinor: 1_100,
      lockInMonths: 5,
      noticePeriodDays: 30,
      minimumStayMonths: null,
      billingCycleMode: 'month_start_previous_utilities',
      billingIssueTiming: 'month_start',
      billingIssueDay: 1,
      meteredPeriodOffsetMonths: -1,
      billingCycleConfirmed: false,
      notes:
        'Suggested Month-start (current rent + previous-month utilities). Unassigned starting meter 950.2 held until confirmed.',
    },
    {
      key: 'HOUSING_NOIDA_PG_2026',
      propertyName: 'Noida Boys PG',
      occupancyType: 'pg',
      status: 'vacated',
      startOn: '2026-08-20',
      endOn: '2026-09-19',
      monthlyRentMinor: 800_000,
      securityDepositDueMinor: 400_000,
      electricityRateMinor: 1_200,
      lockInMonths: null,
      noticePeriodDays: 15,
      minimumStayMonths: 2,
      billingCycleMode: 'unconfigured',
      billingIssueTiming: 'month_end',
      billingIssueDay: null,
      meteredPeriodOffsetMonths: 0,
      billingCycleConfirmed: false,
      notes:
        'Vacated historical PG stay; leave cycle unconfigured. Raw Month 1 summary row (1117.5/167.3/2007.6/9003.8) requires header clarification.',
    },
  ];
}

/** Return the 5 preserved Gurugram payment/utility reconciliation records from 06d_rent_payment_history_reconciliation.csv. */
export function buildHistoricalHousingReconciliationCandidates(): HousingReconciliationCandidate[] {
  return [
    {
      id: 'ggn-rec-2026-09-21',
      paymentDate: '2026-09-21',
      propertyName: 'Gurugram 1RK',
      sourceType: 'Advance',
      rentAmountMinor: 500_000,
      recordedUtilityMinor: 0,
      calculatedUtilityMinor: null,
      meterStartMilli: null,
      meterEndMilli: null,
      amountPaidMinor: 500_000,
      paidBy: 'Jio Home',
      candidateUtilityPaymentDate: null,
      reviewStatus: 'REVIEW_REQUIRED',
      note: 'Advance ₹5,000 may explain reduced Nov rent (₹11,000); confirm whether prepaid rent credit or refundable deposit.',
    },
    {
      id: 'ggn-rec-2026-09-23',
      paymentDate: '2026-09-23',
      propertyName: 'Gurugram 1RK',
      sourceType: 'Rent+Deposit',
      rentAmountMinor: 2_013_000,
      recordedUtilityMinor: 17_000,
      calculatedUtilityMinor: 17_050,
      meterStartMilli: 52_000,
      meterEndMilli: 67_500,
      amountPaidMinor: 2_013_000,
      paidBy: 'Jio Home',
      candidateUtilityPaymentDate: '2026-10-04',
      reviewStatus: 'REVIEW_REQUIRED',
      note: 'Row records 52→67.5 units (₹170.50 formula vs ₹170 sheet); ₹20,130 split breakdown requires user confirmation.',
    },
    {
      id: 'ggn-rec-2026-10-04',
      paymentDate: '2026-10-04',
      propertyName: 'Gurugram 1RK',
      sourceType: 'Rent+Electric',
      rentAmountMinor: 1_600_000,
      recordedUtilityMinor: 17_000,
      calculatedUtilityMinor: 17_050,
      meterStartMilli: 68_000,
      meterEndMilli: 115_300,
      amountPaidMinor: 1_617_000,
      paidBy: 'Federal',
      candidateUtilityPaymentDate: '2026-11-04',
      reviewStatus: 'CYCLE_PATTERN_MATCH_PENDING_CONFIRMATION',
      note: '₹16,170 matches ₹16,000 Oct rent + ₹170 prior-row utility (₹0.50 below ₹170.50 formula); row also logs 68→115.3 (₹520.30).',
    },
    {
      id: 'ggn-rec-2026-11-04',
      paymentDate: '2026-11-04',
      propertyName: 'Gurugram 1RK',
      sourceType: 'Rent+Electric',
      rentAmountMinor: 1_100_000,
      recordedUtilityMinor: 52_000,
      calculatedUtilityMinor: 52_030,
      meterStartMilli: 115_500,
      meterEndMilli: 171_500,
      amountPaidMinor: 1_152_000,
      paidBy: 'Federal',
      candidateUtilityPaymentDate: '2026-12-03',
      reviewStatus: 'CYCLE_PATTERN_MATCH_PENDING_CONFIRMATION',
      note: '₹11,520 matches ₹11,000 net rent + ₹520 prior-row utility (₹0.30 below ₹520.30 formula); row also logs 115.5→171.5 (₹616).',
    },
    {
      id: 'ggn-rec-2026-12-03',
      paymentDate: '2026-12-03',
      propertyName: 'Gurugram 1RK',
      sourceType: 'Rent+Electric',
      rentAmountMinor: 1_600_000,
      recordedUtilityMinor: 61_600,
      calculatedUtilityMinor: 61_600,
      meterStartMilli: null,
      meterEndMilli: null,
      amountPaidMinor: 1_661_600,
      paidBy: 'Pavan',
      candidateUtilityPaymentDate: '2027-01-01',
      reviewStatus: 'CYCLE_PATTERN_MATCH_PENDING_CONFIRMATION',
      note: '₹16,616 matches ₹16,000 Dec rent + ₹616 prior-row utility; no 3 Dec meter readings supplied for January.',
    },
  ];
}

/** Parse persisted dismissed historical housing reconciliation IDs JSON from settings. */
export function parseDismissedHousingReconciliationJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().length > 0 && item.length <= 160) {
        seen.add(item);
      }
    }
    return [...seen];
  } catch {
    return [];
  }
}

/** Serialize dismissed historical housing reconciliation IDs for settings persistence. */
export function serializeDismissedHousingReconciliationJson(ids: readonly string[]): string {
  return JSON.stringify([...new Set(ids)].slice(0, 200));
}

/** Idempotently add a historical housing reconciliation ID to the dismissed list. */
export function addDismissedHousingReconciliationId(ids: readonly string[], id: string): string[] {
  if (!id || ids.includes(id)) return [...ids];
  return [...ids, id];
}

/** Filter out historical housing reconciliation rows that have been dismissed or resolved. */
export function filterActiveHousingReconciliation(
  rows: readonly HousingReconciliationCandidate[],
  dismissedIds: readonly string[],
): HousingReconciliationCandidate[] {
  if (dismissedIds.length === 0) return [...rows];
  const dismissed = new Set(dismissedIds);
  return rows.filter((row) => !dismissed.has(row.id));
}
