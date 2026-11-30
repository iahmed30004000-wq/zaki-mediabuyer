-- Uploaded desk pictures / room logos live in the database (they were files on a disk that a deploy loses). Additive only.
CREATE TABLE "WorldImage" (
    "id" TEXT NOT NULL,
    "ext" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorldImage_pkey" PRIMARY KEY ("id")
);
