/**
 * The Coordinator's decision (13/12): the report text, the summary and the cards of a run are money data — any spend, cost, profit or price figure in them is left out for a role without `money.view`, like the numbers are.
 */
import { describe, expect, it } from "vitest";
import { redactMoneyText, stripMoneyText } from "@/core/redact-money";
import { cardsFor, nodeStatesFor, runTextFor } from "@/core/run-access";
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

describe("the net is wider than one word", () => {
  it("costs in the plural, a word with the marks of the voice, a spend said as «إنفاق», and «JD»", () => {
    expect(redactMoneyText("التكاليف 300")).toBeNull();
    expect(redactMoneyText("تكلّف 45")).toBeNull();
    expect(redactMoneyText("إنفاق اليوم 80")).toBeNull();
    expect(redactMoneyText("السعر 5 JD")).toBeNull();
    expect(redactMoneyText("المبيعات 12")).toBeNull();
  });
  it("a table written one cell per line goes together with its figure; a table row on one line is a sentence", () => {
    expect(redactMoneyText("النتيجة\nالربح\n340\nانتهى")).toBe("النتيجة\nانتهى");
    expect(redactMoneyText("| الصرف | 120 |\n| الطلبات | 9 |")).toBe("| الطلبات | 9 |");
  });
  it("stripMoneyText walks a view model and cleans only the keys that hold a sentence of a run", () => {
    const v = { summary: "خلصت. الصرف 5 دولار.", title: "الصرف 5 دولار", steps: [{ note: "الربح 3", status: "ok" }], n: 4 };
    expect(stripMoneyText(v)).toEqual({ summary: "خلصت.", title: "الصرف 5 دولار", steps: [{ note: "", status: "ok" }], n: 4 });
  });
  it("the steps of a run and a card's «تغيّر»: same rule by role", () => {
    const ns = { a: { status: "failed", error: "السعر 45 غلط", note: "جرّبنا" } };
    expect(nodeStatesFor("VIEWER", ns)).toEqual({ a: { status: "failed", error: "—", note: "جرّبنا" } });
    expect(nodeStatesFor("OWNER", ns)).toBe(ns);
    expect(nodeStatesFor(null, ns)).toBe(ns);
    const [c] = cardsFor("VIEWER", [card({ changed: "السعر تغيّر من 45 لـ 50" })]);
    expect(c!.changed).toBeNull();
  });
});

describe("the alert text and a whole run through the workflow door (D268)", () => {
  it("an alert's `text` is run text too", () => {
    expect(stripMoneyText({ alerts: [{ text: "الصرف 80 دولار اليوم. والطلبات تمام.", level: "warn" }] })).toEqual({ alerts: [{ text: "والطلبات تمام.", level: "warn" }] });
  });
});

describe("round two of the review (D268)", () => {
  it("short Latin words stand alone: «Android», «Europe», «costume» are not money", () => {
    expect(redactMoneyText("نسخة Android جاهزة 3")).toBe("نسخة Android جاهزة 3");
    expect(redactMoneyText("Europe launch 2")).toBe("Europe launch 2");
    expect(redactMoneyText("the costs 40")).toBeNull();
    expect(redactMoneyText("Price 12")).toBeNull();
  });
  it("a blank line between a label and its figure does not save the figure", () => {
    expect(redactMoneyText("نتيجة\nالربح\n\n340\nانتهى")).toBe("نتيجة\n\nانتهى");
  });
  it("a stalled row's detail keeps its status word and loses only the money after the dash", () => {
    expect(stripMoneyText({ detail: "فشل — الصرف 5 دولار. جرّبنا مرة تانية." })).toEqual({ detail: "فشل — جرّبنا مرة تانية." });
    expect(stripMoneyText({ detail: "فشل — الصرف 5 دولار." })).toEqual({ detail: "فشل" });
  });
});

describe("round two: lamps, words, full-width digits", () => {
  it("a step whose whole proof is money keeps a proof («—»), so a done step stays done and does not turn «بلا دليل»", () => {
    const out: any = nodeStatesFor("VIEWER", { s1: { status: "done", proof: "الصرف 50$", note: "" } });
    expect(out.s1.status).toBe("done");
    expect(out.s1.proof).toBe("—");
    expect(out.s1.note).toBe("");
  });
  it("units glued to the figure, English money words and full-width digits are caught", () => {
    for (const t of ["12JD", "150USD today", "made 300 dollars", "earned 40", "paid 12", "fee 3", "１２０ USD"]) expect(redactMoneyText(t), t).toBeNull();
    expect(redactMoneyText("Android 12 ready")).toBe("Android 12 ready");
    expect(redactMoneyText("Europe 3")).toBe("Europe 3");
  });
  it("ops sentences with a figure and a stem that is not money are kept: assigned, in force, a draw", () => {
    expect(redactMoneyText("كلّفت أحمد بـ 3 مهام")).toBe("كلّفت أحمد بـ 3 مهام");
    expect(redactMoneyText("معمول فيها 5 قواعد")).toBe("معمول فيها 5 قواعد");
    expect(redactMoneyText("تعادلنا 2-2 بالمباراة")).toBe("تعادلنا 2-2 بالمباراة");
    expect(redactMoneyText("العمولة 5")).toBeNull();
    expect(redactMoneyText("نقطة التعادل 40")).toBeNull();
  });
  it("a card fact's label and source are cleaned too", () => {
    const [c] = cardsFor("VIEWER", [card({ facts: [{ label: "الصرف 120$", value: null, source: "الربح 5 دولار" }] })]);
    expect(c!.facts[0]!.label).toBe("—");
    expect(c!.facts[0]!.source).toBeNull();
  });
});
