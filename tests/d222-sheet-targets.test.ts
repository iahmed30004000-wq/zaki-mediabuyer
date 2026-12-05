/**
 * D222 · where a task works and where its result goes: (1) a task may name TWO countries («سوريا + الأردن»), «عام» never mixes with a country; (2) «ملف ونتيجة الشيت» — the file and tab of the sheet, one entry per country —
 * is asked by D221's guard when a step puts its result in a sheet, is kept by the owner's save and by push_jobs, and shows in get_jobs; (3) the worker's one-time task puts each task under its country by its number, only where none is written.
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

import { ownerEditedFields } from "@/core/push-jobs";
import { missingWords, sheetMissing, writesToSheet } from "@/core/sheet-guard";
import { SheetTargetSchema, defaultFileOf, normalizeTargets, sheetTargetGap, sheetTargetsOf, sheetTargetsRefusal, targetCountriesOf, targetsFromLines } from "@/core/sheet-target";
import { TASK_COUNTRIES, planTaskCountries } from "@/core/task-countries";
import { placeTasksByNumber } from "@/jobs/task-countries";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { RunRefused, WorkflowPatch, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const wf = (key: string): Record<string, any> | undefined => (h.db.workflow as unknown as { rows: Rows }).rows.find((w) => w.key === key);
const agent = { type: "agent" as const, id: "mcp:Claude" };
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-05T10:00:00.000Z");
const book = { since: "2026-11-01T00:00:00.000Z", chats: { management: "-900001" }, threads: { problems: 14 }, groups: [], topics: [] };
const sheetGraph = { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "s1", type: "step", label: "اكتب", resultTo: { kind: "sheet", name: "الإعلانات" } }], edges: [{ from: "start", to: "s1" }] };
const plainGraph = { nodes: [{ id: "start", type: "trigger", label: "كل يوم" }, { id: "s1", type: "step", label: "اقرا", resultTo: { kind: "telegram_topic", name: "problems" } }], edges: [{ from: "start", to: "s1" }] };
const SY = { country: "SY", file: "SY", tab: "الإعلانات" };
const JO = { country: "JO", file: "JO", tab: "الإعلانات" };

beforeAll(() => void delete process.env.SHEET_GUARD);
afterAll(() => void (process.env.SHEET_GUARD = "off"));
beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.setting.create({ data: { key: "telegram.topics", value: book, version: 1 } });
  await h.db.country.createMany({ data: [{ key: "SY", nameAr: "سوريا", currency: "SYP", active: true, sortOrder: 0 }, { key: "JO", nameAr: "الأردن", currency: "JOD", active: true, sortOrder: 1 }] }).catch(() => undefined);
});

describe("the entries (pure)", () => {
  it("a country, a file and a tab; anything else does not parse", () => {
    expect(SheetTargetSchema.parse({ country: "sy", file: "SY", tab: " تيمو " })).toEqual({ country: "SY", file: "SY", tab: "تيمو" });
    expect(SheetTargetSchema.parse({ country: "ALL", file: "general", tab: "X" }).country).toBe("all");
    for (const bad of [{ country: "Syria", file: "SY", tab: "x" }, { country: "SY", file: "other", tab: "x" }, { country: "SY", file: "SY", tab: "" }, { country: "SY", file: "SY", tab: "x", extra: 1 }]) expect(SheetTargetSchema.safeParse(bad).success).toBe(false);
    expect(sheetTargetsOf([SY, { country: "x" }, "no"])).toEqual([SY]);
    expect(sheetTargetsOf(null)).toEqual([]);
  });
  it("each country of the task needs its own entry; «عام» needs one; a task with no country needs one at least", () => {
    expect(targetCountriesOf(["SY"])).toEqual(["SY"]);
    expect(targetCountriesOf(["SY", "JO"])).toEqual(["JO", "SY"]);
    expect(targetCountriesOf(["all"])).toEqual(["all"]);
    expect(targetCountriesOf([])).toEqual([]);
    expect(sheetTargetGap(["SY"], [])).toBe("ملف ونتيجة الشيت");
    expect(sheetTargetGap(["SY"], [SY])).toBeNull();
    expect(sheetTargetGap(["SY", "JO"], [SY])).toBe("ملف ونتيجة الشيت (الأردن)");
    expect(sheetTargetGap(["SY", "JO"], [SY, JO])).toBeNull();
    expect(sheetTargetGap(["all"], [{ country: "all", file: "general", tab: "رادار" }])).toBeNull();
    expect(sheetTargetGap([], [])).toBe("ملف ونتيجة الشيت");
    expect(sheetTargetGap([], [SY])).toBeNull();
  });
  it("an entry for a country the task does not work in, or twice the same, is refused", () => {
    expect(sheetTargetsRefusal(["SY"], [SY as never])).toBeNull();
    expect(sheetTargetsRefusal(["SY"], [JO as never])).toContain("الأردن");
    expect(sheetTargetsRefusal(["SY"], [SY, SY] as never)).toContain("مكرّر");
    expect(sheetTargetsRefusal([], [JO] as never)).toBeNull();
  });
  it("one tab on each line; the same entries are the same whatever the order", () => {
    expect(targetsFromLines("SY", "SY", " 💡 الأفكار \n\n🧪 المنتجات\n💡 الأفكار")).toEqual([{ country: "SY", file: "SY", tab: "💡 الأفكار" }, { country: "SY", file: "SY", tab: "🧪 المنتجات" }]);
    expect(normalizeTargets([SY, JO] as never)).toEqual(normalizeTargets([JO, SY] as never));
    expect([defaultFileOf("SY"), defaultFileOf("JO"), defaultFileOf("all")]).toEqual(["SY", "JO", "general"]);
  });
});

describe("the guard asks for the file only when a step writes to a sheet", () => {
  const base = { description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10 };
  it("a task whose result goes to Telegram is not asked", () => {
    expect(writesToSheet(plainGraph as never)).toBe(false);
    expect(sheetMissing({ ...base, countries: ["SY"], graph: plainGraph as never })).toEqual([]);
  });
  it("a task that writes to a sheet lacks «ملف ونتيجة الشيت» until each of its countries has one", () => {
    expect(writesToSheet(sheetGraph as never)).toBe(true);
    expect(missingWords(sheetMissing({ ...base, countries: ["SY", "JO"], graph: sheetGraph as never }))).toBe("ناقص: ملف ونتيجة الشيت (الأردن و" + "سوريا)");
    expect(missingWords(sheetMissing({ ...base, countries: ["SY", "JO"], sheetTargets: [SY], graph: sheetGraph as never }))).toBe("ناقص: ملف ونتيجة الشيت (الأردن)");
    expect(sheetMissing({ ...base, countries: ["SY", "JO"], sheetTargets: [SY, JO], graph: sheetGraph as never })).toEqual([]);
    // a switched-off step is not a writer
    const off = { nodes: [{ id: "s1", type: "step", label: "x", disabled: true, resultTo: { kind: "sheet", name: "x" } }] };
    expect(writesToSheet(off as never)).toBe(false);
  });
});

describe("the owner's save", () => {
  const seed = (over: Record<string, unknown> = {}) =>
    h.db.workflow.create({ data: { key: "wf-a", name: "wf-a", executor: "claude_mcp", dataSource: "mcp", permission: "green", enabled: true, source: "mcp", version: 1, assigneeKey: "claude", number: 37, description: "وصف", rules: "المتصفح: كروم", resultTopic: "problems", expectedMin: 10, countries: ["SY", "JO"], graph: sheetGraph, ...over } });
  it("keeps the entries (sorted), shows them on the card, and does not let an active task lose them", async () => {
    await seed({ sheetTargets: [SY, JO] });
    await expect(updateWorkflow("wf-a", WorkflowPatch.parse({ sheetTargets: [SY] }), owner, NOW)).rejects.toThrow(/ملف ونتيجة الشيت \(الأردن\)/);
    const card = await updateWorkflow("wf-a", WorkflowPatch.parse({ sheetTargets: [{ ...JO, tab: "الشحن" }, SY] }), owner, NOW);
    expect(card!.sheetTargets).toEqual([{ ...JO, tab: "الشحن" }, SY]);
    expect(wf("wf-a")!.ownerEdited).toContain("sheetTargets");
  });
  it("an old task that lacked the file can still be edited, and completed", async () => {
    await seed();
    await updateWorkflow("wf-a", WorkflowPatch.parse({ description: "وصف تاني" }), owner, NOW);
    await updateWorkflow("wf-a", WorkflowPatch.parse({ sheetTargets: [SY, JO] }), owner, NOW);
    expect(wf("wf-a")!.sheetTargets).toHaveLength(2);
  });
  it("an entry for a country the task does not work in is refused", async () => {
    await seed({ countries: ["SY"], sheetTargets: [SY] });
    await expect(updateWorkflow("wf-a", WorkflowPatch.parse({ sheetTargets: [JO] }), owner, NOW)).rejects.toThrow(RunRefused);
  });
  it("«سوريا + الأردن» is saved as the countries of a task now; «عام» with a country is not", async () => {
    await seed({ countries: ["SY"], sheetTargets: [SY] });
    await expect(updateWorkflow("wf-a", WorkflowPatch.parse({ countries: ["all", "SY"] }), owner, NOW)).rejects.toThrow(/«عام»/);
    await updateWorkflow("wf-a", WorkflowPatch.parse({ countries: ["SY", "JO"], sheetTargets: [SY, JO] }), owner, NOW);
    expect(wf("wf-a")!.countries).toEqual(["SY", "JO"]);
  });
  it("ownerEditedFields marks the entries only when they really change", () => {
    expect(ownerEditedFields({ sheetTargets: [JO, SY] as never }, { name: "x", description: null, schedule: null, sheetTargets: [SY, JO] })).toEqual([]);
    expect(ownerEditedFields({ sheetTargets: [SY] as never }, { name: "x", description: null, schedule: null, sheetTargets: [SY, JO] })).toEqual(["sheetTargets"]);
  });
});

describe("push_jobs", () => {
  const FULL = { description: "بتكتب الإعلانات", rules: "المتصفح: كروم — حساب الميديا باير", result_topic: "problems", expected_min: 20, countries: ["SY", "JO"] };
  const branches = [{ id: "s1", label: "اكتب", result_to: { kind: "sheet", name: "الإعلانات" } }];
  const J = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `مهمة ${key}`, domain: "ads" as const, kind: "recurring" as const, ...over });
  const push = (jobs: object[]) => upsertJobs(PushJobsInput.parse({ jobs }), agent, NOW);
  it("a NEW two-country task that writes to a sheet is not written without its file; with it, it lands", async () => {
    const no = await push([J("jb-a", { ...FULL, branches })]);
    expect(no.jobs[0]).toMatchObject({ ok: false, not_written: true });
    expect(no.jobs[0]!.gaps!.join(" ")).toContain("ملف ونتيجة الشيت");
    const half = await push([J("jb-a", { ...FULL, branches, sheet_targets: [SY] })]);
    expect(half.jobs[0]).toMatchObject({ ok: false, not_written: true });
    const yes = await push([J("jb-a", { ...FULL, branches, sheet_targets: [JO, SY] })]);
    expect(yes.jobs[0]).toMatchObject({ ok: true, created: true });
    expect(wf("jb-a")).toMatchObject({ countries: ["SY", "JO"], sheetTargets: [JO, SY] });
  });
  it("an entry that does not fit the countries is refused for this field only", async () => {
    const r = await push([J("jb-b", { ...FULL, branches: [{ id: "s1", label: "اقرا" }], countries: ["SY"], sheet_targets: [JO] })]);
    expect(r.jobs[0]!.rejected).toEqual([{ field: "sheet_targets", error: expect.stringContaining("الأردن") }]);
  });
  it("what the owner wrote is not written over by an agent", async () => {
    await push([J("jb-c", { ...FULL, branches, sheet_targets: [JO, SY] })]);
    await updateWorkflow("jb-c", WorkflowPatch.parse({ sheetTargets: [{ ...JO, tab: "الشحن" }, SY] }), owner, NOW);
    const r = await push([J("jb-c", { sheet_targets: [JO, SY] })]);
    expect(r.jobs[0]!.kept_yours).toContain("sheetTargets");
    expect(wf("jb-c")!.sheetTargets).toEqual([{ ...JO, tab: "الشحن" }, SY]);
  });
  it("a task whose result goes to Telegram needs no file", async () => {
    const r = await push([J("jb-d", { ...FULL, branches: [{ id: "s1", label: "اقرا" }] })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, created: true });
  });
});

describe("each task under its country by its number (the worker's one-time task)", () => {
  it("the classification: 24 for everybody, 18 for Syria, 4 for both — and no number twice", () => {
    expect(TASK_COUNTRIES.size).toBe(46);
    const of = (n: number) => TASK_COUNTRIES.get(n);
    expect([of(27), of(83), of(38), of(71), of(37), of(82)]).toEqual([["all"], ["all"], ["SY"], ["SY"], ["JO", "SY"], ["JO", "SY"]]);
    expect([...TASK_COUNTRIES.values()].filter((c) => c.length === 2).length).toBe(4);
    expect([...TASK_COUNTRIES.values()].filter((c) => c[0] === "SY" && c.length === 1).length).toBe(18);
  });
  it("only a task with no country is written; what is written stays; a number nobody has is said", () => {
    const rows = [{ key: "a", number: 27, countries: [], ownerEdited: [] }, { key: "b", number: 38, countries: ["JO"], ownerEdited: [] }, { key: "c", number: 37, countries: null, ownerEdited: null }, { key: "d", number: null, countries: [], ownerEdited: [] }];
    const plan = planTaskCountries(rows);
    expect(plan.set).toEqual([{ key: "a", number: 27, countries: ["all"] }, { key: "c", number: 37, countries: ["JO", "SY"] }]);
    expect(plan.had).toBe(1);
    expect(plan.missing).toHaveLength(43);
  });
  it("it writes the countries and marks them as the owner's, so an agent's push does not write over them", async () => {
    await h.db.workflow.create({ data: { key: "t27", name: "t27", number: 27, graph: plainGraph } });
    await h.db.workflow.create({ data: { key: "t37", name: "t37", number: 37, graph: plainGraph, ownerEdited: ["rules"] } });
    await h.db.workflow.create({ data: { key: "t38", name: "t38", number: 38, countries: ["JO"], graph: plainGraph } });
    const r = await placeTasksByNumber();
    expect(r).toMatchObject({ set: 2, had: 1, numbers: [27, 37] });
    expect(wf("t27")).toMatchObject({ countries: ["all"], ownerEdited: ["countries"] });
    expect(wf("t37")).toMatchObject({ countries: ["JO", "SY"], ownerEdited: ["countries", "rules"] });
    expect(wf("t38")!.countries).toEqual(["JO"]);
    // the second time there is nothing left to write
    expect(await placeTasksByNumber()).toMatchObject({ set: 0, had: 3 });
  });
});
