/** D366 · the ads page tidied: the default view (what runs and spent), the pages of ten, the lines said once, the cost per product with no row named «—». */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined }), usePathname: () => "/ads", useSearchParams: () => new URLSearchParams("") }));

import { DEFAULT_PER_PAGE, defaultView, pageOfQuery, paged, sanitizePerPage } from "@/core/ad-groups-page";
import { totalsOf, type GroupCard, type GroupView } from "@/core/ad-groups";
import { NoticeBars, Pager, StoppedToggle } from "@/components/ads/groups/group-list-bars";
import { GroupsView } from "@/components/ads/groups/groups-view";

const card = (id: string, o: Partial<GroupCard> = {}): GroupCard => ({
  id, account: "act_1", market: "SY", campaignId: "c", campaignName: "حملة", name: { product: "حرير", page: "SP", asNumber: null, startDay: null }, rawName: id, productCode: "KAM01", status: "ACTIVE" as never, running: true,
  spend: 10, budget: 5, orders: 2, costPerOrder: 5, clicks: 1, impressions: 1, confirmed: 1, delivered: 0, profit: 1, verdict: null, canScale: false, videos: [], ...o,
} as unknown as GroupCard);

describe("what shows by default", () => {
  it("only the groups that RUN and spent; the stopped ones and the ones that spent nothing are counted behind the button", () => {
    const list = [card("a"), card("b", { running: false }), card("c", { spend: 0 }), card("d", { spend: null }), card("e")];
    const v = defaultView(list, { state: "all", showAll: false });
    expect(v.shown.map((g) => g.id)).toEqual(["a", "e"]);
    expect(v.kept).toBe(3);
  });
  it("a pinned group stays in front of the person whatever its state", () => {
    const list = [card("a"), card("b", { running: false }), card("c", { running: false })];
    expect(defaultView(list, { state: "all", showAll: false, pinned: ["b"] }).shown.map((g) => g.id)).toEqual(["a", "b"]);
  });
  it("a state picked on purpose, or the button, shows everything the filters pass", () => {
    const list = [card("a"), card("b", { running: false })];
    expect(defaultView(list, { state: "stopped", showAll: false })).toMatchObject({ kept: 0 });
    expect(defaultView(list, { state: "all", showAll: true }).shown.length).toBe(2);
  });
});

describe("the pages", () => {
  it("ten to a page to start; the owner's number from 3 to 50; a page past the end is the last; nothing is lost", () => {
    expect(DEFAULT_PER_PAGE).toBe(10);
    expect(sanitizePerPage(undefined)).toBe(10);
    expect(sanitizePerPage(25)).toBe(25);
    expect(sanitizePerPage(2)).toBe(10);
    const list = Array.from({ length: 23 }, (_, i) => i);
    const p1 = paged(list, 1, 10);
    expect(p1).toMatchObject({ page: 1, pages: 3, total: 23 });
    expect(p1.rows.length).toBe(10);
    expect(paged(list, 3, 10).rows).toEqual([20, 21, 22]);
    expect(paged(list, 99, 10).page).toBe(3);
    expect(paged([], 1, 10)).toMatchObject({ page: 1, pages: 1, rows: [] });
    expect(pageOfQuery("2")).toBe(2);
    for (const bad of [undefined, "0", "-1", "x", "99999"]) expect(pageOfQuery(bad)).toBeGreaterThanOrEqual(1);
  });
  it("the pager says «page n of m», is off at the ends, and is absent for one page", () => {
    const out = render(h(Pager, { page: 2, pages: 5, total: 47 }));
    expect(out).toContain("السابق");
    expect(out).toContain("التالي");
    expect(out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("صفحة 2 من 5");
    expect(render(h(Pager, { page: 1, pages: 1, total: 4 }))).toBe("");
    expect(render(h(Pager, { page: 1, pages: 3, total: 30 }))).toMatch(/disabled=""[^>]*>السابق/);
  });
  it("«اعرض الموقوفة (n)» with the count, «خبّي الموقوفة» once pressed, nothing when there is nothing behind it", () => {
    expect(render(h(StoppedToggle, { kept: 4, showAll: false }))).toContain("اعرض الموقوفة (4)");
    expect(render(h(StoppedToggle, { kept: 0, showAll: true }))).toContain("خبّي الموقوفة");
    expect(render(h(StoppedToggle, { kept: 0, showAll: false }))).toBe("");
  });
});

const view = (o: Partial<GroupView> = {}): GroupView => ({ ...card("x"), accountName: null, readOnly: null, lastRaiseBefore: null, metaUrl: null, canResume: true, dollars: true, pinned: false, ...o } as unknown as GroupView);

describe("the lines said once", () => {
  it("one bar for the read-only accounts (each named once, however many cards) and one for the groups stopped from outside; no bar when neither applies", () => {
    const out = render(h(NoticeBars, { groups: [view({ readOnly: "كيوان 3" }), view({ readOnly: "كيوان 3" }), view({ running: false, canResume: false })] }));
    const t = out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect((t.match(/كيوان 3/g) ?? []).length).toBe(1);
    expect(t).toContain("الأزرار مطفية");
    expect(t).toContain("موقوفة من برّا الموقع");
    expect(render(h(NoticeBars, { groups: [view()] }))).toBe("");
  });
});

describe("nothing running", () => {
  it("when every group is stopped (or spent nothing) the page says so AND still offers «اعرض الموقوفة (n)» — never a dead end", () => {
    const out = render(h(GroupsView, { groups: [], hidden: [], pinnedAll: [], days: 3, page: 1, pages: 1, total: 0, stoppedKept: 3, showAll: false }));
    const t = out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(t).toContain("ما في مجموعات");
    expect(t).toContain("اعرض الموقوفة (3)");
  });
  it("the read-only accounts of the whole list are named on every page; several accounts read in the plural", () => {
    const one = render(h(NoticeBars, { groups: [view()], readOnlyNames: ["كيوان 3"] }));
    expect(one).toContain("كيوان 3");
    const two = render(h(NoticeBars, { groups: [view()], readOnlyNames: ["كيوان 3", "كيوان 7"] })).replace(/<[^>]+>/g, " ");
    expect(two).toContain("صلاحيتها");
  });
});

describe("the cost of each product", () => {
  it("a group with no product code takes the product its campaign's name says, else «بلا منتج» — never a row named «—»", () => {
    const t = totalsOf([card("a", { productCode: null, campaignName: "KamaaEye SY عام" } as never), card("b", { productCode: null, campaignName: "حملة 12" } as never)], new Map());
    const names = t.perProduct.map((p) => p.name);
    expect(names).not.toContain("—");
    expect(names).toContain("بلا منتج");
  });
});

describe("the wiring", () => {
  it("the screen cuts the list by the default view and the page; the numbers on top stand on everything the filters pass; the page size is the owner's", () => {
    const src = readFileSync("src/components/ads/groups/ad-groups-screen.tsx", "utf8");
    expect(src).toContain("defaultView(filtered");
    expect(src).toContain("paged(orderGroups(view.shown");
    expect(src).toContain("totalsOf(filtered, names)");
    expect(readFileSync("src/components/ads/groups/cards-panel.tsx", "utf8")).toContain("perPage");
  });
  it("the «ليش؟» is as wide as the phone and its badge never breaks a letter at a time", () => {
    const num = readFileSync("src/components/mb/num.tsx", "utf8");
    expect(num).toContain("max-md:fixed max-md:inset-x-3");
    expect(num).toContain("whitespace-nowrap");
  });
});
