import { pgHousingSchema, pgTransactionGroupsTable } from './housing-schema.js';
import {
  bigserial,
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Global read-only catalog used to seed reserved categories for new accounts. */
export const pgCategoryCatalogTable = pgTable('category_catalog', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  parentId: uuid('parent_id'),
  kind: text('kind').notNull(),
  icon: text('icon'),
  color: text('color'),
});

/** Better Auth compatible user table (also serves as Tallyo users table). */
export const pgUsersTable = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull().default(''),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Better Auth session table. */
export const pgSessionsTable = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Better Auth credential/provider account table. */
export const pgAuthAccountsTable = pgTable('auth_accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Better Auth verification tokens table. */
export const pgVerificationsTable = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Registered client devices per user. */
export const pgDevicesTable = pgTable('devices', {
  id: uuid('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  platform: text('platform').notNull().default('unknown'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

/** Ordered server change log used for cursor-based pull sync. */
export const pgServerChangesTable = pgTable(
  'server_changes',
  {
    serverSeq: bigserial('server_seq', { mode: 'number' }).primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id').notNull(),
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    op: text('op').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('idx_changes_user_seq').on(table.userId, table.serverSeq)],
);

/** Synced accounts table in Postgres (user-scoped). */
export const pgAccountsTable = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    currency: text('currency').notNull().default('INR'),
    openingBalanceMinor: integer('opening_balance_minor').notNull().default(0),
    archived: boolean('archived').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [uniqueIndex('idx_pg_accounts_user_id').on(table.userId, table.id)],
);

/** Synced categories table in Postgres (user-scoped). */
export const pgCategoriesTable = pgTable(
  'categories',
  {
    id: uuid('id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    parentId: uuid('parent_id'),
    kind: text('kind').notNull(),
    icon: text('icon'),
    color: text('color'),
    isSystem: boolean('is_system').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    foreignKey({
      columns: [table.userId, table.parentId],
      foreignColumns: [table.userId, table.id],
    }),
  ],
);

/** Synced recurring rules table in Postgres (user-scoped). */
export const pgRecurringRulesTable = pgTable('recurring_rules', {
  id: uuid('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
  templateJson: text('template_json').notNull(),
  frequency: text('frequency').notNull(),
  intervalN: integer('interval_n').notNull().default(1),
  nextDueOn: text('next_due_on').notNull(),
  endsOn: text('ends_on'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deviceId: uuid('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** Synced transactions table in Postgres (user-scoped). */
export const pgTransactionsTable = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull(),
    categoryId: uuid('category_id'),
    splitGroupId: uuid('split_group_id'),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull().default('INR'),
    occurredOn: text('occurred_on').notNull(),
    merchant: text('merchant'),
    note: text('note'),
    transferGroupId: uuid('transfer_group_id'),
    recurringRuleId: uuid('recurring_rule_id'),
    source: text('source').notNull().default('manual'),
    aiCategoryConfidence: real('ai_category_confidence'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    index('idx_pg_tx_user_date').on(table.userId, table.occurredOn),
    foreignKey({
      columns: [table.userId, table.accountId],
      foreignColumns: [pgAccountsTable.userId, pgAccountsTable.id],
    }),
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [pgCategoriesTable.userId, pgCategoriesTable.id],
    }),
    foreignKey({
      columns: [table.userId, table.splitGroupId],
      foreignColumns: [pgTransactionGroupsTable.userId, pgTransactionGroupsTable.id],
    }),
  ],
);

/** Synced tags table in Postgres (user-scoped). */
export const pgTagsTable = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [uniqueIndex('idx_pg_tags_user_name').on(table.userId, table.name)],
);

/** Synced transaction_tags table in Postgres (user-scoped). */
export const pgTransactionTagsTable = pgTable(
  'transaction_tags',
  {
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id').notNull(),
    tagId: uuid('tag_id').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.transactionId, table.tagId] })],
);

/** Synced budgets table in Postgres (user-scoped). */
export const pgBudgetsTable = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').notNull(),
    month: text('month').notNull(),
    limitMinor: integer('limit_minor').notNull(),
    rollover: boolean('rollover').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    uniqueIndex('idx_pg_budgets_user_cat_month').on(table.userId, table.categoryId, table.month),
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [pgCategoriesTable.userId, pgCategoriesTable.id],
    }),
  ],
);

/** Synced goals table in Postgres (user-scoped). */
export const pgGoalsTable = pgTable('goals', {
  id: uuid('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  targetMinor: integer('target_minor').notNull(),
  savedMinor: integer('saved_minor').notNull().default(0),
  dueOn: text('due_on'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deviceId: uuid('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** Synced merchant_rules table in Postgres (user-scoped). */
export const pgMerchantRulesTable = pgTable(
  'merchant_rules',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    pattern: text('pattern').notNull(),
    categoryId: uuid('category_id').notNull(),
    hits: integer('hits').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deviceId: uuid('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.categoryId],
      foreignColumns: [pgCategoriesTable.userId, pgCategoriesTable.id],
    }),
  ],
);

/** Daily cloud AI usage counter per user (enforces 10/day quota). */
export const pgAiUsageDailyTable = pgTable(
  'ai_usage_daily',
  {
    userId: text('user_id')
      .notNull()
      .references(() => pgUsersTable.id, { onDelete: 'cascade' }),
    usageDate: text('usage_date').notNull(),
    callCount: integer('call_count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.usageDate] })],
);

/** Cached redacted cloud AI responses keyed by SHA-256 input hash. */
export const pgAiCacheTable = pgTable('ai_cache', {
  cacheKey: text('cache_key').primaryKey(),
  endpoint: text('endpoint').notNull(),
  responseJson: text('response_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Complete Postgres Drizzle schema object. */
export const pgSchema = {
  categoryCatalog: pgCategoryCatalogTable,
  users: pgUsersTable,
  sessions: pgSessionsTable,
  authAccounts: pgAuthAccountsTable,
  verifications: pgVerificationsTable,
  devices: pgDevicesTable,
  serverChanges: pgServerChangesTable,
  accounts: pgAccountsTable,
  categories: pgCategoriesTable,
  recurringRules: pgRecurringRulesTable,
  transactions: pgTransactionsTable,
  tags: pgTagsTable,
  transactionTags: pgTransactionTagsTable,
  budgets: pgBudgetsTable,
  goals: pgGoalsTable,
  merchantRules: pgMerchantRulesTable,
  aiUsageDaily: pgAiUsageDailyTable,
  aiCache: pgAiCacheTable,
  ...pgHousingSchema,
};

/** Type representing the complete Postgres schema. */
export type PgSchema = typeof pgSchema;
