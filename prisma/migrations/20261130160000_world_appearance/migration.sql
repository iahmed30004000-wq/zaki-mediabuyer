-- WORLD · Phase 0: how a desk and a room look in the 3D world. Additive: three empty nullable columns. (There is no «Desk» table: a desk is an Actor.)
ALTER TABLE "Actor" ADD COLUMN "avatarUrl" TEXT;
ALTER TABLE "Actor" ADD COLUMN "logoUrl" TEXT;
ALTER TABLE "SystemRow" ADD COLUMN "logoUrl" TEXT;
