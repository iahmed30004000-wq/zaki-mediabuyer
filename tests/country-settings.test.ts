/**
 * T11 · D184, PR 7: the settings that are for every country at once are named «عام» (connections, team, the Telegram topics under the notifications, countries and stores), the settings home groups them, and every screen
 * that PR 1–6 changed has its guide card («شو هاي الصفحة» · «الخطوة الجاية» · «فرجيني») saying so. No fifth place, no third level.
 */
import { describe, expect, it } from "vitest";
import { ADVANCED_PAGES, SETTINGS_PAGES, isGeneralSettings, settingsGroups } from "@/lib/settings-nav";
import { PAGE_GUIDE } from "@/lib/guide";
import { ALL_PLACES, PLACES } from "@/lib/nav";

describe("the settings that are «عام»", () => {
  it("connections, team, notifications (the topics), countries and stores are general; the rest are not", () => {
    for (const path of ["/settings/connections", "/settings/team", "/settings/notifications", "/settings/advanced/places", "/settings/advanced/telegram"]) expect(isGeneralSettings(path)).toBe(true);
    expect(isGeneralSettings("/settings/advanced/places/")).toBe(true);
    for (const path of ["/settings", "/rules", "/settings/products", "/settings/look", "/settings/advanced", "/settings/advanced/customize", "/tasks"]) expect(isGeneralSettings(path)).toBe(false);
  });

  it("the settings home has two groups: the general ones first (countries and stores too, from «متقدّم»), then the rest; nothing is lost", () => {
    const g = settingsGroups();
    expect(g.general.map((p) => p.href)).toEqual(["/settings/connections", "/settings/team", "/settings/notifications", "/settings/advanced/places", "/settings/advanced/telegram"]);
    expect(g.rest.map((p) => p.href)).toEqual(["/rules", "/settings/products", "/settings/look", "/settings/advanced"]);
    // every page of the home is still in one of the two groups; «متقدّم» still holds countries and stores
    for (const p of SETTINGS_PAGES) expect([...g.general, ...g.rest].map((x) => x.href)).toContain(p.href);
    expect(ADVANCED_PAGES.map((p) => p.href)).toContain("/settings/advanced/places");
  });

  it("still four places for every day (and two under «المزيد») and the settings: general is a label, not a place or a tab", () => {
    expect(PLACES).toHaveLength(4);
    expect(ALL_PLACES.flatMap((p) => p.tabs.map((t) => t.label))).not.toContain("عام");
  });
});

describe("the guide card of every changed screen", () => {
  it("every place and the decisions list tell about the header's country; the ones with a «بدها تحديد بلد» strip tell about it", () => {
    for (const key of ["office", "inbox", "tasks", "rules", "results", "ads", "numbers", "settings"] as const) expect(PAGE_GUIDE[key].tour.map((s) => s.target)).toContain("country");
    for (const key of ["office", "inbox", "tasks", "rules", "results", "ads", "numbers"] as const) expect(PAGE_GUIDE[key].tour.map((s) => s.target)).toContain("unplaced");
  });

  it("the settings guide says what is «عام» and every card still has its three parts, in plain words", () => {
    const settings = PAGE_GUIDE.settings;
    expect(settings.tour.find((s) => s.target === "general")?.text).toContain("عام");
    expect(settings.what).toContain("عام");
    for (const g of Object.values(PAGE_GUIDE)) {
      expect(g.what.length).toBeGreaterThan(10);
      expect(g.next.length).toBeGreaterThan(10);
      expect(g.tour.length).toBeGreaterThan(0);
      for (const step of g.tour) expect(`${step.title} ${step.text}`).not.toMatch(/MCP|webhook|Coolify|cron|token|ورك فلو|طابور/i);
    }
  });
});
