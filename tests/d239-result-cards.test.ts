/**
 * D239 · result cards (docs/almashhad-study/08) and the results board (09 §3, B1): what a card may be, how `log_run` keeps cards, the one order that puts a task in a column, the timeline, and the board as drawn.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const hh = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  hh.db = addUsers(makeFakeDb());
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/reports", () => ({ loadReports: async () => [] }));
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({ claude: "كلود" }) }));
vi.mock("@/lib/day-view", () => ({ loadDay: async () => null }));
vi.mock("@/lib/jobs-view", () => ({ loadJobs: async () => [] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/tasks/results", useSearchParams: () => new URLSearchParams() }));

import { ResultCards } from "@/components/tasks/result-cards";
import { ResultsBoard } from "@/components/tasks/results-board";
import { ResultsTimeline } from "@/components/tasks/results-timeline";
import { CardsInput, mostUrgent, normalizeCards, readCards } from "@/core/result-cards";
import { buildBoard, columnOf, dayByHour, weekBars, type BoardTask } from "@/core/results-board";
import { loadBoard, loadRunPage } from "@/lib/tasks-view";
import { LogRunInput, RunRefused, logRun } from "@/server/workflows";

const NOW = new Date("2026-11-22T10:00:00.000Z");
const iso = (m: number) => new Date(NOW.getTime() + m * 60_000).toISOString();
const card = (over: Record<string, unknown> = {}) => ({ kind: "supplier", key: "supplier:a.test", title: "مصنع العبوات الأول", state: "new", facts: [{ label: "أقل طلبية", value: "500 قطعة", source: "موقع المورد" }, { label: "الشهادات", value: "2", source: "موقع المورد" }, { label: "التقييم", value: "8/10", source: "ميوز" }], warn: "السعر مش منشور", details: "https://a.test/s", ...over });

describe("a card is one thing, with three facts at most (08 §2 and §8)", () => {
  it("the kind and the state are from fixed lists, a title has 60 characters, three facts never four, and a link is https", () => {
    expect(CardsInput.safeParse([card()]).success).toBe(true);
    expect(CardsInput.safeParse([card({ kind: "whatever" })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ state: "great" })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ title: "ا".repeat(61) })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ facts: [...Array(4)].map((_, i) => ({ label: `f${i}`, value: "1" })) })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ facts: [{ label: "ا".repeat(21), value: "1" }] })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ details: "http://a.test" })]).success).toBe(false);
    expect(CardsInput.safeParse([card({ details: "javascript:alert(1)" })]).success).toBe(false);
    expect(CardsInput.safeParse([...Array(11)].map(() => card())).success).toBe(false);
    expect(CardsInput.safeParse([card({ extra: 1 })]).success).toBe(false);
  });
  it("a missing value stays missing (null, shown «—»), a state left out is «للعلم», and what is read back drops what is not a card", () => {
    const [c] = normalizeCards(CardsInput.parse([card({ state: undefined, facts: [{ label: "السعر" }] })]));
    expect(c).toMatchObject({ state: "fyi", facts: [{ label: "السعر", value: null, source: null }] });
    const back = readCards([c, { kind: "nope", title: "x" }, "junk", { kind: "summary", title: "ok", image: "http://x", details: "javascript:1", facts: [1, { label: "a", value: "b" }] }]);
    expect(back).toHaveLength(2);
    expect(back[1]).toMatchObject({ image: null, details: null, facts: [{ label: "a", value: "b" }] });
  });
  it("the card that asks most of the owner shows on the board: a decision, then a danger, then a change", () => {
    const cs = readCards(CardsInput.parse([card({ state: "new" }), card({ state: "danger" }), card({ state: "needs_decision" })]));
    expect(mostUrgent(cs)).toBe("needs_decision");
    expect(mostUrgent(cs.filter((c) => c.state !== "needs_decision"))).toBe("danger");
    expect(mostUrgent([])).toBeNull();
  });
});

describe("log_run keeps cards", () => {
  const actor = { type: "agent" as const, id: "mcp:Claude" };
  const call = (input: Parameters<typeof logRun>[0], now = NOW) => logRun(input, actor, "mcp", now, { actorKey: "claude" });
  const runs = () => (hh.db.workflowRun as unknown as { rows: Record<string, any>[] }).rows;
  beforeEach(async () => {
    for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await hh.db.workflow.create({ data: jobRow("hunt", ["read"], { domain: "ops" }) });
  });
  const input = (over: Record<string, unknown> = {}) => LogRunInput.parse({ job: "hunt", ref: "r1", status: "running", cards: [card()], ...over });

  it("the cards are stored with the run, normalised", async () => {
    await call(input());
    expect(runs()[0]!.cards).toHaveLength(1);
    expect(runs()[0]!.cards[0]).toMatchObject({ kind: "supplier", title: "مصنع العبوات الأول", state: "new", warn: "السعر مش منشور" });
  });
  it("a card with a customer's phone refuses the whole call", async () => {
    await expect(call(input({ cards: [card({ facts: [{ label: "تواصل", value: "0791234567" }] })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(runs()).toHaveLength(0);
  });
  it("a card link with a user name in front of the host is refused, like an artifact link", async () => {
    await expect(call(input({ cards: [card({ details: "https://trusted.test@evil.test/x" })] }))).rejects.toBeInstanceOf(RunRefused);
    expect(runs()).toHaveLength(0);
  });
  it("while the run goes, cards can be sent again; once it has ended they are not rewritten", async () => {
    await call(input());
    await call(input({ cards: [card({ title: "نسخة تانية" })] }));
    expect(runs()[0]!.cards[0].title).toBe("نسخة تانية");
    await call(input({ status: "ok", cards: [card({ title: "الأخيرة" })] }), new Date(NOW.getTime() + 60_000));
    expect(runs()[0]!.cards[0].title).toBe("الأخيرة");
    const late = await call(input({ status: "ok", cards: [card({ title: "بعد الانتهاء" })] }), new Date(NOW.getTime() + 120_000));
    expect(late.cards_locked).toBe(true);
    expect(runs()[0]!.cards[0].title).toBe("الأخيرة");
  });
  it("a run page shows the cards to a role that may read the result, and none to a role that may not", async () => {
    await call(input({ status: "ok" }));
    const id = runs()[0]!.id as string;
    expect((await loadRunPage("hunt", id, null, NOW))?.cards).toHaveLength(1);
    expect((await loadRunPage("hunt", id, "ADS_MANAGER", NOW))?.cards).toHaveLength(0);
  });
});

const task = (over: Partial<Omit<BoardTask, "run">> & { run?: Partial<NonNullable<BoardTask["run"]>> | null } = {}): BoardTask => {
  const { run: r, ...rest } = over;
  return {
    key: "t",
    name: "مهمة",
    number: 1,
    domain: "ops",
    graceMin: 15,
    openDecision: false,
    lamps: ["done"],
    href: "/tasks/t",
    run: r === null ? null : { id: "r", state: "done", status: "ok", startedAt: iso(-30), finishedAt: iso(-20), summary: "تمام", who: "كلود", cards: [], ...r },
    ...rest,
  };
};

describe("the one order that puts a task in a column (09 §3)", () => {
  it("the first line that fits wins: a decision beats everything; a danger or a failure is a problem; a running run runs; the rest is done", () => {
    expect(columnOf(task({ run: null }), NOW)).toBeNull();
    expect(columnOf(task({ openDecision: true, run: { state: "run", status: "running" } }), NOW)).toBe("decision");
    expect(columnOf(task({ run: { state: "approval", status: "waiting" } }), NOW)).toBe("decision");
    expect(columnOf(task({ run: { state: "fail", status: "failed" } }), NOW)).toBe("problem");
    expect(columnOf(task({ run: { state: "stuck", status: "waiting" } }), NOW)).toBe("problem");
    expect(columnOf(task({ run: { state: "missed", status: "missed" } }), NOW)).toBe("problem");
    expect(columnOf(task({ run: { cards: readCards([card({ state: "danger" })]) } }), NOW)).toBe("problem");
    expect(columnOf(task({ run: { state: "run", status: "running" } }), NOW)).toBe("running");
    expect(columnOf(task({ run: { state: "done" } }), NOW)).toBe("done");
    expect(columnOf(task({ run: { state: "skipped", status: "skipped" } }), NOW)).toBe("done");
  });
  it("a request that waits to be taken is «شغّالة» inside its grace and «فيها مشكلة» after it", () => {
    expect(columnOf(task({ graceMin: 15, run: { state: "queued", status: "queued", startedAt: iso(-10) } }), NOW)).toBe("running");
    expect(columnOf(task({ graceMin: 15, run: { state: "queued", status: "queued", startedAt: iso(-16) } }), NOW)).toBe("problem");
  });
  it("order inside a column: a danger first then the longest wait; the newest first in «خلصت»; and «خلصت» says how many more there are", () => {
    const b = buildBoard(
      [
        task({ key: "a", run: { state: "done", startedAt: iso(-50) } }),
        task({ key: "b", run: { state: "done", startedAt: iso(-10) } }),
        task({ key: "c", run: { state: "done", startedAt: iso(-30) } }),
        task({ key: "x", openDecision: true, run: { state: "approval", status: "waiting", startedAt: iso(-5) } }),
        task({ key: "y", openDecision: true, run: { state: "approval", status: "waiting", startedAt: iso(-90) } }),
        task({ key: "z", run: null }),
      ],
      NOW,
      { doneShown: 2 },
    );
    const col = (k: string) => b.columns.find((c) => c.key === k)!;
    expect(col("decision").cards.map((c) => c.key)).toEqual(["y", "x"]);
    expect(col("done").cards.map((c) => c.key)).toEqual(["b", "c"]);
    expect(col("done").hiddenCount).toBe(1);
    expect(b.total).toBe(5);
  });
});

describe("the timeline (09 §4)", () => {
  const dayOf = (s: string) => s.slice(0, 10);
  const runs = [
    { id: "1", jobKey: "a", jobName: "أ", status: "ok", startedAt: "2026-11-22T09:10:00Z", summary: null, href: "/x" },
    { id: "2", jobKey: "b", jobName: "ب", status: "failed", startedAt: "2026-11-22T09:40:00Z", summary: null, href: "/y" },
    { id: "3", jobKey: "c", jobName: "ج", status: "running", startedAt: "2026-11-21T08:00:00Z", summary: null, href: "/z" },
    { id: "4", jobKey: "d", jobName: "د", status: "ok", startedAt: "2026-11-10T08:00:00Z", summary: null, href: "/w" },
  ];
  it("the week's bars count how each day's runs ended, and a run outside the week is not counted", () => {
    expect(weekBars(runs, ["2026-11-21", "2026-11-22"], dayOf)).toEqual([
      { day: "2026-11-21", good: 0, problem: 0, other: 1 },
      { day: "2026-11-22", good: 1, problem: 1, other: 0 },
    ]);
  });
  it("the chosen day hour by hour, the newest hour first", () => {
    const hours = dayByHour(runs, "2026-11-22", dayOf, (s) => Number(s.slice(11, 13)));
    expect(hours.map((x) => x.hour)).toEqual([9]);
    expect(hours[0]!.runs.map((r) => r.id)).toEqual(["2", "1"]);
  });
});

describe("the board as read and as drawn", () => {
  beforeEach(async () => {
    for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  });
  it("every task once with its latest run, a decision flag and its cards; a role that may not read the result sees no line and no cards", async () => {
    const wf = await hh.db.workflow.create({ data: jobRow("hunt", ["s1"], { domain: "ops" }) });
    await hh.db.workflowRun.create({ data: { workflowId: wf.id, ref: "old", status: "failed", startedAt: new Date(NOW.getTime() - 3_600_000), finishedAt: new Date(NOW.getTime() - 3_500_000) } });
    await hh.db.workflowRun.create({ data: { workflowId: wf.id, ref: "new", status: "ok", startedAt: new Date(NOW.getTime() - 600_000), finishedAt: new Date(NOW.getTime() - 500_000), summary: "لقينا ٣", cards: [card()] } });
    await hh.db.workflow.create({ data: jobRow("idle", ["s1"], { domain: "ops" }) });
    const owner = await loadBoard({ role: null, now: NOW });
    const t = owner.tasks.find((x) => x.key === "hunt")!;
    expect(t.run).toMatchObject({ status: "ok", summary: "لقينا ٣" });
    expect(t.run!.cards).toHaveLength(1);
    expect(t.lamps).toEqual(["fail", "done"]);
    expect(owner.tasks.find((x) => x.key === "idle")!.run).toBeNull();
    const ads = await loadBoard({ role: "ADS_MANAGER", now: NOW });
    expect(ads.tasks.find((x) => x.key === "hunt")!.run).toMatchObject({ summary: null, cards: [] });
  });
  it("a viewer reads the board without the money and its links go to pages it may open; the owner and a role with money.view read everything and keep the job's own pages (the Coordinator's decision, 13/12)", async () => {
    const wf = await hh.db.workflow.create({ data: jobRow("ads-hunt", ["s1"], { domain: "ads" }) });
    await hh.db.workflowRun.create({
      data: { workflowId: wf.id, ref: "r1", status: "ok", startedAt: new Date(NOW.getTime() - 600_000), finishedAt: new Date(NOW.getTime() - 500_000), summary: "لقينا ٣ فيديوهات. الصرف 120 دولار.", cards: [card({ title: "فيديو", facts: [{ label: "سعر المورد", value: "45" }, { label: "أقل طلبية", value: "500" }] })] },
    });
    const viewer = await loadBoard({ role: "VIEWER", now: NOW, withTimeline: true });
    const t = viewer.tasks.find((x) => x.key === "ads-hunt")!;
    expect(t.run!.summary).toBe("لقينا ٣ فيديوهات.");
    expect(t.run!.cards[0]!.facts).toEqual([expect.objectContaining({ label: "سعر المورد", value: null }), expect.objectContaining({ label: "أقل طلبية", value: "500" })]);
    // the viewer has no work place: the card and the timeline lead to the result's page, not the job's own
    expect(t.href).toMatch(/^\/tasks\/results\/run%3A/);
    expect(viewer.runs[0]!.href).toMatch(/^\/tasks\/results\/run%3A/);
    expect(viewer.runs[0]!.summary).toBe("لقينا ٣ فيديوهات.");
    for (const role of ["OWNER", "ADS_MANAGER", null] as const) {
      const b = await loadBoard({ role, now: NOW, withTimeline: true });
      const x = b.tasks.find((y) => y.key === "ads-hunt")!;
      expect(x.run!.summary, String(role)).toBe("لقينا ٣ فيديوهات. الصرف 120 دولار.");
      expect(x.run!.cards[0]!.facts[0]!.value, String(role)).toBe("45");
      expect(x.href, String(role)).toMatch(/^\/tasks\/ads-hunt\/runs\//);
    }
  });
  it("the cards draw their facts with their sources and «—» for a missing value; no picture is loaded; red only for a danger", () => {
    const cards = readCards([card({ image: "https://a.test/i.jpg", facts: [{ label: "أقل طلبية", value: "500", source: "موقع المورد" }, { label: "السعر" }] }), card({ state: "danger", title: "خطر" })]);
    const out = render(h(ResultCards, { cards }));
    expect(out).toContain("موقع المورد");
    expect(out).toContain("—");
    expect(out).toContain("مورد");
    expect(out).toContain("جديد");
    expect(out).not.toContain("<img");
    expect(out).toContain('href="https://a.test/s"');
    expect(out).toContain("border-danger");
    expect(out.match(/border-danger/g)).toHaveLength(1);
  });
  it("the board shows four counters with their counts and the columns by name; nothing at all says so", () => {
    const b = buildBoard([task({ key: "x", name: "صيد المنتجات", openDecision: true, run: { state: "approval", status: "waiting", cards: readCards([card({ state: "needs_decision" }), card()]) } }), task({ key: "y", name: "جولة" })], NOW);
    const out = render(h(ResultsBoard, b));
    for (const w of ["بانتظار قرارك", "فيها مشكلة", "شغّالة هلق", "خلصت"]) expect(out).toContain(w);
    expect(out).toContain("صيد المنتجات");
    expect(out).toContain("2 بطاقات");
    expect(render(h(ResultsBoard, buildBoard([], NOW)))).toContain("ما في مهام");
  });
  it("the timeline draws the week as links and the day by hour", () => {
    const out = render(h(ResultsTimeline, { bars: weekBars([], ["2026-11-22"], (s) => s.slice(0, 10)), day: "2026-11-22", today: "2026-11-22", hours: [{ hour: 9, runs: [{ id: "1", jobKey: "a", jobName: "جولة الصبح", status: "ok", startedAt: "2026-11-22T09:10:00Z", summary: "تمام", href: "/tasks/a/runs/1" }] }], hrefOf: (d) => `/tasks/results?v=timeline&day=${d}` }));
    expect(out).toContain("اليوم");
    expect(out).toContain("09:00");
    expect(out).toContain("جولة الصبح");
    expect(out).toContain('href="/tasks/results?v=timeline&amp;day=2026-11-22"');
  });
});
