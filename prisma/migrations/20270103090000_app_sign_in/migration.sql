-- D337 · «ادخل من المتصفح»: two NEW tables, nothing existing is touched. AppDevice = a program of the person's that is signed in (so one device can be ended alone); AppSignInCode = the one-time code the site hands the program (a hash only, 5 minutes, once).
CREATE TABLE "AppDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AppDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AppSignInCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "sessionVer" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppSignInCode_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppDevice_userId_revokedAt_idx" ON "AppDevice"("userId", "revokedAt");
CREATE UNIQUE INDEX "AppSignInCode_codeHash_key" ON "AppSignInCode"("codeHash");
CREATE INDEX "AppSignInCode_userId_idx" ON "AppSignInCode"("userId");
CREATE INDEX "AppSignInCode_expiresAt_idx" ON "AppSignInCode"("expiresAt");

ALTER TABLE "AppDevice" ADD CONSTRAINT "AppDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppSignInCode" ADD CONSTRAINT "AppSignInCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
