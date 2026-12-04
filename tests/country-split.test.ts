/**
 * T11 · D187, PR 2: «اقسمها لمهمتين». An old task that says exactly two countries is never split by itself; the owner presses the button and confirms, and it becomes two tasks, one per country, each with ALL of the original (its steps, the
 * sheet of each step, the rules written on it) and its country's name after its own. The original is put away (never deleted). No customer data anywhere in these rows.
 */
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: false };
  },
}));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({}), taskKeysFor: async () => null, loadDirectory: async () => [] }));
vi.mock("@/server/agent-link", () => ({ loadAgentLinks: async () => new Map() }));

import { DEFAULT_COUNTRIES } from "@/core/places";
import { MAX_SPLIT_NAME, SPLIT_ONLY_TWO, placesFor, planSplit, taskCopy } from "@/core/country-split";
import { UnplacedPanel, type UnplacedItem } from "@/components/tasks/unplaced-panel";
import { POST } from "@/app/api/country/split/route";
import { splitByCountries } from "@/server/country-split";
import { jobRow } from "./helpers/fake-db";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const nameOf = (k: string) => ({ SY: "سوريا", JO: "الأردن", LB: "لبنان" })[k] ?? k;

describe("the plan: two names, one per country", () => {
  it("exactly two countries: each part is `الاسم — البلد`, in the order written", () => {
    const p = planSplit({ name: "تقرير الصبح", countries: ["SY", "JO"], nameOf });
    expect(p).toEqual({ ok: true, parts: [{ country: "SY", name: "تقرير الصبح — سوريا" }, { country: "JO", name: "تقرير الصبح — الأردن" }] });
    expect(planSplit({ name: "x", countries: ["jo", "sy"], nameOf })).toMatchObject({ ok: true, parts: [{ country: "JO" }, { country: "SY" }] });
  });
  it("one, none, three, the same twice, or «عام» with a country: refused (nothing is guessed)", () => {
    for (const countries of [[], ["SY"], ["SY", "JO", "LB"], ["SY", "sy"], ["all", "SY"], ["all"], ["SY", "Syria"]]) expect(planSplit({ name: "x", countries, nameOf })).toEqual({ ok: false, error: SPLIT_ONLY_TWO });
  });
  it("a long name is cut on the original's side: the country's name is never cut and the result fits", () => {
    const long = "ك".repeat(200);
    const p = planSplit({ name: long, countries: ["SY", "JO"], nameOf });
    expect(p.ok).toBe(true);
    if (p.ok) for (const part of p.parts) {
      expect(part.name.length).toBeLessThanOrEqual(MAX_SPLIT_NAME);
      expect(part.name.endsWith(` — ${nameOf(part.country)}`)).toBe(true);
    }
  });
});

describe("what a copy keeps of the places", () => {
  const book = { storeCountry: (k: string) => ({ "store-sy": "SY", "store-jo": "JO" })[k] ?? null, pageStore: (id: string) => ({ p1: "store-sy", p2: "store-jo", p4: "store-unknown" })[id] ?? null };
  it("a store goes to the copy of its country; a page follows its store; a page with no store, or a store nobody knows, stays on both", () => {
    const own = { storeKey: "store-jo", pageKeys: ["p1", "p2", "p3", "p4"] };
    expect(placesFor("JO", own, book)).toEqual({ storeKey: "store-jo", pageKeys: ["p2", "p3", "p4"] });
    expect(placesFor("SY", own, book)).toEqual({ storeKey: null, pageKeys: ["p1", "p3", "p4"] });
    expect(placesFor("SY", { storeKey: "store-x", pageKeys: [] }, book).storeKey).toBe("store-x");
  });
  it("a person's task: everything is carried, its name and its ONE country are the copy's", () => {
    const src = { title: "اتصل بالمورّد", note: "ملاحظة", status: "doing", assignee: "abdullah", executor: "person", dueAt: new Date("2026-12-05T08:00:00Z"), priority: "high", linkType: "product", linkId: "p-1", board: "main", source: "ui" };
    const c = taskCopy(src, { country: "JO", name: "اتصل بالمورّد — الأردن" });
    expect(c).toEqual({ ...src, title: "اتصل بالمورّد — الأردن", countries: ["JO"] });
  });
});

describe("the owner's button: a job becomes two jobs", () => {
  const graph = {
    nodes: [
      { id: "start", type: "trigger", label: "بداية" },
      { id: "read", type: "step", label: "اقرا الأرقام", executor: "claude_mcp", rules: "لا تغيّر شي", expectedMin: 5 },
      { id: "post", type: "step", label: "ابعت التقرير", executor: "claude_mcp", handoffTo: "claude", resultTo: { kind: "telegram_topic", name: "تقارير وأداء" } },
    ],
    edges: [{ from: "start", to: "read" }, { from: "read", to: "post" }],
  };
  const original = (over: Record<string, unknown> = {}) => h.db.workflow.create({ data: { ...jobRow("daily-two", ["read"]), graph, number: 7, name: "تقرير يومي", countries: ["SY", "JO"], rules: "قاعدة المهمة بنصها", expectedMin: 12, schedule: "0 9 * * *", scheduleText: "كل يوم 09:00", storeKey: "store-jo", pageKeys: ["pg-jo"], ...over } });
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    for (const c of DEFAULT_COUNTRIES) await h.db.country.create({ data: { ...c } });
    await h.db.store.create({ data: { key: "store-jo", name: "متجر الأردن", countryKey: "JO", currency: "JOD", omsStoreId: null, active: true } });
    await h.db.store.create({ data: { key: "store-sy", name: "متجر سوريا", countryKey: "SY", currency: "SYP", omsStoreId: null, active: true } });
    await h.db.page.create({ data: { metaId: "pg-jo", name: "صفحة الأردن", code: null, storeKey: "store-jo" } });
  });

  it("two copies, one country each, with all the steps, the sheet, the rules and the schedule; the original is put away, not deleted", async () => {
    await original();
    await h.db.sentenceRule.create({ data: { key: "r-1", kind: "ban", segs: [{ slot: "what", value: "الصرف فوق السقف" }], scope: "daily-two", enabled: true } });
    const r = await splitByCountries([{ type: "job", key: "daily-two" }], owner);
    expect(r.failed).toEqual([]);
    expect(r.done).toBe(1);
    const [sy, jo] = r.made[0]!.to;
    expect(sy).toMatchObject({ country: "SY", name: "تقرير يومي — سوريا" });
    expect(jo).toMatchObject({ country: "JO", name: "تقرير يومي — الأردن" });
    const wf = (key: string) => rows(h.db.workflow).find((w) => w.key === key)!;
    for (const part of [sy!, jo!]) {
      const row = wf(part.key);
      expect(row.countries).toEqual([part.country]);
      expect(row.name).toBe(part.name);
      expect(row.archivedAt ?? null).toBeNull();
      expect(row.rules).toBe("قاعدة المهمة بنصها");
      expect(row.expectedMin).toBe(12);
      expect(row.schedule).toBe("0 9 * * *");
      expect(row.scheduleText).toBe("كل يوم 09:00");
      const g = row.graph as typeof graph;
      expect(g.nodes.map((n) => n.id)).toEqual(["start", "read", "post"]);
      expect(g.nodes.find((n) => n.id === "read")).toMatchObject({ rules: "لا تغيّر شي", expectedMin: 5 });
      expect(g.nodes.find((n) => n.id === "post")).toMatchObject({ handoffTo: "claude", resultTo: { name: "تقارير وأداء" } });
      expect(row.enabled).toBe(true);
    }
    // the JO store and page went to the JO copy only; the SY copy has none (it is not guessed)
    expect(wf(jo!.key)).toMatchObject({ storeKey: "store-jo", pageKeys: ["pg-jo"] });
    expect(wf(sy!.key)).toMatchObject({ storeKey: null, pageKeys: [] });
    // the original: still there, put away, its countries untouched
    expect(wf("daily-two").archivedAt).toBeTruthy();
    expect(wf("daily-two").countries).toEqual(["SY", "JO"]);
    // the rule written on the original is on each copy (and still on the original)
    const ruleScopes = rows(h.db.sentenceRule).map((x) => x.scope).sort();
    expect(ruleScopes).toEqual(["daily-two", sy!.key, jo!.key].sort());
    // three jobs now (the original and two), never fewer
    expect(rows(h.db.workflow)).toHaveLength(3);
  });

  it("a job that does not say exactly two countries is refused and left alone", async () => {
    await original({ key: "one", countries: ["SY"] });
    const r = await splitByCountries([{ type: "job", key: "one" }], owner);
    expect(r.done).toBe(0);
    expect(r.failed[0]!.error).toBe(SPLIT_ONLY_TWO);
    expect(rows(h.db.workflow)).toHaveLength(1);
    expect(rows(h.db.workflow)[0]!.archivedAt ?? null).toBeNull();
  });

  it("a person's task: two copies, one country each, the original put away; and goals written for a job stay (and are counted for the owner)", async () => {
    const t = await h.db.task.create({ data: { title: "راجع المخزون", note: "كل أسبوع", assignee: "abdullah", status: "doing", countries: ["JO", "SY"] } });
    const r = await splitByCountries([{ type: "task", key: t.id }], owner);
    expect(r.failed).toEqual([]);
    const made = rows(h.db.task).filter((x) => x.id !== t.id);
    expect(made.map((x) => x.title).sort()).toEqual(["راجع المخزون — الأردن", "راجع المخزون — سوريا"]);
    expect(made.map((x) => x.countries).sort()).toEqual([["JO"], ["SY"]]);
    for (const m of made) expect(m).toMatchObject({ note: "كل أسبوع", assignee: "abdullah", status: "doing", archivedAt: null });
    expect(rows(h.db.task).find((x) => x.id === t.id)!.archivedAt).toBeTruthy();

    await original({ key: "with-goal" });
    await h.db.goal.create({ data: { key: "g-1", name: "هدف", counts: "orders", target: 10, scope: "with-goal" } });
    const j = await splitByCountries([{ type: "job", key: "with-goal" }], owner);
    expect(j.made[0]!.goalsLeft).toBe(1);
  });

  it("an item that is gone is said, the rest still go", async () => {
    await original();
    const r = await splitByCountries([{ type: "job", key: "nope" }, { type: "job", key: "daily-two" }], owner);
    expect(r.done).toBe(1);
    expect(r.failed).toHaveLength(1);
  });
});

describe("POST /api/country/split", () => {
  const post = (body: unknown) => POST(new Request("http://x.test/api/country/split", { method: "POST", body: JSON.stringify(body) }));
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.allowed = true;
    for (const c of DEFAULT_COUNTRIES) await h.db.country.create({ data: { ...c } });
    await h.db.workflow.create({ data: { ...jobRow("api-two", ["a"]), name: "مهمة", countries: ["SY", "JO"] } });
  });
  it("without the owner's confirm nothing runs (and nothing is written)", async () => {
    const r = await post({ items: [{ type: "job", key: "api-two" }] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(await r.json())).toContain("تأكيد");
    const r2 = await post({ items: [{ type: "job", key: "api-two" }], confirm: false });
    expect(r2.status).toBe(400);
    expect(rows(h.db.workflow)).toHaveLength(1);
  });
  it("with it: two jobs are made and the original put away; only the owner may", async () => {
    h.allowed = false;
    expect((await post({ items: [{ type: "job", key: "api-two" }], confirm: true })).status).toBe(403);
    expect(rows(h.db.workflow)).toHaveLength(1);
    h.allowed = true;
    const r = await post({ items: [{ type: "job", key: "api-two" }], confirm: true });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { ok: boolean; done: number; failed: unknown[] };
    expect(body).toMatchObject({ ok: true, done: 1, failed: [] });
    expect(rows(h.db.workflow)).toHaveLength(3);
    expect(rows(h.db.workflow).filter((w) => w.archivedAt).map((w) => w.key)).toEqual(["api-two"]);
  });
  it("a body that is not understood is a 400, not a crash", async () => {
    expect((await post({ items: [], confirm: true })).status).toBe(400);
    expect((await post({ items: [{ type: "job", key: "x" }], confirm: true, extra: 1 })).status).toBe(400);
  });
});

describe("the «بدها تحديد بلد» list", () => {
  const options = [{ key: "SY", label: "سوريا" }, { key: "JO", label: "الأردن" }, { key: "all", label: "عام" }];
  const item = (key: string, countries: string[]): UnplacedItem => ({ type: "job", key, number: null, name: `مهمة ${key}`, written: countries.join(" + "), why: countries.length ? "many" : "empty", who: "—", countries });
  it("«اقسمها لمهمتين» is offered to the owner on a task of exactly two countries, and on no other row", () => {
    const html = render(el(UnplacedPanel, { items: [item("two", ["SY", "JO"]), item("three", ["SY", "JO", "LB"]), item("none", []), item("gen", ["all", "SY"])], options, canAssign: true }));
    expect(html.match(/اقسمها لمهمتين/g)).toHaveLength(1);
    // somebody who is not the owner reads the list and has no button
    expect(render(el(UnplacedPanel, { items: [item("two", ["SY", "JO"])], options, canAssign: false }))).not.toContain("اقسمها لمهمتين");
  });
});
