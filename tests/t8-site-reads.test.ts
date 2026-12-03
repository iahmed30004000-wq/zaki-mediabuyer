/** T8 · D166 — the site's own reads for the day's report: the problems of the run table (never a quiet task), and the replies reading from the last good sync (null before any, never a made-up zero). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ runs: [] as { stats: unknown }[], table: null as unknown, asked: [] as unknown[] }));
vi.mock("@/server/db", () => ({ db: { jobRun: { findFirst: async () => h.runs[0] ?? null } } }));
vi.mock("@/lib/run-table", () => ({ loadRunTable: async (q: unknown) => { h.asked.push(q); return h.table; } }));

import { readRepliesLast, readRunTableToday } from "@/server/site-reads";

const row = (state: string, name: string, number: number | null, broke: string | null = null) => ({ state, name, number, broke });
beforeEach(() => {
  h.runs = [];
  h.table = null;
  h.asked = [];
});

describe("the run table of today", () => {
  it("counts without the quiet tasks, and lists only what broke, was missed or waits (with its one-line reason)", async () => {
    h.table = { demo: false, counts: { done: 5, broke: 1, missed: 1, wait: 0, off: 9, run: 0, next: 3, skipped: 0 }, rows: [row("done", "أ", 1), row("broke", "ب", 12, "خطوة وقفت"), row("missed", "ج", null), row("off", "د", 4)] };
    const r = (await readRunTableToday(new Date("2026-12-03T20:00:00Z")))!;
    expect(r.counts).toEqual({ done: 5, broke: 1, missed: 1, next: 3 });
    expect(r.problems).toEqual([{ task: "#12 ب", state: "تعطّلت", why: "خطوة وقفت" }, { task: "ج", state: "فاتت", why: "" }]);
  });
  it("yesterday's table is asked for by its range, and today's by default", async () => {
    h.table = { demo: false, counts: { done: 1 }, rows: [] };
    await readRunTableToday(new Date("2026-12-03T20:00:00Z"), "yesterday");
    await readRunTableToday(new Date("2026-12-03T20:00:00Z"));
    expect(h.asked).toEqual([{ tr: "yesterday" }, { tr: "today" }]);
  });
  it("a demo site has none", async () => {
    h.table = { demo: true, counts: {}, rows: [] };
    expect(await readRunTableToday(new Date())).toBeNull();
  });
});

describe("the replies reading", () => {
  it("null before the first good sync; the numbers after it; a field that is not a number is null", async () => {
    expect(await readRepliesLast()).toBeNull();
    h.runs = [{ stats: { unanswered: 4, firstResponseMin: "x", measuredAt: "2026-12-03T10:00:00Z", sentence: "ignored" } }];
    expect(await readRepliesLast()).toEqual({ unanswered: 4, firstResponseMin: null, measuredAt: "2026-12-03T10:00:00Z" });
  });
});
