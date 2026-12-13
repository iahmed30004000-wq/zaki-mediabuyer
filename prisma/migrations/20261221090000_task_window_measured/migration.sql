-- v7 · step 2: the silence limit the owner typed per task (empty = it follows the task's length), and the measured length of a task with how many runs it is the mean of. Additive: three empty columns.
ALTER TABLE "Workflow" ADD COLUMN "silenceMin" INTEGER;
ALTER TABLE "Workflow" ADD COLUMN "measuredMin" DOUBLE PRECISION;
ALTER TABLE "Workflow" ADD COLUMN "measuredRuns" INTEGER;
