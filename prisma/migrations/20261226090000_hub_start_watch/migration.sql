-- v7 · H2 (D262): the start watchdog flags a task once («ما بلّشت» / «بلّشت وما خلصت»). Additive: two empty columns.
ALTER TABLE "Task" ADD COLUMN "notStartedFlaggedAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN "notDoneFlaggedAt" TIMESTAMP(3);
