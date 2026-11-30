/**
 * «الأيام» (D133): a task differs by weekday. The day's part goes into that day's run, a day with no entry has no slot (never «فاتت»), today's topic follows
 * its rotation with none repeated before all are done, and a task with no days behaves as before.
 */
import { describe, expect, it } from "vitest";
import { dayBlock, dayFlow, dayText, readWeek, runDays, topicOf, weekdayOfKey, WEEK_ORDER, type Week } from "@/core/week";
import { jobSlots, slotFor } from "@/core/slot-for";
import { dayLine } from "@/core/timeline";
import { engineSteps, withDay } from "@/core/engine";

const TOPICS = ["t1", "t2", "t3", "t4", "t5"];
/** Saturday to Thursday run, Friday does not take a topic; the first topic is on Tuesday 1/12/2026 */
const week: Week = {
  days: { "6": { text: "مصدر السبت" }, "0": {}, "1": {}, "2": { text: "مصدر الثلاثاء", steps: ["زيادة"] }, "3": {}, "4": {} },
  topics: { list: TOPICS, from: "2026-12-01", skip: [5] },
};
const job = (over: object = {}) => ({ kind: "recurring", schedule: "0 5 * * *", graceMin: 15, weekdays: runDays(week), ...over });
const at = (iso: string) => new Date(iso);

describe("the week", () => {
  it("reads from Saturday, in Amman's days", () => {
    expect(WEEK_ORDER[0]).toBe(6);
    expect(weekdayOfKey("2026-12-01")).toBe(2);
    // 22:30 UTC on Friday is already Saturday in Amman
    expect(dayBlock(week, at("2026-12-04T22:30:00Z"))).toMatchObject({ name: "السبت", runs: true, text: "مصدر السبت" });
  });

  it("a day with no entry does not run; a task with no days is untouched", () => {
    expect(dayBlock(week, at("2026-12-04T09:00:00Z"))).toMatchObject({ name: "الجمعة", runs: false });
    expect(dayBlock(null, at("2026-12-04T09:00:00Z"))).toBeNull();
    expect(runDays(null)).toBeNull();
    expect(readWeek({ days: {} })).toBeNull();
    expect(readWeek("nonsense")).toBeNull();
  });

  it("has no slot on an off day, and so nothing is «فاتت» there", () => {
    const slots = jobSlots(job(), at("2026-12-03T00:00:00Z"), at("2026-12-06T00:00:00Z"));
    expect(slots.map((s) => s.toISOString().slice(0, 10))).toEqual(["2026-12-03", "2026-12-05"]);
    expect(slotFor(job(), at("2026-12-04T02:01:00Z"))).toBeNull();
    expect(jobSlots(job({ weekdays: null }), at("2026-12-03T00:00:00Z"), at("2026-12-06T00:00:00Z"))).toHaveLength(3);
    const friday = dayLine([{ key: "a", name: "a", enabled: true, schedule: "0 12 * * *", weekdays: runDays(week) }], [], { from: at("2026-12-04T03:00:00Z"), to: at("2026-12-05T03:00:00Z") }, at("2026-12-05T02:00:00Z"));
    expect(friday.dots).toEqual([]);
  });
});

describe("today's topic", () => {
  it("one a topic day, Friday takes none, and none comes back before all are done", () => {
    const keys = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];
    expect(keys.map((k) => topicOf(week, k))).toEqual(["t1", "t2", "t3", null, "t4", "t5", "t1"]);
  });
  it("a day may show no topic while the turn moves on, so two tasks of one rotation stay together", () => {
    const every: Week = { days: week.days, topics: { list: TOPICS, from: "2026-12-01", skip: [] } };
    const quietFriday: Week = { days: week.days, topics: { list: TOPICS, from: "2026-12-01", skip: [], hide: [5] } };
    const keys = ["2026-12-03", "2026-12-04", "2026-12-05"];
    expect(keys.map((k) => topicOf(every, k))).toEqual(["t3", "t4", "t5"]);
    expect(keys.map((k) => topicOf(quietFriday, k))).toEqual(["t3", null, "t5"]);
  });
  it("reads backwards before its first date, and a task with no topics has none", () => {
    expect(topicOf(week, "2026-11-30")).toBe("t5");
    expect(topicOf(week, "2026-11-28")).toBe("t3");
    expect(topicOf({ days: { "0": {} } }, "2026-12-01")).toBeNull();
  });
});

describe("the flow under a day", () => {
  const base = ["دفعة 1 — 05:00", "اختيار الفكرة"];
  it("the task's steps, then the day's, with each step's clock", () => {
    expect(dayFlow(base, week, 2)).toEqual([
      { title: "دفعة 1 — 05:00", time: "05:00", ofDay: false },
      { title: "اختيار الفكرة", time: null, ofDay: false },
      { title: "زيادة", time: null, ofDay: true },
    ]);
  });
  it("the day's alone when they stand in place; none on an off day; the task's own when it has no days", () => {
    expect(dayFlow(base, { days: { "5": { steps: ["11:00 حصاد"], instead: true } } }, 5)).toEqual([{ title: "11:00 حصاد", time: "11:00", ofDay: true }]);
    expect(dayFlow(base, week, 5)).toEqual([]);
    expect(dayFlow(base, null, 5).map((s) => s.title)).toEqual(base);
  });
});

describe("what goes into the run", () => {
  it("the line, the topic and the steps of the day", () => {
    expect(dayText(dayBlock(week, at("2026-12-01T05:00:00Z"))!)).toBe("اليوم الثلاثاء · موضوع اليوم: t1\nمصدر الثلاثاء\nزيادة اليوم:\n1) زيادة");
  });
  it("the engine adds the day's steps, or puts them in place of the task's", () => {
    const base = engineSteps({ nodes: [{ id: "s1", type: "step", label: "أساس" }] } as never, null);
    expect(withDay(base, { text: "سطر", steps: ["زيادة"], instead: false }).map((s) => [s.id, s.title, s.instruction])).toEqual([["s1", "أساس", "سطر\nأساس"], [null, "زيادة", "زيادة"]]);
    expect(withDay(base, { text: null, steps: ["وحدها"], instead: true }).map((s) => s.title)).toEqual(["وحدها"]);
    expect(withDay(base, null)).toBe(base);
  });
});
