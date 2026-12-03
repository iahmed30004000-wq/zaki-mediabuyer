-- T9 · D168: Telegram topics. Additive only: three new nullable columns and one new table; nothing existing changes.
ALTER TABLE "Notification" ADD COLUMN "topic" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "resultTopic" TEXT;
ALTER TABLE "WorkflowRun" ADD COLUMN "wsComment" TEXT;

CREATE TABLE "TopicDelivery" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextTryAt" TIMESTAMP(3),
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TopicDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TopicDelivery_ref_key" ON "TopicDelivery"("ref");
CREATE INDEX "TopicDelivery_topic_createdAt_idx" ON "TopicDelivery"("topic", "createdAt");
