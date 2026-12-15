-- B2: the bank of videos lives on the site (owner's order 16/12). Additive only: new columns, all NULLABLE or with a default, so every existing row reads exactly as before.
-- The old `status` (bank · requested · ready · uploaded …) is untouched; the new life of a video (new · in_ad · success · wronged · failed) is its own column.
ALTER TABLE "VideoBankItem" ADD COLUMN "country" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "flowStatus" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "flowStatusAt" TIMESTAMP(3);
ALTER TABLE "VideoBankItem" ADD COLUMN "wrongedTimes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "VideoBankItem" ADD COLUMN "maker" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "videoNumber" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "dayTag" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "scriptText" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "videoUrl" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "pictureRefs" JSONB;
ALTER TABLE "VideoBankItem" ADD COLUMN "taskId" TEXT;
ALTER TABLE "VideoBankItem" ADD COLUMN "lastAdAt" TIMESTAMP(3);

-- A name is never twice: product + number + day + maker. Rows made before this have NULLs there, and NULLs never collide, so nothing existing is touched.
CREATE UNIQUE INDEX "VideoBankItem_productCode_videoNumber_dayTag_maker_key" ON "VideoBankItem"("productCode", "videoNumber", "dayTag", "maker");
-- the bank screen reads one product in one country by its new status
CREATE INDEX "VideoBankItem_country_productCode_flowStatus_idx" ON "VideoBankItem"("country", "productCode", "flowStatus");
