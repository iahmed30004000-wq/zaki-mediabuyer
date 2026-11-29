/**
 * LEGO · L3 — the three doors of «مهمة جديدة»: the keyword reader of «احكيها بكلامك» (what it understands, and — as important — what it says it did not), the eight shapes of «من قالب»,
 * and what the assistant is told about pieces.
 */
import { describe, expect, it } from "vitest";
import { readSentence, clausesOf } from "@/core/piece-reader";
import { SHAPE_TEMPLATES, shapeDraft, shapeIsSound, shortVerb } from "@/core/piece-templates";
import { PIECES, SHAPES, pieceCatalogForModel, pieceContext, starterCatalog, systemsFor, validatePiece } from "@/core/pieces";
import { JOB_TEMPLATES } from "@/core/job-templates";
import { validateSteps } from "@/core/job-draft";

const base = starterCatalog();
const catalog = { systems: base.systems, actors: [{ key: "claude", name: "Claude", kind: "agent" as const }, { key: "sara", name: "سارة", kind: "person" as const }] };
const read = (s: string, c = catalog) => readSentence(s, c);
const pieces = (s: string) => read(s).draft.steps.map((x) => x.piece);

describe("the keyword reader", () => {
  it("reads a whole sentence: the clock, who, and the pieces in order with the words the owner used", () => {
    const r = read("كل يوم الساعة 9:30 خلّي Claude يقرا الطلبات من نظام الطلبات، يشيل المكرر، ويبلّغني");
    expect(r.draft.when).toEqual({ kind: "daily", time: "09:30" });
    expect(r.draft.assigneeKey).toBe("claude");
    expect(r.draft.steps.map((s) => s.text)).toEqual(["اقرا الطلبات من نظام الطلبات", "شيل المكرر مقابل السجل", "نبّهني برنّة"]);
    expect(r.draft.steps[0]!.slots).toEqual({ what: "الطلبات", sys: "orders" });
    expect(r.missed).toEqual([]);
    expect(r.complete).toBe(true);
    expect(r.understood[0]).toBe("بينفّذها: Claude");
    expect(r.understood[1]).toContain("الوقت");
  });

  it("reads the spelling the owner wrote («إعلانات», «بالويب»), a number, a day, a system, and an offered word", () => {
    const r = read("كل خميس الساعة 10 دوّر على إعلانات المنافسين بالويب ثم اختار أقوى 5 وانشر على تيليجرام");
    expect(r.draft.when).toEqual({ kind: "weekly", days: [4], time: "10:00" });
    expect(r.draft.steps.map((s) => s.piece)).toEqual(["search", "top", "post"]);
    expect(r.draft.steps[0]!.slots).toEqual({ what: "إعلانات المنافسين", sys: "web" });
    expect(r.draft.steps[1]!.slots!.n).toBe("5");
    expect(r.draft.steps[2]!.slots!.sys).toBe("telegram");
    expect(read("اكتب تقرير قصير").draft.steps[0]!.slots!.kind).toBe("تقرير قصير");
    expect(read("بلّغني بصمت").draft.steps[0]!.slots!.how).toBe("بصمت");
  });

  it("reads the times: every N hours, a day list, a clock with مساء, «هلق»", () => {
    expect(read("كل ساعتين اقرا المخزون").draft.when).toEqual({ kind: "hourly", from: "10:00", to: "22:00", everyHours: 2 });
    expect(read("كل 3 ساعات اقرا المخزون").draft.when).toMatchObject({ kind: "hourly", everyHours: 3 });
    expect(read("كل أحد وخميس الساعة 8 اقرا المخزون").draft.when).toEqual({ kind: "weekly", days: [0, 4], time: "08:00" });
    expect(read("كل يوم الساعة 9 مساء اقرا المخزون").draft.when).toEqual({ kind: "daily", time: "21:00" });
    expect(read("هلق اقرا المخزون").draft.when).toEqual({ kind: "now" });
    // Arabic-Indic digits
    expect(read("كل يوم الساعة ٩:٣٠ اقرا المخزون").draft.when).toEqual({ kind: "daily", time: "09:30" });
  });

  it("an approval and a wait: the words after «موافقتي على» are the thing to approve; a duration or a clock time is the wait", () => {
    const r = read("اكتب تقرير قصير، واستنّى موافقتي على النشر وبعدين انشر");
    expect(r.draft.steps.map((s) => s.piece)).toEqual(["write", "approve", "post"]);
    expect(r.draft.steps[1]!.slots!.text).toBe("النشر");
    expect(r.draft.steps[1]!.verb).toBe("wait_me");
    expect(read("استنّى ساعتين ثم اقرا المخزون").draft.steps[0]!.slots).toEqual({ dur: "2h" });
    expect(read("استنّى لحد الساعة 14:30").draft.steps[0]!.slots).toEqual({ until: "14:30" });
  });

  it("NEVER guesses: a system nobody named stays an empty chip, a doer nobody named is empty, and so the draft is not «complete»", () => {
    const r = read("اقرا المخزون وبلّغني");
    expect(r.draft.steps[0]!.slots!.sys).toBeUndefined();
    expect(r.draft.steps[0]!.text).toBe("اقرا المخزون من …");
    expect(r.draft.assigneeKey).toBe("");
    expect(r.complete).toBe(false);
    // a system that cannot do the piece is not used for it
    expect(read("انشر على نظام الطلبات").draft.steps[0]!.slots!.sys).toBeUndefined();
  });

  it("SAYS what it did not understand, and still builds what it did", () => {
    const r = read("اعمل لي شي غريب وبعدين اقرا الطلبات من نظام الطلبات");
    expect(r.missed).toEqual(["اعمل لي شي غريب"]);
    expect(pieces("اعمل لي شي غريب وبعدين اقرا الطلبات من نظام الطلبات")).toEqual(["read"]);
    expect(r.complete).toBe(false);
    const none = read("طقس حلو اليوم");
    expect(none.draft.steps).toEqual([]);
    expect(none.missed).toEqual(["طقس حلو اليوم"]);
  });

  it("refuses a sentence with a phone number, an e-mail or a key — the words are never made into a task", () => {
    for (const bad of ["اتصل بالزبون على 0944123456", "ابعت لـ someone@example.com", "اقرا من EAAB" + "x".repeat(30)]) {
      const r = read(bad);
      expect(r.refused, bad).toContain("رقم هاتف");
      expect(r.draft.steps).toEqual([]);
    }
  });

  it("what it builds passes the same checks as everything else (the pieces are real, the words are the owner's own)", () => {
    const r = read("كل يوم الساعة 9:30 خلّي Claude يقرا الطلبات من نظام الطلبات، يشيل المكرر، ويبلّغني");
    expect(validateSteps(r.draft.steps, pieceContext({ ...base, actors: catalog.actors })).ok).toBe(true);
    // a system the owner switched off is not matched
    const off = { ...catalog, systems: catalog.systems.map((s) => (s.key === "orders" ? { ...s, active: false } : s)) };
    expect(read("اقرا الطلبات من نظام الطلبات", off).draft.steps[0]!.slots!.sys).toBeUndefined();
  });

  it("cuts a sentence at commas, «ثم», «بعدين» and a «و» that starts a verb — not at every «و»", () => {
    expect(clausesOf("اقرا المخزون ثم قارن مع مبارح وبلغني برنه")).toEqual(["اقرا المخزون", "قارن مع مبارح", "وبلغني برنه"]);
    expect(clausesOf("اقرا المخزون والطلبات")).toEqual(["اقرا المخزون والطلبات"]);
  });
});

describe("the eight shapes", () => {
  it("there are eight, each a chain of real pieces with no name and nobody chosen", () => {
    expect(SHAPE_TEMPLATES).toHaveLength(8);
    expect(SHAPE_TEMPLATES.map((t) => t.title)).toEqual(["صيد وتسجيل", "جولة أرقام وحكم", "تكليف ومتابعة", "مراقبة وتنبيه", "إنتاج ونشر", "استلام وفحص", "تقرير موحّد", "فوّض وشيّك"]);
    for (const t of SHAPE_TEMPLATES) {
      expect(shapeIsSound(t.key), t.key).toBe(true);
      const d = t.build();
      expect(d.name).toBe("");
      expect(d.assigneeKey).toBe("");
      expect(d.steps.map((s) => s.piece)).toEqual([...t.pieces]);
      expect(d.steps.every((s) => s.piece && s.text)).toBe(true);
    }
    expect(shapeDraft("shape_hunt")!.steps).toHaveLength(5);
    expect(shapeDraft("nope")).toBeNull();
  });

  it("with the owner's systems each piece gets the first of his that can do it; the words that need him stay empty", () => {
    const d = shapeDraft("shape_hunt", pieceContext(base))!;
    expect(d.steps[0]).toMatchObject({ piece: "search", slots: { sys: "adlibrary" } });
    expect(d.steps[0]!.slots!.what).toBeUndefined();
    expect(validatePiece({ key: "search", slots: d.steps[0]!.slots }, pieceContext(base)).missing).toEqual(["what"]);
  });

  it("the tile's line is the verbs of its pieces without the preposition that waits for a chip", () => {
    expect(shortVerb("dedupe")).toBe("شيل المكرر");
    expect(shortVerb("read")).toBe("اقرا");
    expect(SHAPE_TEMPLATES[0]!.hint).toBe("دوّر ← شيل المكرر ← قيّم ← سجّل ← انشر");
  });

  it("no number, no name and nothing of the owner's business is in a shape or in the six older templates' shape", () => {
    for (const t of SHAPE_TEMPLATES) expect(JSON.stringify(t.build())).not.toMatch(/\d{4,}|\$/);
    expect(SHAPES).toHaveLength(8);
    // the six older templates are still there, in the same list
    expect(JOB_TEMPLATES).toHaveLength(6);
  });
});

describe("what the assistant is told about pieces", () => {
  it("every piece is described with its sentence and its words; the systems that can do a capability are named", () => {
    const text = pieceCatalogForModel();
    for (const p of PIECES) expect(text, p.key).toContain(`${p.key}: `);
    expect(text).toContain("read: اقرا {what} من {sys}");
    expect(text).toContain("النظام لازم يعمل read");
    expect(text).toContain("approve:");
    expect(systemsFor("search", base.systems)).toContain("web (الويب)");
    expect(systemsFor("search", base.systems.map((s) => ({ ...s, active: false })))).toBe("ما في نظام بيعمل هالشي");
  });
});
