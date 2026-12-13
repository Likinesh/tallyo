import { sqliteHousingSchema } from './housing-schema.js';
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** SQLite schema for accounts. */
export const accountsTable = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type', { enum: ['cash', 'bank', 'card', 'wallet', 'loan', 'investment'] }).notNull(),
  currency: text('currency').notNull().default('INR'),
  openingBalanceMinor: integer('opening_balance_minor').notNull().default(0),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for categories (one level of nesting via parentId). */
export const categoriesTable = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  parentId: text('parent_id'),
  kind: text('kind', { enum: ['expense', 'income'] }).notNull(),
  icon: text('icon'),
  color: text('color'),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for grouped transaction splits. */
export const transactionGroupsTable = sqliteTable('transaction_groups', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accountsTable.id),
  totalMinor: integer('total_minor').notNull(),
  currency: text('currency').notNull().default('INR'),
  occurredOn: text('occurred_on').notNull(),
  merchant: text('merchant'),
  note: text('note'),
  source: text('source').notNull().default('manual'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for recurring transaction rules. */
export const recurringRulesTable = sqliteTable('recurring_rules', {
  id: text('id').primaryKey(),
  templateJson: text('template_json').notNull(),
  frequency: text('frequency', { enum: ['daily', 'weekly', 'monthly', 'yearly'] }).notNull(),
  intervalN: integer('interval_n').notNull().default(1),
  nextDueOn: text('next_due_on').notNull(),
  endsOn: text('ends_on'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for ledger transactions. */
export const transactionsTable = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accountsTable.id),
    categoryId: text('category_id').references(() => categoriesTable.id),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull().default('INR'),
    occurredOn: text('occurred_on').notNull(),
    merchant: text('merchant'),
    note: text('note'),
    transferGroupId: text('transfer_group_id'),
    splitGroupId: text('split_group_id'),
    recurringRuleId: text('recurring_rule_id').references(() => recurringRulesTable.id),
    source: text('source', { enum: ['manual', 'import', 'nl', 'receipt', 'recurring'] })
      .notNull()
      .default('manual'),
    aiCategoryConfidence: real('ai_category_confidence'),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    deviceId: text('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    index('idx_tx_date').on(table.occurredOn),
    index('idx_tx_account_date').on(table.accountId, table.occurredOn),
    index('idx_tx_category_date').on(table.categoryId, table.occurredOn),
  ],
);

/** SQLite schema for tags. */
export const tagsTable = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for transaction-tag associations. */
export const transactionTagsTable = sqliteTable(
  'transaction_tags',
  {
    transactionId: text('transaction_id')
      .notNull()
      .references(() => transactionsTable.id),
    tagId: text('tag_id')
      .notNull()
      .references(() => tagsTable.id),
  },
  (table) => [primaryKey({ columns: [table.transactionId, table.tagId] })],
);

/** SQLite schema for monthly category budgets. */
export const budgetsTable = sqliteTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categoriesTable.id),
    month: text('month').notNull(),
    limitMinor: integer('limit_minor').notNull(),
    rollover: integer('rollover', { mode: 'boolean' }).notNull().default(false),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    deviceId: text('device_id').notNull(),
    version: integer('version').notNull().default(1),
  },
  (table) => [uniqueIndex('idx_budgets_category_month').on(table.categoryId, table.month)],
);

/** SQLite schema for savings goals. */
export const goalsTable = sqliteTable('goals', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  targetMinor: integer('target_minor').notNull(),
  savedMinor: integer('saved_minor').notNull().default(0),
  dueOn: text('due_on'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** SQLite schema for user-defined merchant categorization rules. */
export const merchantRulesTable = sqliteTable('merchant_rules', {
  id: text('id').primaryKey(),
  pattern: text('pattern').notNull(),
  categoryId: text('category_id')
    .notNull()
    .references(() => categoriesTable.id),
  hits: integer('hits').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

/** Local-only outbox table for pending sync changes (never synced directly as a table). */
export const changeLogTable = sqliteTable('change_log', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  tableName: text('table_name').notNull(),
  rowId: text('row_id').notNull(),
  op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
  payloadJson: text('payload_json').notNull(),
  createdAt: integer('created_at').notNull(),
  pushed: integer('pushed').notNull().default(0),
});

/** Local-only key-value store for sync metadata (device_id, pull_cursor, last_sync_at). */
export const syncStateTable = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Local-only key-value store for application preferences. */
export const settingsTable = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Local-only receipt image attachments (kept on capturing device in v1). */
export const receiptAttachmentsTable = sqliteTable('receipt_attachments', {
  id: text('id').primaryKey(),
  transactionId: text('transaction_id').references(() => transactionsTable.id),
  localPath: text('local_path').notNull(),
  imageBytes: text('image_bytes'),
  thumbnailDataUrl: text('thumbnail_data_url'),
  extractedText: text('extracted_text'),
  createdAt: integer('created_at').notNull(),
});

/** Combined SQLite schema object for Drizzle. */
export const sqliteSchema = {
  accounts: accountsTable,
  categories: categoriesTable,
  transactionGroups: transactionGroupsTable,
  ...sqliteHousingSchema,
  recurringRules: recurringRulesTable,
  transactions: transactionsTable,
  tags: tagsTable,
  transactionTags: transactionTagsTable,
  budgets: budgetsTable,
  goals: goalsTable,
  merchantRules: merchantRulesTable,
  changeLog: changeLogTable,
  syncState: syncStateTable,
  settings: settingsTable,
  receiptAttachments: receiptAttachmentsTable,
};

/** Type representing the complete Drizzle SQLite schema. */
export type SqliteSchema = typeof sqliteSchema;
