/**
 * The Coordinator's decision (13/12): the report text, the summary and the cards of a run are money data — any spend, cost, profit or price figure in them is left out for a role without `money.view`, like the numbers are.
 */
import { describe, expect, it } from "vitest";
import { redactMoneyText } from "@/core/redact-money";
import { cardsFor, runTextFor } from "@/core/run-access";
import type { ResultCard } from "@/core/result-cards";

describe("redactMoneyText", () => {
  it("drops the sentence that has a figure and a money word, keeps the rest", () => {
    expect(redactMoneyText("لقينا ٣ منتجات. الصرف 120 دولار. كلها جاهزة.")).toBe("لقينا ٣ منتجات. كلها جاهزة.");
    expect(redactMoneyText("Spend was 120 USD today. Found 3 products.")).toBe("Found 3 products.");
    expect(redactMoneyText("الربح 14.5 والتكلفة 9")).toBeNull();
    expect(redactMoneyText("سعر المورد ٤٥ ريال")).toBeNull();
  });
  it("keeps a figure with no money word, and a money word with no figure", () => {
    expect(redactMoneyText("لقينا 12 فيديو")).toBe("لقينا 12 فيديو");
    expect(redactMoneyText("الصرف عادي اليوم")).toBe("الصرف عادي اليوم");
  });
  it("works line by line and keeps the lines that are left", () => {
    expect(redactMoneyText("السطر الأول 5\nالصرف 80\nالسطر التالت")).toBe("السطر الأول 5\nالسطر التالت");
    expect(redactMoneyText("")).toBeNull();
    expect(redactMoneyText(null)).toBeNull();
  });
});

const card = (over: Partial<ResultCard> = {}): ResultCard => ({ kind: "product", key: null, title: "منتج", state: "info", facts: [], warn: null, changed: null, image: null, details: null, built_by: null, ...over } as ResultCard);

describe("by role", () => {
  it("a role without money.view gets the text without the money; one with it, or a job (null), gets it all", () => {
    const t = "خلصت. الصرف 120 دولار.";
    expect(runTextFor("VIEWER", t)).toBe("خلصت.");
    expect(runTextFor("OPS_MANAGER", t)).toBe("خلصت.");
    expect(runTextFor("ADS_MANAGER", t)).toBe(t);
    expect(runTextFor("OWNER", t)).toBe(t);
    expect(runTextFor(null, t)).toBe(t);
    expect(runTextFor("VIEWER", null)).toBeNull();
  });
  it("the cards: a money fact loses its value (never a zero), the warning and the title follow the sentence rule", () => {
    const c = card({ title: "منتج بسعر 45 دولار", warn: "الربح 3 بس", facts: [{ label: "سعر المورد", value: "45", source: "موقع" }, { label: "أقل طلبية", value: "500", source: null }] });
    const [v] = cardsFor("VIEWER", [c]);
    expect(v!.title).toBe("—");
    expect(v!.warn).toBeNull();
    expect(v!.facts).toEqual([{ label: "سعر المورد", value: null, source: "موقع" }, { label: "أقل طلبية", value: "500", source: null }]);
    expect(cardsFor("OWNER", [c])[0]).toEqual(c);
    expect(cardsFor(null, [c])[0]).toEqual(c);
  });
});
