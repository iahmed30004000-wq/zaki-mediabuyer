/** D356 · the ads page as the owner drew it: a card per ad set, the badges and the four numbers, a closed arrow, a stopped group on one line, buttons off for a «قراءة» account with the reason, the log of three levels. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }), usePathname: () => "/ads", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));

import { GroupCard, type GroupActions } from "@/components/ads/groups/group-card";
import { GroupFiltersBar } from "@/components/ads/groups/group-filters";
import { CardsPanel } from "@/components/ads/groups/cards-panel";
import { NO_GROUP_FILTERS, DEFAULT_CARDS, type GroupView } from "@/core/ad-groups";
import { logOf } from "@/core/ads-history";
import { seriesOf } from "@/core/ads-series";

const g = (o: Partial<GroupView> = {}): GroupView => ({
  id: "9988776655", account: "act_12345", market: "SY", campaignId: "c1", campaignName: "Camp", name: { product: "حرير", page: "SP", asNumber: "03", startDay: "2026-12-10" }, rawName: "AS03 SY", productCode: "AAA", status: "active", running: true,
  spend: 100, budget: 20, orders: 40, costPerOrder: 2.5, clicks: 400, impressions: 9000, confirmed: 30, delivered: 20, profit: 30, verdict: "success", canScale: true,
  videos: [{ id: "111111", label: "V10", running: true, spend: 60, since: { cost: 4.5, result: "fail" }, recent: { cost: 2.5, result: "success" }, trend: "down", unfair: null, canResume: true }],
  accountName: "كيوان 3", readOnly: null, lastRaiseBefore: 15, canResume: true, dollars: true, metaUrl: "https://adsmanager.facebook.com/adsmanager/manage/adsets?act=12345&selected_adset_ids=9988776655", pinned: false, ...o,
});
const a: GroupActions = { toggle: () => undefined, budget: () => undefined, hide: () => undefined, pin: () => undefined, log: () => undefined, chart: () => undefined, copy: () => undefined, build: () => undefined, compare: () => undefined, rename: () => undefined, setProduct: () => undefined };
const card = (gv: GroupView, open = false, extra: Partial<Parameters<typeof GroupCard>[0]> = {}) => render(h(GroupCard, { g: gv, days: 3, open, onOpen: () => undefined, a, hidden: false, busy: false, ...extra }));
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the group card", () => {
  it("closed: the coloured side line, the name (product · page · AS · start day), the two badges, the four numbers and the stop button — nothing else", () => {
    const out = card(g());
    expect(out).toContain("border-s-ok");
    const t = text(out);
    for (const w of ["حرير · صفحة SP", "AS03", "بدأت 10/12/2026", "ناجحة", "شغّالة", "صرفت", "الميزانية", "جابت", "تكلفة الطلب", "وقّف"]) expect(t).toContain(w);
    expect(t).not.toContain("كبّر الميزانية");
    expect(out).toContain('aria-expanded="false"');
  });
  it("a failure is red, a group with no verdict has no badge of it", () => {
    expect(card(g({ verdict: "fail" }))).toContain("border-s-danger");
    expect(text(card(g({ verdict: null })))).not.toMatch(/ناجحة|فاشلة/);
  });
  it("a stopped group is one short line: spent and brought, a «شغّل» button, no four-number grid", () => {
    const t = text(card(g({ running: false, status: "paused", verdict: "fail" })));
    expect(t).toContain("موقوفة");
    expect(t).toContain("شغّل");
    expect(t).not.toContain("الميزانية");
  });
  it("open: raise by % or $ with the new budget SHOWN, the way back to the budget before the last raise, the log, the chart, hide, the detail numbers and the videos (each on one line with its two results and an arrow)", () => {
    const t = text(card(g(), true));
    for (const w of ["كبّر الميزانية", "الميزانية هلق 20$", "رجّع للميزانية قبل آخر تكبير (15$)", "السجل", "رسم", "خبّي", "كليكات", "ظهور", "مؤكد", "مسلّم", "الفيديوهات (1)", "V10", "من أول ما نزل", "آخر 3 أيام (تقدير من البكسل)", "فاشل", "ناجح"]) expect(t).toContain(w);
    expect(card(g(), true)).toContain("التكلفة عم تنزل");
  });
  it("a stopped group the site cannot undo says to start it in Meta, with no «شغّل» that would fail; one it can undo has the button", () => {
    const out = card(g({ running: false, status: "paused", canResume: false }));
    // the sentence is said ONCE above the list (NoticeBars); the card keeps a small icon that opens the group in Meta
    expect(text(out)).not.toContain("موقوفة من برّا الموقع: شغّلها من ميتا");
    expect(out).toContain('aria-label="موقوفة من برّا الموقع: افتحها بميتا"');
    expect(text(out)).not.toContain("شغّل هالمجموعة");
    expect(card(g({ running: false, status: "paused", canResume: true }))).toContain("شغّل");
  });
  it("a «قراءة» account: every button that writes is off and the line says where the owner opens it", () => {
    const out = card(g({ readOnly: "كيوان 3" }), true);
    // the card keeps a lock icon (its reason is its label); the line itself is said once above the list
    expect(out).toContain("صلاحيتو «قراءة»");
    expect(out).toContain("/settings/connections#account-permissions");
    expect((out.match(/disabled=""/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("a number nobody knows is «—», never zero", () => {
    const out = text(card(g({ spend: null, orders: null, costPerOrder: null, budget: null })));
    expect(out).toContain("—");
  });
});

describe("the filters and the small cards", () => {
  it("dropdowns in two rows: the account (everyone + each by name), the country, the product, the state, the verdict, the campaign, and one button to clear", () => {
    const out = text(render(h(GroupFiltersBar, { f: NO_GROUP_FILTERS, o: { accounts: [{ metaId: "act_12345", name: "كيوان 3" }], products: [{ code: "AAA", name: "حرير" }], campaigns: [{ id: "c1", name: "Camp" }] }, count: 3 })));
    for (const w of ["كل الحسابات", "كيوان 3", "كل المنتجات", "حرير", "شغّالة", "موقوفة", "مخفية", "ناجحة", "فاشلة", "فلاتر أكتر", "مسح الفلاتر", "3 مجموعة"]) expect(out).toContain(w);
  });
  it("the five small cards of the design, with «عدّل البطاقات»", () => {
    const out = text(render(h(CardsPanel, { cards: [...DEFAULT_CARDS], totals: { spend: 150, orders: 50, costPerOrder: 3, profit: -20, budget: 40, clicks: 400, perProduct: [{ code: "AAA", name: "حرير", spend: 150, orders: 50, cost: 3 }] }, perPage: 10 })));
    for (const w of ["الصرف", "الطلبات المؤكدة", "تكلفة الطلب", "الربح / الخسارة", "التكلفة لكل منتج", "حرير", "عدّل البطاقات"]) expect(out).toContain(w);
  });
});

describe("the log and the chart", () => {
  const d = (s: string) => new Date(`${s}T10:00:00Z`);
  it("the log lists raises, returns, stops and starts in time order with who and why", () => {
    const ev = logOf([
      { at: d("2026-12-10"), op: "pause", target: "مجموعة", why: "وقف يدوي", source: "user", by: "أحمد", before: null, after: null },
      { at: d("2026-12-08"), op: "set_budget", target: "مجموعة", why: "x", source: "rule", by: "scale", before: 20, after: 25 },
      { at: d("2026-12-09"), op: "set_budget", target: "مجموعة", why: "x", source: "user", by: null, before: 25, after: 20 },
    ]);
    expect(ev.map((e) => e.kind)).toEqual(["raised", "lowered", "stopped"]);
    expect(ev[0]!.text).toBe("كبّر ميزانية «مجموعة»: 20$ ← 25$ — قاعدة بالموقع (scale)");
    expect(ev[2]!.text).toBe("وقف «مجموعة» — بإيد شخص (أحمد): وقف يدوي");
  });
  it("the chart's line has a gap (null) for a day with no row, never a zero", () => {
    const s = seriesOf("2026-12-16", 3, [{ day: "2026-12-16", spend: 10, purchases: 2 }, { day: "2026-12-14", spend: 5, purchases: 1 }]);
    expect(s).toEqual([{ day: "2026-12-14", spend: 5, purchases: 1 }, { day: "2026-12-15", spend: null, purchases: null }, { day: "2026-12-16", spend: 10, purchases: 2 }]);
  });
});

describe("the page's wiring", () => {
  it("/ads is the cards; the older table is one link away; the page has no table", () => {
    expect(readFileSync("src/components/dashboard/ads-tab.tsx", "utf8")).toContain('searchParams.view === "table" ? <AdsScreen');
    const screen = readFileSync("src/components/ads/groups/ad-groups-screen.tsx", "utf8");
    expect(screen).toContain("/ads?view=table");
    // the days sit in the ONE bar (D370), not in a header of their own
    expect(readFileSync("src/components/ads/groups/group-filters.tsx", "utf8")).toContain("DateRangeFilter");
    expect(screen).toContain("getSetting(\"ads.results\")");
  });
});
