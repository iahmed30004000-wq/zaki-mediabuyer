/**
 * v7 · 9-C part 2 (D281): the line on the lists. «المهام» filters by line and counts them FROM THE ONE READ of the tasks it already makes (over every task whatever the country: «بكل البلدان»), lists «بدها خط» and lets the owner put a line on
 * the tasks that have none; a task with several lines shows under each and «عام» under all; a role is offered only the lines of the tasks it sees and no count; the team's own tasks carry no line; nothing here makes or changes a line by itself.
 * The form of a new job does not save without one; an agent's push names one only when it creates the task; `get_jobs` carries the names (never the note). Every name below is invented.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][], owner: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.audits.push(a) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({ abdullah: "عبدالله" }), taskKeysFor: async () => null, loadDirectory: async () => [] }));
vi.mock("@/server/agent-link", () => ({ loadAgentLinks: async () => new Map() }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async () => {
      if (!h.owner) throw new actual.HttpError(403, "للمالك بس");
      return { id: "u1", role: "OWNER", demo: false };
    },
  };
});

import { carriesLine, keysUnder, lineChoiceOf, lineFilterOf, lineNamesOf, linesAreHis, LINE_FILTER_NONE, type LineRow } from "@/core/business-lines";
import { loadAll } from "@/lib/tasks-view";
import { normalizeName } from "@/core/result-types";
import { assignLines } from "@/server/line-assign";
import { POST as assignRoute } from "@/app/api/lines/assign/route";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const wf = (key: string) => rows(h.db.workflow).find((w) => w.key === key)!;
const owner = { type: "user" as const, id: "u1" };
const line = (key: string, nameAr: string, over: Partial<LineRow> = {}): LineRow => ({ key, nameAr, nameNorm: normalizeName(nameAr), note: "ملاحظة المالك", countries: [], sortOrder: 0, hidden: false, mergedInto: null, ...over });
const LINES: LineRow[] = [line("la", "خط أ", { sortOrder: 1 }), line("lb", "خط ب", { sortOrder: 2 }), line("lh", "خط مخفي", { hidden: true, sortOrder: 3 }), line("lm", "خط قديم", { mergedInto: "la", sortOrder: 4 })];

describe("the pure filter", () => {
  it("the counts, the empty lines and the assign list are the owner's alone: a manager (who controls tasks) is not him, nor is the demo", () => {
    expect(linesAreHis("OWNER")).toBe(true);
    for (const role of ["MANAGER", "OPS_MANAGER", "ADS_MANAGER", "TEAM_LEAD", "VIEWER", null, undefined]) expect(linesAreHis(role)).toBe(false);
    expect(linesAreHis("OWNER", true)).toBe(false);
  });
  const jobs = [{ key: "j1", lines: ["la"] }, { key: "j2", lines: ["lb", "la"] }, { key: "j3", lines: ["all"] }, { key: "j4", lines: [] }, { key: "j5", lines: ["lm"] }, { key: "j6", lines: ["lh"] }];
  it("a line is asked by key (a merged one stands as the line it was folded into), «بلا خط», or nothing", () => {
    expect(lineChoiceOf("la", LINES)).toEqual({ kind: "line", key: "la" });
    expect(lineChoiceOf("lm", LINES)).toEqual({ kind: "line", key: "la" });
    expect(lineChoiceOf(LINE_FILTER_NONE, LINES)).toEqual({ kind: "none" });
    expect(lineChoiceOf("ghost", LINES)).toEqual({ kind: "all" });
    expect(lineChoiceOf(null, LINES)).toEqual({ kind: "all" });
  });
  it("a task shows under each of its lines, «عام» under every line, a merged key under the line it stands for; «بلا خط» only for a task with none", () => {
    expect([...keysUnder(jobs, LINES, { kind: "line", key: "la" })!].sort()).toEqual(["j1", "j2", "j3", "j5"]);
    expect([...keysUnder(jobs, LINES, { kind: "line", key: "lb" })!].sort()).toEqual(["j2", "j3"]);
    expect([...keysUnder(jobs, LINES, { kind: "none" })!]).toEqual(["j4"]);
    expect(keysUnder(jobs, LINES, { kind: "all" })).toBeNull();
    expect(carriesLine(["lh"], LINES, "la")).toBe(false);
  });
  it("the owner is offered every line he has with the zero beside the empty ones; a hidden or merged line is not offered; a task with two lines counts under each", () => {
    const f = lineFilterOf(jobs, LINES, { owner: true, chosen: { kind: "all" } });
    expect(f.options).toEqual([{ key: "la", nameAr: "خط أ", count: 4 }, { key: "lb", nameAr: "خط ب", count: 2 }]);
    expect(f.none).toEqual({ count: 1 });
    const empty = lineFilterOf([{ key: "x", lines: [] }], LINES, { owner: true, chosen: { kind: "all" } });
    expect(empty.options).toEqual([{ key: "la", nameAr: "خط أ", count: 0 }, { key: "lb", nameAr: "خط ب", count: 0 }]);
  });
  it("another role is offered only the lines of the tasks it sees, with no count and no zero", () => {
    const f = lineFilterOf([{ key: "x", lines: ["lb"] }], LINES, { owner: false, chosen: { kind: "all" } });
    expect(f.options).toEqual([{ key: "lb", nameAr: "خط ب", count: null }]);
    expect(f.none).toBeNull();
    expect(JSON.stringify(f)).not.toContain("ملاحظة المالك");
  });
  it("the names an agent reads: the names only, «عام» as itself, a merged line as the one it stands for, a key with no row left out", () => {
    expect(lineNamesOf(["lb", "lm", "la", "ghost"], LINES)).toEqual(["خط ب", "خط أ"]);
    expect(lineNamesOf(["all"], LINES)).toEqual(["عام"]);
    expect(lineNamesOf([], LINES)).toEqual([]);
  });
});

async function seed() {
  for (const l of LINES) await h.db.businessLine.create({ data: l });
  const base = { domain: "ads", kind: "recurring", enabled: true, graph: { nodes: [], edges: [] } };
  const mk = (key: string, number: number, countries: string[], lines: string[]) => h.db.workflow.create({ data: { ...base, key, number, name: `مهمة ${key}`, countries, lines } });
  await mk("t1", 1, ["SY"], ["la"]);
  await mk("t2", 2, ["JO"], ["lb", "la"]);
  await mk("t3", 3, ["all"], ["all"]);
  await mk("t4", 4, ["SY"], []);
  await mk("t5", 5, ["JO"], []);
}
beforeEach(async () => {
  h.owner = true;
  h.audits.length = 0;
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

const names = async (opts: Parameters<typeof loadAll>[0]) => (await loadAll(opts)).groups.flatMap((g) => g.rows.map((r) => r.key)).sort();

describe("«المهام» with a line chosen", () => {
  it("lists what carries the line, the label on each row, and the counts over EVERY task whatever the country chosen", async () => {
    await seed();
    expect(await names({ line: "la", owner: true })).toEqual(["t1", "t2", "t3"]);
    expect(await names({ line: "lb", owner: true })).toEqual(["t2", "t3"]);
    // the header's country narrows the list, never the counts
    const sy = await loadAll({ line: "la", owner: true, country: "SY" });
    expect(sy.groups.flatMap((g) => g.rows.map((r) => r.key)).sort()).toEqual(["t1"]);
    expect(sy.lineFilter?.options).toEqual([{ key: "la", nameAr: "خط أ", count: 3 }, { key: "lb", nameAr: "خط ب", count: 2 }]);
    expect(sy.lineFilter?.none).toEqual({ count: 2 });
    const all = await loadAll({ owner: true });
    expect(all.groups.flatMap((g) => g.rows).find((r) => r.key === "t2")?.line).toBe("خط ب · خط أ");
    expect(all.groups.flatMap((g) => g.rows).find((r) => r.key === "t4")?.line).toBe("بلا خط");
  });
  it("«بدها خط» lists the tasks with none (with the country still narrowing the list, not the count)", async () => {
    await seed();
    expect(await names({ line: LINE_FILTER_NONE, owner: true })).toEqual(["t4", "t5"]);
    expect(await names({ line: LINE_FILTER_NONE, owner: true, country: "JO" })).toEqual(["t5"]);
  });
  it("hides the people's tasks while a line is chosen: the team's own tasks carry no line", async () => {
    await seed();
    await h.db.task.create({ data: { title: "مهمة شخص", status: "open", assignee: "abdullah", dueAt: new Date("2026-12-20T10:00:00Z"), countries: [] } });
    expect((await loadAll({ owner: true })).groups.flatMap((g) => g.rows).some((r) => r.type === "person")).toBe(true);
    expect((await loadAll({ owner: true, line: "la" })).groups.flatMap((g) => g.rows).some((r) => r.type === "person")).toBe(false);
  });
  it("gives another role no count and no line with no task", async () => {
    await seed();
    wf("t3").lines = ["la"]; // a «عام» task serves every line, so it would give the empty one work
    await h.db.businessLine.create({ data: line("lz", "خط بلا شغل", { sortOrder: 9 }) });
    const owned = (await loadAll({ owner: true })).lineFilter!;
    expect(owned.options.find((o) => o.key === "lz")).toEqual({ key: "lz", nameAr: "خط بلا شغل", count: 0 });
    expect((await loadAll({ owner: false })).lineFilter!.options.some((o) => o.key === "lz")).toBe(false);
    const view = (await loadAll({ owner: false })).lineFilter!;
    expect(view.options.every((o) => o.count === null)).toBe(true);
    expect(view.none?.count).toBeNull();
  });
  it("when the lines cannot be read the list still shows every task and the filter row is not drawn: no count, never a zero", async () => {
    await seed();
    const table = h.db.businessLine as unknown as { findMany: (...a: unknown[]) => Promise<unknown> };
    const orig = table.findMany;
    table.findMany = async () => {
      throw new Error("down");
    };
    try {
      const v = await loadAll({ owner: true, line: "la" });
      expect(v.lineFilter).toBeNull();
      expect(v.groups.flatMap((g) => g.rows).length).toBeGreaterThanOrEqual(5);
    } finally {
      table.findMany = orig;
    }
  });
  it("reads the lines ONCE and the tasks once whatever the line chosen: the filter, its counts and «بدها خط» ride the reads the screen already makes", async () => {
    await seed();
    const count = async (opts: Parameters<typeof loadAll>[0]) => {
      const seen: string[] = [];
      const wrap = (t: unknown, name: string) => {
        const o = t as { findMany: (...a: unknown[]) => Promise<unknown> };
        const orig = o.findMany;
        o.findMany = (...a: unknown[]) => (seen.push(name), orig.apply(o, a));
        return () => void (o.findMany = orig);
      };
      const undo = [wrap(h.db.businessLine, "businessLine"), wrap(h.db.workflow, "workflow"), wrap(h.db.task, "task")];
      await loadAll(opts);
      undo.forEach((u) => u());
      return seen.sort();
    };
    const plain = await count({ owner: true });
    expect(plain.filter((x) => x === "businessLine")).toHaveLength(1);
    // a line chosen hides the people's tasks, so they are not even read: the reads are the same but for that one
    for (const line of ["la", "lb", LINE_FILTER_NONE]) expect(await count({ owner: true, line })).toEqual(plain.filter((x) => x !== "task"));
  });
});

describe("«بدها خط»: the owner puts a line on the tasks that have none", () => {
  it("sets the line on the ones that have none, leaves a task that already has one as it was (said for it), and audits each with the line before and after", async () => {
    await seed();
    const r = await assignLines(["t4", "t5", "t1", "nope"], ["lb"], owner);
    expect(r.done).toBe(2);
    expect(r.failed.map((f) => f.key).sort()).toEqual(["nope", "t1"]);
    expect(wf("t4").lines).toEqual(["lb"]);
    expect(wf("t1").lines).toEqual(["la"]);
    const a = h.audits.filter((x) => x[1] === "workflow.update");
    expect(a).toHaveLength(2);
    expect(a[0]![3]).toMatchObject({ before: { lines: [] }, after: { lines: ["lb"] } });
  });
  it("a line set on a task meanwhile (its own page, an earlier request) is not overwritten: the row is read again right before its write", async () => {
    await seed();
    const table = h.db.workflow as unknown as { update: (...a: any[]) => Promise<unknown> };
    const orig = table.update;
    // while the first task is being written, the owner sets a line on the second from its own page
    table.update = async (...a: any[]) => {
      wf("t5").lines = ["lb"];
      return orig.apply(table, a);
    };
    try {
      const r = await assignLines(["t4", "t5"], ["la"], owner);
      expect(r.done).toBe(1);
      expect(r.failed.map((f) => f.key)).toEqual(["t5"]);
      expect(wf("t5").lines).toEqual(["lb"]);
    } finally {
      table.update = orig;
    }
  });
  it("refuses a hidden line and an unknown one with the sentence, and sets none", async () => {
    await seed();
    const r = await assignLines(["t4"], ["lh"], owner);
    expect(r.done).toBe(0);
    expect(r.failed[0]!.error).toContain("موقّف");
    expect(wf("t4").lines).toEqual([]);
  });
  it("the door is the owner's: another role gets 403; the body is strict and capped; nothing else writes", async () => {
    await seed();
    const post = (body: unknown) => assignRoute(new Request("http://localhost/api/lines/assign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    h.owner = false;
    expect((await post({ keys: ["t4"], lines: ["la"] })).status).toBe(403);
    expect(wf("t4").lines).toEqual([]);
    h.owner = true;
    expect((await post({ keys: ["t4"], lines: ["la"], extra: 1 })).status).toBe(400);
    expect((await post({ keys: [], lines: ["la"] })).status).toBe(400);
    expect((await post({ keys: ["t4"], lines: Array.from({ length: 9 }, (_, i) => `k${i}`) })).status).toBe(400);
    expect((await post({ keys: ["t4", "t5"], lines: ["la"] })).status).toBe(200);
    expect(wf("t5").lines).toEqual(["la"]);
  });
});
