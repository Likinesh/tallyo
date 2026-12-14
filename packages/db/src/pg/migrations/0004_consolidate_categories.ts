import {
  CATEGORY_MASTER,
  CONSOLIDATED_CATEGORY_REMAP,
  CONSOLIDATED_PARENT_REMAP,
} from '../../category-master.js';

function sqlLit(value: string | null): string {
  return value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`;
}

const orderedCatalog = [...CATEGORY_MASTER].sort((a, b) =>
  a.parentId === b.parentId ? 0 : a.parentId === null ? -1 : 1,
);

const upsertCatalogSql = orderedCatalog
  .map(
    (c) =>
      `INSERT INTO category_catalog (id,name,parent_id,kind,icon,color) VALUES (${sqlLit(c.id)}::uuid,${sqlLit(c.name)},${sqlLit(c.parentId)}::uuid,${sqlLit(c.kind)},${sqlLit(c.icon)},${sqlLit(c.color)}) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,parent_id=EXCLUDED.parent_id,kind=EXCLUDED.kind,icon=EXCLUDED.icon,color=EXCLUDED.color;`,
  )
  .join('\n');

const keptIdsList = CATEGORY_MASTER.map((c) => `${sqlLit(c.id)}::uuid`).join(',');
const retiredIdsList = CONSOLIDATED_CATEGORY_REMAP.map(([oldId]) => `${sqlLit(oldId)}::uuid`).join(
  ',',
);

const reparentCustomSubcatsSql = CONSOLIDATED_PARENT_REMAP.map(
  ([oldParentId, newParentId]) =>
    `UPDATE categories SET parent_id=${sqlLit(newParentId)}::uuid,updated_at=now(),version=version+1 WHERE parent_id=${sqlLit(oldParentId)}::uuid AND is_system=false;`,
).join('\n');

const remapForeignKeysSql = CONSOLIDATED_CATEGORY_REMAP.map(
  ([oldId, newId]) => `
UPDATE transactions SET category_id=${sqlLit(newId)}::uuid WHERE category_id=${sqlLit(oldId)}::uuid;
UPDATE merchant_rules SET category_id=${sqlLit(newId)}::uuid WHERE category_id=${sqlLit(oldId)}::uuid;
UPDATE housing_charge_definitions SET category_id=${sqlLit(newId)}::uuid WHERE category_id=${sqlLit(oldId)}::uuid;
UPDATE housing_bill_items SET category_id=${sqlLit(newId)}::uuid WHERE category_id=${sqlLit(oldId)}::uuid;
UPDATE budgets b SET category_id=${sqlLit(newId)}::uuid
WHERE b.category_id=${sqlLit(oldId)}::uuid
  AND NOT EXISTS (
    SELECT 1 FROM budgets b2
    WHERE b2.user_id=b.user_id AND b2.category_id=${sqlLit(newId)}::uuid AND b2.month=b.month
  );
DELETE FROM budgets WHERE category_id=${sqlLit(oldId)}::uuid;`,
).join('\n');

/** PostgreSQL migration 0004: consolidate built-in categories from 115 down to 45 and remap FKs cleanly. */
export const PG_MIGRATION_0004_SQL = `
${upsertCatalogSql}

INSERT INTO categories (id,user_id,name,parent_id,kind,icon,color,is_system,updated_at,deleted_at,device_id,version)
SELECT catalog.id,u.id,catalog.name,NULL,catalog.kind,catalog.icon,catalog.color,true,now(),NULL,'0192f0c4-0000-7000-8000-000000000000'::uuid,1
FROM users u CROSS JOIN category_catalog catalog
WHERE catalog.parent_id IS NULL AND catalog.id IN (${keptIdsList})
ORDER BY u.id,catalog.id
ON CONFLICT (user_id,id) DO UPDATE SET
  name=EXCLUDED.name,parent_id=EXCLUDED.parent_id,kind=EXCLUDED.kind,icon=EXCLUDED.icon,color=EXCLUDED.color,
  is_system=true,updated_at=now(),deleted_at=NULL,device_id=EXCLUDED.device_id,version=categories.version+1;

INSERT INTO categories (id,user_id,name,parent_id,kind,icon,color,is_system,updated_at,deleted_at,device_id,version)
SELECT catalog.id,u.id,catalog.name,catalog.parent_id,catalog.kind,catalog.icon,catalog.color,true,now(),NULL,'0192f0c4-0000-7000-8000-000000000000'::uuid,1
FROM users u CROSS JOIN category_catalog catalog
WHERE catalog.parent_id IS NOT NULL AND catalog.id IN (${keptIdsList})
ORDER BY u.id,catalog.id
ON CONFLICT (user_id,id) DO UPDATE SET
  name=EXCLUDED.name,parent_id=EXCLUDED.parent_id,kind=EXCLUDED.kind,icon=EXCLUDED.icon,color=EXCLUDED.color,
  is_system=true,updated_at=now(),deleted_at=NULL,device_id=EXCLUDED.device_id,version=categories.version+1;

${reparentCustomSubcatsSql}
${remapForeignKeysSql}

DELETE FROM categories WHERE id IN (${retiredIdsList});
DELETE FROM category_catalog WHERE id IN (${retiredIdsList});
`;
