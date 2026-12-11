-- Additive, no data touched (D237): the Claude bot (one row, sealed token), the groups and topics it has seen, the owner's per-topic read switch, and the messages kept from switched-on topics.
CREATE TABLE IF NOT EXISTS "TelegramBot" (
    "id" TEXT NOT NULL,
    "tokenEnc" TEXT,
    "tokenLast4" TEXT,
    "botUsername" TEXT,
    "botName" TEXT,
    "webhookSecretEnc" TEXT,
    "webhookSetAt" TIMESTAMP(3),
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TelegramBot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TelegramChat" (
    "chatId" TEXT NOT NULL,
    "title" TEXT,
    "kind" TEXT NOT NULL,
    "isForum" BOOLEAN NOT NULL DEFAULT false,
    "botStatus" TEXT,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelegramChat_pkey" PRIMARY KEY ("chatId")
);

CREATE TABLE IF NOT EXISTS "TelegramTopic" (
    "chatId" TEXT NOT NULL,
    "threadId" INTEGER NOT NULL,
    "name" TEXT,
    "readOn" BOOLEAN NOT NULL DEFAULT false,
    "readOnAt" TIMESTAMP(3),
    "readOnBy" TEXT,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelegramTopic_pkey" PRIMARY KEY ("chatId","threadId")
);

CREATE TABLE IF NOT EXISTS "TelegramMessage" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "threadId" INTEGER NOT NULL,
    "messageId" INTEGER NOT NULL,
    "fromName" TEXT,
    "fromBot" BOOLEAN NOT NULL DEFAULT false,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "replyTo" INTEGER,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelegramMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TelegramMessage_chatId_messageId_key" ON "TelegramMessage"("chatId", "messageId");
CREATE INDEX IF NOT EXISTS "TelegramMessage_chatId_threadId_sentAt_idx" ON "TelegramMessage"("chatId", "threadId", "sentAt");
CREATE INDEX IF NOT EXISTS "TelegramMessage_createdAt_idx" ON "TelegramMessage"("createdAt");
