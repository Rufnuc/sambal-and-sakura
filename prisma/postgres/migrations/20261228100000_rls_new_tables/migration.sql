-- Row Level Security on the two tables added after 20261014160000_indexes_and_rls, like every other table.
-- The website's own login owns the tables, so it isn't affected; any other login (e.g. a read-only or
-- data-API role) sees no rows. Admin -> Settings -> Connection check lists any table still without it.
ALTER TABLE "AuthToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BalanceEntry" ENABLE ROW LEVEL SECURITY;
