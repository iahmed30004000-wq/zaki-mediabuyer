-- Additive, no data touched: an index for «the last run of a job that ended with this status» (D197).
CREATE INDEX IF NOT EXISTS "JobRun_job_status_finishedAt_idx" ON "JobRun"("job", "status", "finishedAt");
