-- T10 · D173: countries, stores, and a page's store. Additive only: two new tables and one new nullable column; nothing existing changes.
ALTER TABLE "Page" ADD COLUMN "storeKey" TEXT;

CREATE TABLE "Country" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Country_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Country_key_key" ON "Country"("key");

CREATE TABLE "Store" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "countryKey" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "omsStoreId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Store_key_key" ON "Store"("key");

-- the default markets (src/core/naming.ts MARKETS): Syria and Jordan on, the rest off — the owner switches them on from «البلدان والمتاجر»
INSERT INTO "Country" ("id", "key", "nameAr", "currency", "active", "sortOrder", "updatedAt") VALUES
  ('country_sy', 'SY', 'سوريا', 'SYP', true, 0, CURRENT_TIMESTAMP),
  ('country_jo', 'JO', 'الأردن', 'JOD', true, 1, CURRENT_TIMESTAMP),
  ('country_eg', 'EG', 'مصر', 'EGP', false, 2, CURRENT_TIMESTAMP),
  ('country_sa', 'SA', 'السعودية', 'SAR', false, 3, CURRENT_TIMESTAMP),
  ('country_ly', 'LY', 'ليبيا', 'LYD', false, 4, CURRENT_TIMESTAMP),
  ('country_mr', 'MR', 'موريتانيا', 'MRU', false, 5, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
