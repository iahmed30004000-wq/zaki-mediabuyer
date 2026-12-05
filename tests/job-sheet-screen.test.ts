/**
 * THE TASK SHEET AS DRAWN (T10 · D169, stage 2): the table of the steps, the totals added by code («—» for what is not written, «على الأقل» for a partial sum), the full rules, the drawing, the «الفعلي» from the last seven good
 * runs (a step has its own only from real step times), the words of the people from the directory, and the owner's editor shown to him alone. Rendered on the server (no browser).
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { TaskSheet } from "@/components/tasks/task-sheet";
import { SheetDiagram } from "@/components/tasks/sheet-diagram";
import { diagramOf, titleLines } from "@/core/job-sheet-diagram";
import { actualMinutes, ACTUAL_RUNS, MIN_STEP_SAMPLES } from "@/core/job-sheet-actual";
import { resultWords, stepSheetInfo, whoWords } from "@/core/job-sheet";
import { normalizeBook } from "@/core/telegram-topics";
import { PAGE_GUIDE } from "@/lib/guide";
import { GLOSSARY } from "@/lib/glossary";
import type { WfGraph } from "@/core/workflow";

const graph: WfGraph = {
  nodes: [
    { id: "start", type: "trigger", label: "الساعة 10" },
    { id: "a", type: "step", label: "اقرا الأرقام", startedBy: "claude", handoffTo: "emp1", resultTo: { kind: "telegram_topic", name: "توبيك مش مكتوب" }, expectedMin: 10, rules: "ما نصرف قبل الموافقة" },
    { id: "b", type: "step", label: "اكتب التقرير" },
    { id: "c", type: "step", label: "مطفية", disabled: true, expectedMin: 500 },
  ],
  edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "c" }],
};
const book = normalizeBook({ since: "2026-12-01T00:00:00.000Z", chats: {}, threads: {}, groups: [], topics: [] });
const sheet = (over: object = {}) => render(h(TaskSheet, { graph, rules: "سطر 1\nسطر 2", expectedMin: 30, actual: { job: { min: 12.5, n: 4 }, steps: { a: { min: 8, n: 3 } } }, edit: null, ...over }));

describe("the sheet on the page", () => {
  it("D210 · و: the page of the sheet has no table and no drawing any more (the steps are shown once, above, each opening in place)", () => {
    const out = sheet();
    expect(out).toContain("ورقة المهمة");
    expect(out).not.toContain("<table");
    expect(out).not.toContain('role="img"');
    expect(out).not.toContain("الرسمة");
    expect(out).not.toContain("عدّل الورقة"); // the owner's editor is not drawn for anyone else
  });
  it("D210 · و: what the table said about each step is on its own sheet — the words from the directory, «—» for what nobody wrote, the gap of a topic nobody wrote (none without a register)", () => {
    const info = stepSheetInfo(graph, { emp1: "موظف واحد" }, book, { steps: { a: { min: 8 } } });
    expect(info.a).toMatchObject({ by: "Claude", to: "موظف واحد", expectedMin: 10, actualMin: 8, gap: "ناقص: توبيك «توبيك مش مكتوب» — ضيفه من الإعدادات ← تيليجرام" });
    expect(info.a!.result).toContain("توبيك مش مكتوب");
    expect(info.b).toMatchObject({ by: "—", to: "—", result: "—", gap: null, expectedMin: null, actualMin: null });
    expect(info.start).toBeUndefined();
    expect(stepSheetInfo(graph, {}, null, { steps: {} }).a!.gap).toBeNull();
  });
  it("the total is added by code: only the steps that are on, «على الأقل» when some say nothing", () => {
    const out = sheet();
    expect(out).toContain("على الأقل — 1 من 2 خطوات قالت مدتها");
    expect(out).toMatch(/>10</); // the switched-off 500 is not in it
    expect(out).not.toMatch(/>510</);
  });
  it("the actual is shown with its runs and its source; none is «—»", () => {
    const out = sheet();
    expect(out).toContain("من 4 تشغيلات خلصت تمام");
    expect(out).toContain("12.5");
    const none = sheet({ actual: { job: null, steps: {} }, expectedMin: null });
    expect(none).not.toContain("تشغيلات خلصت تمام");
  });
  it("the rules are written in full, and a step's rule under its number", () => {
    const out = sheet();
    expect(out).toContain("سطر 1\nسطر 2");
    expect(out).toContain("ما نصرف قبل الموافقة");
    expect(sheet({ rules: null })).toContain("قواعد المهمة");
  });
  it("the owner gets «عدّل الورقة»", () => {
    const out = sheet({ edit: { jobKey: "k", version: 1, graph, rules: null, expectedMin: null, people: [], topics: [] } });
    expect(out).toContain("عدّل الورقة");
  });
  it("the guide of the tasks place points at the sheet, and the sheet's numbers have their «ليش؟»", () => {
    expect(PAGE_GUIDE.tasks.tour.some((t) => t.target === "sheet")).toBe(true);
    for (const k of ["sheetExpected", "sheetExpectedSum", "sheetActual", "sheetActualStep"] as const) expect(GLOSSARY[k].name.length).toBeGreaterThan(2);
  });
});

describe("the drawing", () => {
  it("one box per step in the work's order, one line between neighbours, a lane at the side for a jump", () => {
    const d = diagramOf({ ...graph, edges: [...graph.edges, { from: "a", to: "c", label: "لا" }] });
    expect(d.boxes.map((b) => b.n)).toEqual([1, 2, 3, 4]);
    expect(d.lines).toHaveLength(4);
    expect(d.lines.find((l) => l.key === "a>c")?.label).toBe("لا");
    expect(d.width).toBe(340);
    expect(d.boxes.every((b) => b.x + b.w <= d.width)).toBe(true);
  });
  it("the same graph draws the same; a long title is cut to two lines", () => {
    expect(JSON.stringify(diagramOf(graph))).toBe(JSON.stringify(diagramOf(graph)));
    const lines = titleLines("كلمة ".repeat(30));
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith("…")).toBe(true);
    expect(titleLines("قصير")).toEqual(["قصير"]);
  });
  it("is a labelled picture with a number in each box", () => {
    const out = render(h(SheetDiagram, { graph }));
    expect(out).toContain('role="img"');
    expect(out).toContain("رسمة المهمة: 4 خطوة");
  });
});

describe("«الفعلي» comes only from the run log", () => {
  const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 10, m)).toISOString();
  const run = (i: number, over: object = {}) => ({ status: "ok", startedAt: t(i * 10), finishedAt: t(i * 10 + 6), nodeStates: {}, ...over });
  it("the average of the last seven runs that went well (a failed run and an older one are out)", () => {
    const runs = [...Array.from({ length: 9 }, (_, i) => run(i, { finishedAt: t(i * 10 + (i < 2 ? 40 : 6)) })), run(20, { status: "failed", finishedAt: t(20 * 10 + 90) })];
    const a = actualMinutes(runs);
    expect(ACTUAL_RUNS).toBe(7);
    expect(a.job).toEqual({ min: 6, n: 7 });
  });
  it("no good run is nothing (never zero)", () => {
    expect(actualMinutes([run(1, { status: "failed" }), run(2, { finishedAt: null })]).job).toBeNull();
    expect(actualMinutes([]).job).toBeNull();
  });
  it("a step has its own only from real times in enough runs; a guess of the site (inferred) is not a time", () => {
    const states = (a: object) => ({ s1: { status: "done", at: t(1), ...a }, s2: { status: "done", at: t(1), startedAt: t(0), endedAt: t(5), inferred: true } });
    const real = { startedAt: t(0), endedAt: t(3) };
    const one = actualMinutes([run(1, { nodeStates: states(real) })]);
    expect(MIN_STEP_SAMPLES).toBe(2);
    expect(one.steps).toEqual({});
    const two = actualMinutes([run(1, { nodeStates: states(real) }), run(2, { nodeStates: states({ startedAt: t(0), endedAt: t(5) }) })]);
    expect(two.steps.s1).toEqual({ min: 4, n: 2 });
    expect(two.steps.s2).toBeUndefined();
  });
});

describe("words", () => {
  it("people by the directory, the fixed ones by plain words, and the missing as «—»", () => {
    expect(whoWords("person:emp1", { emp1: "فلان" })).toBe("فلان");
    expect(whoWords("site")).toBe("الموقع");
    expect(whoWords("owner")).toBe("المالك");
    expect(whoWords(null)).toBe("—");
    expect(resultWords({ kind: "sheet", name: "ش" })).toBe("شيت: ش");
    expect(resultWords(null)).toBe("—");
  });
});
