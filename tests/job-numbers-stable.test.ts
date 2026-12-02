/**
 * T6 · B2 (D156): «نظّف المكرّر» used to renumber the whole map 1…N, so job 10 became job 2 and every «مهمة #10» the owner said or wrote pointed at another job. Now a number is its job's
 * for good: a merge or a tidy-up changes no number, the merged job keeps its own and reads «مدموجة بـ#X», its old key still leads to the one that kept it, a number that was given is
 * never handed to a new job, and «احذف كل المؤرشف» leaves a merged job alone (deleting it would cut the forward). Tests only, on the in-memory stand-in (tests/helpers/fake-db.ts).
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
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { mergedLines } from "@/core/job-map";
import { loadJob, nextJobNumber, tidyJobs } from "@/server/job-map";
import { purgeArchived } from "@/server/workflow-delete";
import { logRun } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (): Rows => (h.db.workflow as unknown as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-02T10:00:00.000Z");
const numbers = () => Object.fromEntries(rows().map((w) => [w.key, w.number]));

describe("numbers stay put", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    // numbers with gaps, in an order a 1…N renumbering would shuffle (ops first, ads later)
    await h.db.workflow.create({ data: jobRow("ops-a", ["a"], { name: "تشغيل أ", number: 3, domain: "ops" }) });
    await h.db.workflow.create({ data: jobRow("ads-a", ["a"], { name: "جولة الليل", number: 7, domain: "ads" }) });
    await h.db.workflow.create({ data: jobRow("ads-b", ["a"], { name: "جولة الليل", number: 12, domain: "ads" }) });
    await h.db.workflow.create({ data: jobRow("ads-c", ["a"], { name: "ثالثة", number: 20, domain: "ads" }) });
  });

  it("a merge and a tidy-up change no number, whatever order or gaps the map has", async () => {
    const before = numbers();
    const r = await tidyJobs({ merges: [{ keep: "ads-a", drop: "ads-b" }], archive: ["ads-c"] }, owner, NOW);
    expect(r).toMatchObject({ merged: 1, archived: 1 });
    expect(numbers()).toEqual(before);
    // even the old client that still sends «renumber» (the route drops it) has no way to renumber: the function has no such input
    expect(numbers()).toEqual({ "ops-a": 3, "ads-a": 7, "ads-b": 12, "ads-c": 20 });
  });

  it("the merged job reads «مدموجة بـ#X» and its old key forwards, with its history kept in the job that kept it", async () => {
    await logRun({ job: "ads-b", ref: "old-run", status: "ok" }, owner, "mcp", NOW);
    await tidyJobs({ merges: [{ keep: "ads-a", drop: "ads-b" }], archive: [] }, owner, NOW);
    const lines = mergedLines(rows() as never);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: "ads-b", number: 12, intoKey: "ads-a", intoNumber: 7, word: "مدموجة بـ#7" });
    expect((await loadJob("ads-b"))?.key).toBe("ads-a");
    const keepId = rows().find((w) => w.key === "ads-a")!.id;
    expect((h.db.workflowRun as unknown as { rows: Rows }).rows.find((r) => r.ref === "old-run")!.workflowId).toBe(keepId);
  });

  it("a number that was given is never handed to a new job, even after its job was merged or put away", async () => {
    expect(await nextJobNumber()).toBe(21);
    await tidyJobs({ merges: [{ keep: "ads-a", drop: "ads-b" }], archive: ["ads-c"] }, owner, NOW);
    expect(await nextJobNumber()).toBe(21);
    const made = await logRun({ job: "fresh-one", ref: "r1", status: "ok", create_if_missing: true }, owner, "mcp", NOW);
    expect(rows().find((w) => w.key === "fresh-one")!.number).toBe(21);
    expect(made.workflow.key).toBe("fresh-one");
    expect(numbers()["ads-c"]).toBe(20);
  });

  it("«احذف كل المؤرشف» leaves the merged job (its forward and its number) and deletes what was only put away", async () => {
    await tidyJobs({ merges: [{ keep: "ads-a", drop: "ads-b" }], archive: ["ads-c"] }, owner, NOW);
    const out = await purgeArchived(owner);
    expect(out).toEqual({ deleted: 1, skipped: 0 });
    expect(rows().map((w) => w.key).sort()).toEqual(["ads-a", "ads-b", "ops-a"]);
    expect((await loadJob("ads-b"))?.key).toBe("ads-a");
  });
});
