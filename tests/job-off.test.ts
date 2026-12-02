/**
 * T4 · D138 — «why is this job off, and who turned it off» (src/core/job-off.ts, src/server/job-off.ts), and the steps of one job found inside another (a duplicate written as a part).
 * The merge itself (history kept, key leads on) was already built and is tested in tests/jobs-merge.test.ts; nothing here merges or switches anything.
 */
import { describe, expect, it, vi } from "vitest";
import { standingLine, offStory, type OffActor, type OffAuditRow, type OffJobFacts } from "@/core/job-off";
import { suggestDuplicates, type MapJob } from "@/core/job-map";

const job = (over: Partial<OffJobFacts> = {}): OffJobFacts => ({ key: "temu-hunt", enabled: false, finishedAt: null, archivedAt: null, mergedInto: null, decision: null, decidedAt: null, ...over });
const row = (action: string, actorType: string, at: string, extra: Partial<OffAuditRow> = {}): OffAuditRow => ({ action, actorType, actorId: actorType === "user" ? "u1" : "mcp:claude", createdAt: new Date(at), ...extra });
const by = (r: OffAuditRow): OffActor => (r.actorType === "user" ? { type: "owner" } : r.actorType === "agent" ? { type: "agent", name: "Claude الرئيسي" } : r.actorType === "system" ? { type: "site" } : { type: "unknown" });
const off = (enabled: boolean) => ({ before: { enabled: !enabled }, after: { enabled } });

describe("who turned a job off", () => {
  it("a job that is on has no story", () => {
    expect(offStory(job({ enabled: true }), [], by)).toMatchObject({ off: false, text: null });
  });
  it("the owner's own switch: «طفّيتها إنت»", () => {
    const s = offStory(job(), [row("workflow.update", "user", "2026-11-05T10:00:00Z", off(false))], by);
    expect(s).toMatchObject({ off: true, via: "switch", by: { type: "owner" } });
    expect(s.text).toBe("طفّيتها إنت يوم 05/11");
  });
  it("the owner's decision on the sheet", () => {
    const s = offStory(job(), [row("work.decision", "user", "2026-11-06T10:00:00Z", { after: { decision: "cancel" } })], by);
    expect(s).toMatchObject({ via: "decision_cancel" });
    expect(s.text).toContain("قرّرت تلغيها");
  });
  it("left out of Claude's list with replace — NOT the owner", () => {
    const s = offStory(job({ finishedAt: new Date("2026-11-07") }), [row("workflow.push_jobs", "agent", "2026-11-07T10:00:00Z", { after: { replaced: ["temu-hunt", "other"] } })], by);
    expect(s).toMatchObject({ via: "left_out_of_list", by: { type: "agent" } });
    expect(s.text).toContain("ما طفّاها المالك");
    expect(s.text).toContain("Claude الرئيسي");
  });
  it("the list that left out OTHER jobs says nothing about this one", () => {
    const s = offStory(job({ finishedAt: new Date("2026-11-07") }), [row("workflow.push_jobs", "agent", "2026-11-07T10:00:00Z", { after: { replaced: ["other"] } })], by);
    expect(s.via).toBeNull();
    expect(s.text).toContain("ما في سجل");
  });
  it("the newest explaining row wins; a switch back ON in between is not an off", () => {
    const rows = [
      row("workflow.update", "user", "2026-11-05T10:00:00Z", off(false)),
      row("workflow.update", "user", "2026-11-06T10:00:00Z", off(true)),
      row("workflow.update", "agent", "2026-11-08T10:00:00Z", off(false)),
    ];
    expect(offStory(job(), rows, by).by?.type).toBe("agent");
  });
  it("closed by the site by itself (a one-off or a window that ended) is told so; merged and archived say where", () => {
    expect(offStory(job({ finishedAt: new Date() }), [row("workflow.finished", "system", "2026-11-09T10:00:00Z")], by).via).toBe("finished");
    expect(offStory(job({ mergedInto: "product-ideas" }), [], by).via).toBe("merged");
    expect(offStory(job({ archivedAt: new Date("2026-11-10T10:00:00Z") }), [], by).via).toBe("archived");
  });
  it("the page line: off first, then draft, then «الوكيل مش مربوط»", () => {
    const on = offStory(job({ enabled: true }), [], by);
    expect(standingLine(on, "normal")).toBeNull();
    expect(standingLine(on, "draft")).toContain("لسا مسوّدة");
    expect(standingLine(on, "unlinked")).toContain("الوكيل مش مربوط");
    expect(standingLine(offStory(job(), [], by), "unlinked")).toContain("مطفية");
  });
});

const dbMock = vi.hoisted(() => ({ wf: null as unknown, logs: [] as unknown[], users: [] as unknown[], tokens: [] as unknown[], actors: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    workflow: { findUnique: async () => dbMock.wf },
    auditLog: { findMany: async (a: { where: { action: string | { in: string[] } } }) => (dbMock.logs as { action: string }[]).filter((l) => (typeof a.where.action === "string" ? l.action === a.where.action : a.where.action.in.includes(l.action))) },
    user: { findMany: async () => dbMock.users },
    apiToken: { findMany: async () => dbMock.tokens },
    actor: { findMany: async () => dbMock.actors },
  },
}));

describe("the server reads the audit log and names the people", () => {
  it("the owner (role OWNER) is «إنت»; an agent's token name leads to the agent's name", async () => {
    const { jobOffStory } = await import("@/server/job-off");
    dbMock.wf = { id: "w1", key: "temu-hunt", enabled: false, finishedAt: new Date("2026-11-07"), archivedAt: null, mergedInto: null, decision: null, decidedAt: null };
    dbMock.users = [{ id: "u1", name: "أحمد", role: "OWNER" }];
    dbMock.tokens = [{ name: "claude-main", actorKey: "claude" }];
    dbMock.actors = [{ key: "claude", name: "Claude الرئيسي" }];
    dbMock.logs = [{ action: "workflow.push_jobs", actorType: "agent", actorId: "mcp:claude-main", createdAt: new Date("2026-11-07T10:00:00Z"), after: { replaced: ["temu-hunt"] } }];
    expect((await jobOffStory("temu-hunt"))?.text).toBe("طلعت من جدولة Claude الرئيسي يوم 07/11 — ما طفّاها المالك");
    dbMock.logs = [{ action: "workflow.update", actorType: "user", actorId: "u1", createdAt: new Date("2026-11-05T10:00:00Z"), before: { enabled: true }, after: { enabled: false } }];
    expect((await jobOffStory("temu-hunt"))?.text).toBe("طفّيتها إنت يوم 05/11");
    dbMock.wf = null;
    expect(await jobOffStory("nope")).toBeNull();
  });
});

describe("duplicates found by their steps", () => {
  const j = (key: string, name: string, steps: string[], over: Partial<MapJob> = {}): MapJob => ({ key, name, number: null, steps, ...over });
  it("a job whose steps all sit inside another job is a pair, and the bigger job is the one to keep — even with less history", () => {
    const out = suggestDuplicates([j("x-ideas-hunt", "صيد أفكار X", ["ابحث على X"], { runs: 60 }), j("product-ideas", "أفكار المنتجات", ["ابحث على X", "ابحث على تيمو", "رتّب"], { runs: 10 })]);
    expect(out).toEqual([{ keep: "product-ideas", drop: "x-ideas-hunt", reasons: ["steps"] }]);
  });
  it("jobs with no steps, or different steps, are not a pair", () => {
    expect(suggestDuplicates([j("a", "اسم أ", []), j("b", "اسم ب", ["x"])])).toEqual([]);
    expect(suggestDuplicates([j("a", "اسم أ", ["x", "y"]), j("b", "اسم ب", ["y", "z"])])).toEqual([]);
  });
});
