-- T4 · D145: each job is a viewer («عارض») or an executor («منفّذ»), and keeps its last try-run («جرّب»). Additive only: every existing job becomes a viewer, as it is today.
ALTER TABLE "Workflow" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'viewer';
ALTER TABLE "Workflow" ADD COLUMN "tryAt" TIMESTAMP(3);
ALTER TABLE "Workflow" ADD COLUMN "tryOk" BOOLEAN;
ALTER TABLE "Workflow" ADD COLUMN "tryVersion" INTEGER;
ALTER TABLE "Workflow" ADD COLUMN "tryReport" JSONB;
