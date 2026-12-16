/** النتائج (D341): one view (the cards), the filters on ONE line behind «فلتر», and the page of a run that says what its rules did. Invented names. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/tasks/results", useSearchParams: () => new URLSearchParams() }));

import { ResultsFilters } from "@/components/tasks/results-filters";
import { RunDecisions } from "@/components/tasks/run-decisions";
import { resultsPeriod } from "@/core/compare";
import { parseResultFilters } from "@/core/results-filter";
import { decisionRows, countsOf, windowOf, WINDOW_BEFORE_MS, OPEN_RUN_MS, type RuleRunIn } from "@/core/run-decisions";

const NOW = new Date("2026-12-16T09:00:00Z");
const view = (f = {}) => render(h(ResultsFilters, { base: {}, filters: parseResultFilters(f), all: 7, chips: [{ key: "t", name: "مورد", count: 2 }], sources: [], period: resultsPeriod({}, NOW), today: "2026-12-16", owner: true }));
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the filters are one line", () => {
  it("the search and a «فلتر» button are the line; everything else is in a closed panel under it", () => {
    const out = view();
    expect(out).toContain('role="search"');
    expect(text(out)).toContain("فلتر");
    // the panel is in the page but closed (`hidden`): opening it asks nothing from the server
    expect(out).toMatch(/<div id="results-filter-panel" hidden="" class="space-y-3 rounded-card/);
    expect(out).toContain("كل الحالات");
    expect(out).toContain('aria-expanded="false"');
  });
  it("says how many filters are on", () => {
    expect(text(view({ state: "waiting", type: "t" }))).toContain("فلتر (2)");
    expect(text(view())).not.toContain("فلتر (");
  });
});

describe("one view", () => {
  const page = readFileSync("src/app/(app)/tasks/results/page.tsx", "utf8");
  it("no row of four views: the cards are the page, the others are one quiet line under them (nothing is removed)", () => {
    expect(page).not.toContain('aria-label="طريقة العرض"');
    for (const w of ["?v=board", "?v=list", "?v=timeline"]) expect(page).toContain(w);
    expect(page).toContain("رجوع للبطاقات");
  });
});

describe("what the rules did in a run", () => {
  const rr = (o: Partial<RuleRunIn>): RuleRunIn => ({ id: "a", rule: "adset_above_breakeven", level: "adset", targetId: "S1", action: "pause", alertOnly: false, sentence: "6.5$ فوق 4.5$", createdAt: new Date("2026-12-16T00:30:00Z"), ...o });
  const names = new Map([["adset|S1", { name: "BROAD_ADV_SP_CPT0011_v1", product: "TRF01" }], ["ad|A1", { name: "TRF01_V183_x", product: "TRF01" }]]);
  const rows = decisionRows([rr({ id: "n", action: "shown", alertOnly: true, level: "ad", targetId: "A1" }), rr({ id: "p" }), rr({ id: "s", action: "scale", targetId: "S1" })], names, (k) => (k === "adset_above_breakeven" ? "فوق نقطة التعادل" : undefined));
  it("sorts by what was done (a stop, a scale, then a note), names the rule in words and keeps the rule's own sentence", () => {
    expect(rows.map((r) => r.id)).toEqual(["p", "s", "n"]);
    expect(rows[0]).toMatchObject({ actionWord: "وقف", ruleTitle: "فوق نقطة التعادل", why: "6.5$ فوق 4.5$", product: "TRF01" });
  });
  it("a video number only on an ad (an ad set's «…_v1» is a version, not a video)", () => {
    expect(rows.find((r) => r.id === "p")!.video).toBeNull();
    expect(rows.find((r) => r.id === "n")!.video).toBe("V183");
  });
  it("an object the site does not know is «—», an action it does not know keeps its own word, a rule it does not know keeps its key", () => {
    const [r] = decisionRows([rr({ targetId: "ZZ", action: "mystery", rule: "odd_rule" })], new Map(), () => undefined);
    expect([r!.name, r!.actionWord, r!.ruleTitle]).toEqual(["—", "mystery", "odd_rule"]);
  });
  it("counts each action for the line above the table", () => {
    expect(countsOf(rows).map((c) => `${c.word} ${c.n}`)).toEqual(["وقف 1", "كبّر 1", "عرض بس 1"]);
  });
  it("the window is a little before the run to a little after it (a run with no end: three hours)", () => {
    const s = new Date("2026-12-16T00:00:00Z");
    expect(windowOf(s, new Date("2026-12-16T00:20:00Z"))).toEqual({ from: new Date(s.getTime() - WINDOW_BEFORE_MS), to: new Date(new Date("2026-12-16T00:20:00Z").getTime() + 5 * 60_000) });
    expect(windowOf(s, null).to.getTime()).toBe(s.getTime() + OPEN_RUN_MS + 5 * 60_000);
  });
  it("the table says what was done in words, to whom and why; a stop is red and a scale green, and a note says nothing was sent", () => {
    const out = render(h(RunDecisions, { rows, cut: false }));
    for (const w of ["شو عملت الجولة", "وقف", "كبّر", "على مين", "أي قاعدة", "ليش", "فوق نقطة التعادل", "V183", "عرض بس"]) expect(text(out), w).toContain(w);
    expect(out).toContain("text-danger");
    expect(out).toContain("text-ok");
    const alarm = render(h(RunDecisions, { rows: decisionRows([rr({ action: "alarm", alertOnly: true })], names, () => undefined), cut: false }));
    expect(text(alarm)).toContain("تنبيه بس، ما انبعت شي");
  });
  it("the result's page shows it only when the rules wrote something (no empty section on a run that is not a rules round)", () => {
    expect(readFileSync("src/app/(app)/tasks/results/[id]/page.tsx", "utf8")).toContain("decisions && decisions.rows.length ?");
  });
});

describe("«ليش آخر نتيجة قديمة؟»", async () => {
  const { runAheadWords } = await import("@/core/results-filter");
  const w = (d: Date) => d.toISOString().slice(0, 10);
  it("says nothing when the cards are as new as the runs", () => {
    expect(runAheadWords(null, w)).toBeNull();
    expect(runAheadWords({ runAt: new Date("2026-12-16T00:30:00Z"), runName: "جولة الليل", cardAt: new Date("2026-12-16T00:10:00Z") }, w)).toBeNull();
  });
  it("says a run is newer than the newest card: it ran and sent no cards", () => {
    const s = runAheadWords({ runAt: new Date("2026-12-16T00:30:00Z"), runName: "جولة الليل", cardAt: new Date("2026-12-14T00:10:00Z") }, w)!;
    expect(s).toContain("جولة الليل");
    expect(s).toContain("2026-12-16");
    expect(s).toContain("2026-12-14");
    expect(s).toContain("ما بعتت بطاقات");
  });
  it("says there are runs but no card at all", () => {
    expect(runAheadWords({ runAt: new Date("2026-12-16T00:30:00Z"), runName: "جولة الليل", cardAt: null }, w)).toContain("ما في ولا بطاقة");
  });
});

describe("what the rules did: who may read it", async () => {
  const { ACTION_AR, ACTION_TONE } = await import("@/core/run-decisions");
  it("every action a job writes into the rules' log has a word and a colour (none shows in English)", () => {
    const written = new Set<string>();
    for (const f of ["src/jobs/night-round.ts", "src/jobs/scale-run.ts", "src/jobs/group-run.ts", "src/jobs/rules-run.ts", "src/jobs/video-stops.ts"]) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/ruleRun\.create\(\{ data: \{[^}]*action: (?:rep\.trial \? "(\w+)" : "(\w+)"|"(\w+)"|done \?\? "(\w+)")/g)) for (const g of m.slice(1)) if (g) written.add(g);
    }
    for (const a of ["pause", "reduce", "request", "alarm", "shown", "raise", "replace", "replace_trial", "alert"]) written.add(a);
    for (const a of written) {
      expect(ACTION_AR[a], `${a} has no word`).toBeTruthy();
      expect(ACTION_TONE[a], `${a} has no colour`).toBeTruthy();
    }
  });
  it("a role with no money view reads the rules' sentences with the figures blanked, like every other text of a run", async () => {
    vi.resetModules();
    vi.doMock("@/server/db", () => ({
      db: {
        ruleRun: { findMany: async () => [{ id: "a", rule: "adset_above_breakeven", level: "adset", targetId: "S1", action: "pause", alertOnly: false, sentence: "تكلفة الطلب 6.5$ فوق نقطة التعادل 4.5$، صرف 120$", createdAt: new Date("2026-12-16T00:30:00Z") }] },
        campaign: { findMany: async () => [] },
        adSet: { findMany: async () => [{ metaId: "S1", name: "BROAD_ADV_SP_CPT0011_v1", campaign: { productCode: "TRF01" } }] },
        ad: { findMany: async () => [] },
      },
    }));
    const { loadRunDecisions } = await import("@/server/run-decisions");
    const s = new Date("2026-12-16T00:20:00Z");
    const owner = await loadRunDecisions(s, null, "OWNER");
    const viewer = await loadRunDecisions(s, null, "VIEWER");
    expect(owner.rows[0]!.why).toContain("6.5$");
    expect(viewer.rows[0]!.why).not.toMatch(/6\.5|4\.5|120/);
  });
  it("the table is drawn only for a run of the ads area and a role that reads the ads", () => {
    const p = readFileSync("src/app/(app)/tasks/results/[id]/page.tsx", "utf8");
    expect(p).toContain('r.domain === "ads"');
    expect(p).toContain('can(me.role, "ads.view")');
    expect(readFileSync("src/server/result-list.ts", "utf8")).toContain("canReadRunResult(role, d)");
  });
});

describe("the boundary of «ليش آخر نتيجة قديمة؟»", async () => {
  const { runAheadWords, RUN_AHEAD_HOURS } = await import("@/core/results-filter");
  it("5h59 is as new as the run, 6h is a run ahead of the cards", () => {
    const card = new Date("2026-12-16T00:00:00Z");
    const at = (min: number) => runAheadWords({ runAt: new Date(card.getTime() + min * 60_000), runName: "ج", cardAt: card }, (d) => d.toISOString());
    expect(at(RUN_AHEAD_HOURS * 60 - 1)).toBeNull();
    expect(at(RUN_AHEAD_HOURS * 60)).not.toBeNull();
  });
});
