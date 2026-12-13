-- Rollback of 20261222090000_task_problem (NOT run by Prisma: kept here for a person to run by hand).
-- The two tables are new and only the stuck-step rule (off by default) writes to them; nothing else reads them, so dropping them loses only its record and its daily count.
-- After it, remove the migration's row: DELETE FROM "_prisma_migrations" WHERE migration_name = '20261222090000_task_problem';
DROP TABLE IF EXISTS "StuckDay";
DROP TABLE IF EXISTS "TaskProblem";
