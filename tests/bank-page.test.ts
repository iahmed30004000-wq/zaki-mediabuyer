/** «البنك» as one page (D338): the pure pieces (filters, counts, colours, the stored lifetimes) and the page as drawn. Every name is invented. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }), usePathname: () => "/ads/videos", useSearchParams: () => new URLSearchParams("country=SY") }));

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));

import { BankPageView } from "@/components/bank/bank-page-view";
import { BankVideoCard } from "@/components/bank/bank-video-card";
import { NO_FILTERS, MAX_SHOWN, PAGE_SIZE, limitOf, costOf, countsOf, dayWords, filtersOf, cardsFor, livesOf, parseLives, newestFirst, lifeKey, type BankCard } from "@/core/bank-page";
import type { AdRun } from "@/core/bank-table";
import type { BankPageData } from "@/server/bank-page";
import { readFileSync } from "node:fs";

const card = (o: Partial<BankCard>): BankCard => ({
  id: "c1", number: "V10", name: "AAA_V10_2026-12-10_MZ", product: "AAA", productName: "حرير", country: "SY", day: "2026-12-10", maker: "muse", status: "new", statusWord: "جديد", tone: "plain",
  previewUrl: null, openUrl: null, script: null, uses: null, orders: null, spendUsd: null, costPerOrder: null,
  run: null, uploaded: false, hook: null, hooksAsked: false, adset: null, page: null, firstRunDay: null, trend: [], tired: false, ...o,
});
const cards: BankCard[] = [
  card({ id: "a", number: "V10", status: "new" }),
  card({ id: "b", number: "V11", status: "success", statusWord: "ناجح", tone: "ok", maker: "shabab", day: "2026-12-12", uses: 3, orders: 220.4, spendUsd: 400, costPerOrder: 1.81, previewUrl: "https://drive.google.com/file/d/abcdefghijk/preview", script: "هوك: شو تعبان؟" }),
  card({ id: "c", number: "V12", status: "wronged", statusWord: "مظلوم", tone: "warn", country: "JO", product: "BBB", productName: "قلم" }),
  card({ id: "d", number: "V13", status: "failed", statusWord: "فاشل", tone: "danger", maker: "shabab", country: "JO", product: "BBB", productName: "قلم" }),
  card({ id: "e", number: null, status: null, statusWord: "رابح", country: null, maker: null, day: null }),
];
const data = (over: Partial<BankPageData> = {}): BankPageData => ({ edges: { low: 3, high: 4 }, cards, cut: false, products: [{ code: "AAA", name: "حرير" }, { code: "BBB", name: "قلم" }], countries: ["JO", "SY"], pages: [], adsets: [], sheets: [], drive: null, view: { rows: [], noCountry: 0, cut: false }, livesAt: null, nowMs: Date.parse("2026-12-16T12:00:00Z"), ...over });

describe("the filters", () => {
  it("read from the address, and anything that is not a known shape is «all»", () => {
    expect(filtersOf({ bcountry: "sy", product: "AAA", status: "success", section: "muse" })).toEqual({ ...NO_FILTERS, country: "SY", product: "AAA", verdict: "success", section: "muse" });
    expect(filtersOf({ bcountry: "<x>", product: "a b", status: "nope", section: "zzz" })).toEqual(NO_FILTERS);
  });
  it("cut the cards by country, product, status and who made them; an old row (no maker, no country) is in «all» only", () => {
    expect(cardsFor(cards, NO_FILTERS)).toHaveLength(5);
    expect(cardsFor(cards, { ...NO_FILTERS, country: "JO" }).map((c) => c.id)).toEqual(["d", "c"]);
    expect(cardsFor(cards, { ...NO_FILTERS, section: "shabab" }).map((c) => c.id)).toEqual(["b", "d"]);
    // the default order is newest first; «الأرخص» puts the cheapest first and a card with no cost last, never first
    expect(cardsFor(cards, { ...NO_FILTERS, sort: "cheapest" }).map((c) => c.id)[0]).toBe("b");
    expect(cardsFor(cards, { ...NO_FILTERS, verdict: "success", product: "AAA" }).map((c) => c.id)).toEqual(["b"]);
  });
  it("a chip's count is what pressing it shows: the other filters hold, its own does not", () => {
    const f = { ...NO_FILTERS, country: "SY" };
    const c = countsOf(cards, f);
    expect(c.section).toEqual({ all: 2, muse: 1, shabab: 1, other: 0 });
    expect(c.status).toEqual({ new: 1, success: 1 });
  });
  it("newest day first, then the higher number", () => {
    expect([...cards].sort(newestFirst).map((c) => c.id).slice(0, 2)).toEqual(["b", "d"]);
  });
  it("the page's own country parameter is not the header's (`country` is the site's ONE filter): «all» from the header never turns into a country here", () => {
    expect(filtersOf({ country: "all" } as never)).toEqual(NO_FILTERS);
    expect(filtersOf({ bcountry: "all" }).country).toBe("all");
  });
  it("the number of cards asked for is one page at least and two hundred at most; junk is one page", () => {
    expect(limitOf(undefined)).toBe(PAGE_SIZE);
    expect(limitOf("abc")).toBe(PAGE_SIZE);
    expect(limitOf("-5")).toBe(PAGE_SIZE);
    expect(limitOf("80")).toBe(80);
    expect(limitOf("99999")).toBe(MAX_SHOWN);
    expect(limitOf("Infinity")).toBe(PAGE_SIZE);
  });
  it("says a day the way the owner writes it", () => {
    expect(dayWords("2026-12-16")).toBe("16/12/2026");
    expect(dayWords(null)).toBeNull();
    expect(dayWords("junk")).toBeNull();
  });
});

describe("the lifetime numbers", () => {
  const run = (o: Partial<AdRun>): AdRun => ({ country: "SY", product: "AAA", number: 11, active: false, spendUsd: 100, purchases: 58, livedHours: 48, ...o });
  it("counts each video's ads, its real orders (pixel ÷ factor) and its spend; an ad that never delivered is no part of its life", () => {
    const l = livesOf([run({}), run({ spendUsd: 300, purchases: 116 }), run({ livedHours: null, spendUsd: 999, purchases: 999 })], 1.16);
    expect(l[lifeKey("AAA", 11, "SY")]).toEqual({ uses: 2, orders: 150, spendUsd: 400, share: null });
  });
  it("with no factor typed the orders are unknown (never zero), and the cost is «—»", () => {
    const l = livesOf([run({})], null);
    expect(l[lifeKey("AAA", 11, "SY")]!.orders).toBeNull();
    expect(costOf(l[lifeKey("AAA", 11, "SY")])).toBeNull();
    expect(costOf({ uses: 1, orders: 0, spendUsd: 5 })).toBeNull();
    expect(costOf({ uses: 1, orders: 200, spendUsd: 360 })).toBe(1.8);
  });
  it("reads the stored copy safely: a bad key or a bad number is dropped, never made zero", () => {
    const p = parseLives({ builtAt: "2026-12-16T10:00:00.000Z", lives: { "AAA|11|SY": { uses: 2, orders: 5, spendUsd: 9 }, "bad key": { uses: 1 }, "AAA|12|SY": { uses: 1, orders: -4, spendUsd: "x" } } });
    expect(Object.keys(p.lives)).toEqual(["AAA|11|SY", "AAA|12|SY"]);
    expect(p.lives["AAA|12|SY"]).toEqual({ uses: 1, orders: null, spendUsd: null });
    expect(parseLives(null).builtAt).toBeNull();
  });
});

describe("the page as drawn", () => {
  const html = (f = NO_FILTERS, d = data()) => render(h(BankPageView, { data: d, filters: f, canRun: true }));
  const text = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  it("has the search and the seven views, the ONE bar (dropdowns, the verdict, the state, the source, the count and the clear button) and a row with what the owner asked for", () => {
    const out = html();
    expect(out).not.toContain("كل البلدان");
    expect(out).not.toContain("كل فيديوهاتك وين وصلت");
    for (const w of ["البنك", "كل المنتجات", "حرير", "قلم", "فلاتر أكتر", "الأرخص", "الحكم", "ناجح", "مظلوم", "فاشل", "لسا ما انحكم", "الحالة", "شغّال", "موقوف", "مرفوع وما انحط بإعلان", "مش مرفوع", "المصدر", "ميوز", "الشباب", "غيرهم", "مسح الفلاتر", "تكلفة المبيعة", "مبيعات", "أدوات البنك"]) expect(out).toContain(w);
    // the old ready buttons that repeated the verdict and the state are gone from the bar («بده هوكات» and «بده تجديد» live in «فلاتر أكتر»)
    for (const w of ["الناجحين", "جديد ما انرفع", "مظلوم إله رجعة"]) expect(out).not.toContain(w);
    for (const v of ["بطاقات كبيرة", "بطاقات صغيرة", "معرض", "قائمة", "جدول", "لوحة حسب الحكم", "عجل دوّار"]) expect(out).toContain(`aria-label="${v}"`);
    expect(text(out)).toMatch(/5 فيديو/);
    expect(out).toContain('data-tour="bank-filters"');
    expect(out).toContain('data-tour="bank-cards"');
  });
  it("a button's count is what pressing it shows", () => {
    expect(text(html())).toMatch(/ناجح 1/);
    expect(text(html())).toMatch(/مش مرفوع \d/);
  });
  it("says «—» for what is not counted yet, never zero", () => {
    const one = render(h(BankPageView, { data: data({ cards: [card({ uses: null, orders: null, costPerOrder: null })] }), filters: NO_FILTERS, canRun: false }));
    // a number nobody counted is not drawn at all (the owner 17/12): no «0», no «—» filling the row
    expect(text(one)).not.toMatch(/تكلفة المبيعة|مبيعات 0|صرف 0/);
  });
  it("says what the section shows when a filter leaves nothing, and what to do when the bank is empty", () => {
    expect(html({ ...NO_FILTERS, status: "failed", product: "AAA" })).toContain("ما في فيديو بهالاختيار");
    expect(html(NO_FILTERS, data({ cards: [] }))).toContain("لسا ما في فيديوهات بالبنك");
  });
  it("a card shows «السيناريو» only when its script was read for it (the page reads scripts for the cards on screen only)", () => {
    const one = (c: BankCard) => render(h(BankVideoCard, { c, canAsk: false, onPlay: () => undefined, onDetails: () => undefined, onHistory: () => undefined }));
    expect(one(card({ script: null }))).not.toContain("السيناريو");
    expect(one(card({ script: "نص" }))).toContain("السيناريو");
  });
  it("draws forty cards at a time and offers the rest, never more than two hundred; the address's own filters are kept", () => {
    const many = Array.from({ length: 95 }, (_, i) => card({ id: `m${i}`, number: `V${i + 1}` }));
    const out = render(h(BankPageView, { data: data({ cards: many }), filters: NO_FILTERS, query: { sort: "sales" }, canRun: false }));
    expect((out.match(/شغّل الفيديو V/g) ?? []).length).toBe(40);
    expect(out).toContain("اعرض 40 كمان (55 باقيين)");
    expect(out).toContain("limit=80");
    expect(out).toContain("sort=sales");
    const cap = render(h(BankPageView, { data: data({ cards: Array.from({ length: 300 }, (_, i) => card({ id: `x${i}`, number: `V${i + 1}` })) }), filters: NO_FILTERS, canRun: false, limit: 200 }));
    expect(cap).not.toContain("كمان (");
    expect(cap).toContain("بنعرض أول 200");
  });
  it("a button opens each country's Google Sheet the owner linked (a real-looking id only)", async () => {
    const { sheetLinks } = await import("@/server/bank-page");
    expect(sheetLinks({ SY: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789!بنك", JO: "x", XX: null })).toEqual([{ country: "SY", url: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit" }]);
    const out = html(NO_FILTERS, data({ sheets: [{ country: "SY", url: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit" }] }));
    expect(out).toContain("افتح شيت سوريا");
    expect(html()).not.toContain("افتح شيت");
  });
  it("«الدرايف مقابل الموقع» counts only the bank rows that come from the Drive's final videos, says a partial reading and a cut bank", () => {
    const drive = { at: "2026-12-17T00:00:00.000Z", byProduct: { YUVA: 3 }, more: false };
    const mine = [card({ id: "d1", name: "YUVA-261208-M13", product: "YUVA" }), card({ id: "d2", name: "YUVA-261209-L14", product: "YUVA" }), card({ id: "p1", name: "YUVA_V12_2026-12-08_MZ", product: "YUVA" })];
    const out = text(html(NO_FILTERS, data({ cards: mine, drive })));
    expect(out).toContain("الدرايف 3 · الموقع 2");
    expect(out).toContain("1 فيديو بالدرايف لسا ما نزلوا");
    expect(text(html(NO_FILTERS, data({ cards: mine, drive: { ...drive, more: true } })))).toContain("القراءة ناقصة");
    expect(text(html(NO_FILTERS, data({ cards: mine, drive, cut: true })))).toContain("الفرق مش دقيق");
    expect(text(html(NO_FILTERS, data({ cards: mine, drive: null })))).toContain("قراءة الدرايف: ما قرات لسا");
  });
  it("keeps every older view one line below (nothing is removed), the refresh and the success analysis, and no row of four tabs", () => {
    const out = html();
    for (const v of ["view=board", "view=verdict", "view=flow", "view=table"]) expect(out).toContain(v);
    expect(out).toContain("تحديث الحالات وتحليل الناجح");
    const page = readFileSync("src/app/(app)/ads/videos/page.tsx", "utf8");
    expect(page).toContain("<BankPageView");
  });
  it("plays a video inside the site from Drive only (an https drive.google.com preview), never from another address", () => {
    expect(html(NO_FILTERS, data({ cards: [card({ previewUrl: "https://drive.google.com/file/d/abcdefghijk/preview" })] }))).toContain("شغّل الفيديو");
    const src = readFileSync("src/server/bank-page.ts", "utf8");
    expect(src).toContain("drivePreviewUrl(r.driveFileId)");
    expect(src).toContain("drive\\.google\\.com");
    expect(readFileSync("src/components/bank/video-player.tsx", "utf8")).toContain("drive\\.google\\.com");
    // a script is read for the cards on screen only, never with the whole bank
    expect(src.slice(src.indexOf("db.videoBankItem.findMany"), src.indexOf("orderBy"))).not.toContain("scriptText");
    expect(src).toContain("export async function scriptsOf");
  });
});
