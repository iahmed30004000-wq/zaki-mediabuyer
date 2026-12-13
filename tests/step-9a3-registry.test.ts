/**
 * v7 · 9-A3 (D274) · the owner's edits of result types and sources: every change goes through the same fences as a new name, a merge cannot loop or point at a row nobody may see, an order names only types that exist, a customer topic
 * can never be accepted as a source, and each change is logged. Nothing here makes a row or touches a card.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const hh = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  hh.db = addUsers(makeFakeDb());
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void hh.audits.push(a) }));
vi.mock("@/server/topics", () => ({ loadBook: async () => ({}) }));
vi.mock("@/core/telegram-topics", async (orig) => ({ ...(await orig<typeof import("@/core/telegram-topics")>()), topicRows: () => [{ key: "tp-cust", name: "زباين", threadId: 1, chatId: 1 }, { key: "tp-alias", name: "نفس الزباين بمفتاح تاني", threadId: 1, chatId: 1 }, { key: "tp-other", name: "تاني", threadId: 2, chatId: 1 }] }));

import { AdminCall, needsRefusal, orderRefusal } from "@/core/result-admin";
import { normalizeName } from "@/core/result-types";
import { applyAdmin } from "@/server/result-admin";

const actor = { type: "user" as const, id: "u1" };
const type = (key: string, nameAr: string, extra: Record<string, unknown> = {}) => hh.db.resultType.create({ data: { key, nameAr, nameNorm: normalizeName(nameAr), sortOrder: hh.db.resultType.rows.length + 1, ...extra } });
const src = (key: string, nameAr: string, extra: Record<string, unknown> = {}) => hh.db.resultSource.create({ data: { key, nameAr, nameNorm: normalizeName(nameAr), ...extra } });
const typeRow = (k: string) => hh.db.resultType.rows.find((r: any) => r.key === k)!;
const srcRow = (k: string) => hh.db.resultSource.rows.find((r: any) => r.key === k)!;

beforeEach(async () => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  hh.audits.length = 0;
  await type("a", "موردين");
  await type("b", "سوق");
  await type("c", "منتجات للتجربة");
});

describe("what a request may say", () => {
  it("only the listed operations, strict, with the new order as its own call", () => {
    expect(AdminCall.safeParse({ kind: "type", key: "a", do: { op: "rename", name: "x" } }).success).toBe(true);
    expect(AdminCall.safeParse({ kind: "type", key: "a", do: { op: "delete" } }).success).toBe(false);
    expect(AdminCall.safeParse({ kind: "type", key: "a", do: { op: "hide", hidden: true, extra: 1 } }).success).toBe(false);
    expect(AdminCall.safeParse({ kind: "source", order: ["a"] }).success).toBe(false);
    expect(AdminCall.safeParse({ kind: "type", order: ["a", "b"] }).success).toBe(true);
    expect(needsRefusal("")).toBeNull();
    expect(needsRefusal("money.view")).toBeNull();
    expect(needsRefusal("anything")).not.toBeNull();
    expect(orderRefusal(["a", "b"], ["a", "a"])).not.toBeNull();
    expect(orderRefusal(["a", "b"], ["z"])).not.toBeNull();
  });
});

describe("rename", () => {
  it("changes the name only, through the fence: a taken, reserved, link-like or phone-like name is refused with a sentence", async () => {
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "rename", name: "الموردين والمصانع" } }, actor)).ok).toBe(true);
    expect(typeRow("a")).toMatchObject({ nameAr: "الموردين والمصانع", nameNorm: normalizeName("الموردين والمصانع") });
    for (const bad of ["سوق", "الكل", "www.example.com", "0791234567", "<b>x</b>"]) {
      const r = await applyAdmin({ kind: "type", key: "a", do: { op: "rename", name: bad } }, actor);
      expect(r.ok, bad).toBe(false);
    }
    expect(typeRow("a").nameAr).toBe("الموردين والمصانع");
    // the same name again is no change (no audit row)
    const n = hh.audits.length;
    expect(await applyAdmin({ kind: "type", key: "a", do: { op: "rename", name: "الموردين والمصانع" } }, actor)).toEqual({ ok: true, changed: false });
    expect(hh.audits).toHaveLength(n);
  });
  it("a name that belongs to a hidden or merged row stays refused (the owner retired it)", async () => {
    await applyAdmin({ kind: "type", key: "b", do: { op: "hide", hidden: true } }, actor);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "rename", name: "سوق" } }, actor)).ok).toBe(false);
  });
});

describe("hide, merge, un-merge", () => {
  it("hiding is undone by showing; merging points at a visible accepted row and is undone by un-merging; no loop; not into itself", async () => {
    await applyAdmin({ kind: "type", key: "a", do: { op: "hide", hidden: true } }, actor);
    expect(typeRow("a").hidden).toBe(true);
    await applyAdmin({ kind: "type", key: "a", do: { op: "hide", hidden: false } }, actor);
    expect(typeRow("a").hidden).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "a" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "zzz" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "b" } }, actor)).ok).toBe(true);
    expect(typeRow("a").mergedInto).toBe("b");
    expect((await applyAdmin({ kind: "type", key: "b", do: { op: "merge", into: "a" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "unmerge" } }, actor)).ok).toBe(true);
    expect(typeRow("a").mergedInto).toBeNull();
  });
  it("it does not merge into a hidden row or one still «new»", async () => {
    await type("n", "جديد من وكيل", { status: "new" });
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "n" } }, actor)).ok).toBe(false);
    await applyAdmin({ kind: "type", key: "c", do: { op: "hide", hidden: true } }, actor);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "c" } }, actor)).ok).toBe(false);
  });
});

describe("accept, the capability of a type, numbers only, the order", () => {
  it("a «new» type is accepted by the owner; the capability is one the site knows; «numbers only» and the capability are for types", async () => {
    await type("n", "جديد من وكيل", { status: "new" });
    await applyAdmin({ kind: "type", key: "n", do: { op: "accept" } }, actor);
    expect(typeRow("n").status).toBe("accepted");
    expect((await applyAdmin({ kind: "type", key: "n", do: { op: "needs", needs: "money.view" } }, actor)).ok).toBe(true);
    expect(typeRow("n").needs).toBe("money.view");
    expect((await applyAdmin({ kind: "type", key: "n", do: { op: "needs", needs: "made.up" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "n", do: { op: "numbers", on: true } }, actor)).ok).toBe(true);
    await src("s1", "موقع تسوّق");
    expect((await applyAdmin({ kind: "source", key: "s1", do: { op: "needs", needs: "money.view" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "source", key: "s1", do: { op: "numbers", on: true } }, actor)).ok).toBe(false);
  });
  it("a source on a topic marked «فيه بيانات زباين» is never accepted", async () => {
    await hh.db.setting.create({ data: { key: "results.customerTopics", value: ["tp-cust"] } });
    await src("st", "توبيك الزباين", { kind: "topic", topicKey: "tp-cust", status: "new" });
    const r = await applyAdmin({ kind: "source", key: "st", do: { op: "accept" } }, actor);
    expect(r.ok).toBe(false);
    expect(srcRow("st").status).toBe("new");
  });
  it("a topic source is accepted only when the register knows its topic, and a second key on the same chat and thread as a marked topic is that marked topic", async () => {
    await hh.db.setting.create({ data: { key: "results.customerTopics", value: ["tp-cust"] } });
    await src("sa", "ألياس الزباين", { kind: "topic", topicKey: "tp-alias", status: "new" });
    expect((await applyAdmin({ kind: "source", key: "sa", do: { op: "accept" } }, actor)).ok).toBe(false);
    await src("su", "توبيك مجهول", { kind: "topic", topicKey: "nowhere", status: "new" });
    expect((await applyAdmin({ kind: "source", key: "su", do: { op: "accept" } }, actor)).ok).toBe(false);
    await src("so", "توبيك عادي", { kind: "topic", topicKey: "tp-other", status: "new" });
    expect((await applyAdmin({ kind: "source", key: "so", do: { op: "accept" } }, actor)).ok).toBe(true);
  });
  it("a type that needs a capability is not folded into one that needs another", async () => {
    await type("m", "تكاليف", { needs: "money.view" });
    expect((await applyAdmin({ kind: "type", key: "m", do: { op: "merge", into: "a" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "a", do: { op: "merge", into: "m" } }, actor)).ok).toBe(true);
  });
  it("the need of a type cannot be changed away from the ones folded into it, nor from the one it is folded into", async () => {
    await type("n1", "كلفة أ", { needs: "money.view" });
    await type("n2", "كلفة ب", { needs: "money.view" });
    expect((await applyAdmin({ kind: "type", key: "n1", do: { op: "merge", into: "n2" } }, actor)).ok).toBe(true);
    expect((await applyAdmin({ kind: "type", key: "n2", do: { op: "needs", needs: "" } }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", key: "n1", do: { op: "needs", needs: "" } }, actor)).ok).toBe(true);
  });
  it("the order names types that exist, once each; the types named take the first places in that order", async () => {
    expect((await applyAdmin({ kind: "type", order: ["c", "a"] }, actor)).ok).toBe(true);
    // the named ones first, then the rest in the order they had: no two share a place
    expect(["c", "a", "b"].map((k) => typeRow(k).sortOrder)).toEqual([1, 2, 3]);
    // the same order again changes nothing and logs nothing
    const n = hh.audits.length;
    expect(await applyAdmin({ kind: "type", order: ["c", "a", "b"] }, actor)).toEqual({ ok: true, changed: false });
    expect(hh.audits).toHaveLength(n);
    expect((await applyAdmin({ kind: "type", order: ["c", "c"] }, actor)).ok).toBe(false);
    expect((await applyAdmin({ kind: "type", order: ["nope"] }, actor)).ok).toBe(false);
  });
});

describe("every change is logged", () => {
  it("with the row before and after, by the person who made it; a no-op leaves nothing", async () => {
    await applyAdmin({ kind: "type", key: "a", do: { op: "hide", hidden: true } }, actor);
    expect(hh.audits).toHaveLength(1);
    expect(hh.audits[0]).toMatchObject({ 0: actor, 1: "result.type_edit", 2: { type: "result_type", id: "a" }, 3: { before: { hidden: false }, after: { hidden: true } } });
    await applyAdmin({ kind: "type", key: "a", do: { op: "hide", hidden: true } }, actor);
    expect(hh.audits).toHaveLength(1);
    await applyAdmin({ kind: "type", order: ["b", "a"] }, actor);
    expect(hh.audits[1]).toMatchObject({ 1: "result.type_order" });
    expect((await applyAdmin({ kind: "source", key: "none", do: { op: "hide", hidden: true } }, actor)).ok).toBe(false);
  });
});
