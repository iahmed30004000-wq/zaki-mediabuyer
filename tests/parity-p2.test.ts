/**
 * LEGO PARITY · P2 (as moved by step 7, D266) — the navigation and the routes: الرئيسية · النتائج · ＋ · الإعلانات · الأرقام, with المهام · القواعد under «المزيد». What is held: the bar's order and icons, the office holds the office and the decisions (and «المهام» does not),
 * the rules page lives at /rules, the dashboard holds its two screens as folds (D199), and the exact roots redirect while the deeper pages keep their addresses (D114).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PLACES, morePlacesFor, placesFor } from "@/lib/nav";
import { ROLES, ROLE_PLACES, ROLE_START, canOpenPath } from "@/core/roles";

const APP = path.resolve(__dirname, "../src/app/(app)");
const read = (rel: string) => readFileSync(path.join(APP, rel), "utf8");

describe("the bar and the side menu (one list)", () => {
  it("is الرئيسية · النتائج · الإعلانات · الأرقام, with the «＋» in the middle (the bar puts it after the first half); المهام · القواعد are under «المزيد» (step 7, D266)", () => {
    const keys = placesFor(ROLE_PLACES.OWNER).map((p) => p.label);
    expect(keys).toEqual(["الرئيسية", "النتائج", "الإعلانات", "الأرقام"]);
    const middle = Math.ceil(keys.length / 2);
    expect(keys.slice(0, middle)).toEqual(["الرئيسية", "النتائج"]);
    expect(keys.slice(middle)).toEqual(["الإعلانات", "الأرقام"]);
    expect(morePlacesFor(ROLE_PLACES.OWNER).map((p) => p.label)).toEqual(["المهام", "القواعد"]);
    for (const p of ALL_PLACES) expect(p.icon).toBeTruthy();
  });

  it("every role lands on a page it may open, and only roles that have the office start there", () => {
    for (const r of ROLES) {
      expect(canOpenPath(r, ROLE_START[r]), r).toBe(true);
      expect(ROLE_START[r] === "/office", r).toBe((ROLE_PLACES[r] as readonly string[]).includes("home"));
    }
  });
});

describe("the screens moved", () => {
  it("«المكتب» draws the office and the decisions; «المهام ← هلق» keeps its lanes and no longer draws the office", () => {
    const office = read("office/page.tsx");
    // P3-1: the office is the mockup's screen (src/lego/office) fed by the same loaders: the office, the world, the owner's decisions
    expect(office).toContain("<OfficeLive");
    // the decisions and their number, by the red number's rule (T11 · D190) — D211: read with the rest of the office by its kept bundle
    expect(office).toContain("loadOfficeBundle(");
    expect(readFileSync(path.join(process.cwd(), "src/server/office-bundle.ts"), "utf8")).toContain("officeDecisions(");
    expect(office).toMatch(/await requirePage\("work.view"\)/);
    const tasks = read("tasks/page.tsx");
    expect(tasks).not.toContain("<Office");
    expect(tasks).not.toContain("<InboxCard");
    // v7 · 1-B: the list draws the decision a ROW waits on (its own card), never the office's list of decisions
    expect(tasks).toContain("rowDecisionNodes(");
    expect(read("tasks/row-decisions.tsx")).toContain("x.decision");
  });

  it("«القواعد» is the page that was «الإعدادات ← القواعد», and asks for the same capability", () => {
    const rules = read("rules/page.tsx");
    expect(rules).toContain('requirePage("settings.view")');
    expect(rules).toContain("<LegoRulesScreen");
    expect(rules).toContain("<RulesEditor");
  });

  it("the old home page is gone (it is a redirect to the office); the numbers and the ads are pages of their own (step 7) and the dashboard keeps the goals, the last results and the tasks' table", () => {
    expect(() => read("page.tsx")).toThrow();
    expect(read("numbers/page.tsx")).toContain("<NumbersTab");
    expect(read("ads/page.tsx")).toContain("<AdsTab");
    const dash = read("dashboard/page.tsx");
    expect(dash).not.toContain("<NumbersTab");
    expect(dash).not.toContain("<AdsTab");
    for (const fold of ['"goals"', '"results"', '"runs"']) expect(dash).toContain(fold);
    expect(dash).not.toContain("<DashboardTabs");
  });
});
