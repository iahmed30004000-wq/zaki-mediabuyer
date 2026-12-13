/**
 * LEGO PARITY · P2 — the navigation and the routes: المكتب · المهام · ＋ · القواعد · لوحة التحكم. What is held: the bar's order and icons, the office holds the office and the decisions (and «المهام» does not),
 * the rules page lives at /rules, the dashboard holds its two screens as folds (D199), and the exact roots redirect while the deeper pages keep their addresses (D114).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLACES, placesFor } from "@/lib/nav";
import { ROLES, ROLE_PLACES, ROLE_START, canOpenPath } from "@/core/roles";

const APP = path.resolve(__dirname, "../src/app/(app)");
const read = (rel: string) => readFileSync(path.join(APP, rel), "utf8");

describe("the bar and the side menu (one list)", () => {
  it("is المكتب · المهام · القواعد · لوحة التحكم, with the «＋» in the middle (the bar puts it after the first half)", () => {
    const keys = placesFor(ROLE_PLACES.OWNER).map((p) => p.label);
    expect(keys).toEqual(["المكتب", "المهام", "القواعد", "لوحة التحكم"]);
    const middle = Math.ceil(keys.length / 2);
    expect(keys.slice(0, middle)).toEqual(["المكتب", "المهام"]);
    expect(keys.slice(middle)).toEqual(["القواعد", "لوحة التحكم"]);
    for (const p of PLACES) expect(p.icon).toBeTruthy();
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

  it("the old home page is gone (it is a redirect to the office) and the dashboard holds the numbers and the ads screens", () => {
    expect(() => read("page.tsx")).toThrow();
    const dash = read("dashboard/page.tsx");
    expect(dash).toContain("<NumbersTab");
    expect(dash).toContain("<AdsTab");
    // D199: the two screens are folds now (the old tab bar is gone: no tab inside a tab)
    expect(dash).toContain('"numbers"');
    expect(dash).not.toContain("<DashboardTabs");
  });
});
