/**
 * LEGO · L24 — «مرة وحدة» from the task page: the day and the hour of a one-time job change like the clock of a repeating one; a moment that has passed is refused; a job that had finished starts again with the new moment.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { WorkflowPatch, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const NOW = new Date("2026-11-30T10:00:00Z");
const owner = { type: "user" as const, id: "u" };
const row = () => rows(h.db.workflow)[0]!;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.workflow.create({ data: { ...jobRow("j", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "a", type: "step", label: "x", permission: "green" }], edges: [{ from: "start", to: "a" }] }, kind: "recurring", schedule: "30 9 * * *", executor: "claude_mcp", assigneeKey: "claude", number: 1 } });
});

describe("«مرة وحدة»", () => {
  it("the patch takes an instant and the kind", () => {
    expect(WorkflowPatch.safeParse({ kind: "once", runsAt: "2026-12-01T06:00:00.000Z", schedule: null }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ kind: "once", runsAt: "غدا" }).success).toBe(false);
    expect(WorkflowPatch.safeParse({ runsAt: null }).success).toBe(true);
  });
  it("sets the moment and takes the clock off", async () => {
    await updateWorkflow("j", { kind: "once", schedule: null, runsAt: "2026-12-01T06:00:00.000Z", scheduleText: "مرة وحدة: الثلاثاء 2026-12-01 09:00" }, owner, NOW);
    expect(row()).toMatchObject({ kind: "once", schedule: null, scheduleText: "مرة وحدة: الثلاثاء 2026-12-01 09:00" });
    expect(row().runsAt.toISOString()).toBe("2026-12-01T06:00:00.000Z");
  });
  it("refuses a moment that has passed, a missing one, and a clock beside it", async () => {
    await expect(updateWorkflow("j", { kind: "once", runsAt: "2026-11-30T09:00:00.000Z", schedule: null }, owner, NOW)).rejects.toThrow("هالموعد فات");
    await expect(updateWorkflow("j", { kind: "once", schedule: null }, owner, NOW)).rejects.toThrow("اختار اليوم والساعة");
    await expect(updateWorkflow("j", { kind: "once", runsAt: "2026-12-01T06:00:00.000Z", schedule: "30 9 * * *" }, owner, NOW)).rejects.toThrow("جدول");
    expect(row()).toMatchObject({ kind: "recurring", schedule: "30 9 * * *" });
  });
  it("a one-time job that had finished starts again with a new moment; going back to a clock takes the moment off", async () => {
    await h.db.workflow.update({ where: { key: "j" }, data: { kind: "once", schedule: null, runsAt: new Date("2026-11-29T06:00:00Z"), finishedAt: new Date("2026-11-29T06:05:00Z") } });
    await updateWorkflow("j", { kind: "once", schedule: null, runsAt: "2026-12-02T06:00:00.000Z" }, owner, NOW);
    expect(row().finishedAt).toBeNull();
    expect(row().runsAt.toISOString()).toBe("2026-12-02T06:00:00.000Z");
    await updateWorkflow("j", { kind: "recurring", schedule: "30 9 * * *", runsAt: null, scheduleText: "كل يوم 09:30" }, owner, NOW);
    expect(row()).toMatchObject({ kind: "recurring", schedule: "30 9 * * *", runsAt: null });
  });
});
