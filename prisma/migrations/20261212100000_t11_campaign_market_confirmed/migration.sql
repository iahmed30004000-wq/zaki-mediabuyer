-- T11 · D188: the market the owner CONFIRMED for a campaign whose name and account say none (a suggestion he pressed confirm on). Additive only: one nullable column. The structure sync keeps it when the name still says none.
ALTER TABLE "Campaign" ADD COLUMN "marketConfirmed" TEXT;
