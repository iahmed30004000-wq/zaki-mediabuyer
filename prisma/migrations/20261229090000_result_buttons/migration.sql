-- v7 · 9-A3b (D275): the decision buttons of a result type (words + one closed effect) and the keys of the buttons a card offers. Additive: one new table and one new column with a default; nothing existing is touched.
CREATE TABLE "ResultButton" (
    "key" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "words" TEXT NOT NULL,
    "wordsNorm" TEXT NOT NULL,
    "effect" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResultButton_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "ResultButton_typeKey_wordsNorm_key" ON "ResultButton"("typeKey", "wordsNorm");
CREATE INDEX "ResultButton_typeKey_sortOrder_idx" ON "ResultButton"("typeKey", "sortOrder");

ALTER TABLE "ResultCard" ADD COLUMN "buttons" JSONB NOT NULL DEFAULT '[]';
