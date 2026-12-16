/** D348 · the page «طابق الأرقام» as drawn: the period on top, the three sides in fixed columns, the legend, a sentence per gap, «—» (never zero) for what a side lacks. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined, push: () => undefined }), usePathname: () => "/numbers/compare", useSearchParams: () => new URLSearchParams("") }));

import { ComparePage } from "@/components/numbers/compare-page";
import { accountLine, compareLine } from "@/core/reconcile";
import { SET_KEYS, type NumbersSet } from "@/core/numbers";
import type { CompareData } from "@/server/reconcile";
import { readFileSync } from "node:fs";

const set = (o: Partial<NumbersSet>): NumbersSet => ({ ...(Object.fromEntries(SET_KEYS.map((k) => [k, null])) as NumbersSet), ...o });
const line = (name: string, s: Partial<NumbersSet>) => compareLine({ key: name, name, market: "SY", set: set(s), fee: 0.01, factor: 1.16, basis: "mixed" });
const data = (over: Partial<CompareData> = {}): CompareData => ({
  demo: false, label: "آخر 7 أيام (2026-12-10 ← 2026-12-16)", from: "2026-12-10", to: "2026-12-16", market: null, fee: 0.01,
  lines: [line("حرير", { spend: 101, pixelPurchases: 40, costPerPixel: 2.53, ordersIn: 35, costPerOrder: 2.89, gapPct: 14.3, confirmedDay: 30, costPerConfirmedDay: 3.37 }), line("قلم", {})],
  total: line("المجموع", { spend: 101, pixelPurchases: 40, ordersIn: 35 }), missingRates: [], spendGapDays: ["2026-12-10"], accounts: [accountLine({ metaId: "act_1", name: "كيوان 3", market: "SY", meta: 1579, site: 0 }), accountLine({ metaId: "act_2", name: "كيوان 5", market: "JO", meta: 100, site: 101 })], nowMs: Date.parse("2026-12-16T10:00:00Z"), ...over,
});
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the page", () => {
  it("writes the period above the table, the three sides, the legend and the reasons", () => {
    const out = text(render(h(ComparePage, { data: data(), chosen: "7d" })));
    expect(out).toContain("الفترة: آخر 7 أيام (2026-12-10 ← 2026-12-16)");
    for (const w of ["ميتا", "الموقع", "نظام الطلبات", "الصرف", "تكلفة الطلب", "كيف انحسب كل رقم", "رسوم البطاقة (1%)", "البكسل عدّ 14% أكتر", "المجموع", "بنحكم فيه", "في 1 يوم من الفترة"]) expect(out).toContain(w);
  });
  it("lists every ad account with Meta's total against the site's, the percent, and says the account the site is not reading", () => {
    const out = text(render(h(ComparePage, { data: data(), chosen: "7d" })));
    expect(out).toContain("الصرف: كل حساب، الموقع مقابل ميتا");
    expect(out).toContain("كيوان 3");
    expect(out).toContain("ما انسحب");
    expect(out).toContain("-100%");
    expect(out).toContain("+1%");
    expect(out).toContain("الصرف مش مطابق لميتا لسا");
  });
  it("a product a side has no number for shows «—» and says why, never a zero", () => {
    const out = text(render(h(ComparePage, { data: data({ lines: [line("قلم", {})], total: null }), chosen: "today" })));
    expect(out).toContain("—");
    expect(out).toContain("ما في صرف ميتا للفترة");
    expect(out).not.toMatch(/\$\s*0(\.00)?\b/);
  });
  it("a failed read of the accounts says so instead of asking to link an account", () => {
    const out = text(render(h(ComparePage, { data: data({ accounts: null }), chosen: "7d" })));
    expect(out).toContain("ما قدرنا نقرا الحسابات");
    expect(out).not.toContain("اربط حساب ميتا");
  });
  it("an empty period says so", () => {
    expect(render(h(ComparePage, { data: data({ lines: [], total: null }), chosen: "today" }))).toContain("ما في أرقام للفترة");
  });
  it("is a page of the ads' numbers only, read-only, behind its guard, and the Numbers summary links to it", () => {
    const page = readFileSync("src/app/(app)/numbers/compare/page.tsx", "utf8");
    expect(page).toMatch(/await requirePage\("ads\.view"\)/);
    expect(page).not.toMatch(/setSetting|\.create\(|\.update\(|fetch\(/);
    expect(readFileSync("src/components/dashboard/numbers-tab.tsx", "utf8")).toContain("/numbers/compare?from=");
  });
});
