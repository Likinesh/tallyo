import { createAccountsRepo } from './sqlite/repositories/accounts-repo.js';
import { createBudgetsRepo } from './sqlite/repositories/budgets-repo.js';
import { createCategoriesRepo } from './sqlite/repositories/categories-repo.js';
import type { RepoContext } from './sqlite/repositories/context.js';
import { createGoalsRepo } from './sqlite/repositories/goals-repo.js';
import { createHousingRepo } from './sqlite/repositories/housing-repo.js';
import {
  createChangeLogRepo,
  createLocalDataRepo,
  createReceiptsRepo,
  createSettingsRepo,
  createSyncStateRepo,
} from './sqlite/repositories/local-meta-repo.js';
import { createMerchantRulesRepo } from './sqlite/repositories/merchant-rules-repo.js';
import { createMigrationRepo } from './sqlite/repositories/migration-repo.js';
import { createRecurringRepo } from './sqlite/repositories/recurring-repo.js';
import { createReportsRepo } from './sqlite/repositories/reports-repo.js';
import { createSearchRepo } from './sqlite/repositories/search-repo.js';
import { createTagsRepo } from './sqlite/repositories/tags-repo.js';
import { createTransactionsRepo } from './sqlite/repositories/transactions-repo.js';
import { createSplitsRepo } from './sqlite/repositories/splits-repo.js';

export * from './category-master.js';
export * from './sqlite/schema.js';
export * from './sqlite/seed.js';
export * from './sqlite/migrations/0001_initial.js';
export * from './sqlite/migrations/0002_reporting_index.js';
export * from './sqlite/migrations/0003_receipt_vault_bytes.js';
export * from './sqlite/migrations/0004_categories_housing_splits.js';
export * from './sqlite/migrations/0005_housing_meter_readings.js';
export * from './sqlite/migrations/0006_housing_prepaid_rent.js';
export * from './sqlite/migrations/0007_consolidate_categories.js';
export * from './sqlite/housing-schema.js';
export * from './sqlite/connection.js';
export * from './sqlite/repositories/context.js';
export * from './sqlite/repositories/accounts-repo.js';
export * from './sqlite/repositories/categories-repo.js';
export * from './sqlite/repositories/transactions-repo.js';
export * from './sqlite/repositories/splits-repo.js';
export * from './sqlite/repositories/tags-repo.js';
export * from './sqlite/repositories/budgets-repo.js';
export * from './sqlite/repositories/recurring-repo.js';
export * from './sqlite/repositories/goals-repo.js';
export * from './sqlite/repositories/housing-repo.js';
export * from './sqlite/repositories/merchant-rules-repo.js';
export * from './sqlite/repositories/migration-repo.js';
export * from './sqlite/repositories/reports-repo.js';
export * from './sqlite/repositories/search-repo.js';
export * from './sqlite/repositories/local-meta-repo.js';
export * from './sqlite/repositories/remote-apply.js';
export * from './pg/schema.js';
export * from './pg/migrations/0001_initial.js';
export * from './pg/migrations/0002_phase1_foundation.js';
export * from './pg/migrations/0003_housing_prepaid_rent.js';
export * from './pg/migrations/0004_consolidate_categories.js';
export * from './pg/housing-schema.js';
export * from './pg/server-repo.js';
export * from './pg/housing-repo.js';
export * from './pg/splits-repo.js';

/** Instantiate all SQLite repositories sharing one RepoContext. */
export function createRepositories(ctx: RepoContext) {
  return {
    accounts: createAccountsRepo(ctx),
    categories: createCategoriesRepo(ctx),
    transactions: createTransactionsRepo(ctx),
    tags: createTagsRepo(ctx),
    budgets: createBudgetsRepo(ctx),
    recurring: createRecurringRepo(ctx),
    goals: createGoalsRepo(ctx),
    housing: createHousingRepo(ctx),
    splits: createSplitsRepo(ctx),
    merchantRules: createMerchantRulesRepo(ctx),
    migration: createMigrationRepo(ctx),
    reports: createReportsRepo(ctx.db),
    search: createSearchRepo(ctx.db),
    changeLog: createChangeLogRepo(ctx.db),
    syncState: createSyncStateRepo(ctx.db),
    settings: createSettingsRepo(ctx.db),
    localData: createLocalDataRepo(ctx.db),
    receipts: createReceiptsRepo(ctx.db),
  };
}
