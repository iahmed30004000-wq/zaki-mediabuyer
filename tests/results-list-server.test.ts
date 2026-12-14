/**
 * «النتائج» (9-B, D278): the server half of the list. A FIXED number of reads whatever the number of cards (no query per card), only the cards of the types the role may read, the chips made without the chip chosen, the source counts from
 * readable cards alone, a merged source filter, the owner's own tasks for «طلباتي», a page of thirty with a cursor, and nothing written by a read. The database is a recorder; every name is invented.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  calls: [] as string[],
  where: {} as Record<string, unknown>,
  types: [] as Record<string, unknown>[],
  sources: [] as Record<string, unknown>[],
  cards: [] as Record<string, unknown>[],
  groupType: [] as { typeKey: string; _count: { _all: number } }[],
  groupSource: [] as { sourceKey: string; _count: { _all: number } }[],
  mine: [] as { id: string }[],
}));
vi.mock("@/server/db", () => {
  const rec = (name: string, out: () => unknown) =>
    vi.fn(async (a?: { where?: unknown }) => {
      h.calls.push(name);
      h.where[name] = a?.where;
      return out();
    });
  return {
    db: {
      resultType: { findMany: rec("resultType.findMany", () => h.types) },
      resultSource: { findMany: rec("resultSource.findMany", () => h.sources) },
      workflow: { findMany: vi.fn(async (a: { where: { requestedBy?: string; id?: unknown } }) => (h.calls.push(a.where.requestedBy ? "workflow.mine" : "workflow.names"), a.where.requestedBy ? h.mine : [{ id: "w1", key: "night", name: "جولة الليل" }])) },
      resultCard: { groupBy: rec("resultCard.groupBy", () => h.groupType), findMany: rec("resultCard.findMany", () => h.cards) },
      resultCardSource: { groupBy: rec("resultCardSource.groupBy", () => h.groupSource) },
    },
  };
});

import { resultsPeriod } from "@/core/compare";
import { parseResultFilters } from "@/core/results-filter";
import { loadResultList } from "@/server/result-list";

const NOW = new Date("2026-12-14T09:00:00Z");
const period = resultsPeriod({}, NOW);
const none = parseResultFilters({});
const row = (i: number, over: Record<string, unknown> = {}) => ({ id: `c${String(i).padStart(3, "0")}`, workflowId: "w1", runId: "r1", thingKey: `t${i}`, typeKey: "supplier", kind: "supplier", title: `بطاقة ${i}`, state: "needs_decision", filterState: "waiting", facts: [], warn: null, changed: null, image: null, details: null, links: [], builtBy: null, buttons: [], history: [], cardDate: new Date(NOW.getTime() - i * 60_000), sources: [{ sourceKey: "s1" }], ...over });
const type = (key: string, over: Record<string, unknown> = {}) => ({ key, nameAr: key, sortOrder: 0, hidden: false, mergedInto: null, needs: "", numbersOnly: false, status: "accepted", createdAt: new Date(0), ...over });

beforeEach(() => {
  h.calls = [];
  h.where = {};
  h.types = [type("supplier", { nameAr: "مورد" }), type("costs", { nameAr: "تكاليف", needs: "money.view" })];
  h.sources = [{ key: "s1", nameAr: "بحث الموردين", status: "accepted", mergedInto: null, hidden: false }, { key: "s9", nameAr: "جديد كتبو وكيل", status: "new", mergedInto: null, hidden: false }];
  h.cards = [];
  h.groupType = [];
  h.groupSource = [];
  h.mine = [];
});

describe("the reads", () => {
  it("are the same few whatever the number of cards: no query per card", async () => {
    h.cards = [row(1)];
    await loadResultList(none, period, "OWNER");
    const one = [...h.calls].sort();
    h.calls = [];
    h.cards = Array.from({ length: 31 }, (_, i) => row(i + 1));
    await loadResultList(none, period, "OWNER");
    expect([...h.calls].sort()).toEqual(one);
    expect(h.calls.length).toBeLessThanOrEqual(7);
  });
  it("write nothing (the recorder has no write to call)", async () => {
    h.cards = [row(1)];
    await expect(loadResultList(none, period, "OWNER")).resolves.toBeTruthy();
    expect(h.calls.every((c) => !/create|update|upsert|delete/i.test(c))).toBe(true);
  });
});

describe("what a role reads", () => {
  it("scopes every read to the types the role may see: a type that needs `money.view` or a type the owner has not accepted is not in a manager's list or counts", async () => {
    h.types.push(type("fresh", { status: "new" }));
    await loadResultList(none, period, "VIEWER");
    const flat = JSON.stringify(h.where["resultCard.findMany"]);
    expect(flat).toContain('"supplier"');
    expect(flat).not.toContain('"costs"');
    expect(flat).not.toContain('"fresh"');
    const owner = (await loadResultList(none, period, "OWNER")) && JSON.stringify(h.where["resultCard.findMany"]);
    expect(owner).toContain('"fresh"');
    expect(JSON.stringify(h.where["resultCardSource.groupBy"])).toContain('"fresh"');
  });
  it("offers only the sources a role may see, with counts made from readable cards, a merged source counted under the one that stands", async () => {
    h.sources.push({ key: "s2", nameAr: "قديم", status: "accepted", mergedInto: "s1", hidden: false });
    h.groupSource = [{ sourceKey: "s1", _count: { _all: 4 } }, { sourceKey: "s2", _count: { _all: 2 } }, { sourceKey: "s9", _count: { _all: 5 } }];
    const manager = await loadResultList(none, period, "VIEWER");
    expect(manager.sources).toEqual([{ key: "s1", name: "بحث الموردين", count: 6 }]);
    const owner = await loadResultList(none, period, "OWNER");
    expect(owner.sources.map((s) => s.key)).toEqual(["s1", "s9"]);
  });
  it("labels each card by code from the keys: the task, then the source (a new one reads «مصدر جديد» to a manager)", async () => {
    h.cards = [row(1), row(2, { sources: [{ sourceKey: "s9" }] }), row(3, { sources: [] })];
    const m = await loadResultList(none, period, "MANAGER");
    expect(m.cards.map((c) => c.label)).toEqual(["جولة الليل · بحث الموردين", "جولة الليل · مصدر جديد", "جولة الليل · —"]);
  });
});

describe("the filters", () => {
  it("narrow the page by chip, state, source and window — and the chips are counted without the chip chosen", async () => {
    h.groupType = [{ typeKey: "supplier", _count: { _all: 3 } }];
    const r = await loadResultList(parseResultFilters({ type: "supplier", state: "waiting", source: "s1" }), period, "OWNER");
    const page = JSON.stringify(h.where["resultCard.findMany"]);
    expect(page).toContain('"filterState":"waiting"');
    expect(page).toContain('"sourceKey"');
    expect(page).toContain('"cardDate"');
    expect(JSON.stringify(h.where["resultCard.groupBy"])).not.toMatch(/"typeKey":\{"in":\["supplier"\]\}/);
    expect(r.chips).toEqual([{ key: "supplier", name: "مورد", count: 3 }]);
    expect(r.all).toBe(3);
  });
  it("«جديد» is the card the agent sent as new or changed; search is on the title and on the type's name, on the server", async () => {
    await loadResultList(parseResultFilters({ state: "new", q: "مورد" }), period, "OWNER");
    const w = JSON.stringify(h.where["resultCard.findMany"]);
    expect(w).toContain('"state":{"in":["new","changed"]}');
    expect(w).toContain('"title":{"contains":"مورد","mode":"insensitive"}');
    expect(w).toContain('"typeKey":{"in":["supplier"]}');
  });
  it("«طلباتي» keeps only the tasks the owner asked for", async () => {
    h.mine = [{ id: "w1" }];
    await loadResultList(parseResultFilters({ mine: "1" }), period, "OWNER");
    expect(h.calls).toContain("workflow.mine");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"workflowId":{"in":["w1"]}');
  });
});

describe("the page", () => {
  it("is thirty cards and a cursor when there are more; the cursor goes back only to the same filters", async () => {
    h.cards = Array.from({ length: 31 }, (_, i) => row(i + 1));
    const first = await loadResultList(none, period, "OWNER");
    expect(first.cards).toHaveLength(30);
    expect(first.nextCursor).toBeTruthy();
    await loadResultList({ ...none, cursor: first.nextCursor }, period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"id":{"lt":"c030"}');
    await loadResultList({ ...none, type: "supplier", cursor: first.nextCursor }, period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).not.toContain('"id":{"lt"');
    h.cards = [row(1)];
    expect((await loadResultList(none, period, "OWNER")).nextCursor).toBeNull();
  });
});
