/**
 * T10 · D169, stage 3: `push_jobs` and `get_jobs` carry the task sheet. The job's rules, minutes and result topic; each branch's started_by, handoff_to, result_to, expected_min and rules. Optional everywhere (left out =
 * not touched, null = taken off), the owner's own edits are kept, a topic nobody wrote refuses only that field, a person who is not in the team refuses the job, a dry run writes nothing, and the old calls are as they were.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { TOOLS } from "@/server/mcp/tools";
import { updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const wf = (key: string): Record<string, any> => (h.db.workflow as unknown as { rows: Rows }).rows.find((w) => w.key === key)!;
const agent = { type: "agent" as const, id: "mcp:Claude" };
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-03T10:00:00.000Z");
const book = { since: "2026-11-01T00:00:00.000Z", chats: { management: "-900001" }, threads: { problems: 14 }, groups: [], topics: [] };
const J = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `مهمة ${key}`, domain: "ads" as const, kind: "recurring" as const, ...over });
const push = (jobs: object[], extra: object = {}) => upsertJobs(PushJobsInput.parse({ jobs, ...extra }), agent, NOW);
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.setting.create({ data: { key: "telegram.topics", value: book, version: 1 } });
  await h.db.actor.create({ data: { key: "emp1", name: "موظف", kind: "person" } });
});

describe("the job's sheet", () => {
  it("rules, expected_min and result_topic land (the topic by its name, kept by its key); nothing else moved", async () => {
    const r = await push([J("jb-a", { rules: "قاعدة كاملة\nسطر 2", expected_min: 25, result_topic: "problems" })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, created: true, wrote: expect.arrayContaining(["rules", "expectedMin", "resultTopic"]) });
    expect(wf("jb-a")).toMatchObject({ rules: "قاعدة كاملة\nسطر 2", expectedMin: 25, resultTopic: "problems" });
  });
  it("a topic nobody wrote refuses only that field, with the «ناقص» sentence; the rest lands", async () => {
    const r = await push([J("jb-a", { rules: "ر", result_topic: "توبيك غايب" })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, rejected: [{ field: "result_topic", error: "ناقص: توبيك «توبيك غايب» — ضيفه من الإعدادات ← تيليجرام" }] });
    expect(wf("jb-a").rules).toBe("ر");
    expect(wf("jb-a").resultTopic ?? null).toBeNull();
  });
  it("left out is not touched; null takes it off; saying the same again writes nothing", async () => {
    await push([J("jb-a", { rules: "ر", expected_min: 5 })]);
    expect((await push([J("jb-a")])).jobs[0]!.wrote).toEqual([]);
    expect(wf("jb-a")).toMatchObject({ rules: "ر", expectedMin: 5 });
    expect((await push([J("jb-a", { rules: "ر" })])).jobs[0]!.wrote).toEqual([]);
    await push([J("jb-a", { rules: null, expected_min: null })]);
    expect(wf("jb-a")).toMatchObject({ rules: null, expectedMin: null });
  });
  it("what the owner edited from the sheet is kept as he left it", async () => {
    await push([J("jb-a", { rules: "من Claude", expected_min: 5, result_topic: "problems" })]);
    await updateWorkflow("jb-a", { rules: "من المالك", expectedMin: 9, resultTopic: "problems" }, owner, NOW);
    const r = await push([J("jb-a", { rules: "تاني", expected_min: 7, result_topic: "problems" })]);
    expect(r.jobs[0]!.kept_yours).toEqual(expect.arrayContaining(["rules", "expectedMin"]));
    expect(wf("jb-a")).toMatchObject({ rules: "من المالك", expectedMin: 9 });
  });
  it("a customer's phone in the rules refuses that job; the others land", async () => {
    const r = await push([J("jb-a", { rules: "كلّم 0944123456" }), J("jb-b", { rules: "تمام" })]);
    expect(r.jobs[0]).toMatchObject({ ok: false });
    expect(r.jobs[1]).toMatchObject({ ok: true });
  });
});

describe("the branches' sheet", () => {
  const steps = [
    { id: "s1", label: "اقرا الأرقام", started_by: "claude", handoff_to: "emp1", result_to: { kind: "telegram_topic", name: "problems" }, expected_min: 10, rules: "قاعدة الخطوة" },
    { id: "s2", label: "اكتب التقرير", started_by: "person:emp1", handoff_to: "owner", result_to: { kind: "sheet", name: "شيت التقارير", ref: "تاب 1" } },
  ];
  it("a new job's steps carry their sheet, and the answer says what was written per step", async () => {
    const r = await push([J("jb-a", { branches: steps })]);
    expect(r.jobs[0]!.steps!.sheet).toEqual([{ id: "s1", wrote: ["startedBy", "handoffTo", "resultTo", "expectedMin", "rules"] }, { id: "s2", wrote: ["startedBy", "handoffTo", "resultTo"] }]);
    const node = (wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s1");
    expect(node).toMatchObject({ startedBy: "claude", handoffTo: "emp1", expectedMin: 10, rules: "قاعدة الخطوة", resultTo: { kind: "telegram_topic", name: "problems" } });
  });
  it("an existing step gets its sheet written in place: same version; a null takes a field off; a step not named is not touched", async () => {
    await push([J("jb-a", { branches: [{ id: "s1", label: "اقرا" }, { id: "s2", label: "اكتب" }] })]);
    const v = wf("jb-a").version;
    await push([J("jb-a", { branches: [{ id: "s1", label: "اقرا", expected_min: 4, started_by: "site" }, { id: "s2", label: "اكتب", expected_min: 6 }] })]);
    expect(wf("jb-a").version).toBe(v);
    expect((wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s1")).toMatchObject({ expectedMin: 4, startedBy: "site" });
    await push([J("jb-a", { branches: [{ id: "s1", label: "اقرا", started_by: null }, { id: "s2", label: "اكتب" }] })]);
    const s1 = (wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s1");
    expect(s1.startedBy).toBeUndefined();
    expect(s1.expectedMin).toBe(4);
    expect((wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s2").expectedMin).toBe(6);
  });
  it("a step whose sheet the owner edited is kept as he left it, and the answer says so", async () => {
    await push([J("jb-a", { branches: [{ id: "s1", label: "اقرا", expected_min: 4 }] })]);
    const g = wf("jb-a").graph;
    await updateWorkflow("jb-a", { graph: { ...g, nodes: g.nodes.map((n: any) => (n.id === "s1" ? { ...n, expectedMin: 30 } : n)) } }, owner, NOW);
    expect(wf("jb-a").ownerEdited).toContain("sheet:s1");
    const r = await push([J("jb-a", { branches: [{ id: "s1", label: "اقرا", expected_min: 4 }] })]);
    expect(r.jobs[0]!.steps!.sheet_kept_yours).toEqual(["s1"]);
    expect((wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s1").expectedMin).toBe(30);
  });
  it("a person who is not in the team refuses the job and nothing of it is written", async () => {
    await push([J("jb-a", { description: "الأصل" })]);
    const r = await push([J("jb-a", { description: "جديد", branches: [{ id: "s1", label: "x", handoff_to: "ghost" }] })]);
    expect(r.jobs[0]).toMatchObject({ ok: false });
    expect(r.jobs[0]!.error).toMatch(/ghost/);
    expect(wf("jb-a").description).toBe("الأصل");
    const p = await push([J("jb-b", { branches: [{ id: "s1", label: "x", started_by: "person:ghost" }] })]);
    expect(p.jobs[0]!.ok).toBe(false);
  });
  it("a result topic nobody wrote lands as a «ناقص» line, not a refusal", async () => {
    const r = await push([J("jb-a", { branches: [{ id: "s1", label: "x", result_to: { kind: "telegram_topic", name: "توبيك غايب" } }] })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, gaps: ["ناقص: توبيك «توبيك غايب» — ضيفه من الإعدادات ← تيليجرام"] });
  });
  it("a phone in a step's rules or a result's name refuses the job", async () => {
    expect((await push([J("jb-a", { branches: [{ id: "s1", label: "x", rules: "اتصل 0944123456" }] })])).jobs[0]!.ok).toBe(false);
    expect((await push([J("jb-b", { branches: [{ id: "s1", label: "x", result_to: { kind: "sheet", name: "x", ref: "a@b.com" } }] })])).jobs[0]!.ok).toBe(false);
  });
  it("bad values are refused by the tool's own schema: kind, started_by, minutes", () => {
    const bad = (b: object) => PushJobsInput.safeParse({ jobs: [J("jb-a", { branches: [{ id: "s1", label: "x", ...b }] })] }).success;
    expect(bad({ started_by: "Ahmad" })).toBe(false);
    expect(bad({ result_to: { kind: "email", name: "x" } })).toBe(false);
    expect(bad({ expected_min: 0 })).toBe(false);
    expect(bad({ expected_min: 20000 })).toBe(false);
    expect(bad({ rules: "x".repeat(4001) })).toBe(false);
    expect(bad({ started_by: "muse", handoff_to: "site", expected_min: 5 })).toBe(true);
    expect(PushJobsInput.safeParse({ jobs: [J("jb-a", { rules: "x".repeat(8001) })] }).success).toBe(false);
  });
});

describe("dry_run", () => {
  it("writes nothing and says what would be written, rejected and kept", async () => {
    await push([J("jb-a", { rules: "قديم", expected_min: 5 })]);
    const before = JSON.stringify(wf("jb-a"));
    const r = await push([J("jb-a", { rules: "جديد", expected_min: 5, result_topic: "توبيك غايب", branches: [{ id: "s1", label: "x", expected_min: 3 }] }), J("new-job", { rules: "ر" })], { dry_run: true });
    expect(JSON.stringify(wf("jb-a"))).toBe(before);
    expect((h.db.workflow as unknown as { rows: Rows }).rows.some((w) => w.key === "new-job")).toBe(false);
    expect(r.jobs[0]).toMatchObject({ ok: true, dry_run: true, created: false, wrote: ["rules"], rejected: [{ field: "result_topic" }], steps: { added: ["s1"], sheet: [{ id: "s1", wrote: ["expectedMin"] }] } });
    expect(r.jobs[1]).toMatchObject({ dry_run: true, created: true });
  });
  it("a dry run says «finished» for what replace would close, and closes nothing", async () => {
    await push([J("old"), J("keep")]);
    const r = await push([J("keep")], { replace: true, dry_run: true });
    expect(r.finished).toEqual(["old"]);
    expect(wf("old").finishedAt ?? null).toBeNull();
  });
  it("the answer of the tool says it was a try", async () => {
    const out = await tool("push_jobs").run({ jobs: [J("jb-a", { rules: "ر" })], dry_run: true }, { actor: agent, actorKey: "claude" } as never);
    expect(JSON.stringify(out)).toContain("تجربة");
  });
});

describe("the old call is as it was", () => {
  it("a push with none of the new fields writes none of them", async () => {
    const r = await push([J("jb-a", { description: "وصف", branches: [{ id: "s1", label: "x" }] })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, created: true });
    for (const k of ["rules", "expectedMin", "resultTopic"]) expect(wf("jb-a")[k] ?? null).toBeNull();
    const node = (wf("jb-a").graph.nodes as any[]).find((n) => n.id === "s1");
    expect(Object.keys(node)).not.toEqual(expect.arrayContaining(["startedBy"]));
  });
});

describe("get_jobs gives the sheet back", () => {
  it("the job's rules, minutes and topic (by name), and each step's fields; null where nothing is written", async () => {
    await push([J("jb-a", { rules: "قاعدة", expected_min: 12, result_topic: "problems", branches: [{ id: "s1", label: "x", started_by: "claude", expected_min: 3 }, { id: "s2", label: "y" }] })]);
    const out: any = await tool("get_jobs").run({ key: "jb-a" }, { actor: agent, actorKey: "claude" } as never);
    const job = out.structuredContent?.jobs?.[0] ?? out.data?.jobs?.[0];
    expect(job).toMatchObject({ rules: "قاعدة", expected_min: 12, result_topic: { key: "problems" } });
    expect(job.steps[0]).toMatchObject({ id: "s1", started_by: "claude", expected_min: 3, handoff_to: null, result_to: null, rules: null });
    expect(job.steps[1]).toMatchObject({ started_by: null, expected_min: null });
  });
});

describe("FILL_FORMAT.md", () => {
  it("its full example is a valid push once the placeholders are filled, and lands as written", async () => {
    const md = fs.readFileSync(path.resolve(__dirname, "../docs/lego/parity/T10/FILL_FORMAT.md"), "utf8");
    const block = /```json\n([\s\S]*?)\n```/.exec(md)![1]!;
    const filled = block.replace(/"person:<[^>]*>"/g, '"person:emp1"').replace(/"<مفتاح الموظف[^>]*>"/g, '"emp1"').replace(/<اسم التوبيك[^>]*>/g, "problems").replace(/<رمز البلد>/g, "SY").replace(/<مفتاح المتجر>/g, "store-ex").replace(/<رقم الصفحة من ميتا>/g, "pg-ex").replace(/<[^>]*>/g, "x");
    const input = PushJobsInput.parse(JSON.parse(filled));
    await h.db.store.create({ data: { key: "store-ex", name: "متجر", countryKey: "SY", currency: "SYP" } });
    await h.db.page.create({ data: { metaId: "pg-ex", name: "صفحة" } });
    const dry = await upsertJobs(input, agent, NOW);
    expect(dry.jobs[0]).toMatchObject({ ok: true, dry_run: true, created: true });
    expect(dry.jobs[0]!.rejected).toBeUndefined();
    const real = await upsertJobs({ ...input, dry_run: undefined }, agent, NOW);
    expect(real.jobs[0]).toMatchObject({ ok: true, created: true });
    expect(wf("weekly-report-example")).toMatchObject({ expectedMin: 45, resultTopic: "problems", countries: ["SY"], storeKey: "store-ex", pageKeys: ["pg-ex"] });
    expect(wf("weekly-report-example").rules).toContain("بلا أي بيانات زبائن");
  });
});

describe("a push with no branches leaves the steps as they are", () => {
  it("sheet fields only: the old steps stay on, none is marked gone, the version does not move", async () => {
    await push([J("jb-keep", { branches: [{ id: "s1", label: "اقرا" }, { id: "s2", label: "بلّغ" }] })]);
    const before = JSON.stringify(wf("jb-keep").graph);
    const v = wf("jb-keep").version;
    const r = await push([J("jb-keep", { rules: "قاعدة", expected_min: 12 })]);
    expect(r.jobs[0]).toMatchObject({ ok: true });
    expect(JSON.stringify(wf("jb-keep").graph)).toBe(before);
    expect(wf("jb-keep").version).toBe(v);
    expect(wf("jb-keep")).toMatchObject({ rules: "قاعدة", expectedMin: 12 });
  });
});
