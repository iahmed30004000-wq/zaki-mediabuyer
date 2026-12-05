-- Additive, no data touched (D222): where a task writes its result in the sheets (file + tab, one entry per country).
ALTER TABLE "Workflow" ADD COLUMN IF NOT EXISTS "sheetTargets" JSONB;
