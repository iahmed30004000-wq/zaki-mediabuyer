-- T11 · D179: a person's task belongs to one country (or «عام»). Additive only: one list column, empty by default (= not placed yet).
ALTER TABLE "Task" ADD COLUMN "countries" TEXT[] DEFAULT ARRAY[]::TEXT[];
