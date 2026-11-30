import { describe, expect, it } from "vitest";
import { mapGoals, mapOffice, mapRules, mapShared, mapTasks } from "@/lego/adapter";
import type { Actor, Goal, Link, Piece, Rule, Task } from "@/lego/types";

/** The foundation's stubs: each returns the EMPTY shape of its part (the lanes fill them). Typed with the mockup's own sample rows, so the shapes are checked by `tsc` too. */
describe("lego adapter stubs", () => {
  it("return the empty shape of their part", () => {
    // the lanes fill these adapters (P3-office · P3-tasks · P3-rules · P3-sheets-motion): with nothing in, each answers its shape without throwing (the lanes' own tests hold the mapping)
    expect(mapOffice({ office: { at: "2026-11-30T10:00:00.000Z", rooms: [], counters: { working: 0, waiting: 0, cut: 0 }, deciding: 0, total: 0, big: false }, world: null, approvals: [] })).toBeDefined();
    expect(mapTasks({ jobs: [], runs: [], now: null, names: {}, actors: [], reach: [], systems: [] }).tasks).toEqual([]);
    expect(mapRules({ rules: [], jobs: [] })).toBeDefined();
    expect(mapGoals({ goals: [], now: new Date(0) })).toBeDefined();
    expect(mapShared({ systems: [], actors: [] })).toMatchObject({ S: {}, logo: {}, cimg: {} });
  });
  it("the types take the mockup's sample rows with the mockup's field names", () => {
    const claude: Actor = { n: "Claude", k: "bot", ai: 1, c: "#FF9A52", r: "بيخطط، وبيكمّل أي قطعة بتوقف" };
    const abeer: Actor = { n: "عبير", k: "person", fem: 1, c: "#F58FB9", r: "قائدة فريق التأكيد", ch: "تيليجرام" };
    const link: Link = ["bad", "من متصفحه", "الجلسة طالعة، بدها تسجيل دخول منك"];
    const piece: Piece = { id: "p1", k: "search", v: { sys: "fbg", what: "شكاوى موضوع اليوم" }, who: "muse" };
    const task: Task = {
      id: "t3",
      n: "جولة الليل للحملات",
      ic: "moon",
      on: true,
      trig: { k: "daily", days: [0, 1, 2, 3, 4, 5], times: ["00:35"], every: "ساعتين", from: "10:00", to: "22:00", date: "بكرا", ev: "يتأخر هدف عن وتيرته" },
      live: { s: "run", i: 0 },
      p: [piece],
    };
    const rule: Rule = { id: "p9", kind: "ban", on: true, seg: ["ممنوع ", { v: "المحتوى", o: ["المحتوى"], c: 0 }, " اللي ", { v: "بلده", o: ["بلده"], c: 0 }], then: "ارفضه وكمّل", scope: "all" };
    const goal: Goal = { id: "g1", per: "أسبوعي", target: "5000", unit: "لايك", on: "صفحة صحة بلس", got: 1180, el: 2.1, ifb: "اقترح خطة" };
    expect([claude.n, abeer.fem, link[0], task.p[0]!.v.sys, rule.kind, goal.per]).toEqual(["Claude", 1, "bad", "fbg", "ban", "أسبوعي"]);
  });
});
