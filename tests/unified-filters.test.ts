/** D370 · the ONE bar of the three ads tabs: the same rows in the same order, counts that say what pressing a button shows, a faded button for 0, «مسح الفلاتر» always there, and the last filter remembered per person. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }), usePathname: () => "/ads", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));

import { FilterBar } from "@/components/ui/filter-bar";
import { AdsFilterBar } from "@/components/ads/ads-filter-bar";
import { FILTER_KEYS, lastQueryOf, sanitizeLast, shouldRestore } from "@/core/last-filters";
import { NO_GROUP_FILTERS, groupBarCounts, groupSortOf, orderGroups, type GroupCard } from "@/core/ad-groups";
import { NO_FILTERS, activeCount, barCountsOf, cardsFor, filtersOf, stateOf, verdictOf, type BankCard } from "@/core/bank-page";

const text = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const card = (o: Partial<BankCard>): BankCard => ({ id: "c", number: "V1", name: "n", product: "AAA", productName: "حرير", country: "SY", day: "2026-12-10", maker: "muse", status: "new", statusWord: "جديد", tone: "plain", previewUrl: null, openUrl: null, script: null, uses: null, orders: null, spendUsd: null, costPerOrder: null, run: null, uploaded: false, hook: null, hooksAsked: false, adset: null, page: null, firstRunDay: null, trend: [], tired: false, ...o });

describe("the bar", () => {
  const noop = () => undefined;
  it("dropdowns first, then a row per kind of filter with its counts, the count line and «مسح الفلاتر» — always", () => {
    const out = text(render(h(FilterBar, { selects: [{ key: "p", label: "المنتج", value: "all", options: [{ value: "all", label: "كل المنتجات" }], onChange: noop }], rows: [{ key: "v", label: "الحكم", value: "success", onPick: noop, choices: [{ value: "success", label: "ناجح", count: 4, tone: "ok" }, { value: "failed", label: "فاشل", count: 0, tone: "danger" }] }], shown: 110, noun: "فيديو", active: 0, onClear: noop })));
    for (const w of ["كل المنتجات", "الحكم", "ناجح 4", "فاشل 0", "110 فيديو", "مسح الفلاتر"]) expect(out).toContain(w);
  });
  it("a pressed button is marked, a button with a count of 0 is faded, and the count of filters on is said", () => {
    const html = render(h(FilterBar, { selects: [], rows: [{ key: "v", label: "الحكم", value: "success", onPick: noop, choices: [{ value: "success", label: "ناجح", count: 4 }, { value: "failed", label: "فاشل", count: 0 }] }], shown: 4, noun: "فيديو", active: 2, onClear: noop }));
    expect(html).toMatch(/aria-pressed="true"[^>]*>ناجح/);
    expect(html).toMatch(/border-dashed[^>]*>فاشل/);
    expect(text(html)).toContain("مسح الفلاتر (2)");
  });
  it("the tests tab and the older table have the account as a DROPDOWN (not a row of buttons) and «مسح الفلاتر»", () => {
    const out = text(render(h(AdsFilterBar, { accounts: [{ value: "act_1", label: "كيوان 3 · قراءة (4)" }], account: null, shown: 3, noun: "اختبار", tests: { value: "all", counts: { running: 2, done: 1, stopped: 0, planned: 0 } } })));
    for (const w of ["كل الحسابات", "كيوان 3 · قراءة (4)", "شغّال 2", "خلص 1", "3 اختبار", "مسح الفلاتر"]) expect(out).toContain(w);
  });
});

describe("the bank's counts say what pressing a button would show", () => {
  const cards = [card({ id: "a", status: "success", maker: "muse", run: "stopped", uses: 2 }), card({ id: "b", status: "failed", maker: "shabab", uses: 1 }), card({ id: "c", status: "in_ad", run: "running", maker: null }), card({ id: "d", status: "new", maker: "test" })];
  it("each row counts under every OTHER filter, and «غيرهم» is the videos nobody of the two made", () => {
    const f = { ...NO_FILTERS, verdict: "success" as const };
    const bar = barCountsOf(cards, f);
    // the verdict row ignores its own filter; the others hold it
    expect(bar.verdict).toEqual({ success: 1, even: 0, wronged: 0, failed: 1, pending: 2 });
    expect(bar.section).toEqual({ all: 1, muse: 1, shabab: 0, other: 0 });
    expect(barCountsOf(cards, NO_FILTERS).section).toEqual({ all: 4, muse: 1, shabab: 1, other: 2 });
  });
  it("«لسا ما انحكم» is new or in an ad; the state row follows the one badge", () => {
    expect(cards.map((c) => verdictOf(c))).toEqual(["success", "failed", "pending", "pending"]);
    expect(cardsFor(cards, { ...NO_FILTERS, verdict: "pending" }).map((c) => c.id).sort()).toEqual(["c", "d"]);
    expect(cardsFor(cards, { ...NO_FILTERS, badge: "running" }).map((c) => c.id)).toEqual(["c"]);
    expect(cardsFor(cards, { ...NO_FILTERS, section: "other" }).map((c) => c.id).sort()).toEqual(["c", "d"]);
  });
  it("the address says the new filters and junk is «all»; the count on «مسح الفلاتر» counts every one that is on", () => {
    expect(filtersOf({ vd: "pending", bd: "stopped", section: "other" })).toMatchObject({ verdict: "pending", badge: "stopped", section: "other" });
    expect(filtersOf({ vd: "x", bd: "y" })).toMatchObject({ verdict: "all", badge: "all" });
    expect(activeCount(NO_FILTERS)).toBe(0);
    expect(activeCount({ ...NO_FILTERS, product: "AAA", verdict: "success", badge: "running", section: "muse", cost: "lt3" })).toBe(5);
  });
});

describe("the state row does not depend on the verdict, and old addresses read as the bar's buttons", () => {
  it("a running success is «running» in the state row (and «ناجح» in the verdict row); a failed stopped video is «stopped»", () => {
    expect(stateOf(card({ status: "success", run: "running", uses: 2 }))).toBe("running");
    expect(stateOf(card({ status: "failed", uses: 1 }))).toBe("stopped");
    expect(stateOf(card({ status: "success", uploaded: true, uses: 0 }))).toBe("uploaded_unused");
    expect(stateOf(card({ uploaded: false }))).toBe("not_uploaded");
    expect(stateOf(card({ uploaded: null }))).toBeNull();
    const cards = [card({ id: "a", status: "failed", uses: 1 }), card({ id: "b", status: "success", run: "running", uses: 2 }), card({ id: "c", status: "new", uploaded: false })];
    expect(barCountsOf(cards, NO_FILTERS).badge).toEqual({ running: 1, stopped: 1, uploaded_unused: 0, not_uploaded: 1 });
    expect(cardsFor(cards, { ...NO_FILTERS, badge: "stopped" }).map((c) => c.id)).toEqual(["a"]);
  });
  it("`status=`, `run=`, `up=no` and the old ready filters of a saved link become the buttons that say the same, so nothing is on that the bar does not show", () => {
    expect(filtersOf({ status: "failed" })).toMatchObject({ verdict: "failed", status: "all" });
    expect(filtersOf({ status: "new" })).toMatchObject({ verdict: "pending" });
    expect(filtersOf({ preset: "wronged" })).toMatchObject({ verdict: "wronged", preset: "all" });
    expect(filtersOf({ preset: "unuploaded" })).toMatchObject({ badge: "not_uploaded", preset: "all" });
    expect(filtersOf({ run: "stopped", up: "no" })).toMatchObject({ badge: "stopped", run: "all" });
    expect(filtersOf({ preset: "needHooks" })).toMatchObject({ preset: "needHooks" });
    // an explicit button wins over an old part
    expect(filtersOf({ vd: "success", status: "failed" })).toMatchObject({ verdict: "success" });
  });
});

describe("the campaigns' counts and sort", () => {
  const g = (o: Partial<GroupCard>): GroupCard => ({ id: "x", account: "act_1", market: "SY", campaignId: "c", campaignName: "C", name: { product: null, page: null, asNumber: null, startDay: null }, rawName: "r", productCode: null, status: "ACTIVE", running: true, budget: null, spend: null, orders: null, costPerOrder: null, clicks: null, impressions: null, confirmed: null, delivered: null, profit: null, verdict: null, canScale: false, videos: [], ...o }) as GroupCard;
  const groups = [g({ id: "a", verdict: "success", running: true, spend: 10, orders: 5, costPerOrder: 2, name: { product: null, page: null, asNumber: null, startDay: "2026-12-01" } }), g({ id: "b", verdict: "fail", running: false, spend: 30, orders: 9, costPerOrder: 5, name: { product: null, page: null, asNumber: null, startDay: "2026-12-05" } }), g({ id: "c", verdict: null, running: true, spend: 20, orders: null, costPerOrder: null })];
  it("verdict and state counts hold the other filters, the hidden are counted apart", () => {
    const c = groupBarCounts(groups, { ...NO_GROUP_FILTERS, state: "running" }, new Set(["c"]));
    expect(c.verdict).toEqual({ success: 1, fail: 0, none: 0 });
    expect(c.state).toEqual({ running: 1, stopped: 1, hidden: 1 });
  });
  it("the sort: spend is what the page always did; a missing number is last, never a zero", () => {
    expect(orderGroups(groups, []).map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(orderGroups(groups, [], "orders").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(orderGroups(groups, [], "cost").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(orderGroups(groups, [], "newest").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(groupSortOf("zzz")).toBe("spend");
    expect(groupSortOf("cost")).toBe("cost");
  });
});

describe("the last filter is remembered, per tab, per person", () => {
  it("keeps only the tab's own parts and plain short values", () => {
    expect(lastQueryOf("bank", { product: "AAA", vd: "success", view: "table", limit: "40", junk: "x", q: "0791234567" })).toBe("product=AAA&vd=success");
    // a search word is never remembered (it may be anything the person typed)
    expect(FILTER_KEYS.bank).not.toContain("q");
    expect(lastQueryOf("tests", { account: "act_1", es: "running", product: "AAA" })).toBe("account=act_1&es=running");
    expect(lastQueryOf("campaigns", new URLSearchParams("acct=act_1&st=running&view=table"))).toBe("acct=act_1&st=running");
  });
  it("reads the saved value safely: a part that is not the tab's own is dropped, an empty tab is none", () => {
    expect(sanitizeLast({ bank: "vd=success&evil=1", tests: "", campaigns: 5, zzz: "a=b" })).toEqual({ bank: "vd=success" });
  });
  it("restores only a tab opened bare: any filter, another screen or «مسح الفلاتر» (`cl`) is never overridden; the country does not count", () => {
    expect(shouldRestore({})).toBe(true);
    expect(shouldRestore({ country: "JO" })).toBe(true);
    expect(shouldRestore({ vd: "success" })).toBe(false);
    expect(shouldRestore({ view: "flow" })).toBe(false);
    expect(shouldRestore({ cl: "1" })).toBe(false);
    for (const p of ["campaigns", "bank", "tests"] as const) expect(FILTER_KEYS[p]).not.toContain("view");
  });
  it("the three pages ask for it and the three bars keep it (source)", () => {
    expect(readFileSync("src/app/(app)/ads/page.tsx", "utf8")).toContain('restoreLastFilters("campaigns"');
    expect(readFileSync("src/app/(app)/ads/tests/page.tsx", "utf8")).toContain('restoreLastFilters("tests"');
    expect(readFileSync("src/app/(app)/ads/videos/page.tsx", "utf8")).toContain('restoreLastFilters("bank"');
    expect(readFileSync("src/components/ads/groups/group-filters.tsx", "utf8")).toContain('<RememberFilters page="campaigns"');
    expect(readFileSync("src/components/bank/bank-filters.tsx", "utf8")).toContain('<RememberFilters page="bank"');
    expect(readFileSync("src/components/ads/ads-filter-bar.tsx", "utf8")).toContain('<RememberFilters page="tests"');
  });
});

// ── the page puts the last filter back (behaviour, not source) ──
describe("restoreLastFilters", async () => {
  const hoisted = vi.hoisted(() => ({ caller: null as { id: string; demo: boolean } | null, last: {} as Record<string, string>, redirected: [] as string[] }));
  vi.doMock("next/navigation", () => ({ redirect: (to: string) => { hoisted.redirected.push(to); throw new Error("NEXT_REDIRECT"); }, usePathname: () => "/ads", useSearchParams: () => new URLSearchParams(""), useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }) }));
  vi.doMock("@/server/auth", () => ({ currentCaller: async () => hoisted.caller }));
  vi.doMock("@/server/ads-page-prefs", () => ({ loadPagePrefs: async () => ({ last: hoisted.last }) }));
  const { restoreLastFilters } = await import("@/server/restore-filters");
  const run = async (page: "bank" | "tests" | "campaigns", path: string, search: Record<string, unknown>) => {
    hoisted.redirected = [];
    await restoreLastFilters(page, path, search).catch(() => undefined);
    return hoisted.redirected;
  };
  it("a bare tab gets the saved filter back, keeping the country; a filter, another screen, «cl», demo, signed-out or nothing saved: no redirect", async () => {
    hoisted.caller = { id: "u1", demo: false };
    hoisted.last = { bank: "product=AAA&vd=success" };
    expect(await run("bank", "/ads/videos", { country: "JO" })).toEqual(["/ads/videos?country=JO&product=AAA&vd=success"]);
    expect(await run("bank", "/ads/videos", {})).toEqual(["/ads/videos?product=AAA&vd=success"]);
    expect(await run("bank", "/ads/videos", { vd: "failed" })).toEqual([]);
    expect(await run("bank", "/ads/videos", { view: "flow" })).toEqual([]);
    expect(await run("bank", "/ads/videos", { cl: "1" })).toEqual([]);
    expect(await run("tests", "/ads/tests", {})).toEqual([]);
    hoisted.caller = { id: "d", demo: true };
    expect(await run("bank", "/ads/videos", {})).toEqual([]);
    hoisted.caller = null;
    expect(await run("bank", "/ads/videos", {})).toEqual([]);
  });
  it("the address it sends to is never restored again (no loop)", async () => {
    hoisted.caller = { id: "u1", demo: false };
    hoisted.last = { campaigns: "acct=act_1" };
    const [to] = await run("campaigns", "/ads", {});
    const q = Object.fromEntries(new URLSearchParams(to!.split("?")[1]));
    expect(await run("campaigns", "/ads", q)).toEqual([]);
  });
});
