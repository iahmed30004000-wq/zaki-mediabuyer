-- LEGO · L4 (docs/lego/SPEC.md): a sentence rule can be pushed by an agent under a key, so pushing it again changes the same rule. ADDITIVE ONLY: one new nullable column and its unique index
-- (a unique index on a nullable column lets many rows have no key: rules made on the screen).
ALTER TABLE "SentenceRule" ADD COLUMN "key" TEXT;

CREATE UNIQUE INDEX "SentenceRule_key_key" ON "SentenceRule"("key");
