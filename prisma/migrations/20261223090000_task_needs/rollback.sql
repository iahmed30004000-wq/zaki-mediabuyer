-- Rollback of 20261223090000_task_needs (NOT run by Prisma: kept here for a person to run by hand). Only step 4-A writes the column; dropping it loses what the owner said each task needs.
-- After it, remove the migration's row: DELETE FROM "_prisma_migrations" WHERE migration_name = '20261223090000_task_needs';
ALTER TABLE "Workflow" DROP COLUMN IF EXISTS "needs";
