/** T8 · D161 — the ONE sentence of a stop: «ناقص مفتاح: <اسمه> — حطّه من الربط ← <البطاقة>» for a key not saved, «ناقص: <شو> — اكتبه بالخطوة» for a word nobody typed. */
import { describe, expect, it } from "vitest";
import { CONN_NAME, KEY_SENTENCE, isMissingText, missingConnection, missingKeySentence, type ConnKey } from "@/core/connected";
import { ROWS } from "@/core/connections";
import { blankRequiredSlot, gapStop, planPiece } from "@/core/piece-run";

describe("the missing-key sentence", () => {
  it("has exactly the agreed shape for every connection, and names a card that exists in «الربط»", () => {
    const titles = ROWS.map((c) => c.title);
    for (const k of Object.keys(CONN_NAME) as ConnKey[]) {
      expect(missingConnection(k)).toBe(`ناقص مفتاح: ${KEY_SENTENCE[k].key} — حطّه من الربط ← ${KEY_SENTENCE[k].card}`);
      expect(titles, `the card of «${k}» must exist`).toContain(KEY_SENTENCE[k].card);
    }
    expect(missingKeySentence("مفتاح نظام الطلبات", "الـOMS")).toBe("ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS");
  });
  it("is told apart from everything else", () => {
    expect(isMissingText("ناقص مفتاح: x — حطّه من الربط ← y")).toBe(true);
    expect(isMissingText("ناقص: حد الصفحة — اكتبه بالخطوة")).toBe(true);
    expect(isMissingText("ناقصها ربط: x")).toBe(true);
    expect(isMissingText("نجحت")).toBe(false);
    expect(isMissingText(null)).toBe(false);
  });
});

describe("a word nobody typed stops the site's piece and goes to the owner", () => {
  const node = (slots: Record<string, string>, desc?: string) => ({ id: "a", type: "step" as const, label: "x", permission: "green" as const, piece: "filter", slots, executor: "system" as const, assignee: "site", ...(desc ? { desc } : {}) });
  it("a blank condition: «ناقص: الشرط — اكتبه بالخطوة», or the chain's own words", () => {
    expect(blankRequiredSlot("filter", {})).toMatchObject({ key: "cond" });
    expect(blankRequiredSlot("filter", { cond: "score > 7" })).toBeNull();
    expect(planPiece(node({}), { adapters: () => true })).toMatchObject({ mode: "handoff", assignee: "owner", reason: "ناقص: الشرط — اكتبه بالخطوة" });
    expect(planPiece(node({}, "ناقص: حد «الصفحة الضعيفة»"), { adapters: () => true })).toMatchObject({ reason: "ناقص: حد «الصفحة الضعيفة» — اكتبه بالخطوة" });
    expect(planPiece(node({ cond: "score > 7" }), { adapters: () => true })).toMatchObject({ mode: "site" });
    expect(gapStop("ناقص: س — اكتبه بالخطوة")).toBe("ناقص: س — اكتبه بالخطوة");
  });
});

import { NO_PAGE, groupPages, pageKeyOf, withCost } from "@/core/page-orders";
describe("orders per page (pure)", () => {
  const pages = [{ productCode: "P1", lpCode: "LP1", url: "https://pages.test/p/one" }];
  const o = (status: string, landing: string | null, at = "2026-12-03T08:00:00Z", fake = false) => ({ product_code: "P1", status, created_at: at, landing_page: landing, is_fake: fake });
  it("an address loses its parameters, and a phone-like one is no address", () => {
    expect(pageKeyOf("https://Pages.Test/p/one/?utm_content=9#x")).toBe("pages.test/p/one");
    expect(pageKeyOf("https://pages.test/p/0791234567")).toBeNull();
    expect(pageKeyOf("")).toBeNull();
  });
  it("groups by product and page, counts confirmed and cancelled, skips fake and out-of-window, keeps the page-less ones", () => {
    const from = new Date("2026-12-02T21:00:00Z");
    const to = new Date("2026-12-03T21:00:00Z");
    const rows = groupPages([o("confirmed", "https://pages.test/p/one?a=1"), o("new", "https://pages.test/p/one"), o("canceled", "https://pages.test/p/one"), o("new", null), o("new", "https://pages.test/p/one", "2026-12-03T08:00:00Z", true), o("new", "https://pages.test/p/one", "2026-12-01T08:00:00Z")], pages, from, to);
    expect(rows).toEqual([
      { product: "P1", page: "pages.test/p/one", lp: "LP1", orders: 3, confirmed: 1, cancelled: 1, costPerOrder: null },
      { product: "P1", page: NO_PAGE, lp: null, orders: 1, confirmed: 0, cancelled: 0, costPerOrder: null },
    ]);
    expect(withCost(rows, new Map([["P1|LP1", 30]]), 0.01)[0]!.costPerOrder).toBe(10.1);
    expect(withCost(rows, new Map([["P1|LP1", null]]), 0.01)[0]!.costPerOrder).toBeNull();
    expect(withCost(rows, new Map(), 0.01)[1]!.costPerOrder).toBeNull();
  });
});
