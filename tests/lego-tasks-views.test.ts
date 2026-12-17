import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { VIEWS_NOW, fixtureTasksViews } from "../src/lego/fixtures";
import { mapTasks } from "../src/lego/adapter-tasks";
import { viewsInput } from "../src/lego/fixtures/tasks-views";
import { buildBoard } from "../src/lego/tasks/views/board";
import { buildLanes, NOBODY } from "../src/lego/tasks/views/lanes";
import { buildList, parseSort, sortRows } from "../src/lego/tasks/views/list";
import { COLS, colOf, fold, matches, parseView, viewParam, VIEWS } from "../src/lego/tasks/views/model";
import { buildTimeline, clockWords, nowPlace } from "../src/lego/tasks/views/timeline";
import { TimelineView } from "../src/lego/tasks/views/timeline-view";
import { BoardView } from "../src/lego/tasks/views/board-view";
import { LanesView } from "../src/lego/tasks/views/lanes-view";
import { ListView } from "../src/lego/tasks/views/list-view";
import type { TasksMapped } from "../src/lego/tasks/types";

const NOW = Date.parse(VIEWS_NOW);
const data = (): TasksMapped => fixtureTasksViews();
const idOf = (d: TasksMapped, name: string) => d.tasks.find((t) => t.n === name)!.id;

describe("the choice of the view and the search", () => {
  it("reads ?v= and falls back to the cards", () => {
    expect(parseView("timeline")).toBe("timeline");
    expect(parseView(["board", "list"])).toBe("board");
    expect(parseView("nonsense")).toBe("cards");
    expect(parseView(undefined)).toBe("cards");
    expect(viewParam("cards")).toBeNull();
    expect(viewParam("doer")).toBe("doer");
    expect(VIEWS.map((v) => v.label)).toEqual(["بطاقات", "خط زمني", "حسب المسؤول", "لوحة الحالات", "قائمة", "عجل دوّار"]);
  });
  it("finds a name however the letters are written", () => {
    expect(fold("مَهمّة")).toBe(fold("مهمه"));
    expect(matches("تقرير الإعلانات", "اعلانات")).toBe(true);
    expect(matches("تقرير الصبح", "")).toBe(true);
    expect(matches("تقرير الصبح", "مخزون")).toBe(false);
  });
});

describe("the adapter hands the views the moments of today (no invented ones)", () => {
  it("has the moments of the day the old board had, with the word of each", () => {
    const d = data();
    expect(d.nowIso).toBe(VIEWS_NOW);
    const by = (k: string) => d.day!.filter((m) => m.jobKey === k).map((m) => `${m.time}:${m.state}`);
    expect(by("morning")).toEqual(["08:00:done"]);
    expect(by("stock")).toEqual(["06:00:done", "10:00:missed", "14:00:next", "18:00:next", "22:00:next"]);
    expect(by("refund")).toEqual(["09:00:fail"]);
    expect(by("budget")).toEqual(["12:00:approval"]);
    expect(by("report")).toEqual(["13:00:run"]);
    expect(by("sheet")).toEqual([]);
    expect(by("weekly")).toEqual([]);
    expect(by("team")).toEqual([]);
  });
  it("gives every task its main doer: the one with most pieces", () => {
    const d = data();
    expect(d.extra[idOf(d, "تقرير الإعلانات")]!.doer).toBe("site");
    expect(d.extra[idOf(d, "متابعة المرتجعات")]!.doer).toBe("claude");
    expect(d.extra[idOf(d, "ملخص الأسبوع")]!.doer).toBe("muse");
  });
  it("has no moment for no jobs", () => {
    const m = mapTasks({ ...viewsInput(), jobs: [], runs: [] });
    expect(m.day).toEqual([]);
  });
});

describe("«خط زمني»", () => {
  it("lays every moment on the axis, hour by hour, from the first to the last", () => {
    const tl = buildTimeline(data());
    expect(tl.total).toBe(13);
    expect(tl.hours[0]!.label).toBe("06:00");
    expect(tl.hours[tl.hours.length - 1]!.label).toBe("00:00");
    expect(tl.hours.length).toBe(19);
    // a task that runs every few hours shows several nodes
    const stock = tl.hours.flatMap((h) => h.nodes).filter((n) => n.name === "فحص المخزون");
    expect(stock.map((n) => n.kind)).toEqual(["done", "missed", "next", "next", "next"]);
    expect(stock[1]!.word).toBe("فاتت");
    expect(tl.counts).toMatchObject({ done: 3, run: 1, wait: 1, zap: 1, missed: 1, next: 6 });
  });
  it("«انقطعت · Claude استلم» only when a request for Claude is really open", () => {
    const d = data();
    const zap = buildTimeline(d).hours.flatMap((h) => h.nodes).find((n) => n.kind === "zap")!;
    expect(zap).toMatchObject({ claude: true, word: "انقطعت · Claude استلم", pill: "pill s-bad", href: "/tasks/refund" });
    const id = idOf(d, "متابعة المرتجعات");
    const calm = { ...d, extra: { ...d.extra, [id]: { ...d.extra[id]!, claudeHandoff: false, zap: null } } };
    const n = buildTimeline(calm).hours.flatMap((h) => h.nodes).find((x) => x.kind === "zap")!;
    expect(n).toMatchObject({ claude: false, word: "وقفت" });
  });
  it("searches by name", () => {
    expect(buildTimeline(data(), "مخزون").total).toBe(5);
    expect(buildTimeline(data(), "ما في هيك").total).toBe(0);
  });
  it("puts the «هلق» marker where the clock is", () => {
    const tl = buildTimeline(data());
    const p = nowPlace(tl, NOW)!;
    expect(p.edge).toBe("inside");
    const h = tl.hours[p.hour]!;
    expect(h.label).toBe("13:00");
    expect(p.after).toBe(1); // 13:00 report has come, nothing else in the hour
    expect(nowPlace(tl, NOW - 20 * 3_600_000)!.edge).toBe("before");
    expect(nowPlace(tl, NOW + 20 * 3_600_000)!.edge).toBe("after");
    expect(nowPlace({ hours: [] }, NOW)).toBeNull();
    expect(clockWords(NOW)).toBe("13:20");
  });
  it("draws the nodes with the mockup's looks and the marker", () => {
    const html = renderToStaticMarkup(h(TimelineView, { data: data(), q: "", now: NOW }));
    expect(html).toContain("tkv-nd k-done");
    expect(html).toContain("tkv-nd k-run");
    expect(html).toContain("tkv-nd k-zap claude");
    expect(html).toContain("tkv-nd k-missed");
    expect(html).toContain("tkv-nd k-next");
    expect(html).toContain("هلق ·");
    expect(html).toContain('href="/tasks/morning"');
    expect(renderToStaticMarkup(h(TimelineView, { data: data(), q: "zzz", now: NOW }))).toContain("ما في مهمة بهالاسم.");
    expect(renderToStaticMarkup(h(TimelineView, { data: { ...data(), day: [] }, q: "", now: NOW }))).toContain("ما في مواعيد باليوم.");
  });
});

describe("«حسب المسؤول»", () => {
  it("makes a lane for each doer, the busiest first, then the team members with nothing", () => {
    const lanes = buildLanes(data());
    expect(lanes.slice(0, 3).map((l) => [l.key, l.rows.length])).toEqual([["site", 7], ["claude", 2], ["muse", 1]]);
    const claude = lanes.find((l) => l.key === "claude")!;
    expect(claude).toMatchObject({ run: 0, stuck: 1, decision: 1 });
    expect(lanes.slice(3).every((l) => l.rows.length === 0)).toBe(true);
    expect(lanes.some((l) => l.key === "site" && l.rows.length === 0)).toBe(false);
  });
  it("shows only what a search found, and calmly says when a lane has nothing", () => {
    expect(buildLanes(data(), "مرتجعات").map((l) => l.key)).toEqual(["claude"]);
    const html = renderToStaticMarkup(h(LanesView, { data: data(), q: "" }));
    expect(html).toContain("ما إلها مهام هلق.");
    expect(html).toContain("tkv-lane nil");
    expect(NOBODY).toBe("none");
  });
});

describe("«لوحة الحالات»", () => {
  const cols = () => Object.fromEntries(buildBoard(data(), "", NOW).map((c) => [c.id, c.rows.map((r) => r.t.n)]));
  it("puts each task in the column its real state says", () => {
    const c = cols();
    expect(c.decision).toEqual(["موافقة ميزانية الأسبوع"]); // v7 · 1-B: what waits on the owner has its own column, first
    expect(c.stuck).toEqual(["متابعة المرتجعات"]);
    expect(c.run).toEqual(["تقرير الإعلانات"]);
    expect(c.missed).toEqual(["فحص المخزون"]);
    expect(c.next).toEqual(["مراجعة طلبات اليوم", "جولة الليل للحملات"]);
    expect(c.done).toEqual(["تقرير الصبح"]);
    expect(c.later).toEqual(["حدّث أرقام الفريق", "ملخص الأسبوع"]);
    expect(c.paused).toEqual(["تنظيف الشيت"]);
    expect(Object.keys(c)).toEqual(COLS.map((x) => x.id));
  });
  it("loses no task and collapses an empty column", () => {
    const all = buildBoard(data(), "", NOW);
    expect(all.reduce((n, c) => n + c.rows.length, 0)).toBe(10);
    const html = renderToStaticMarkup(h(BoardView, { data: data(), q: "مرتجعات", now: NOW }));
    expect(html).toContain("tkv-col c-stuck");
    expect(html).toContain("tkv-col c-run nil");
  });
  it("a missed moment that a later run finished is not «فاتت»", () => {
    const t = { on: true, live: { s: "ok" as const } };
    const m = (state: "missed" | "done", at: string) => ({ id: at, at, time: "", jobKey: "j", state, line: null, runId: null });
    expect(colOf(t, [m("missed", "2026-11-30T05:00:00Z"), m("done", "2026-11-30T06:00:00Z")])).toBe("done");
    expect(colOf(t, [m("done", "2026-11-30T05:00:00Z"), m("missed", "2026-11-30T06:00:00Z")])).toBe("missed");
    expect(colOf({ on: false }, [])).toBe("paused");
  });
});

describe("«قائمة»", () => {
  const names = (sort: "soon" | "name" | "state") => buildList(data(), { sort, now: new Date(NOW) }).map((r) => r.t.n);
  it("sorts by the nearest time: what goes or waits now, then the nearest moment ahead, the switched-off last", () => {
    const n = names("soon");
    expect(n.slice(0, 3).sort()).toEqual(["تقرير الإعلانات", "متابعة المرتجعات", "موافقة ميزانية الأسبوع"].sort());
    expect(n.slice(3, 6)).toEqual(["فحص المخزون", "مراجعة طلبات اليوم", "جولة الليل للحملات"]);
    expect(n[n.length - 1]).toBe("تنظيف الشيت");
  });
  it("sorts by name and by state", () => {
    const n = names("name");
    expect(n).toEqual([...n].sort((a, b) => a.localeCompare(b, "ar")));
    expect(names("state").slice(0, 2)).toEqual(["موافقة ميزانية الأسبوع", "متابعة المرتجعات"]); // what waits on the owner first
    expect(parseSort("name")).toBe("name");
    expect(parseSort("x")).toBe("soon");
  });
  it("says the result of the last run and when the next one is, with «—» for a task that never ran", () => {
    const rows = buildList(data(), { now: new Date(NOW) });
    const morning = rows.find((r) => r.t.id === "morning")!;
    expect(morning.last).toMatch(/^خلصت /);
    expect(morning.result).toBe("الصرف 412$، 61 طلب، التكلفة 6.7$ للطلب");
    expect(rows.find((r) => r.t.id === "night")).toMatchObject({ last: "—", nextTime: "00:35" });
    expect(sortRows(rows, "name").length).toBe(rows.length);
    const html = renderToStaticMarkup(h(ListView, { data: data(), q: "", sort: "soon", onSort: () => {}, now: NOW }));
    expect(html).toContain("الأقرب وقتاً");
    expect(html).toContain('href="/tasks/night"');
    expect(html).toContain("تنظيف الشيت");
  });
});
