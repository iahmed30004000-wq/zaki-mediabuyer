-- LEGO · L5 (docs/lego/SPEC.md): how an agent gets its work, and the owner's order of desks in the office. ADDITIVE ONLY: two new nullable columns on "Actor"; no row is rewritten.
ALTER TABLE "Actor" ADD COLUMN "way" TEXT,
ADD COLUMN "deskOrder" INTEGER;
