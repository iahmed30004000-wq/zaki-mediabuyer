-- By hand only (Prisma and release-guard do not read this file): takes the two columns of step 4-C away.
ALTER TABLE "Workflow" DROP COLUMN "summarySource";
ALTER TABLE "Workflow" DROP COLUMN "summaryName";
