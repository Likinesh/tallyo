import {
  CATEGORY_MASTER,
  CONSOLIDATED_CATEGORY_REMAP,
  CONSOLIDATED_PARENT_REMAP,
} from '../../category-master.js';
import type { SqliteMigration } from './0001_initial.js';

function sqlLit(value: string | null): string {
  return value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`;
}

const orderedCatalog = [...CATEGORY_MASTER].sort((a, b) =>
  a.parentId === b.parentId ? 0 : a.parentId === null ? -1 : 1,
);

const upsertCatalogSql = orderedCatalog
  .map(
    (c) =>
      `INSERT INTO categories (id,name,parent_id,kind,icon,color,is_system,updated_at,deleted_at,device_id,version) VALUES (${sqlLit(c.id)},${sqlLit(c.name)},${sqlLit(c.parentId)},${sqlLit(c.kind)},${sqlLit(c.icon)},${sqlLit(c.color)},1,CAST(strftime('%s','now') AS INTEGER) * 1000,NULL,'0192f0c4-0000-7000-8000-000000000000',1) ON CONFLICT(id) DO UPDATE SET name=excluded.name,parent_id=excluded.parent_id,kind=excluded.kind,icon=excluded.icon,color=excluded.color,is_system=1,updated_at=excluded.updated_at,deleted_at=NULL,device_id=excluded.device_id,version=categories.version+1;`,
  )
  .join('\n');

const masterById = new Map(CATEGORY_MASTER.map((c) => [c.id, c]));
const parentRemapIds = new Set(CONSOLIDATED_PARENT_REMAP.map(([oldParentId]) => oldParentId));

const reparentExplicitSql = CONSOLIDATED_PARENT_REMAP.map(
  ([oldParentId, newParentId]) =>
    `UPDATE categories SET parent_id=${sqlLit(newParentId)},updated_at=CAST(strftime('%s','now') AS INTEGER) * 1000,version=version+1 WHERE parent_id=${sqlLit(oldParentId)};`,
).join('\n');

const reparentRetiredSql = CONSOLIDATED_CATEGORY_REMAP.filter(
  ([oldId]) => !parentRemapIds.has(oldId),
)
  .map(([oldId, newId]) => {
    const target = masterById.get(newId);
    const survivingParentId = target?.parentId ?? newId;
    return `UPDATE categories SET parent_id=${sqlLit(survivingParentId)},updated_at=CAST(strftime('%s','now') AS INTEGER) * 1000,version=version+1 WHERE parent_id=${sqlLit(oldId)};`;
  })
  .join('\n');

const remapForeignKeysSql = CONSOLIDATED_CATEGORY_REMAP.map(
  ([oldId, newId]) => `
UPDATE transactions SET category_id=${sqlLit(newId)} WHERE category_id=${sqlLit(oldId)};
UPDATE merchant_rules SET category_id=${sqlLit(newId)} WHERE category_id=${sqlLit(oldId)};
UPDATE housing_charge_definitions SET category_id=${sqlLit(newId)} WHERE category_id=${sqlLit(oldId)};
UPDATE housing_bill_items SET category_id=${sqlLit(newId)} WHERE category_id=${sqlLit(oldId)};
UPDATE budgets SET category_id=${sqlLit(newId)}
WHERE category_id=${sqlLit(oldId)}
  AND NOT EXISTS (
    SELECT 1 FROM budgets b2
    WHERE b2.category_id=${sqlLit(newId)} AND b2.month=budgets.month
  );
DELETE FROM budgets WHERE category_id=${sqlLit(oldId)};`,
).join('\n');

const retiredIdsList = CONSOLIDATED_CATEGORY_REMAP.map(([oldId]) => sqlLit(oldId)).join(',');

/** Migration 0007: consolidate built-in categories from 115 down to 45 and remap FKs cleanly. */
export const SQLITE_MIGRATION_0007: SqliteMigration = {
  version: 7,
  name: '0007_consolidate_categories',
  sql: `
${upsertCatalogSql}
${reparentExplicitSql}
${reparentRetiredSql}
${remapForeignKeysSql}
DELETE FROM categories WHERE parent_id IS NOT NULL AND id IN (${retiredIdsList});
DELETE FROM categories WHERE id IN (${retiredIdsList});
`,
};
