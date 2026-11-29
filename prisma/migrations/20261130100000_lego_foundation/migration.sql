-- LEGO · L0 (docs/lego/SPEC.md): the foundation for pieces, systems, desks, sentence rules and goals. ADDITIVE ONLY: seven new tables and three new columns on "Actor";
-- no existing column is touched, no existing row is rewritten except the one UPDATE at the end (the agents that already exist are models, so they think).

-- AlterTable
ALTER TABLE "Actor" ADD COLUMN     "look" JSONB,
ADD COLUMN     "preset" TEXT,
ADD COLUMN     "thinks" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SystemRow" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'Plug',
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemObject" (
    "id" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "permission" TEXT NOT NULL DEFAULT 'green',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActorReach" (
    "id" TEXT NOT NULL,
    "actorKey" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ok',
    "way" TEXT,
    "note" TEXT,
    "checkedAt" TIMESTAMP(3),
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActorReach_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlotValue" (
    "id" TEXT NOT NULL,
    "piece" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 1,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlotValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SentenceRule" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "segs" JSONB NOT NULL,
    "then" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'all',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'ui',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SentenceRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "counts" TEXT NOT NULL,
    "unit" TEXT,
    "target" DECIMAL(14,2) NOT NULL,
    "period" TEXT NOT NULL DEFAULT 'week',
    "scope" TEXT NOT NULL DEFAULT 'all',
    "ifBehind" TEXT NOT NULL DEFAULT 'notify',
    "ifBehindTask" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'ui',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounterDay" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "value" DECIMAL(16,2) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CounterDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SystemRow_key_key" ON "SystemRow"("key");

-- CreateIndex
CREATE INDEX "SystemObject_system_idx" ON "SystemObject"("system");

-- CreateIndex
CREATE UNIQUE INDEX "SystemObject_system_capability_label_key" ON "SystemObject"("system", "capability", "label");

-- CreateIndex
CREATE INDEX "ActorReach_system_idx" ON "ActorReach"("system");

-- CreateIndex
CREATE UNIQUE INDEX "ActorReach_actorKey_system_key" ON "ActorReach"("actorKey", "system");

-- CreateIndex
CREATE UNIQUE INDEX "SlotValue_piece_slot_value_key" ON "SlotValue"("piece", "slot", "value");

-- CreateIndex
CREATE UNIQUE INDEX "Goal_key_key" ON "Goal"("key");

-- CreateIndex
CREATE INDEX "CounterDay_day_idx" ON "CounterDay"("day");

-- CreateIndex
CREATE UNIQUE INDEX "CounterDay_key_day_key" ON "CounterDay"("key", "day");

-- Seed: the generic starter systems (docs/lego/SPEC.md · A.4). Nothing else. The owner renames, adds and removes them; a system the owner already made with the same key is left alone.
INSERT INTO "SystemRow" ("id", "key", "name", "icon", "capabilities", "active", "order", "createdAt", "updatedAt") VALUES
  ('sys_orders', 'orders', 'نظام الطلبات', 'ShoppingCart', ARRAY['read', 'act']::TEXT[], true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_workspace', 'workspace', 'الورك سبيس', 'LayoutGrid', ARRAY['read', 'watch', 'post', 'msg', 'card']::TEXT[], true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_landing', 'landing', 'صفحات الهبوط', 'LayoutTemplate', ARRAY['read', 'act']::TEXT[], true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_replies', 'replies', 'نظام الردود', 'MessagesSquare', ARRAY['read']::TEXT[], true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_videobank', 'videobank', 'بنك الفيديوهات', 'Film', ARRAY['read', 'save']::TEXT[], true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_mediabuyer', 'mediabuyer', 'الميديا باير', 'Gauge', ARRAY['read']::TEXT[], true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_adsmanager', 'adsmanager', 'مدير الإعلانات', 'Megaphone', ARRAY['read', 'act', 'upload']::TEXT[], true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_adlibrary', 'adlibrary', 'مكتبة الإعلانات', 'BookMarked', ARRAY['search']::TEXT[], true, 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_fbgroups', 'fbgroups', 'جروبات فيسبوك', 'Users', ARRAY['search']::TEXT[], true, 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_fbpages', 'fbpages', 'صفحات فيسبوك', 'Flag', ARRAY['search', 'read', 'publish']::TEXT[], true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_instagram', 'instagram', 'انستغرام', 'Instagram', ARRAY['search', 'msg']::TEXT[], true, 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_tiktok', 'tiktok', 'تيكتوك', 'Music2', ARRAY['search']::TEXT[], true, 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_youtube', 'youtube', 'يوتيوب', 'Youtube', ARRAY['search', 'upload']::TEXT[], true, 13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_x', 'x', 'X', 'Twitter', ARRAY['search']::TEXT[], true, 14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_store', 'store', 'متجر خارجي', 'Store', ARRAY['read']::TEXT[], true, 15, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_whatsapp', 'whatsapp', 'واتساب', 'MessageCircle', ARRAY['read']::TEXT[], true, 16, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_telegram', 'telegram', 'تيليجرام', 'Send', ARRAY['read', 'watch', 'post', 'msg']::TEXT[], true, 17, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_email', 'email', 'الإيميل', 'Mail', ARRAY['read']::TEXT[], true, 18, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_sheets', 'sheets', 'Google Sheets', 'Sheet', ARRAY['read', 'rows']::TEXT[], true, 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_drive', 'drive', 'Google Drive', 'HardDrive', ARRAY['read', 'watch', 'save']::TEXT[], true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_shipping', 'shipping', 'موقع شركة الشحن', 'Truck', ARRAY['read']::TEXT[], true, 21, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_web', 'web', 'الويب', 'Globe', ARRAY['search']::TEXT[], true, 22, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_imagetool', 'imagetool', 'أداة صور', 'ImagePlus', ARRAY['image']::TEXT[], true, 23, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_voicetool', 'voicetool', 'أداة صوت', 'AudioLines', ARRAY['voice']::TEXT[], true, 24, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_videotool', 'videotool', 'أداة فيديو', 'Clapperboard', ARRAY['video']::TEXT[], true, 25, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('sys_device', 'device', 'جهاز المالك', 'Smartphone', ARRAY['read', 'save']::TEXT[], true, 26, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- The agents that already existed (Claude, Hermes, Muse and any the owner added as an agent) are models: they think. «site» is the site itself (it carries out, it does not think).
-- A new desk sets it from its preset.
UPDATE "Actor" SET "thinks" = true WHERE "kind" = 'agent' AND "key" <> 'site';
