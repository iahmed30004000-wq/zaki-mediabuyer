/**
 * «الرئيسية» (v7 · step 8): the cost cap of the decisions section, the lines it ends with, and where each thing lives — one home each, no second list of the same decisions.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/office" }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/server/bank-states", () => ({ loadBankCounts: async () => ({ rows: [], noCountry: 0, cut: false }) }));
vi.mock("@/components/home/home-sections", () => ({ HomeCardsSection: () => h("i", null, "S-cards"), RequestNotes: () => h("i", null, "S-notes"), SectionSkeleton: () => null, TodayLine: () => h("i", null, "S-today"), TopStatus: () => h("i", null, "S-status") }));
const who = vi.hoisted(() => ({ role: null as string | null }));
vi.mock("@/server/auth", () => ({ currentCaller: async () => (who.role ? { id: "u", role: who.role, demo: false } : null) }));

import { DecisionsSection, OfficeHome } from "@/components/home/office-home";
import type { InboxItem } from "@/core/inbox";
import { HOME_DECISIONS, resultsWaitingLine, seeAllWords, splitDecisions, todayLine } from "@/core/office-home";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const item = (n: number): InboxItem => ({ id: `approval:a${n}`, kind: "approval", domain: "ads", urgency: "orange", title: `قرار ${n}`, why: null, from: null, money: null, expiresAt: null, createdAt: "2026-12-13T08:00:00.000Z", actions: [{ key: "approve", label: "نفّذ" }, { key: "reject", label: "ارفض" }, { key: "later", label: "بعدين" }], demo: false } as unknown as InboxItem);

describe("how many cards, and the rest behind one «شوف الكل»", () => {
  it("draws at most HOME_DECISIONS cards and counts the rest with the whole number the site knows", () => {
    const items = Array.from({ length: 24 }, (_, i) => item(i));
    const r = splitDecisions(items, 40);
    expect(r.shown).toHaveLength(HOME_DECISIONS);
    expect(r.more).toBe(40 - HOME_DECISIONS);
    expect(splitDecisions(items.slice(0, 3), 3)).toEqual({ shown: items.slice(0, 3), more: 0 });
    expect(seeAllWords(40)).toBe("شوف الكل (40)");
  });
  it("the section draws the cards, one link to the rest, and says so when nothing waits", () => {
    const items = Array.from({ length: 9 }, (_, i) => item(i));
    const out = render(h(DecisionsSection, { items, count: 9 }));
    expect(out.match(/قرار \d/g)?.length).toBeGreaterThanOrEqual(HOME_DECISIONS);
    expect(out).not.toContain("قرار 5");
    expect(out).toContain("شوف الكل (9)");
    expect(out).toContain('href="/inbox"');
    const none = render(h(DecisionsSection, { items: [], count: 0 }));
    expect(none).toContain("ما في شي بانتظار قرارك ✓");
    expect(none).not.toContain("شوف الكل");
  });
});

describe("the lines", () => {
  it("«N نتيجة بانتظار قرارك» is drawn only for a known count above zero — never «0», never a guess", () => {
    expect(resultsWaitingLine(null)).toBeNull();
    expect(resultsWaitingLine(0)).toBeNull();
    expect(resultsWaitingLine(1)).toBe("نتيجة وحدة بانتظار قرارك");
    expect(resultsWaitingLine(4)).toBe("4 نتيجة بانتظار قرارك");
    const out = render(h(DecisionsSection, { items: [], count: 0, resultsWaiting: 4 }));
    expect(out).toContain("4 نتيجة بانتظار قرارك");
    expect(out).toContain('href="/tasks/results"');
    expect(render(h(DecisionsSection, { items: [], count: 0 }))).not.toContain("نتيجة");
  });
  it("today in one line: how many are coming and the first of them; nothing coming = no line", () => {
    expect(todayLine({ total: 0, lines: [] })).toBeNull();
    expect(todayLine({ total: 1, lines: [{ time: "09:30", name: "تقرير" }] })).toBe("اليوم بعد: «تقرير» الساعة 09:30");
    expect(todayLine({ total: 4, lines: [{ time: "09:30", name: "تقرير" }] })).toBe("اليوم بعد: 4 شغلات، أولها «تقرير» الساعة 09:30");
  });
});

describe("what each role is given on the home", () => {
  const home = async (role: string | null) => {
    who.role = role;
    return render(await OfficeHome({ items: [item(1)], count: 1 }));
  };
  it("a role with the decisions sees the cards, the status and today; one without the inbox sees no decisions section", async () => {
    for (const r of ["OWNER", "MANAGER", "ADS_MANAGER", "OPS_MANAGER"]) {
      const out = await home(r);
      expect(out, r).toContain("قرار 1");
      expect(out, r).toContain("S-status");
    }
    // the team lead and the viewer have no inbox: no decision cards, whatever the page read
    for (const r of ["TEAM_LEAD", "VIEWER", "MEMBER"]) expect(await home(r), r).not.toContain("قرار 1");
    // today in one line is for the roles that have tasks (the viewer has none)
    expect(await home("OWNER")).toContain("S-today");
    // the two cards of the night and the day are for the roles that read the ads
    expect(await home("OWNER")).toContain("S-cards");
    expect(await home("ADS_MANAGER")).toContain("S-cards");
    expect(await home("OPS_MANAGER")).not.toContain("S-cards");
    expect(await home("VIEWER")).not.toContain("S-today");
    expect(await home(null)).toBe("");
  });
});

describe("one home each", () => {
  it("the old requests, the problems and the two-sources flag, the status bar and the decisions are the office's; the dashboard no longer draws them", () => {
    const home = read("src/components/home/office-home.tsx");
    for (const s of ["<RequestNotes", "<TopStatus", "<DecisionsSection", "<TodayLine"]) expect(home, s).toContain(s);
    // D342: «شو صار امبارح بالليل» and «شو صار اليوم» are on the office home, and its bank is the NEW bank (not the sheets' table)
    expect(home).toContain("<HomeCardsSection");
    expect(home).toContain("loadBankCounts");
    expect(home).not.toContain("readBankView");
    expect(home).not.toContain("BankTableCard");
    expect(home).toContain("decisionsLine={false}");
    const dash = read("src/components/dashboard/dashboard-top.tsx");
    expect(dash).not.toContain("<RequestNotes");
    expect(dash).not.toContain("<TopStatus");
    expect(read("src/app/(app)/office/page.tsx")).toContain("<OfficeHome");
  });
  it("the office screen has the figure and the count in «مكتبك» but no list of the decisions", () => {
    const screen = read("src/lego/office/screen.tsx");
    expect(screen).not.toContain("queue2");
    expect(screen).not.toContain("QueueFigure");
  });
});
