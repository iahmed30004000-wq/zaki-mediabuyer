/**
 * v7 · step 4-C (D249) — ONE SOURCE FOR A PUBLISHED SUMMARY. The pure rule (two sources → one flag on both tasks, a named source → «not approved» on the others, only enabled tasks, the undeclared publishers), the
 * save check on a task (from the lists, both or neither, owner's door only), the two owner-only doors, the additive migration and what an agent sees in `get_jobs`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { handleRpc } from "@/core/mcp-rpc";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown>, allowed: true, demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({}), dispatchNotification: async () => ({}) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));

import { DEFAULT_SUMMARY_BOOK, FLAG_WORD, approvedOf, summaryBookOf, summaryPickRefusal, summaryState, type SummaryTask } from "@/core/summary-source";
import { TOOLS, type McpCtx } from "@/server/mcp/tools";
import { loadSummaryView } from "@/server/summary-source";
import { WorkflowPatch, updateWorkflow } from "@/server/workflows";
import { PUT as putApproved } from "@/app/api/summaries/approved/route";
import { GET as getBook, PUT as putBook } from "@/app/api/summaries/book/route";

const NAME = DEFAULT_SUMMARY_BOOK.names[0]!;
const [SRC_A, SRC_B] = DEFAULT_SUMMARY_BOOK.sources as [string, string];
const t = (key: string, o: Partial<SummaryTask> = {}): SummaryTask => ({ key, name: `مهمة ${key}`, active: true, summaryName: NAME, summarySource: SRC_A, resultTopic: null, ...o });

describe("pure: the lists and the choice", () => {
  it("the starting lists; a saved list (even an empty one) replaces them; junk gives the starting ones", () => {
    expect(summaryBookOf(null)).toEqual(DEFAULT_SUMMARY_BOOK);
    expect(summaryBookOf([])).toEqual(DEFAULT_SUMMARY_BOOK);
    expect(summaryBookOf({ names: ["أ", " أ ", "", 5], sources: [] })).toEqual({ names: ["أ"], sources: [] });
  });
  it("the saved choice keeps text rows only and never __proto__", () => {
    expect(approvedOf({ a: "x", b: 3, c: " ", __proto__: "y" })).toEqual({ a: "x" });
    expect(approvedOf(null)).toEqual({});
    expect(approvedOf(["x"])).toEqual({});
  });
});

describe("pure: one flag per summary published from two sources", () => {
  it("one source, however many tasks: no flag", () => {
    const s = summaryState([t("a"), t("b")], {});
    expect(s.conflicts).toEqual([]);
    expect(s.flags).toEqual({});
  });
  it("two sources: ONE conflict, on both tasks, naming each task and its source", () => {
    const s = summaryState([t("a"), t("b", { summarySource: SRC_B })], {});
    expect(s.conflicts).toHaveLength(1);
    expect(s.conflicts[0]).toMatchObject({ summary: NAME, sources: [SRC_A, SRC_B] });
    expect(s.conflicts[0]!.tasks.map((x) => [x.key, x.source])).toEqual([["a", SRC_A], ["b", SRC_B]]);
    expect(s.flags).toEqual({ a: "conflict", b: "conflict" });
    expect(FLAG_WORD.conflict).toBe("تضارب: نفس الملخص من مصدرين");
  });
  it("a named source: the task from it is fine, the others read «مصدرها مش المعتمد» and the conflict is gone", () => {
    const s = summaryState([t("a"), t("b", { summarySource: SRC_B })], { [NAME]: SRC_A });
    expect(s.conflicts).toEqual([]);
    expect(s.flags).toEqual({ b: "not_approved" });
    expect(s.approved).toEqual({ [NAME]: SRC_A });
    expect(FLAG_WORD.not_approved).toBe("مصدرها مش المعتمد");
  });
  it("a switched-off, finished or archived task counts for nothing (the flag goes with it)", () => {
    const s = summaryState([t("a"), t("b", { summarySource: SRC_B, active: false })], {});
    expect(s.conflicts).toEqual([]);
    expect(s.flags).toEqual({});
  });
  it("a task that declares only half (or none) is not part of any summary", () => {
    const s = summaryState([t("a"), t("b", { summarySource: null }), t("c", { summaryName: null, summarySource: SRC_B })], {});
    expect(s.conflicts).toEqual([]);
  });
  it("two different summaries never meet each other", () => {
    const s = summaryState([t("a"), t("b", { summaryName: "تاني", summarySource: SRC_B })], {});
    expect(s.conflicts).toEqual([]);
  });
  it("a summary named on a name nobody uses any more does not hang around; a name like __proto__ is no key", () => {
    expect(summaryState([t("a")], { غيره: SRC_B }).approved).toEqual({});
    expect(summaryState([t("a", { summaryName: "__proto__" })], {}).conflicts).toEqual([]);
  });
  it("the tasks that post to the topic of a declared summary and declare none are listed (enabled only, other topics left alone)", () => {
    const s = summaryState([t("a", { resultTopic: "bank" }), t("b", { summaryName: null, summarySource: null, resultTopic: "bank", name: "ب" }), t("c", { summaryName: null, summarySource: null, resultTopic: "other" }), t("d", { summaryName: null, summarySource: null, resultTopic: "bank", active: false }), t("e", { summaryName: null, summarySource: null, resultTopic: null })], {});
    expect(s.undeclared).toEqual([{ key: "b", name: "ب", topic: "bank" }]);
  });
});

describe("pure: may the owner save this pair", () => {
  const book = DEFAULT_SUMMARY_BOOK;
  it("both or neither, both from the lists", () => {
    expect(summaryPickRefusal(null, null, book)).toBeNull();
    expect(summaryPickRefusal(NAME, SRC_A, book)).toBeNull();
    expect(summaryPickRefusal(NAME, null, book)).toMatch(/مع بعض/);
    expect(summaryPickRefusal(null, SRC_A, book)).toMatch(/مع بعض/);
    expect(summaryPickRefusal("مخترع", SRC_A, book)).toMatch(/أسماء الملخصات/);
    expect(summaryPickRefusal(NAME, "مصدر مخترع", book)).toMatch(/المصادر/);
  });
});

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const owner = { type: "user" as const, id: "u1" };

async function reset() {
  h.settings = {};
  h.allowed = true;
  h.demo = false;
  for (const x of Object.values(h.db)) if (x && typeof x === "object" && "rows" in x) (x as { rows: unknown[] }).rows.length = 0;
}

describe("the edit door: a task's summary and source", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("count", ["read"], { domain: "ops" }), createdAt: OLD } });
  });
  const wf = () => rows("workflow")[0]!;

  it("the fields have their shape", () => {
    expect(WorkflowPatch.safeParse({ summaryName: NAME, summarySource: SRC_A }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ summaryName: null, summarySource: null }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ summaryName: "" }).success).toBe(false);
    expect(WorkflowPatch.safeParse({ summaryName: "x".repeat(61) }).success).toBe(false);
  });
  it("saved from the lists, both together; then taken off with null", async () => {
    await updateWorkflow("count", { summaryName: NAME, summarySource: SRC_A }, owner);
    expect(wf()).toMatchObject({ summaryName: NAME, summarySource: SRC_A });
    await updateWorkflow("count", { summaryName: null, summarySource: null }, owner);
    expect(wf()).toMatchObject({ summaryName: null, summarySource: null });
  });
  it("refused: one without the other, a name or a source the site does not know — and nothing is written", async () => {
    await expect(updateWorkflow("count", { summaryName: NAME }, owner)).rejects.toThrow(/مع بعض/);
    await expect(updateWorkflow("count", { summaryName: "مخترع", summarySource: SRC_A }, owner)).rejects.toThrow(/أسماء الملخصات/);
    await expect(updateWorkflow("count", { summaryName: NAME, summarySource: "مخترع" }, owner)).rejects.toThrow(/المصادر/);
    expect(wf().summaryName ?? null).toBeNull();
    expect(wf().summarySource ?? null).toBeNull();
  });
  it("changing only the source of a task that has a summary keeps the name (the «follow the named source» button)", async () => {
    await updateWorkflow("count", { summaryName: NAME, summarySource: SRC_A }, owner);
    await updateWorkflow("count", { summarySource: SRC_B }, owner);
    expect(wf()).toMatchObject({ summaryName: NAME, summarySource: SRC_B });
  });
  it("the owner's own lists: a name he added can be picked, one he took off cannot", async () => {
    h.settings["summaries.book"] = { names: ["ملخص جديد"], sources: [SRC_A] };
    await updateWorkflow("count", { summaryName: "ملخص جديد", summarySource: SRC_A }, owner);
    expect(wf().summaryName).toBe("ملخص جديد");
    await expect(updateWorkflow("count", { summaryName: NAME, summarySource: SRC_A }, owner)).rejects.toThrow(/أسماء الملخصات/);
  });
  it("a name the owner took off the list later stays valid on the task that has it (only what changes is checked)", async () => {
    await updateWorkflow("count", { summaryName: NAME, summarySource: SRC_A }, owner);
    h.settings["summaries.book"] = { names: ["غيره"], sources: [SRC_A, SRC_B] };
    await updateWorkflow("count", { summarySource: SRC_B }, owner);
    expect(wf()).toMatchObject({ summaryName: NAME, summarySource: SRC_B });
    await expect(updateWorkflow("count", { summaryName: "تاني", summarySource: SRC_A }, owner)).rejects.toThrow(/أسماء الملخصات/);
  });
  it("a save that names no summary never reads the lists", async () => {
    let reads = 0;
    const real = h.settings;
    h.settings = new Proxy(real, { has: (o, k) => (reads++, k in o), get: (o, k) => o[k as string] });
    await updateWorkflow("count", { description: "وصف" }, owner);
    expect(reads).toBe(0);
  });
});

describe("the view: flags from the live tasks", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("a", ["x"]), createdAt: OLD, summaryName: NAME, summarySource: SRC_A, resultTopic: "bank" } });
    await h.db.workflow.create({ data: { ...jobRow("b", ["x"]), createdAt: OLD, summaryName: NAME, summarySource: SRC_B } });
    await h.db.workflow.create({ data: { ...jobRow("c", ["x"]), createdAt: OLD, resultTopic: "bank" } });
  });
  it("two sources: one conflict; a third task on the same topic that says nothing is listed; the owner's choice turns it into «not approved»", async () => {
    const v = await loadSummaryView();
    expect(v.conflicts).toHaveLength(1);
    expect(v.undeclared.map((x) => x.key)).toEqual(["c"]);
    h.settings["summaries.approved"] = { [NAME]: SRC_A };
    const w = await loadSummaryView();
    expect(w.conflicts).toEqual([]);
    expect(w.flags).toEqual({ b: "not_approved" });
  });
  it("a task switched off drops out", async () => {
    rows("workflow").find((r) => r.key === "b")!.enabled = false;
    expect((await loadSummaryView()).conflicts).toEqual([]);
  });
});

describe("the doors", () => {
  beforeEach(reset);
  const put = (fn: (r: Request) => Promise<Response>, b: unknown) => fn(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  const json = async (r: Response) => (await r.json()) as Record<string, any>;

  it("both are for the owner only, and write nothing in the demo", async () => {
    h.allowed = false;
    expect((await put(putApproved, { summary: NAME, source: SRC_A })).status).toBe(403);
    expect((await put(putBook, { names: ["x"], sources: ["y"] })).status).toBe(403);
    expect((await getBook()).status).toBe(403);
    h.allowed = true;
    h.demo = true;
    expect((await put(putApproved, { summary: NAME, source: SRC_A })).status).toBe(409);
    expect((await put(putBook, { names: ["x"], sources: ["y"] })).status).toBe(409);
    expect(h.settings).toEqual({});
  });
  it("«approved»: only a summary and a source from the lists; null takes the naming off", async () => {
    expect((await put(putApproved, { summary: "مخترع", source: SRC_A })).status).toBe(400);
    expect((await put(putApproved, { summary: NAME, source: "مخترع" })).status).toBe(400);
    expect((await put(putApproved, { summary: NAME, source: SRC_A, extra: 1 })).status).toBe(400);
    expect(h.settings["summaries.approved"]).toBeUndefined();
    expect((await put(putApproved, { summary: NAME, source: SRC_A })).status).toBe(200);
    expect(h.settings["summaries.approved"]).toEqual({ [NAME]: SRC_A });
    expect((await put(putApproved, { summary: NAME, source: null })).status).toBe(200);
    expect(h.settings["summaries.approved"]).toEqual({});
  });
  it("«book»: reads the starting lists, saves the owner's (blanks and doubles dropped), refuses junk", async () => {
    expect(await json(await getBook())).toEqual(DEFAULT_SUMMARY_BOOK);
    const r = await put(putBook, { names: ["أ", " أ ", "ب"], sources: ["ش"] });
    expect(r.status).toBe(200);
    expect(h.settings["summaries.book"]).toEqual({ names: ["أ", "ب"], sources: ["ش"] });
    expect((await put(putBook, { names: "x", sources: [] })).status).toBe(400);
    expect((await put(putBook, { names: [""], sources: [] })).status).toBe(400);
    expect((await put(putBook, { names: Array.from({ length: 41 }, (_, i) => `n${i}`), sources: [] })).status).toBe(400);
    expect((await put(putBook, { names: [], sources: [], extra: 1 })).status).toBe(400);
  });
});

describe("what an agent reads, and what it cannot write", () => {
  const INFO = { name: "t", version: "1" };
  const ctx: McpCtx = { tokenId: "t1", tokenName: "Claude", actor: { type: "agent", id: "mcp:Claude" }, actorKey: "claude" };
  let n = 0;
  const call = async (name: string, args: unknown) => {
    const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, TOOLS, ctx, INFO)).body as { result: { structuredContent?: any } };
    return r.result.structuredContent;
  };
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("a", ["x"]), createdAt: OLD, summaryName: NAME, summarySource: SRC_A, resultTopic: "bank" } });
    await h.db.workflow.create({ data: { ...jobRow("b", ["x"]), createdAt: OLD, summaryName: NAME, summarySource: SRC_B } });
    await h.db.workflow.create({ data: { ...jobRow("c", ["x"]), createdAt: OLD, resultTopic: "bank" } });
  });
  it("get_jobs: each task's summary, its source and its flag; the conflict and the undeclared listed once", async () => {
    const out = await call("get_jobs", { all: true });
    const by = (k: string) => out.jobs.find((j: any) => j.key === k);
    expect(by("a").summary).toEqual({ name: NAME, source: SRC_A, flag: "conflict", approved_source: null });
    expect(by("b").summary).toMatchObject({ source: SRC_B, flag: "conflict" });
    expect(by("c").summary).toBeNull();
    expect(out.summary_conflicts).toHaveLength(1);
    expect(out.summary_undeclared.map((x: any) => x.key)).toEqual(["c"]);
    h.settings["summaries.approved"] = { [NAME]: SRC_A };
    const after = await call("get_jobs", { all: true });
    expect(after.jobs.find((j: any) => j.key === "b").summary).toMatchObject({ flag: "not_approved", approved_source: SRC_A });
    expect(after.summary_conflicts).toEqual([]);
  });
  it("a task merged into another counts for nothing: no flag an agent sees that the site does not", async () => {
    rows("workflow").find((r) => r.key === "b")!.mergedInto = "a";
    const out = await call("get_jobs", { all: true });
    expect(out.summary_conflicts).toEqual([]);
    expect(out.jobs.find((j: any) => j.key === "a").summary.flag).toBeNull();
  });
  it("a task or summary named like an object method is no flag", async () => {
    rows("workflow").find((r) => r.key === "c")!.summaryName = "constructor";
    rows("workflow").find((r) => r.key === "c")!.summarySource = SRC_A;
    const out = await call("get_jobs", { all: true });
    expect(out.jobs.find((j: any) => j.key === "c").summary).toEqual({ name: "constructor", source: SRC_A, flag: null, approved_source: null });
  });
  it("no agent tool takes a summary or a source (only the owner's door writes them)", () => {
    const writes = TOOLS.filter((x) => x.name !== "get_jobs").map((x) => JSON.stringify((x as { input?: unknown }).input ?? {}) + x.name);
    expect(writes.length).toBeGreaterThan(5);
    for (const w of writes) expect(w).not.toMatch(/summaryName|summarySource|summaries\./);
  });
});

describe("the migration is additive", () => {
  it("two nullable columns and nothing else, with a rollback", () => {
    const dir = "prisma/migrations/20261224090000_task_summary";
    const up = readFileSync(`${dir}/migration.sql`, "utf8").split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
    expect(up).toMatch(/ALTER TABLE "Workflow" ADD COLUMN "summaryName" TEXT/);
    expect(up).toMatch(/ADD COLUMN "summarySource" TEXT/);
    expect(up).not.toMatch(/DROP|DELETE|TRUNCATE|NOT NULL|RENAME|UPDATE/i);
    expect(readFileSync(`${dir}/rollback.sql`, "utf8")).toMatch(/DROP COLUMN/);
  });
});
