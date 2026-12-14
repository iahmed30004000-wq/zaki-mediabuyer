-- v7 · 9-B: the window of «النتائج» reads the cards by date alone (additive: two indexes, nothing changes in the rows)
CREATE INDEX "ResultCard_cardDate_id_idx" ON "ResultCard"("cardDate", "id");
CREATE INDEX "ResultCardSource_cardDate_idx" ON "ResultCardSource"("cardDate");
