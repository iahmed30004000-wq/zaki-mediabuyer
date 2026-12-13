/**
 * «لوحة التحكم» (LEGO PARITY · P4, rebuilt in D199): the FIRST screen is the status bar, «بانتظار قرارك», four small numbers and the next three moments, in that order; the rest is folded and not read until opened.
 * The async sections are stood in by markers: this holds the order, what a role is given, and the wiring of the page (nothing taken off it — everything moved into a fold).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/home/home-sections", () => ({
  TopStatus: () => h("i", null, "S-status"),
  NumbersSection: ({ plan }: { plan: { numbersHref: string | null } }) => h("i", null, `S-numbers:${plan.numbersHref}`),
  HomeCardsSection: () => h("i", null, "S-homecards"),
  UpcomingSection: () => h("i", null, "S-upcoming"),
  ResultsSection: () => h("i", null, "S-results"),
  SectionSkeleton: () => h("i", null, "S-skel"),
  RequestNotes: () => null,
}));
vi.mock("@/components/home/morning-card", () => ({ MorningCard: () => h("i", null, "S-morning") }));

import { DashboardTop } from "@/components/dashboard/dashboard-top";
import { homePlan } from "@/core/home";

const top = (role: Parameters<typeof homePlan>[0], morning: unknown = null) => render(h(DashboardTop, { plan: homePlan(role), morning: morning as never }));
const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("the first screen of the dashboard", () => {
  it("draws «اللي صار أمس وبالليل», the four numbers, then the next moments — and nothing else: the status bar and the decisions are the home's now (step 8)", () => {
    const html = top("OWNER");
    expect(html).not.toContain("S-status");
    const at = ["S-homecards", "S-numbers:", "S-upcoming"].map((s) => html.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).not.toContain("S-results");
    expect(html).not.toContain("S-goals");
  });

  it("does not draw «كل الأرقام» (the folded numbers are right under it) and has the morning card first, only when there is one", () => {
    expect(top("OWNER")).toContain("S-numbers:null");
    expect(top("OWNER")).not.toContain("S-morning");
    const html = top("OWNER", { to: "x" });
    expect(html.indexOf("S-morning")).toBeLessThan(html.indexOf("S-homecards"));
  });

  it("gives a role only the sections whose screens it may open (no tasks: no «الجاي اليوم»)", () => {
    const html = top("VIEWER");
    expect(html).toContain("S-numbers:");
    expect(html).not.toContain("S-upcoming");
  });
});

describe("the page", () => {
  const src = read("src/app/(app)/dashboard/page.tsx");

  it("puts the first screen first and every other section in a fold under it; the numbers and the ads are pages of their own now (step 7, D266)", () => {
    const at = ["<DashboardTop", "<GoalsSection", "<ResultsSection", "<RunsSection"].map((s) => src.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(src.match(/<Fold /g)).toHaveLength(3);
    expect(src).not.toContain("<NumbersTab");
    expect(src).not.toContain("<AdsTab");
  });

  it("no inner tab bar any more (no tab inside a tab): the two screens are folds", () => {
    expect(src).not.toContain("DashboardTabs");
  });

  it("the goals are drawn once, not again inside the numbers fold", () => {
    expect(read("src/components/dashboard/numbers-tab.tsx")).not.toContain("GoalsSection");
  });

  it("a shut fold is never rendered: its content is only inside `open &&`", () => {
    const fold = read("src/components/dashboard/fold.tsx");
    expect(fold).toMatch(/\{open \? \(/);
    expect(fold.indexOf("{children}")).toBeGreaterThan(fold.indexOf("{open ? ("));
  });

  it("the status bar and the decisions line are sections of the sections file, drawn by the office page (step 8), no longer by the dashboard", () => {
    const sections = read("src/components/home/home-sections.tsx");
    expect(sections).toContain('aria-label="شو بدّه انتباهك"');
    expect(sections).toContain('aria-label="بانتظار قرارك"');
  });
});
