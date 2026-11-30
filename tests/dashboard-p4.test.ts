/**
 * LEGO PARITY · P4 — «لوحة التحكم»: the sections of the old home on top, in the old order (ناطرين قرارك · الأهداف · وين كنا وكيف صرنا · الجاي اليوم · آخر النتائج), then the inner tabs «الأرقام» ·
 * «الإعلانات» holding the numbers screen and the ads screen unchanged. The async sections are stood in by markers: this holds the order, what a role is given, and the wiring of the page.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/home/home-sections", () => ({
  NeedsSection: () => h("i", null, "S-needs"),
  NumbersSection: ({ plan }: { plan: { numbersHref: string | null } }) => h("i", null, `S-numbers:${plan.numbersHref}`),
  UpcomingSection: () => h("i", null, "S-upcoming"),
  ResultsSection: () => h("i", null, "S-results"),
  SectionSkeleton: () => h("i", null, "S-skel"),
}));
vi.mock("@/components/goals/goals-section", () => ({ GoalsSection: ({ where }: { where: string }) => h("i", null, `S-goals:${where}`) }));
vi.mock("@/components/home/morning-card", () => ({ MorningCard: () => h("i", null, "S-morning") }));

import { DashboardTop } from "@/components/dashboard/dashboard-top";
import { homePlan } from "@/core/home";

const top = (role: Parameters<typeof homePlan>[0], morning: unknown = null) => render(h(DashboardTop, { plan: homePlan(role), morning: morning as never }));
const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("the top of the dashboard", () => {
  it("draws the five sections in the order of the old home", () => {
    const html = top("OWNER");
    const at = ["S-needs", "S-goals:home", "S-numbers:", "S-upcoming", "S-results"].map((s) => html.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("does not draw «كل الأرقام» (the numbers are the tab right under it) and has the morning card first, only when there is one", () => {
    expect(top("OWNER")).toContain("S-numbers:null");
    expect(top("OWNER")).not.toContain("S-morning");
    const html = top("OWNER", { to: "x" });
    expect(html.indexOf("S-morning")).toBeLessThan(html.indexOf("S-needs"));
  });

  it("gives a role only the sections whose screens it may open (no tasks: no «الجاي اليوم» and no results)", () => {
    const html = top("VIEWER");
    expect(html).toContain("S-needs");
    expect(html).toContain("S-numbers:");
    expect(html).not.toContain("S-upcoming");
    expect(html).not.toContain("S-results");
  });
});

describe("the page", () => {
  it("puts the top first and the inner tabs under it, with the numbers screen and the ads screen as they were", () => {
    const src = read("src/app/(app)/dashboard/page.tsx");
    expect(src.indexOf("<DashboardTop")).toBeLessThan(src.indexOf("<DashboardTabs"));
    expect(src).toContain("<NumbersTab");
    expect(src).toContain("<AdsTab");
    // the numbers tab is the default
    expect(src).toMatch(/search\.tab === "ads" \? \(mayAds \? "ads" : "numbers"\) : mayNumbers \? "numbers" : "ads"/);
  });

  it("the goals are drawn once (on top), not again inside the numbers tab", () => {
    expect(read("src/components/dashboard/numbers-tab.tsx")).not.toContain("GoalsSection");
  });

  it("the first section is called «ناطرين قرارك» (the mockup's word)", () => {
    expect(read("src/components/home/home-sections.tsx")).toContain('aria-label="ناطرين قرارك"');
  });
});
