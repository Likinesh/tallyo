# Category master implementation

Use CATEGORY_MASTER.json as canonical seed. Maintain system IDs, parent-child relation depth 2, user-defined categories and reserved system protection. Add migrations in Drizzle SQLite and Postgres. For Postgres, ensure repeated built-in IDs are user-scoped using a composite key or an equivalent tenant-safe natural key. Map old categories without deleting historical data. Queue ambiguous `Extra`, mixed-purpose and deposit/prepayment transactions for user review. Investments and transfers are not expense categories.
