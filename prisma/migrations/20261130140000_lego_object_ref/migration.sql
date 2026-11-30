-- LEGO · L18: where an object lives in its system (a sheet's id, a folder's id, a chat's id). Additive: one empty nullable column.
ALTER TABLE "SystemObject" ADD COLUMN "ref" TEXT;
