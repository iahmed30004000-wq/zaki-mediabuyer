/**
 * D221 · the guard of the sheet: an ACTIVE task is saved only with its description, its rules (with the line «المتصفح:»), a result topic, its minutes and at least one step. push_jobs does not write a NEW task that lacks any (it answers `gaps`),
 * writes an old one all the same and says what it still lacks; the site's own save refuses to take a written thing away from an active task or to switch an incomplete one on, and lets an old incomplete one be completed field by field.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { BROWSER_LINE, isActiveJob, missingWords, sheetMissing, sheetVerdict } from "@/core/sheet-guard";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { RunRefused, createWorkflow, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const wf = (key: string): Record<string, any> | undefined => (h.db.workflow as unknown as { rows: Rows }).rows.find((w) => w.key === key);
const agent = { type: "agent" as const, id: "mcp:Claude" };
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-05T10:00:00.000Z");
const book = { since: "2026-11-01T00:00:00.000Z", chats: { management: "-900001" }, threads: { problems: 14 }, groups: [], topics: [] };
const FULL = { description: "بتقرا الأرقام وبتبلّغ", rules: "المتصفح: كروم — حساب الميديا باير\nما تلمس السقوف", result_topic: "problems", expected_min: 20, branches: [{ id: "s1", label: "اقرا الأرقام" }] };
const J = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `مهمة ${key}`, domain: "ads" as const, kind: "recurring" as const, ...over });
const push = (jobs: object[], extra: object = {}) => upsertJobs(PushJobsInput.parse({ jobs, ...extra }), agent, NOW);

beforeAll(() => void delete process.env.SHEET_GUARD);
afterAll(() => void (process.env.SHEET_GUARD = "off"));
beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.setting.create({ data: { key: "telegram.topics", value: book, version: 1 } });
});

describe("what the sheet lacks (pure)", () => {
  const graph = { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "s1", type: "step", label: "اقرا" }] } as never;
  const ok = { description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10, graph };
  it("a complete sheet lacks nothing", () => expect(sheetMissing(ok)).toEqual([]));
  it("says each missing thing in the owner's words, in a fixed order", () => {
    expect(missingWords(sheetMissing({ graph: { nodes: [] } as never }))).toBe("ناقص: الوصف، القواعد، توبيك النتيجة، المدة المتوقعة، ولا خطوة");
  });
  it("rules without the «المتصفح:» line are not complete", () => {
    expect(sheetMissing({ ...ok, rules: "قاعدة بلا متصفح" }).map((m) => m.item)).toEqual(["browser"]);
    expect(sheetMissing({ ...ok, rules: "المتصفح:" }).map((m) => m.item)).toEqual(["browser"]);
    expect(BROWSER_LINE.test("سطر\n  المتصفح：كروم\nسطر")).toBe(true);
  });
  it("the minutes may be the steps' minutes added up by code; a switched-off step is not a step", () => {
    const g = { nodes: [{ id: "start", type: "trigger", label: "x" }, { id: "s1", type: "step", label: "a", expectedMin: 15 }] } as never;
    expect(sheetMissing({ ...ok, expectedMin: null, graph: g })).toEqual([]);
    expect(sheetMissing({ ...ok, graph: { nodes: [{ id: "s1", type: "step", label: "a", disabled: true }] } as never }).map((m) => m.item)).toEqual(["steps"]);
  });
  it("a recipe, a finished, a switched-off or a put-away task is not asked", () => {
    expect(isActiveJob({ enabled: true })).toBe(true);
    for (const j of [{ enabled: false }, { enabled: true, finishedAt: new Date() }, { enabled: true, archivedAt: new Date() }, { enabled: true, recipe: "stock" }]) expect(isActiveJob(j)).toBe(false);
  });
  it("the verdict: new or switched-on = everything missing counts; old active = only what it did not lack before", () => {
    const bare = { graph: { nodes: [{ id: "s1", type: "step", label: "a" }] } as never };
    expect(sheetVerdict(null, false, bare, true).ok).toBe(false);
    expect(sheetVerdict(bare, true, { ...bare, description: "وصف" }, true).ok).toBe(true);
    expect(sheetVerdict(ok, true, { ...ok, rules: null }, true)).toMatchObject({ ok: false, worse: [{ item: "rules" }] });
    expect(sheetVerdict(bare, false, bare, true).ok).toBe(false);
    expect(sheetVerdict(bare, true, bare, false).ok).toBe(true);
  });
});

describe("push_jobs", () => {
  it("a NEW task that lacks anything is not written: ok:false and gaps say what", async () => {
    const r = await push([J("jb-a", { description: "وصف" })]);
    expect(r.jobs[0]).toMatchObject({ ok: false, not_written: true });
    expect(r.jobs[0]!.gaps).toEqual([expect.stringContaining("ناقص: القواعد، توبيك النتيجة، المدة المتوقعة، ولا خطوة")]);
    expect(wf("jb-a")).toBeUndefined();
  });
  it("a rules text with no «المتصفح:» line is refused too", async () => {
    const r = await push([J("jb-a", { ...FULL, rules: "بلا متصفح" })]);
    expect(r.jobs[0]).toMatchObject({ ok: false, not_written: true, gaps: [expect.stringContaining("سطر «المتصفح:» بالقواعد")] });
  });
  it("a topic nobody wrote counts as missing", async () => {
    const r = await push([J("jb-a", { ...FULL, result_topic: "توبيك غايب" })]);
    expect(r.jobs[0]).toMatchObject({ ok: false, not_written: true });
    expect(r.jobs[0]!.gaps!.join(" ")).toContain("توبيك النتيجة");
  });
  it("a complete new task lands with no sheet gap; a dry run of an incomplete one writes nothing and says so", async () => {
    const r = await push([J("jb-ok", FULL)]);
    expect(r.jobs[0]).toMatchObject({ ok: true, created: true });
    expect((r.jobs[0]!.gaps ?? []).join(" ")).not.toContain("ورقة المهمة");
    expect(wf("jb-ok")).toBeDefined();
    const dry = await push([J("jb-b")], { dry_run: true });
    expect(dry.jobs[0]).toMatchObject({ ok: false, not_written: true, dry_run: true });
    expect(wf("jb-b")).toBeUndefined();
  });
  it("an OLD task that lacks things is still written, and the answer says what it lacks", async () => {
    await h.db.workflow.create({ data: { key: "jb-old", name: "مهمة قديمة", executor: "claude_mcp", dataSource: "mcp", permission: "green", enabled: true, source: "mcp", graph: { nodes: [], edges: [] }, assigneeKey: "claude", number: 1, description: null, rules: null } });
    const r = await push([J("jb-old", { name: "مهمة قديمة", description: "وصف جديد" })]);
    expect(r.jobs[0]).toMatchObject({ ok: true });
    expect(wf("jb-old")!.description).toBe("وصف جديد");
    expect(r.jobs[0]!.gaps).toEqual([expect.stringContaining("ورقة المهمة — ناقص: القواعد")]);
  });
  it("a finished task is not asked for its sheet", async () => {
    const r = await push([J("jb-fin", { finished: true })]);
    expect(r.jobs[0]).toMatchObject({ ok: true });
  });
});

describe("the owner's save", () => {
  const seed = async (key: string, over: Record<string, unknown> = {}) =>
    h.db.workflow.create({ data: { key, name: key, executor: "claude_mcp", dataSource: "mcp", permission: "green", enabled: true, source: "mcp", version: 1, assigneeKey: "claude", number: 1, description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10, graph: { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "s1", type: "step", label: "اقرا" }], edges: [{ from: "start", to: "s1" }] }, ...over } });
  it("takes a written thing away from an active task: refused, with what is missing", async () => {
    await seed("wf-a");
    await expect(updateWorkflow("wf-a", { rules: null }, owner, NOW)).rejects.toThrow(RunRefused);
    await expect(updateWorkflow("wf-a", { rules: "قاعدة بلا متصفح" }, owner, NOW)).rejects.toThrow(/المتصفح/);
    await expect(updateWorkflow("wf-a", { resultTopic: null }, owner, NOW)).rejects.toThrow(/توبيك النتيجة/);
    expect(wf("wf-a")!.rules).toBe("المتصفح: كروم");
  });
  it("an edit that keeps the sheet whole goes through", async () => {
    await seed("wf-a");
    await updateWorkflow("wf-a", { rules: "المتصفح: فايرفوكس", description: "وصف تاني" }, owner, NOW);
    expect(wf("wf-a")).toMatchObject({ rules: "المتصفح: فايرفوكس", description: "وصف تاني" });
  });
  it("an old incomplete task can still be edited, one field at a time; switching it ON waits for the sheet", async () => {
    await seed("wf-old", { description: null, rules: null, resultTopic: null, expectedMin: null, enabled: false });
    await updateWorkflow("wf-old", { description: "وصف" }, owner, NOW);
    await expect(updateWorkflow("wf-old", { enabled: true }, owner, NOW)).rejects.toThrow(/ناقص: القواعد، توبيك النتيجة/);
    await updateWorkflow("wf-old", { rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 15 }, owner, NOW);
    await updateWorkflow("wf-old", { enabled: true }, owner, NOW);
    expect(wf("wf-old")!.enabled).toBe(true);
  });
  it("an active task that was already incomplete can be saved without getting worse", async () => {
    await seed("wf-half", { rules: null });
    await updateWorkflow("wf-half", { description: "وصف مضبوط" }, owner, NOW);
    expect(wf("wf-half")!.description).toBe("وصف مضبوط");
    await expect(updateWorkflow("wf-half", { description: null }, owner, NOW)).rejects.toThrow(/الوصف/);
  });
  it("switching a task off, or finishing it, is never refused", async () => {
    await seed("wf-b");
    await updateWorkflow("wf-b", { enabled: false, rules: null }, owner, NOW);
    expect(wf("wf-b")!.enabled).toBe(false);
  });
});

describe("a task made from the site", () => {
  it("an active one with no sheet is refused (save it as a draft); a draft is fine", async () => {
    await expect(createWorkflow({ name: "جديدة" }, owner, { guard: true })).rejects.toThrow(/مسودة/);
    const draft = await createWorkflow({ name: "مسودة", enabled: false }, owner, { guard: true });
    expect(draft.enabled).toBe(false);
  });
  it("a copy carries the sheet of its source, so a copy of a complete task is complete", async () => {
    await h.db.workflow.create({ data: { key: "wf-src", name: "الأصل", executor: "claude_mcp", dataSource: "mcp", permission: "green", enabled: true, source: "mcp", version: 1, assigneeKey: "claude", number: 1, description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10, graph: { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "s1", type: "step", label: "اقرا" }], edges: [{ from: "start", to: "s1" }] } } });
    const copy = await createWorkflow({ name: "نسخة", copy_of: "wf-src" }, owner, { guard: true });
    expect(copy).toMatchObject({ description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10 });
  });
});
