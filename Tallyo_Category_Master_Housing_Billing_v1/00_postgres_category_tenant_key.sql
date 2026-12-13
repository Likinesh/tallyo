-- Required multi-user fix before per-user category seeding in PostgreSQL.
-- Existing local system category IDs are deterministic and repeat between users.
-- The current Postgres schema uses categories.id as a global primary key, which
-- cannot represent the same built-in category ID for multiple users.
-- Update Drizzle pgCategoriesTable to use primaryKey({ columns: [userId, id] }).
BEGIN;
ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_pkey;
ALTER TABLE categories ADD CONSTRAINT categories_pkey PRIMARY KEY (user_id, id);
COMMIT;
