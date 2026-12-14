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
  tasks: [] as Record<string, unknown>[],
  buttons: [] as Record<string, unknown>[],
  lines: [] as Record<string, unknown>[],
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
      workflow: { findMany: rec("workflow.findMany", () => h.tasks) },
      resultButton: { findMany: rec("resultButton.findMany", () => h.buttons) },
      businessLine: { findMany: rec("businessLine.findMany", () => h.lines) },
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
  h.tasks = [{ id: "w1", key: "night", name: "جولة الليل", domain: "ads", requestedBy: "owner", assigneeKey: "doer1", lines: [] }, { id: "w2", key: "ship", name: "متابعة الشحن", domain: "ops", requestedBy: "schedule", lines: [] }];
  h.lines = [];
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
    // the seven of 9-B and the one read of the owner's lines (9-C): still no query per card, per line or per task
    expect(h.calls.length).toBeLessThanOrEqual(8);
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
    await loadResultList(parseResultFilters({ mine: "1" }), period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"workflowId":{"in":["w1"]}');
  });
  it("«طلباتي» is the owner's alone: any other role is read as if it were not asked", async () => {
    await loadResultList(parseResultFilters({ mine: "1" }), period, "MANAGER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).not.toContain('"workflowId"');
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

describe("area, money and sources a role may not read", () => {
  it("a role reads only the results of the areas it holds: the cards, the chips and the source counts are narrowed to those tasks", async () => {
    await loadResultList(none, period, "ADS_MANAGER"); // ads.view, not ops.view
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"workflowId":{"in":["w1"]}');
    expect(JSON.stringify(h.where["resultCard.groupBy"])).toContain('"workflowId":{"in":["w1"]}');
    expect(JSON.stringify(h.where["resultCardSource.groupBy"])).toContain('"workflowId":{"in":["w1"]}');
    await loadResultList(none, period, "OWNER"); // every area: no narrowing
    expect(JSON.stringify(h.where["resultCard.findMany"])).not.toContain('"workflowId"');
  });
  it("blanks the figures of a card for a role without `money.view`, the title and the warning included", async () => {
    h.cards = [row(1, { title: "سعر الشحن 7.5 دولار", facts: [{ label: "التكلفة", value: "12 دولار", source: null }, { label: "المخزون", value: "40 قطعة", source: null }], warn: "الصرف 300 دولار" })];
    const viewer = await loadResultList(none, period, "VIEWER");
    const flat = JSON.stringify(viewer.cards[0]!.card);
    expect(flat).not.toContain("12 دولار");
    expect(flat).not.toContain("300");
    expect(flat).toContain("40 قطعة");
    const owner = await loadResultList(none, period, "OWNER");
    expect(JSON.stringify(owner.cards[0]!.card)).toContain("12 دولار");
  });
  it("a source the role may not see finds no card (as the options and the label hide it), and a hidden one reads «مصدر جديد»", async () => {
    h.sources.push({ key: "s8", nameAr: "مخفي", status: "accepted", mergedInto: null, hidden: true });
    await loadResultList(parseResultFilters({ source: "s9" }), period, "VIEWER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"sourceKey":{"in":[]}');
    h.cards = [row(1, { sources: [{ sourceKey: "s8" }] })];
    expect((await loadResultList(none, period, "VIEWER")).cards[0]!.label).toBe("جولة الليل · مصدر جديد");
  });
  it("a type merged into one that needs a capability is read by those who hold it only", async () => {
    h.types.push(type("old", { nameAr: "قديم", mergedInto: "costs" }));
    await loadResultList(none, period, "VIEWER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).not.toContain('"old"');
    await loadResultList(none, period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"old"');
  });
  it("escapes the wildcards of a search, and the window of the source filter is the same window", async () => {
    await loadResultList(parseResultFilters({ q: "100%_x", source: "s1" }), period, "OWNER");
    const w = JSON.stringify(h.where["resultCard.findMany"]);
    expect(w).toContain('"contains":"100\\\\%\\\\_x"');
    expect(w).toMatch(/"sourceKey":\{"in":\["s1"\]\},"cardDate":\{"gte"/);
  });
  it("a role without `money.view` does not search in the titles (a figure typed would reveal a card), the owner does", async () => {
    await loadResultList(parseResultFilters({ q: "7.5" }), period, "VIEWER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).not.toContain('"title"');
    await loadResultList(parseResultFilters({ q: "7.5" }), period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"title"');
  });
  it("hands each card the link of where it was found and the buttons of its type, from the same reads (no read per card)", async () => {
    h.buttons = [{ key: "ans", typeKey: "supplier", words: "اسألو", effect: "answer_task", hidden: false, sortOrder: 0 }, { key: "job", typeKey: "supplier", words: "افتح شغلة", effect: "open_job", hidden: false, sortOrder: 1 }];
    h.cards = [row(1, { links: ["http://plain.example.org/", "https://shop.example.org/p/1"], buttons: ["ans", "job"] }), row(2, { filterState: "decided", buttons: ["ans"] }), row(3, { links: [], buttons: ["ans", "ghost"] })];
    const before = h.calls.length;
    const r = await loadResultList(none, period, "OWNER");
    expect(h.calls.length - before).toBeLessThanOrEqual(8);
    expect(r.cards[0]!.link).toEqual({ href: "https://shop.example.org/p/1", host: "shop.example.org" });
    expect(r.cards[0]!.buttons.map((b) => [b.key, b.words, b.why])).toEqual([["ans", "اسألو", null], ["job", "افتح شغلة", null]]);
    expect(r.cards[1]!.buttons).toEqual([]);
    expect(r.cards[2]!.link).toBeNull();
    expect(r.cards[2]!.buttons.map((b) => b.key)).toEqual(["ans"]);
    const viewer = await loadResultList(none, period, "VIEWER");
    expect(viewer.cards.every((c) => c.buttons.length === 0)).toBe(true);
  });
  it("the type or the source chosen stays in its row with a zero when the window leaves it without a card", async () => {
    h.groupType = [];
    const r = await loadResultList(parseResultFilters({ type: "supplier", source: "s1" }), period, "OWNER");
    expect(r.chips).toEqual([{ key: "supplier", name: "مورد", count: 0 }]);
    expect(r.sources).toEqual([{ key: "s1", name: "بحث الموردين", count: 0 }]);
    const viewer = await loadResultList(parseResultFilters({ source: "s9" }), period, "VIEWER");
    expect(viewer.sources.map((x) => x.key)).not.toContain("s9");
  });
});

describe("the line filter (9-C, D281)", () => {
  const line = (key: string, nameAr: string, over: Record<string, unknown> = {}) => ({ key, nameAr, nameNorm: nameAr, note: "ملاحظة المالك", countries: [], sortOrder: 0, hidden: false, mergedInto: null, ...over });
  beforeEach(() => {
    h.lines = [line("la", "خط أ", { sortOrder: 1 }), line("lb", "خط ب", { sortOrder: 2 }), line("lh", "خط مخفي", { hidden: true, sortOrder: 3 })];
    h.tasks = [
      { id: "w1", key: "night", name: "جولة الليل", domain: "ads", requestedBy: "owner", assigneeKey: "doer1", lines: ["la"] },
      { id: "w2", key: "ship", name: "متابعة الشحن", domain: "ops", requestedBy: "schedule", lines: ["lb"] },
      { id: "w3", key: "morning", name: "ملخص الصبح", domain: "ads", requestedBy: "schedule", lines: ["all"] },
      { id: "w4", key: "plain", name: "بلا خط", domain: "ads", requestedBy: "schedule", lines: [] },
    ];
  });
  it("narrows the page and the counts to the tasks that carry the line («عام» serves them all), worked out in memory: one read of the lines, never one per card", async () => {
    await loadResultList(parseResultFilters({ line: "la" }), period, "OWNER");
    const ids = (JSON.stringify(h.where["resultCard.findMany"]).match(/"workflowId":\{"in":\[[^\]]*\]\}/g) ?? []).join("|");
    expect(ids).toContain('"w1"');
    expect(ids).toContain('"w3"');
    expect(ids).not.toContain('"w2"');
    expect(ids).not.toContain('"w4"');
    expect(h.calls.filter((c) => c === "businessLine.findMany")).toHaveLength(1);
    expect(JSON.stringify(h.where["resultCard.groupBy"])).toContain('"w1"');
  });
  it("«بلا خط» keeps the tasks with none; a line nobody carries finds no card (an empty list of tasks, never every card)", async () => {
    await loadResultList(parseResultFilters({ line: "none" }), period, "OWNER");
    const flat = JSON.stringify(h.where["resultCard.findMany"]);
    expect(flat).toContain('"w4"');
    expect(flat).not.toContain('"w1"');
    h.tasks = h.tasks.map((t) => ({ ...t, lines: [] }));
    await loadResultList(parseResultFilters({ line: "lb" }), period, "OWNER");
    expect(JSON.stringify(h.where["resultCard.findMany"])).toContain('"workflowId":{"in":[]}');
  });
  it("offers the owner every line of his (hidden ones not) and a manager only the lines of the tasks it reads; never a count or a note", async () => {
    const owner = await loadResultList(none, period, "OWNER");
    expect(owner.lineFilter?.options).toEqual([{ key: "la", nameAr: "خط أ" }, { key: "lb", nameAr: "خط ب" }]);
    expect(owner.lineFilter?.none).toBe(true);
    expect(JSON.stringify(owner.lineFilter)).not.toContain("ملاحظة المالك");
    // an OPS_MANAGER reads the ops area only: the line of the ads tasks is not offered to it, and «بلا خط» only when a task it reads has none
    const ops = await loadResultList(none, period, "OPS_MANAGER");
    expect(ops.lineFilter?.options.map((o) => o.key)).toEqual(["lb"]);
    expect(ops.lineFilter?.none).toBe(false);
  });
  it("«بلا خط» and the lines on offer come from the tasks that are alive: a put-away or merged task adds neither", async () => {
    h.tasks = [{ id: "w1", key: "night", name: "جولة الليل", domain: "ads", requestedBy: "owner", assigneeKey: "d", lines: ["la"] }, { id: "w9", key: "old", name: "قديمة", domain: "ads", requestedBy: "owner", assigneeKey: "d", lines: [], archivedAt: new Date(0) }, { id: "w8", key: "merged", name: "مدموجة", domain: "ads", requestedBy: "owner", assigneeKey: "d", lines: [], mergedInto: "w1" }];
    expect((await loadResultList(none, period, "OWNER")).lineFilter?.none).toBe(false);
    h.tasks.push({ id: "w7", key: "live", name: "حيّة", domain: "ads", requestedBy: "owner", assigneeKey: "d", lines: [] });
    expect((await loadResultList(none, period, "OWNER")).lineFilter?.none).toBe(true);
  });
  it("a merged line asked for by its old key stands as the line it was folded into; a key that is no line filters nothing", async () => {
    h.lines.push(line("lm", "خط قديم", { mergedInto: "la" }));
    const r = await loadResultList(parseResultFilters({ line: "lm" }), period, "OWNER");
    expect(r.lineFilter?.chosen).toEqual({ kind: "line", key: "la" });
    const x = await loadResultList(parseResultFilters({ line: "nothing-here" }), period, "OWNER");
    expect(x.lineFilter?.chosen).toEqual({ kind: "all" });
  });
});
