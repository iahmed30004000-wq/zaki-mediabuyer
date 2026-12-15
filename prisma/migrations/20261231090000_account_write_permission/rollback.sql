-- Rollback of 20261231090000_account_write_permission: drops the four columns (the permission is lost; every account reads again as the site-wide switch alone).
ALTER TABLE "AdAccount" DROP COLUMN "realWriteCleanAt";
ALTER TABLE "AdAccount" DROP COLUMN "permissionChangedBy";
ALTER TABLE "AdAccount" DROP COLUMN "permissionChangedAt";
ALTER TABLE "AdAccount" DROP COLUMN "writePermission";
