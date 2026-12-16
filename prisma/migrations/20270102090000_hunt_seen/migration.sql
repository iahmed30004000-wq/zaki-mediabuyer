-- D322: the «شفناه» log of the two product hunts (D305). A NEW table, nothing existing is touched: one row per link a hunt has seen, as the sha-256 of its normalised form (never the link, never a name).
CREATE TABLE "HuntSeen" (
    "id" TEXT NOT NULL,
    "hunt" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "source" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HuntSeen_pkey" PRIMARY KEY ("id")
);

-- a link is seen once per hunt
CREATE UNIQUE INDEX "HuntSeen_hunt_hash_key" ON "HuntSeen"("hunt", "hash");
CREATE INDEX "HuntSeen_hunt_firstSeenAt_idx" ON "HuntSeen"("hunt", "firstSeenAt");
