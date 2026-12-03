/**
 * T10 · D174, stage 5b: where a task works. `countries` · `store` · `pages` on the task (push_jobs / get_jobs / the owner's PATCH), a wrong one refuses THAT field with the sentence that says where to add it, the owner's edit is kept,
 * a dry run writes nothing — and the rules: a rule of `all` or of a task key behaves exactly as before, a rule of a country applies to the tasks that work in it and to no other, and none is skipped without a word.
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

import { findConflicts, messageViolations, onceViolation, rulesForTask, scopeApplies, scopeCountry, SCOPE_RE, timeAllows, validateRule, type RuleLike } from "@/core/sentence-rules";
import { checkRepeats } from "@/core/run-rules";
import { countryScopeJobs } from "@/core/places";
import { SentenceRuleIn } from "@/core/lego-push";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { TOOLS } from "@/server/mcp/tools";
import { loadRuleLikes } from "@/server/run-rules";
import { RunRefused, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const wf = (key: string): Record<string, any> => (h.db.workflow as unknown as { rows: Rows }).rows.find((w) => w.key === key)!;
const agent = { type: "agent" as const, id: "mcp:Claude" };
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-03T10:00:00.000Z");
const J = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `مهمة ${key}`, domain: "ads" as const, kind: "recurring" as const, ...over });
const push = (jobs: object[], extra: object = {}) => upsertJobs(PushJobsInput.parse({ jobs, ...extra }), agent, NOW);
const getJobs = async (key: string) => {
  const r = (await TOOLS.find((t) => t.name === "get_jobs")!.run({ all: true, key }, { tokenId: "t", tokenName: "T", actor: agent, actorKey: "claude" } as never)) as { structuredContent?: { jobs: any[] }; data?: { jobs: any[] } };
  return (r.structuredContent ?? r.data)!.jobs[0];
};

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.store.create({ data: { key: "store-a", name: "متجر أ", countryKey: "JO", currency: "JOD" } });
  await h.db.store.create({ data: { key: "store-b", name: "متجر ب", countryKey: "SY", currency: "SYP" } });
  await h.db.page.create({ data: { metaId: "pg-1", name: "صفحة 1", storeKey: "store-a" } });
  await h.db.page.create({ data: { metaId: "pg-2", name: "صفحة 2", storeKey: "store-b" } });
  await h.db.page.create({ data: { metaId: "pg-3", name: "صفحة 3" } });
});

describe("push_jobs / get_jobs: countries, store, pages", () => {
  it("writes them, and get_jobs gives them back with the names", async () => {
    const r = await push([J("jb-a", { countries: ["jo", "JO"], store: "store-a", pages: ["pg-1", "pg-3"] })]);
    expect(r.jobs[0]).toMatchObject({ ok: true, created: true });
    expect(r.jobs[0]!.rejected).toBeUndefined();
    expect(wf("jb-a")).toMatchObject({ countries: ["JO"], storeKey: "store-a", pageKeys: ["pg-1", "pg-3"] });
    expect(r.jobs[0]!.wrote).toEqual(expect.arrayContaining(["countries", "storeKey", "pageKeys"]));
    const g = await getJobs("jb-a");
    expect(g.countries).toEqual(["JO"]);
    expect(g.store).toEqual({ key: "store-a", name: "متجر أ" });
    expect(g.pages).toEqual([{ key: "pg-1", name: "صفحة 1" }, { key: "pg-3", name: "صفحة 3" }]);
  });
  it("a task that says nothing has [] / null (not zero, not a guess)", async () => {
    await push([J("jb-b")]);
    const g = await getJobs("jb-b");
    expect(g).toMatchObject({ countries: [], store: null, pages: [] });
  });
  it("an unknown country, store or page refuses THAT field with where to add it; the rest of the job lands", async () => {
    const r = await push([J("jb-c", { rules: "قاعدة", countries: ["QA"], store: "nope", pages: ["zz"] })]);
    expect(r.jobs[0]!.ok).toBe(true);
    const bad = r.jobs[0]!.rejected!;
    expect(bad.map((x) => x.field).sort()).toEqual(["countries", "pages", "store"]);
    expect(bad.find((x) => x.field === "countries")!.error).toContain("ناقص: البلد «QA» — ضيفه من الإعدادات");
    expect(bad.find((x) => x.field === "store")!.error).toContain("ناقص: المتجر «nope»");
    expect(wf("jb-c")).toMatchObject({ rules: "قاعدة", countries: [], storeKey: null, pageKeys: [] });
  });
  it("a store of another country, and a page of another store, are refused on their own field", async () => {
    const r = await push([J("jb-d", { countries: ["SY"], store: "store-a" }), J("jb-e", { store: "store-a", pages: ["pg-2"] })]);
    expect(r.jobs[0]!.rejected).toEqual([{ field: "store", error: expect.stringContaining("مش بين بلدان المهمة") }]);
    expect(r.jobs[1]!.rejected).toEqual([{ field: "pages", error: expect.stringContaining("متجر تاني") }]);
    expect(wf("jb-d").countries).toEqual(["SY"]);
    expect(wf("jb-d").storeKey).toBeNull();
  });
  it("a dry run writes nothing and says what would change and what would be refused", async () => {
    const r = await push([J("jb-f", { countries: ["JO", "QA"], store: "store-a" })], { dry_run: true });
    expect(r.jobs[0]).toMatchObject({ dry_run: true, created: true });
    expect(r.jobs[0]!.rejected![0]!.field).toBe("countries");
    expect(r.jobs[0]!.wrote).toContain("storeKey");
    expect(wf("jb-f")).toBeUndefined();
  });
  it("[] and null take them off; left out, they are not touched", async () => {
    await push([J("jb-g", { countries: ["SY"], store: "store-b", pages: ["pg-2"] })]);
    await push([J("jb-g", { description: "وصف" })]);
    expect(wf("jb-g")).toMatchObject({ countries: ["SY"], storeKey: "store-b", pageKeys: ["pg-2"] });
    await push([J("jb-g", { countries: [], store: null, pages: [] })]);
    expect(wf("jb-g")).toMatchObject({ countries: [], storeKey: null, pageKeys: [] });
  });
  it("what the owner set by hand is his: a push does not write over it", async () => {
    await push([J("jb-h", { countries: ["SY"] })]);
    await updateWorkflow("jb-h", { countries: ["JO"] }, owner);
    expect(wf("jb-h").ownerEdited).toContain("countries");
    const r = await push([J("jb-h", { countries: ["SY"] })]);
    expect(r.jobs[0]!.kept_yours).toContain("countries");
    expect(wf("jb-h").countries).toEqual(["JO"]);
  });
});

describe("the owner's save (PATCH)", () => {
  it("is checked the same way: a wrong one is refused with the sentence, a right one is kept and marked his", async () => {
    await push([J("jb-i")]);
    await expect(updateWorkflow("jb-i", { countries: ["QA"] }, owner)).rejects.toBeInstanceOf(RunRefused);
    await expect(updateWorkflow("jb-i", { storeKey: "nope" }, owner)).rejects.toThrow("ناقص: المتجر");
    await updateWorkflow("jb-i", { countries: ["JO"], storeKey: "store-a", pageKeys: ["pg-1"] }, owner);
    expect(wf("jb-i")).toMatchObject({ countries: ["JO"], storeKey: "store-a", pageKeys: ["pg-1"] });
    expect(wf("jb-i").ownerEdited).toEqual(expect.arrayContaining(["countries", "storeKey", "pageKeys"]));
    // the countries of the task cannot leave the store it holds
    await expect(updateWorkflow("jb-i", { countries: ["SY"] }, owner)).rejects.toThrow("مش بين بلدان المهمة");
  });
});

// ───────────────────────────── the rules ─────────────────────────────

const rule = (scope: string, over: Partial<RuleLike> = {}): RuleLike => ({ id: `r-${scope}`, key: `r-${scope}`, kind: "time", segs: [{ slot: "what", value: "النشر على الصفحات" }, { slot: "window", value: "10:00-12:00" }], then: null, scope, enabled: true, ...over });
const AT = (hh: number) => new Date(`2026-12-03T${String(hh).padStart(2, "0")}:00:00+03:00`);

describe("the scope of a rule", () => {
  it("accepts all, a task key and a country; nothing else", () => {
    for (const ok of ["all", "daily-check", "ab", "country:SY", "country:JO"]) expect(SCOPE_RE.test(ok), ok).toBe(true);
    for (const no of ["country:sy", "country:SYR", "country:", "Country:SY", "a", "x y"]) expect(SCOPE_RE.test(no), no).toBe(false);
    const base = { kind: "time", segs: [{ slot: "what", value: "النشر على الصفحات" }, { slot: "window", value: "10:00-12:00" }], then: null };
    expect(validateRule({ ...base, scope: "country:SY" })).toBeNull();
    expect(validateRule({ ...base, scope: "country:sy" })).toContain("النطاق");
    expect(SentenceRuleIn.safeParse({ key: "rk", kind: "time", segs: base.segs, scope: "country:SY" }).success).toBe(true);
    expect(scopeCountry("country:SY")).toBe("SY");
    expect(scopeCountry("all")).toBeNull();
  });

  it("FIXED: a rule of «all» or of a task key behaves exactly as before, for every task and every check", () => {
    // the rule as it was written before countries existed
    const before = (scope: string, task?: string) => scope === "all" || !task || scope === task;
    for (const scope of ["all", "daily-check", "other-job"]) for (const task of [undefined, "daily-check", "third"]) {
      expect(scopeApplies(scope, task), `${scope}/${task}`).toBe(before(scope, task));
      // a task that works in countries meets the same rules (a country changes nothing for these two kinds)
      expect(scopeApplies(scope, task ? { key: task, countries: ["SY", "JO"] } : undefined), `${scope}/${task}/c`).toBe(before(scope, task));
    }
    const rs = [rule("all"), rule("daily-check", { id: "x", key: "x" })];
    expect(rulesForTask(rs, { key: "daily-check", countries: ["SY"] })).toEqual(rs);
    expect(rulesForTask(rs, { key: "third", countries: [] })).toEqual(rs);
    for (const t of ["daily-check", "third"]) {
      const same = (f: (task: string | { key: string; countries: string[] }) => unknown) => expect(f({ key: t, countries: ["SY"] })).toEqual(f(t));
      same((task) => timeAllows(rs, "النشر على الصفحات", AT(9), task));
      same((task) => timeAllows(rs, "النشر على الصفحات", AT(11), task));
      same((task) => messageViolations("نص", [rule("all", { kind: "must", segs: [{ slot: "target", value: "كل رسالة" }, { slot: "how", value: "يكون فيها" }, { slot: "value", value: "تمام" }] })], "كل رسالة", task));
      same((task) => onceViolation([rule("all", { kind: "once", segs: [{ slot: "what", value: "منتج" }, { slot: "period", value: "يوم" }] })], "منتج", [AT(8)], AT(9), task));
    }
  });

  it("a rule of a country applies to a task that works in it, and to no other; a task with no countries gets none", () => {
    expect(scopeApplies("country:SY", { key: "t", countries: ["SY", "JO"] })).toBe(true);
    expect(scopeApplies("country:SY", { key: "t", countries: ["JO"] })).toBe(false);
    expect(scopeApplies("country:SY", { key: "t", countries: [] })).toBe(false);
    expect(scopeApplies("country:SY", "t")).toBe(false);
    // no task at all (a check that is not about one task): nothing is skipped
    expect(scopeApplies("country:SY")).toBe(true);
    const rs = [rule("country:SY"), rule("country:JO", { id: "j", key: "j" }), rule("all", { id: "a", key: "a" })];
    expect(rulesForTask(rs, { key: "t", countries: ["SY"] }).map((r) => [r.key, r.scope])).toEqual([["r-country:SY", "t"], ["a", "all"]]);
    expect(rulesForTask(rs, { key: "t", countries: [] }).map((r) => r.key)).toEqual(["a"]);
    // the checks that only know a task's key now work unchanged
    const mine = rulesForTask(rs, { key: "t", countries: ["SY"] });
    expect(timeAllows(mine, "النشر على الصفحات", AT(9), "t")).toMatchObject({ ok: false });
    expect(timeAllows(rulesForTask(rs, { key: "u", countries: ["JO"] }), "النشر على الصفحات", AT(9), "u")).toMatchObject({ ok: false });
    expect(timeAllows(rulesForTask(rs.slice(0, 2), { key: "n", countries: [] }), "النشر على الصفحات", AT(9), "n")).toEqual({ ok: true });
  });

  it("the repeat check reads a country rule too", () => {
    const once = rule("country:SY", { kind: "once", segs: [{ slot: "what", value: "منتج" }, { slot: "period", value: "يوم" }] });
    const items = [{ key: "p1", title: "x" }] as never;
    const history = new Map([["p1", [AT(8)]]]);
    expect(checkRepeats(items, history, [once], AT(9), { key: "t", countries: ["SY"] })).not.toBeNull();
    expect(checkRepeats(items, history, [once], AT(9), { key: "t", countries: ["JO"] })).toBeNull();
  });

  it("two rules conflict across a country and a task (they may meet), never across two countries", () => {
    const a = rule("country:SY", { id: "a", key: "a" });
    const later = (scope: string): RuleLike => ({ ...rule(scope), id: undefined, key: undefined, segs: [{ slot: "what", value: "النشر على الصفحات" }, { slot: "window", value: "14:00-16:00" }] });
    expect(findConflicts(later("daily-check"), [a]).length).toBeGreaterThan(0);
    expect(findConflicts(later("country:SY"), [a]).length).toBeGreaterThan(0);
    expect(findConflicts(later("country:JO"), [a])).toEqual([]);
  });

  it("the server settles the rules for a task by its countries (loadRuleLikes)", async () => {
    await h.db.sentenceRule.create({ data: { key: "rc", kind: "time", segs: rule("x").segs, scope: "country:SY", enabled: true, order: 0 } });
    await h.db.sentenceRule.create({ data: { key: "ra", kind: "time", segs: rule("x").segs, scope: "all", enabled: true, order: 1 } });
    expect((await loadRuleLikes()).map((r) => r.scope)).toEqual(["country:SY", "all"]);
    expect((await loadRuleLikes({ key: "t", countries: ["SY"] })).map((r) => r.scope)).toEqual(["t", "all"]);
    expect((await loadRuleLikes({ key: "t", countries: [] })).map((r) => r.scope)).toEqual(["all"]);
  });

  it("the scope picker lists the active countries; a country rule no task works under says so", () => {
    const countries = [{ key: "SY", nameAr: "سوريا", currency: "SYP", active: true, sortOrder: 0 }, { key: "EG", nameAr: "مصر", currency: "EGP", active: false, sortOrder: 1 }];
    expect(countryScopeJobs(countries, [], [])).toEqual([{ key: "country:SY", name: "كل مهام سوريا" }]);
    const named = countryScopeJobs(countries, [{ scope: "country:EG", enabled: true }, { scope: "country:SY", enabled: true }], [{ countries: ["SY"] }]);
    expect(named).toEqual([{ key: "country:SY", name: "كل مهام سوريا" }, { key: "country:EG", name: "كل مهام مصر — ما تنطبق على أي مهمة" }]);
  });
});
