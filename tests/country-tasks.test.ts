/**
 * T11 · D179, PR 2: tasks follow the header's country. A task belongs to ONE country or to «عام»; two countries are refused on every write road (the owner's PATCH, push_jobs, the task sheet); a task written with two (or none) is NOT touched, split or
 * filled — it waits in «بدها تحديد بلد» and the owner places it; the lists show a country's own, «عام» only what is written «عام».
 */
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
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({ abdullah: "عبدالله" }), taskKeysFor: async () => null, loadDirectory: async () => [] }));
vi.mock("@/server/agent-link", () => ({ loadAgentLinks: async () => new Map() }));

import { checkPlaces, DEFAULT_COUNTRIES, type PlacesBook } from "@/core/places";
import { placementOf, singleCountryRefusal } from "@/core/country-scope";
import { loadAll, loadUnplaced, readJobs } from "@/lib/tasks-view";
import { assignCountry, countUnplaced } from "@/server/country-assign";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { createTask, listTasks, TaskRefused } from "@/server/tasks";
import { RunRefused, WorkflowPatch, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const wf = (key: string) => rows(h.db.workflow).find((w) => w.key === key)!;
const agent = { type: "agent" as const, id: "mcp:Claude" };
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-03T10:00:00.000Z");
const J = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `مهمة ${key}`, domain: "ads" as const, kind: "recurring" as const, ...over });
const push = (jobs: object[]) => upsertJobs(PushJobsInput.parse({ jobs }), agent, NOW);
const BOOK: PlacesBook = { countries: DEFAULT_COUNTRIES, stores: [{ key: "store-a", name: "متجر أ", countryKey: "JO", currency: "JOD", omsStoreId: null, active: true }], pages: [] };

/** Five jobs written the way the site already has them: one country, another country, «عام», nothing, and two countries (an old one). */
async function seed() {
  const base = { domain: "ads", kind: "recurring", enabled: true, graph: { nodes: [], edges: [] } };
  const mk = (key: string, number: number, countries: string[]) => h.db.workflow.create({ data: { ...base, key, number, name: `مهمة ${key}`, countries } });
  await mk("t-sy", 1, ["SY"]);
  await mk("t-jo", 2, ["JO"]);
  await mk("t-all", 3, ["all"]);
  await mk("t-none", 4, []);
  await mk("t-two", 5, ["SY", "all"]);
}

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  for (const c of DEFAULT_COUNTRIES) await h.db.country.create({ data: { ...c } });
});

describe("one country per task: every write road refuses two", () => {
  it("the check: one country or «عام» passes; two, or «عام» with one, are refused with the sentence", () => {
    expect(checkPlaces({ countries: ["sy"] }, BOOK).problems).toEqual([]);
    expect(checkPlaces({ countries: ["ALL"] }, BOOK)).toMatchObject({ problems: [], countries: ["all"] });
    expect(checkPlaces({ countries: [] }, BOOK).problems).toEqual([]);
    const two = checkPlaces({ countries: ["SY", "all"] }, BOOK);
    expect(two.issues[0]).toMatchObject({ field: "countries", text: singleCountryRefusal(["SY", "all"]) });
    expect(checkPlaces({ countries: ["all", "SY"] }, BOOK).problems[0]).toContain("«عام»");
  });
  it("the owner's PATCH refuses two, takes «عام», and an old two-country task is not touched when something else is saved", async () => {
    await seed();
    await expect(updateWorkflow("t-sy", WorkflowPatch.parse({ countries: ["SY", "all"] }), owner)).rejects.toThrow(RunRefused);
    expect(wf("t-sy").countries).toEqual(["SY"]);
    const graph = JSON.stringify(wf("t-sy").graph);
    await updateWorkflow("t-sy", WorkflowPatch.parse({ countries: ["all"] }), owner);
    expect(wf("t-sy").countries).toEqual(["all"]);
    // the country is not in the drawing: the graph (and so the hash of its titles) is the same
    expect(JSON.stringify(wf("t-sy").graph)).toBe(graph);
    // an old task that says two: saving its name (or its store) does not split it, fill it or refuse it
    await updateWorkflow("t-two", WorkflowPatch.parse({ name: "اسم جديد" }), owner);
    expect(wf("t-two")).toMatchObject({ name: "اسم جديد", countries: ["SY", "all"] });
  });
  it("push_jobs refuses the countries field of a job that says two, keeps the rest, and leaves an old one as it is", async () => {
    await seed();
    const r = await push([J("new-two", { description: "وصف", countries: ["SY", "all"] }), J("t-two", { description: "وصف تاني" }), J("new-all", { countries: ["all"] })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, rejected: [{ field: "countries", error: expect.stringContaining("«عام»") }] });
    expect(wf("new-two")).toMatchObject({ description: "وصف", countries: [] });
    expect(wf("t-two")).toMatchObject({ description: "وصف تاني", countries: ["SY", "all"] });
    expect(r.jobs[2]!.rejected).toBeUndefined();
    expect(wf("new-all").countries).toEqual(["all"]);
  });
  it("a person's task: one country, or none; two does not even parse as a country", async () => {
    const t = await createTask({ title: "اتصل", country: "jo" }, owner, "ui");
    expect(t.countries).toEqual(["JO"]);
    expect((await createTask({ title: "بلا بلد" }, owner, "mcp")).countries).toEqual([]);
    await expect(createTask({ title: "بلد مجهول", country: "QA" }, owner, "ui")).rejects.toThrow(TaskRefused);
    await expect(createTask({ title: "اتنين", country: "SY,JO" }, owner, "ui")).rejects.toThrow(TaskRefused);
  });
});

describe("the lists: a country's own, «عام» only what is written «عام», the rest in «بدها تحديد بلد»", () => {
  const keys = async (c: string | null) => (await readJobs({ country: c })).jobs.map((j) => j.key).sort();
  it("under a country, under «عام», and under no choice", async () => {
    await seed();
    expect(await keys("SY")).toEqual(["t-sy"]);
    expect(await keys("JO")).toEqual(["t-jo"]);
    expect(await keys("all")).toEqual(["t-all"]);
    expect(await keys(null)).toEqual(["t-all", "t-jo", "t-none", "t-sy", "t-two"]);
  });
  it("«كل المهام» and the people's tasks follow the same choice", async () => {
    await seed();
    await h.db.task.create({ data: { title: "شغلة سوريا", status: "new", priority: "normal", board: "main", source: "ui", countries: ["SY"] } });
    await h.db.task.create({ data: { title: "شغلة بلا بلد", status: "new", priority: "normal", board: "main", source: "ui", countries: [] } });
    const names = async (c: string) => (await loadAll({ country: c })).groups.flatMap((g) => g.rows.map((r) => r.name)).sort();
    expect(await names("SY")).toEqual(["شغلة سوريا", "مهمة t-sy"]);
    expect(await names("JO")).toEqual(["مهمة t-jo"]);
    expect(await names("all")).toEqual(["مهمة t-all"]);
  });
  it("what has no country, or two, shows under none and is in the list; an old two-country task is not touched", async () => {
    await seed();
    await h.db.task.create({ data: { title: "شغلة بلا بلد", status: "new", priority: "normal", board: "main", source: "ui", countries: [] } });
    const list = await loadUnplaced();
    expect(list.map((u) => [u.key === "t-none" || u.key === "t-two" ? u.key : u.type, u.why]).sort()).toEqual([["t-none", "empty"], ["t-two", "many"], ["task", "empty"]]);
    expect(list.find((u) => u.key === "t-two")!.countries).toEqual(["SY", "all"]);
    expect(await countUnplaced()).toBe(3);
    expect(wf("t-two").countries).toEqual(["SY", "all"]);
    expect(wf("t-none").countries).toEqual([]);
  });
  it("the team's board: a country's own tasks only", async () => {
    await h.db.task.create({ data: { title: "أ", status: "new", priority: "normal", board: "main", source: "ui", countries: ["SY"] } });
    await h.db.task.create({ data: { title: "ب", status: "new", priority: "normal", board: "main", source: "ui", countries: ["all"] } });
    await h.db.task.create({ data: { title: "ج", status: "new", priority: "normal", board: "main", source: "ui", countries: [] } });
    expect((await listTasks({ country: "SY" })).map((t) => t.title)).toEqual(["أ"]);
    expect((await listTasks({ country: "all" })).map((t) => t.title)).toEqual(["ب"]);
    expect((await listTasks({})).length).toBe(3);
  });
});

describe("the owner places what waits", () => {
  it("one row, or many rows at once; only the rows he picked are written", async () => {
    await seed();
    const task = await h.db.task.create({ data: { title: "شغلة", status: "new", priority: "normal", board: "main", source: "ui", countries: [] } });
    const r = await assignCountry([{ type: "job", key: "t-none" }, { type: "job", key: "t-two" }, { type: "task", key: task.id }], "jo", owner);
    expect(r).toEqual({ done: 3, failed: [] });
    expect(wf("t-none").countries).toEqual(["JO"]);
    expect(wf("t-two").countries).toEqual(["JO"]);
    expect(rows(h.db.task)[0]!.countries).toEqual(["JO"]);
    // the others were not touched
    expect(wf("t-sy").countries).toEqual(["SY"]);
    expect(await countUnplaced()).toBe(0);
  });
  it("«عام» is a choice; a country the site does not hold is refused; a missing row is said for it and the rest still go", async () => {
    await seed();
    expect((await assignCountry([{ type: "job", key: "t-none" }], "all", owner)).done).toBe(1);
    expect(wf("t-none").countries).toEqual(["all"]);
    await expect(assignCountry([{ type: "job", key: "t-two" }], "QA", owner)).rejects.toThrow(RunRefused);
    const r = await assignCountry([{ type: "job", key: "nope" }, { type: "job", key: "t-two" }], "SY", owner);
    expect(r.done).toBe(1);
    expect(r.failed).toEqual([{ type: "job", key: "nope", error: "المهمة مش موجودة" }]);
  });
  it("a store of another country is refused for that row only (the sentence says why)", async () => {
    await seed();
    await h.db.store.create({ data: { key: "store-a", name: "متجر أ", countryKey: "JO", currency: "JOD" } });
    await h.db.workflow.update({ where: { key: "t-none" }, data: { storeKey: "store-a" } });
    const r = await assignCountry([{ type: "job", key: "t-none" }, { type: "job", key: "t-two" }], "SY", owner);
    expect(r.done).toBe(1);
    expect(r.failed[0]).toMatchObject({ key: "t-none", error: expect.stringContaining("مش بين بلدان المهمة") });
    expect(wf("t-none").countries).toEqual([]);
  });
});

describe("D222: a task may name two countries («سوريا + الأردن»)", () => {
  it("the check, the owner's PATCH and push_jobs take SY+JO; the task shows under each country and not under «عام»", async () => {
    await seed();
    expect(checkPlaces({ countries: ["SY", "JO"] }, BOOK)).toMatchObject({ problems: [], countries: ["SY", "JO"] });
    await updateWorkflow("t-sy", WorkflowPatch.parse({ countries: ["SY", "JO"] }), owner);
    expect(wf("t-sy").countries).toEqual(["SY", "JO"]);
    const r = await push([J("new-both", { description: "وصف", countries: ["jo", "sy"] })]);
    expect(r.jobs[0]!.rejected).toBeUndefined();
    expect(wf("new-both").countries).toEqual(["JO", "SY"]);
    expect(placementOf(wf("new-both").countries)).toEqual({ kind: "countries", keys: ["JO", "SY"] });
    // «عام» with a country is still refused, and it is not counted as «بدها تحديد بلد» when it is two countries
    expect(checkPlaces({ countries: ["all", "SY", "JO"] }, BOOK).problems[0]).toContain("«عام»");
  });
});
