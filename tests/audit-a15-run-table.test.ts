/**
 * AUDIT A15 (D126) «جدول المهام»: one row per run of the window, from the runs the board already reads. A run that never came is «فاتت» after its grace, a
 * moment still to come is «جايّة», a switched-off task is one quiet row and never «فاتت», and the line under a broken run is Arabic, never a key or English.
 */
import { describe, expect, it } from "vitest";
import { arabicOnly, brokeLine, buildRunTable, countRows, durationOf, filterRows, stampOf, tableCsv, tableWindow, type TableJob } from "@/core/run-table";
import type { ViewRun } from "@/core/tasks-view";

const at = (s: string) => new Date(`${s}+03:00`);
const iso = (s: string) => at(s).toISOString();
const NOW = at("2026-11-30T16:20:00");
const win = tableWindow({}, NOW);
const graph = { nodes: [{ id: "fetch_orders", type: "step" as const, label: "قراءة الطلبات", executor: "claude_mcp" as const, permission: "green" as const }], edges: [] };
const job = (key: string, number: number, schedule: string, over: Partial<TableJob> = {}): TableJob => ({ key, number, name: `مهمة ${number}`, domain: "ops", kind: "recurring", schedule, scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph, ...over });
const run = (id: string, jobKey: string, status: string, slot: string, over: Partial<ViewRun> = {}): ViewRun => ({ id, jobKey, status, trigger: "schedule", scheduledFor: iso(slot), startedAt: iso(slot), heartbeatAt: null, finishedAt: null, endReason: null, summary: null, doneBy: null, nodeStates: {}, ...over });
const table = (jobs: TableJob[], runs: ViewRun[] = []) => buildRunTable({ jobs, runs, window: win, now: NOW, names: { claude: "Claude" } });

describe("the window", () => {
  it("is the working day, 06:00 to 06:00 — a night run belongs to the evening before; a custom one is put in order and capped", () => {
    expect(win).toMatchObject({ range: "today", from: "2026-11-30", to: "2026-11-30" });
    expect(win.bounds.from.toISOString()).toBe(iso("2026-11-30T06:00:00"));
    expect(tableWindow({}, at("2026-12-01T01:00:00")).from).toBe("2026-11-30");
    expect(tableWindow({ range: "7d" }, NOW).from).toBe("2026-11-24");
    expect(tableWindow({ range: "yesterday" }, NOW)).toMatchObject({ from: "2026-11-29", to: "2026-11-29" });
    expect(tableWindow({ range: "custom", from: "2026-11-20", to: "2026-11-02" }, NOW)).toMatchObject({ from: "2026-11-02", to: "2026-11-20" });
    expect(tableWindow({ range: "custom", from: "2026-01-01", to: "2026-11-30" }, NOW).from).toBe("2026-10-31");
    expect(tableWindow({ range: "custom", from: "x", to: "y" }, NOW).range).toBe("today");
  });
});

describe("the rows", () => {
  it("a slot with no row of the clock is «بلا حكم» after its grace (never «فاتت» by itself: v7 · 1-A), with its planned time and why; one still inside the grace is not", () => {
    const rows = table([job("a", 1, "0 14,16 * * *")]);
    expect(rows.map((r) => [r.state, r.word, r.planned])).toEqual([
      ["unjudged", "بلا حكم", iso("2026-11-30T14:00:00")],
      ["unjudged", "بلا حكم", iso("2026-11-30T16:00:00")],
    ]);
    expect(rows[0]).toMatchObject({ started: null, ended: null, broke: "الساعة لسا ما حكمت" });
    expect(table([job("a", 1, "10 16 * * *")])[0]!.state).toBe("next");
  });

  it("a moment still to come is «جايّة» with its clock, and five times a day is five rows", () => {
    const rows = table([job("a", 1, "0 17,18,19,20,21 * * *")]);
    expect(rows).toHaveLength(5);
    expect(rows[0]!.word).toBe("جايّة 17:00");
  });

  it("a slot from before the task existed is not a row — a run it did send still is", () => {
    const j = job("a", 1, "0 9,15,20 * * *", { since: iso("2026-11-30T14:00:00") });
    expect(table([j]).map((r) => r.state)).toEqual(["unjudged", "next"]);
    expect(table([j], [run("r1", "a", "ok", "2026-11-30T09:00:00")]).map((r) => r.state)).toEqual(["done", "unjudged", "next"]);
  });

  it("NEGATIVE: a switched-off task is one row, shows no run, and never «فاتت»", () => {
    const rows = table([job("a", 1, "0 9,11,13 * * *", { enabled: false }), job("b", 2, "0 9 * * *")], [run("r1", "a", "failed", "2026-11-30T09:00:00")]);
    expect(rows.filter((r) => r.jobKey === "a")).toEqual([expect.objectContaining({ state: "off", word: "مطفية", broke: null, planned: null, started: null })]);
    expect(countRows(rows)).toMatchObject({ missed: 0, unjudged: 1 });
    expect(rows.at(-1)!.jobKey).toBe("a");
  });

  it("done, running, broken and waiting runs say their word, times and how long", () => {
    const rows = table(
      [job("a", 1, "0 9,10,11,12 * * *")],
      [
        run("ok", "a", "ok", "2026-11-30T09:00:00", { finishedAt: iso("2026-11-30T09:12:00") }),
        run("bad", "a", "failed", "2026-11-30T10:00:00", { finishedAt: iso("2026-11-30T11:30:00"), nodeStates: { fetch_orders: { status: "failed", at: iso("2026-11-30T10:05:00"), error: "نظام الطلبات ما رد" } } }),
        run("go", "a", "running", "2026-11-30T11:00:00"),
        run("hold", "a", "waiting", "2026-11-30T12:00:00", { nodeStates: { fetch_orders: { status: "approval", at: iso("2026-11-30T12:01:00") } } }),
      ],
    );
    expect(rows.map((r) => [r.state, r.word, r.minutes])).toEqual([
      ["done", "تمت", 12],
      ["broke", "تعطّلت", 90],
      ["run", "شغّالة", 320],
      ["decision", "بانتظار قرارك", null],
    ]);
    expect(rows[1]!.broke).toBe("قراءة الطلبات: نظام الطلبات ما رد");
    expect(rows[3]!.broke).toBe("قراءة الطلبات: بانتظار قرارك");
    expect(rows[0]!.href).toBe("/tasks/a/runs/ok");
    expect(filterRows(rows, { state: "problems" }).map((r) => r.id)).toEqual(["bad", "hold"]);
    expect(filterRows(rows, { job: "zzz" })).toEqual([]);
    expect(filterRows(rows, { who: "claude" })).toHaveLength(4);
  });

  it("a role that may not read the domain's results gets the state and no line", () => {
    const rows = buildRunTable({ jobs: [job("a", 1, "0 9 * * *")], runs: [run("bad", "a", "failed", "2026-11-30T09:00:00", { summary: "سبب خاص" })], window: win, now: NOW, names: {}, mayRead: () => false });
    expect(rows[0]).toMatchObject({ state: "broke", broke: null });
  });
});

describe("NEGATIVE: the line under a broken run never shows a key or English", () => {
  it("drops English, keys and code, keeps an Arabic sentence with a product's name", () => {
    for (const bad of ["Timeout", "fetch_orders failed", "خطأ ECONNRESET", "ما رد orders.attribution.read", "{\"error\":1}", "فشل بخطوة fetch_orders", "", null]) expect(arabicOnly(bad), String(bad)).toBeNull();
    expect(arabicOnly("الـOMS ما رد على Claude")).toBe("الـOMS ما رد على Claude");
  });

  it("falls back to an Arabic sentence, and never to the step's id", () => {
    const line = brokeLine({ graph: { nodes: [], edges: [] } }, { status: "failed", endReason: "error", summary: "HTTP 500", nodeStates: { fetch_orders: { status: "failed", at: iso("2026-11-30T10:00:00"), error: "TypeError: x is undefined" } } });
    expect(line).toBe("ما انكتب سبب بالعربي — افتح التشغيل");
    expect(brokeLine({ graph }, { status: "lost", endReason: "lost", summary: null, nodeStates: {} })).toBe("انقطع الخبر قبل ما تخلص");
  });
});

describe("how it is written", () => {
  it("times are Amman's and durations are short", () => {
    expect(stampOf("2026-11-30T21:05:00.000Z")).toBe("1/12 00:05");
    expect(stampOf(null)).toBe("—");
    expect([durationOf(null), durationOf(0), durationOf(5), durationOf(60), durationOf(85)]).toEqual(["—", "أقل من دقيقة", "5 د", "1 س", "1 س 25 د"]);
  });

  it("the CSV opens in a spreadsheet as Arabic and no cell starts a formula", () => {
    const rows = table([job("a", 1, "0 9 * * *", { name: "=HYPERLINK(\"x\")" })]);
    const csv = tableCsv(rows);
    expect(csv.startsWith("﻿\"#\",\"المهمة\"")).toBe(true);
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csv).toContain("\"موعدها\"".replace("موعدها", "الموعد"));
  });
});
