-- D238: where a message the site sent to Telegram landed, so a run's page can link to it. Additive: three nullable columns.
ALTER TABLE "TopicDelivery" ADD COLUMN IF NOT EXISTS "chatId" TEXT;
ALTER TABLE "TopicDelivery" ADD COLUMN IF NOT EXISTS "threadId" INTEGER;
ALTER TABLE "TopicDelivery" ADD COLUMN IF NOT EXISTS "messageId" INTEGER;
