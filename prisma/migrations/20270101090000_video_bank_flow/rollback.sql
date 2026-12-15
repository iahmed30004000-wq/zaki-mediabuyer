-- Rollback of 20270101090000_video_bank_flow: drops the new indexes and columns (what the site saved in them — the new status, the script text, the links — is lost; the old status stays).
DROP INDEX "VideoBankItem_country_productCode_flowStatus_idx";
DROP INDEX "VideoBankItem_productCode_videoNumber_dayTag_maker_key";
ALTER TABLE "VideoBankItem" DROP COLUMN "lastAdAt";
ALTER TABLE "VideoBankItem" DROP COLUMN "taskId";
ALTER TABLE "VideoBankItem" DROP COLUMN "videoUrl";
ALTER TABLE "VideoBankItem" DROP COLUMN "pictureRefs";
ALTER TABLE "VideoBankItem" DROP COLUMN "scriptText";
ALTER TABLE "VideoBankItem" DROP COLUMN "dayTag";
ALTER TABLE "VideoBankItem" DROP COLUMN "videoNumber";
ALTER TABLE "VideoBankItem" DROP COLUMN "maker";
ALTER TABLE "VideoBankItem" DROP COLUMN "wrongedTimes";
ALTER TABLE "VideoBankItem" DROP COLUMN "flowStatusAt";
ALTER TABLE "VideoBankItem" DROP COLUMN "flowStatus";
ALTER TABLE "VideoBankItem" DROP COLUMN "country";
