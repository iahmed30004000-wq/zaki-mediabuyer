-- audit A16 (D130): executors take one or more jobs at a time, may be pushed to, and a task says how its time bends. Additive only.
ALTER TABLE "Actor" ADD COLUMN "concurrency" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Actor" ADD COLUMN "pushUrl" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "flexible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Workflow" ADD COLUMN "lateMin" INTEGER;
ALTER TABLE "Workflow" ADD COLUMN "fallbackKey" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE "RoutineFire" ADD COLUMN "target" TEXT NOT NULL DEFAULT 'claude';
