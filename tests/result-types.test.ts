/**
 * v7 · 9-A1 (D269) — RESULT TYPES AND SOURCES AS DATA. The pure fence (names compared after the look-alikes, spaces and marks are gone; reserved words; the cap; «new» for an agent's row; who sees a type; merges that
 * never loop), the one road a name becomes a row (`ensureType` / `ensureSource`), the owner-only task fields (a task names accepted types and sources, never an agent's tool), the topic marked «فيه بيانات زباين»
 * (a test on the mark, not on the seed) and the additive migration with the eight kinds seeded under the names the owner reads today.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : k === "results.customerTopics" ? [] : null), setSetting: async () => 1 }));

import { JOB_COPY_COLUMNS } from "@/core/country-split";
import { KIND_AR, CARD_KINDS } from "@/core/result-cards";
import { PushJobsInput } from "@/server/jobs";
import {
  MAX_NEW_TYPES, MAX_SOURCES, MAX_TYPES, NAME_MAX, RESERVED_NAMES, SEED_TYPES, chipTypes, cleanKeyList, displayName, fenceName, isReservedName, mergeRefusal, newTypeKey, normalizeName, sourceRefusal, standingType, startStatus, typeVisibleTo,
  type TypeView,
} from "@/core/result-types";
import { ALL_PLACES } from "@/lib/nav";
import { ensureSource, ensureType, listResultSources, listResultTypes } from "@/server/result-types";
import { createWorkflow, updateWorkflow } from "@/server/workflows";

const row = (key: string, name: string, o: Partial<{ hidden: boolean; mergedInto: string | null }> = {}) => ({ key, nameNorm: normalizeName(name), hidden: false, mergedInto: null, ...o });
const tv = (key: string, o: Partial<TypeView> = {}): TypeView => ({ key, nameAr: key, sortOrder: 0, hidden: false, mergedInto: null, needs: "", numbersOnly: false, status: "accepted", ...o });

describe("comparing names", () => {
  it("spaces, the marks of the voice, the spellings people mix and invisible characters do not make a different name", () => {
    expect(normalizeName("  فكرة   منتج ")).toBe(normalizeName("فكرة منتج"));
    expect(normalizeName("فِكْرَة مُنتَج")).toBe(normalizeName("فكرة منتج"));
    expect(normalizeName("جولة إعلانات")).toBe(normalizeName("جوله اعلانات"));
    expect(normalizeName("مورّد​")).toBe(normalizeName("مورد"));
    expect(normalizeName("مو‮رد")).toBe(normalizeName("مورد"));
    expect(normalizeName("تقرير ٢٠٢٦")).toBe(normalizeName("تقرير 2026"));
  });
  it("a Cyrillic or Greek look-alike is the Latin letter", () => {
    expect(normalizeName("Sаles")).toBe(normalizeName("Sales")); // Cyrillic а
    expect(normalizeName("ѕοle")).toBe(normalizeName("sole")); // Cyrillic ѕ and Greek ο
    expect(normalizeName("ѕale")).toBe(normalizeName("sale"));
  });
  it("the shown name keeps the letters, drops the invisible ones and the double spaces", () => {
    expect(displayName("  موردين​   وصناع ")).toBe("موردين وصناع");
  });
});

describe("sidestepping the fence", () => {
  it("invisible characters of any kind, the braille blank, tag characters and accents do not make a different name", () => {
    expect(fenceName("\u2800", [], "type")).toMatchObject({ ok: false, reason: "empty" });
    expect(normalizeName("جديد\u{E0041}")).toBe(normalizeName("جديد"));
    expect(fenceName("جديد\u{E0041}", [], "type")).toMatchObject({ ok: false, reason: "reserved" });
    expect(normalizeName("Sale\u0301")).toBe(normalizeName("Sale"));
  });
  it("Persian and Urdu spellings of a letter are the Arabic one: «الکل» is the reserved «الكل»", () => {
    expect(fenceName("الکل", [], "type")).toMatchObject({ ok: false, reason: "reserved" });
    expect(normalizeName("مورّدیں")).toBe(normalizeName("موردين"));
  });
  it("a domain anywhere in the name is a link", () => {
    expect(fenceName("shop.com مورد", [], "type")).toMatchObject({ ok: false, reason: "link" });
    expect(fenceName("مورد shop.co", [], "type")).toMatchObject({ ok: false, reason: "link" });
  });
  it("an agent cannot fill the places with «new» rows: past the small cap its new names are refused, a person's are not, an existing name still resolves", () => {
    const rows = Array.from({ length: MAX_NEW_TYPES }, (_, i) => ({ ...row(`n${i}`, `جديد ${i}x`), status: "new" }));
    expect(fenceName("اسم تاني", rows, "type", "agent")).toMatchObject({ ok: false, reason: "too_many_new" });
    expect(fenceName("اسم تاني", rows, "type", "person")).toMatchObject({ ok: true });
    expect(fenceName("جديد 3x", rows, "type", "agent")).toMatchObject({ ok: true, existing: { key: "n3" } });
  });
});

describe("sidestepping the fence, round two", () => {
  it("punctuation and symbols do not make a different name: «مورد!» is «مورد», «الكل؟» is reserved, «كل» is «الكل»", () => {
    expect(normalizeName("مورد!")).toBe(normalizeName("مورد"));
    expect(normalizeName("مورد 🙂")).toBe(normalizeName("مورد"));
    expect(fenceName("الكل؟", [], "type")).toMatchObject({ ok: false, reason: "reserved" });
    expect(fenceName("كل", [], "type")).toMatchObject({ ok: false, reason: "reserved" });
    expect(fenceName("بانتظار قرارك!", [], "type")).toMatchObject({ ok: false, reason: "reserved" });
  });
  it("a link in any script or with any scheme, a leading @ and a long run of digits are refused", () => {
    for (const bad of ["متجر.com", "موقع.كوم", "example\u3002com", "javascript:x", "mailto:a", "@someone", "0944/123/456", "0944|123|456", "0944x123x456", "٠٩٤٤١٢٣٤٥٦"]) expect(fenceName(bad, [], "type").ok, bad).toBe(false);
    expect(fenceName("نسخة 2.0", [], "type").ok).toBe(true);
    expect(fenceName("مورد 1 و 2", [], "type").ok).toBe(true);
  });
  it("a tab or a newline is a space, not a joiner", () => {
    expect(displayName("مورد\nمصنع")).toBe("مورد مصنع");
  });
  it("hiding or merging an unaccepted agent row gives its place back to the agent cap", () => {
    const rows = Array.from({ length: MAX_NEW_TYPES }, (_, i) => ({ ...row(`n${i}`, `جديد ${i}x`, i === 0 ? { hidden: true } : {}), status: "new" }));
    expect(fenceName("اسم تاني", rows, "type", "agent")).toMatchObject({ ok: true });
  });
});

describe("the fence of a name nobody has met", () => {
  it("a plain new name passes, carrying its norm", () => {
    const f = fenceName(" محلات  الجملة ", [], "type");
    expect(f).toMatchObject({ ok: true, name: "محلات الجملة", existing: null });
  });
  it("empty, too long, markup and a link are refused, each with a sentence", () => {
    for (const bad of ["", "   ", "​", "x".repeat(NAME_MAX + 1), "<b>موردين</b>", "موردين {x}", "https://x.test", "www.shop.com", "shop.com/a"]) {
      const f = fenceName(bad, [], "type");
      expect(f.ok, bad).toBe(false);
      if (!f.ok) expect(f.sentence.length).toBeGreaterThan(5);
    }
  });
  it("a reserved word is refused whatever its spelling — the owner's own words and the name of every place", () => {
    for (const w of ["الكل", "طلباتي", "بانتظار قرارك", "بإنتظار قرارك", "ال كل", "الــكل"]) expect(fenceName(w, [], "type")).toMatchObject({ ok: false, reason: "reserved" });
    for (const p of ALL_PLACES) expect(isReservedName(p.label), p.label).toBe(true);
    expect(RESERVED_NAMES).toContain("المزيد");
  });
  it("a name that exists comes back as the same row; a hidden or merged name is refused; a look-alike of an existing name is the same row", () => {
    const rows = [row("a", "موردين"), row("b", "منافسين", { hidden: true }), row("c", "مشاهير", { mergedInto: "a" })];
    expect(fenceName("موردين", rows, "type")).toMatchObject({ ok: true, existing: { key: "a" } });
    expect(fenceName("مُورّدين", rows, "type")).toMatchObject({ ok: true, existing: { key: "a" } });
    expect(fenceName("منافسين", rows, "type")).toMatchObject({ ok: false, reason: "retired" });
    expect(fenceName("مشاهير", rows, "type")).toMatchObject({ ok: false, reason: "retired" });
  });
  it("past the cap a new name is refused with a sentence; a name that exists still resolves", () => {
    const rows = Array.from({ length: MAX_TYPES }, (_, i) => row(`k${i}`, `نوع ${i}`));
    expect(fenceName("نوع جديد كلياً", rows, "type")).toMatchObject({ ok: false, reason: "cap" });
    expect(fenceName("نوع 3", rows, "type")).toMatchObject({ ok: true, existing: { key: "k3" } });
    const src = Array.from({ length: MAX_SOURCES }, (_, i) => row(`s${i}`, `مصدر ${i}`));
    expect(fenceName("مصدر جديد كلياً", src, "source")).toMatchObject({ ok: false, reason: "cap" });
  });
  it("hiding or merging gives the place back to the cap (the name stays refused); a name in use still counts", () => {
    const rows = Array.from({ length: MAX_TYPES }, (_, i) => row(`k${i}`, `نوع ${i}`, i === 0 ? { hidden: true } : {}));
    expect(fenceName("نوع جديد كلياً", rows, "type")).toMatchObject({ ok: true });
    expect(fenceName("نوع 0", rows, "type")).toMatchObject({ ok: false, reason: "retired" });
    expect(fenceName("نوع جديد كلياً", [...rows, row("z", "زيادة")], "type")).toMatchObject({ ok: false, reason: "cap" });
  });
  it("an agent's row starts «new»; a person's starts accepted", () => {
    expect(startStatus("agent")).toBe("new");
    expect(startStatus("person")).toBe("accepted");
    expect(startStatus("seed")).toBe("accepted");
  });
  it("a key made by code looks the same every time", () => {
    expect(newTypeKey(new Uint8Array([1, 171, 255, 0]))).toBe("t-01abff00");
  });
});

describe("who sees a type, the chips, merges", () => {
  it("a «new» type is the owner's eyes only; a type that needs money is not read by a role without money.view", () => {
    expect(typeVisibleTo("OWNER", tv("a", { status: "new" }))).toBe(true);
    for (const r of ["MANAGER", "ADS_MANAGER", "VIEWER", "MEMBER"] as const) expect(typeVisibleTo(r, tv("a", { status: "new" })), r).toBe(false);
    expect(typeVisibleTo("VIEWER", tv("m", { needs: "money.view" }))).toBe(false);
    expect(typeVisibleTo("ANALYST", tv("m", { needs: "money.view" }))).toBe(true);
    expect(typeVisibleTo("VIEWER", tv("p"))).toBe(true);
    expect(typeVisibleTo(null, tv("m", { needs: "money.view", status: "new" }))).toBe(true);
  });
  it("a stored capability the site does not know opens nothing: the board does not break and the type stays closed; null is the code of the site only", () => {
    expect(typeVisibleTo("OWNER", tv("x", { needs: "money.vieww" }))).toBe(false);
    expect(typeVisibleTo("VIEWER", tv("x", { needs: "constructor" }))).toBe(false);
    expect(typeVisibleTo(null, tv("x", { needs: "money.view" }))).toBe(true);
    expect(chipTypes([tv("x", { needs: "money.vieww" })], "OWNER")).toEqual([]);
  });
  it("the chips: not hidden, not merged, in the owner's order, only what the role may see", () => {
    const types = [tv("c", { sortOrder: 3 }), tv("a", { sortOrder: 1 }), tv("h", { hidden: true }), tv("m", { mergedInto: "a" }), tv("n", { status: "new", sortOrder: 2 }), tv("$", { sortOrder: 2, needs: "money.view" })];
    expect(chipTypes(types, "OWNER").map((t) => t.key)).toEqual(["a", "$", "n", "c"]);
    expect(chipTypes(types, "VIEWER").map((t) => t.key)).toEqual(["a", "c"]);
  });
  it("a merge points at the type that stands, follows a chain, and never walks a loop for ever", () => {
    const rows = [{ key: "a", mergedInto: "b" }, { key: "b", mergedInto: "c" }, { key: "c", mergedInto: null }];
    expect(standingType(rows, "a")?.key).toBe("c");
    expect(standingType([{ key: "x", mergedInto: "y" }, { key: "y", mergedInto: "x" }], "x")?.key).toBe("x");
    expect(mergeRefusal(rows, "c", "a")).toMatch(/لفّة/);
    expect(mergeRefusal(rows, "a", "a")).toMatch(/بنفسو/);
    expect(mergeRefusal(rows, "a", "zzz")).toMatch(/مش موجود/);
    expect(mergeRefusal(rows, "a", "c")).toBeNull();
  });
  it("a task's own list: keys, no repeats, at most the cap, in order", () => {
    expect(cleanKeyList(["a", "b", "a", "", "c", "d"], 3)).toEqual(["a", "b", "c"]);
    expect(cleanKeyList(null, 3)).toEqual([]);
  });
});

describe("a source, and the topic marked «فيه بيانات زباين»", () => {
  it("a topic marked so is never a source, by its key; a source is of a known kind; a topic is named only for a topic source", () => {
    expect(sourceRefusal("topic", "t1", ["t1"])).toMatch(/بيانات زباين/);
    expect(sourceRefusal("topic", "t2", ["t1"])).toBeNull();
    expect(sourceRefusal("topic", null, [])).toMatch(/لازم/);
    expect(sourceRefusal("site", "t2", [])).toMatch(/بس/);
    expect(sourceRefusal("telepathy", null, [])).toMatch(/مش معروف/);
    expect(sourceRefusal("search", null, ["t1"])).toBeNull();
  });
  it("the mark, end to end: ensureSource refuses a marked topic and writes nothing; unmarking lets it in", async () => {
    h.settings["telegram.topics"] = { since: null, chats: {}, threads: {}, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "orders-topic", name: "طلبات الزباين", group: "g1" }, { key: "ideas-topic", name: "الأفكار", group: "g1" }] };
    h.settings["results.customerTopics"] = ["orders-topic"];
    const refused = await ensureSource("طلبات الزباين", "person", { kind: "topic", topicKey: "orders-topic" });
    expect(refused).toMatchObject({ ok: false });
    expect(h.db.resultSource.rows).toHaveLength(0);
    h.settings["results.customerTopics"] = [];
    expect(await ensureSource("توبيك الأفكار", "person", { kind: "topic", topicKey: "ideas-topic" })).toMatchObject({ ok: true, created: true });
  });
});

describe("ensureType / ensureSource: the one road a name becomes a row", () => {
  beforeEach(() => {
    h.db.resultType.rows.length = 0;
    h.db.resultSource.rows.length = 0;
    h.settings = {};
  });

  it("a type nobody has met becomes a row placed last; the same name again (even spelled differently) is the same row", async () => {
    await h.db.resultType.create({ data: { key: "supplier", nameAr: "مورد", nameNorm: normalizeName("مورد"), sortOrder: 5 } });
    const a = await ensureType("محلات الجملة", "person");
    expect(a).toMatchObject({ ok: true, created: true, status: "accepted" });
    const made = h.db.resultType.rows.find((r: any) => r.key === (a as any).key)!;
    expect(made).toMatchObject({ nameAr: "محلات الجملة", sortOrder: 6, origin: "person", status: "accepted" });
    expect(made.key).toMatch(/^t-[0-9a-f]{8}$/);
    const b = await ensureType("محلّات  الجمله", "agent");
    expect(b).toMatchObject({ ok: true, created: false, key: (a as any).key });
    expect(h.db.resultType.rows).toHaveLength(2);
  });
  it("from an agent's own task it starts «new»", async () => {
    const a = await ensureType("نوع جديد من وكيل", "agent");
    expect(a).toMatchObject({ ok: true, created: true, status: "new" });
    expect(h.db.resultType.rows[0]).toMatchObject({ status: "new", origin: "agent" });
  });
  it("a reserved or a retired name makes no row and says why", async () => {
    await h.db.resultType.create({ data: { key: "old", nameAr: "قديم", nameNorm: normalizeName("قديم"), hidden: true } });
    expect(await ensureType("الكل", "agent")).toMatchObject({ ok: false });
    expect(await ensureType("قديم", "agent")).toMatchObject({ ok: false });
    expect(h.db.resultType.rows).toHaveLength(1);
  });
  it("a name that carries a phone number or an e-mail is refused by the same filter as any text an agent sends", async () => {
    expect(await ensureType("موردين 0791234567", "agent")).toMatchObject({ ok: false });
    expect(await ensureSource("اسم@example.com", "agent")).toMatchObject({ ok: false });
    expect(h.db.resultType.rows).toHaveLength(0);
    expect(h.db.resultSource.rows).toHaveLength(0);
  });
  it("a phone or an e-mail hidden behind invisible characters or full-width letters is still refused", async () => {
    for (const bad of ["موردين 0944\u200B123456", "موردين ０９４４１２３４５６", "اسم\u200B@example.com", "اسم＠example.com"]) {
      expect(await ensureType(bad, "agent"), bad).toMatchObject({ ok: false });
      expect(await ensureSource(bad, "agent"), bad).toMatchObject({ ok: false });
    }
    expect(h.db.resultType.rows).toHaveLength(0);
  });
  it("a topic source takes the register's own key: a name is taken to its key, an unknown topic is refused, the mark is checked on the key", async () => {
    h.settings["telegram.topics"] = { since: null, chats: {}, threads: {}, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "orders-topic", name: "طلبات الزباين", group: "g1" }, { key: "ideas-topic", name: "الأفكار", group: "g1" }] };
    h.settings["results.customerTopics"] = ["orders-topic"];
    expect(await ensureSource("من الطلبات", "person", { kind: "topic", topicKey: "طلبات الزباين" })).toMatchObject({ ok: false });
    expect(await ensureSource("من مجهول", "person", { kind: "topic", topicKey: "nope" })).toMatchObject({ ok: false });
    expect(await ensureSource("من الأفكار", "person", { kind: "topic", topicKey: "الأفكار" })).toMatchObject({ ok: true, created: true });
    expect(h.db.resultSource.rows[0]).toMatchObject({ topicKey: "ideas-topic" });
  });
  it("a source that already exists is checked again: the owner marks its topic after the fact and the name no longer resolves to it", async () => {
    h.settings["telegram.topics"] = { since: null, chats: {}, threads: {}, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "t-a", name: "توبيك أ", group: "g1" }] };
    expect(await ensureSource("توبيك مفيد", "person", { kind: "topic", topicKey: "t-a" })).toMatchObject({ ok: true, created: true });
    h.settings["results.customerTopics"] = ["t-a"];
    expect(await ensureSource("توبيك مفيد", "agent", { kind: "site" })).toMatchObject({ ok: false });
  });
  it("two register entries on the same chat and thread are the same topic: marking one marks both", async () => {
    h.settings["telegram.topics"] = { since: null, chats: { g1: "-1001234567890" }, threads: { "t-a": 5, "t-b": 5 }, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "t-a", name: "توبيك أ", group: "g1" }, { key: "t-b", name: "توبيك ب", group: "g1" }] };
    h.settings["results.customerTopics"] = ["t-a"];
    expect(await ensureSource("من ب", "person", { kind: "topic", topicKey: "t-b" })).toMatchObject({ ok: false });
  });
  it("a source made under one topic is refused after the owner marks the other topic on the same chat and thread", async () => {
    h.settings["telegram.topics"] = { since: null, chats: { g1: "-1001234567890" }, threads: { "t-a": 5, "t-b": 5 }, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "t-a", name: "توبيك أ", group: "g1" }, { key: "t-b", name: "توبيك ب", group: "g1" }] };
    h.settings["results.customerTopics"] = [];
    expect(await ensureSource("من ب", "person", { kind: "topic", topicKey: "t-b" })).toMatchObject({ ok: true, created: true });
    h.settings["results.customerTopics"] = ["t-a"];
    expect(await ensureSource("من ب", "agent", { kind: "site" })).toMatchObject({ ok: false });
  });
  it("a name that is a key of one topic and the name of another takes the key first", async () => {
    h.settings["telegram.topics"] = { since: null, chats: {}, threads: {}, groups: [{ key: "g1", name: "مجموعة" }], topics: [{ key: "ideas", name: "توبيك أول", group: "g1" }, { key: "other", name: "ideas", group: "g1" }] };
    expect(await ensureSource("من الأفكار", "person", { kind: "topic", topicKey: "ideas" })).toMatchObject({ ok: true });
    expect(h.db.resultSource.rows[0]).toMatchObject({ topicKey: "ideas" });
  });
  it("the lists answer by role: «new» rows and money-gated types are not for a role that may not read them", async () => {
    await h.db.resultType.create({ data: { key: "a", nameAr: "أ", nameNorm: "أ" } });
    await h.db.resultType.create({ data: { key: "b", nameAr: "ب", nameNorm: "ب", status: "new" } });
    await h.db.resultType.create({ data: { key: "c", nameAr: "ج", nameNorm: "ج", needs: "money.view" } });
    await h.db.resultSource.create({ data: { key: "s1", nameAr: "م1", nameNorm: "م1" } });
    await h.db.resultSource.create({ data: { key: "s2", nameAr: "م2", nameNorm: "م2", status: "new" } });
    expect((await listResultTypes("OWNER")).map((t: any) => t.key).sort()).toEqual(["a", "b", "c"]);
    expect((await listResultTypes("VIEWER")).map((t: any) => t.key)).toEqual(["a"]);
    expect((await listResultSources("VIEWER")).map((t: any) => t.key)).toEqual(["s1"]);
    expect((await listResultSources("OWNER")).map((t: any) => t.key).sort()).toEqual(["s1", "s2"]);
  });
  it("a type an agent makes never carries a capability or the numbers-only mark it chose", async () => {
    await ensureType("نوع بطلب خاص", "agent", { needs: "money.view", numbersOnly: true });
    expect(h.db.resultType.rows[0]).toMatchObject({ needs: "", numbersOnly: false });
  });
  it("a string far past the length is refused before any filter runs on it", async () => {
    expect(await ensureType("a".repeat(5000), "agent")).toMatchObject({ ok: false });
    expect(await ensureSource("ب".repeat(5000), "agent")).toMatchObject({ ok: false });
  });
  it("past the cap: a sentence, no row", async () => {
    for (let i = 0; i < MAX_TYPES; i++) await h.db.resultType.create({ data: { key: `k${i}`, nameAr: `نوع ${i}`, nameNorm: normalizeName(`نوع ${i}`), sortOrder: i } });
    const r = await ensureType("نوع زيادة", "agent");
    expect(r).toMatchObject({ ok: false });
    expect(h.db.resultType.rows).toHaveLength(MAX_TYPES);
  });
  it("a source: made the same way, «new» from an agent, accepted from a person", async () => {
    expect(await ensureSource("أعلى إعلانات تيك توك", "agent", { kind: "site" })).toMatchObject({ ok: true, created: true, status: "new" });
    expect(await ensureSource("بحث إنستغرام", "person", { kind: "search" })).toMatchObject({ ok: true, created: true, status: "accepted" });
    expect(await ensureSource("أعلى إعلانات تيك توك", "agent", { kind: "site" })).toMatchObject({ ok: true, created: false });
    expect(h.db.resultSource.rows.map((r: any) => r.status)).toEqual(["new", "accepted"]);
  });
});

describe("the task's own fields (the owner's door)", () => {
  const owner = { type: "user", id: "owner" } as const;
  beforeEach(async () => {
    for (const t of [h.db.workflow, h.db.resultType, h.db.resultSource]) t.rows.length = 0;
    await h.db.workflow.create({ data: jobRow("hunt", ["a"], {}) });
    await h.db.resultType.create({ data: { key: "supplier", nameAr: "مورد", nameNorm: normalizeName("مورد") } });
    await h.db.resultType.create({ data: { key: "fresh", nameAr: "جديد من وكيل", nameNorm: normalizeName("جديد من وكيل"), status: "new" } });
    await h.db.resultType.create({ data: { key: "gone", nameAr: "مخفي", nameNorm: normalizeName("مخفي"), hidden: true } });
    await h.db.resultSource.create({ data: { key: "s-ok", nameAr: "مصدر", nameNorm: normalizeName("مصدر") } });
    await h.db.resultSource.create({ data: { key: "s-new", nameAr: "مصدر جديد من وكيل", nameNorm: normalizeName("مصدر جديد من وكيل"), status: "new" } });
  });

  it("a task names accepted types and sources, and who asked for it", async () => {
    await updateWorkflow("hunt", { resultTypes: ["supplier"], resultSources: ["s-ok"], requestedBy: "owner" }, owner as never);
    expect(h.db.workflow.rows[0]).toMatchObject({ resultTypes: ["supplier"], resultSources: ["s-ok"], requestedBy: "owner" });
  });
  it("a «new», hidden or unknown type or source joins no task's list: nothing is written", async () => {
    for (const bad of [{ resultTypes: ["fresh"] }, { resultTypes: ["gone"] }, { resultTypes: ["nope"] }, { resultSources: ["s-new"] }, { resultSources: ["nope"] }]) {
      await expect(updateWorkflow("hunt", bad, owner as never)).rejects.toThrow(/مش (نوع نتيجة|مصدر) مقبول/);
    }
    expect(h.db.workflow.rows[0]?.resultTypes ?? []).toEqual([]);
  });
  it("an agent actor can never write them, even if some code path passes it the patch; the change is logged", async () => {
    await expect(updateWorkflow("hunt", { resultTypes: ["supplier"] }, { type: "agent", id: "claude" } as never)).rejects.toThrow(/شخص مسجّل/);
    await expect(updateWorkflow("hunt", { requestedBy: "owner" }, { type: "system" } as never)).rejects.toThrow(/شخص مسجّل/);
    expect(h.db.workflow.rows[0]?.requestedBy ?? "schedule").toBe("schedule");
  });
  it("a copy of a task drops a type or a source the owner has retired since", async () => {
    await updateWorkflow("hunt", { resultTypes: ["supplier"], resultSources: ["s-ok"] }, owner as never);
    h.db.resultType.rows.find((r: any) => r.key === "supplier")!.hidden = true;
    const copy = await createWorkflow({ name: "نسخة تانية", copy_of: "hunt" } as never, owner as never);
    expect(h.db.workflow.rows.find((r: any) => r.key === copy.key)).toMatchObject({ resultTypes: [], resultSources: ["s-ok"] });
  });
  it("a copy of a task (copy_of) carries the three fields", async () => {
    await updateWorkflow("hunt", { resultTypes: ["supplier"], resultSources: ["s-ok"], requestedBy: "owner" }, owner as never);
    const copy = await createWorkflow({ name: "نسخة", copy_of: "hunt" } as never, owner as never);
    expect(h.db.workflow.rows.find((r: any) => r.key === copy.key)).toMatchObject({ resultTypes: ["supplier"], resultSources: ["s-ok"], requestedBy: "owner" });
  });
  it("a split copies them to the new tasks", () => {
    for (const c of ["resultTypes", "resultSources", "requestedBy", "lines"]) expect(JOB_COPY_COLUMNS as readonly string[]).toContain(c);
  });
  it("no tool of the agents sets them: push_jobs has no such field, and its jobs are strict (a field it does not know is refused)", () => {
    const job = { key: "hunt", name: "مهمة", number: 1, domain: "ads", kind: "recurring", branches: [{ id: "a", label: "خطوة" }] };
    expect(PushJobsInput.safeParse({ jobs: [job] }).success).toBe(true);
    for (const field of ["resultTypes", "resultSources", "requestedBy", "result_types", "result_sources"]) expect(PushJobsInput.safeParse({ jobs: [{ ...job, [field]: ["supplier"] }] }).success, field).toBe(false);
  });
});

describe("the eight kinds of before, and the migration", () => {
  const sql = readFileSync("prisma/migrations/20261227090000_result_types_data/migration.sql", "utf8");
  it("the seed is the eight kinds under the names the owner reads today", () => {
    expect(SEED_TYPES.map((t) => t.key)).toEqual([...CARD_KINDS]);
    for (const t of SEED_TYPES) expect(t.nameAr).toBe(KIND_AR[t.key as keyof typeof KIND_AR]);
  });
  it("the migration inserts exactly those, with the norm the code computes", () => {
    for (const t of SEED_TYPES) expect(sql).toContain(`('${t.key}', '${t.nameAr}', '${normalizeName(t.nameAr)}',`);
    expect((sql.match(/\('[a-z_]+', '/g) ?? []).length).toBe(SEED_TYPES.length);
  });
  it("it is additive: new tables and columns with defaults, nothing dropped or rewritten", () => {
    expect(sql).not.toMatch(/DROP|DELETE|TRUNCATE|UPDATE\s+"/i);
    expect(sql).toMatch(/ADD COLUMN "requestedBy" TEXT NOT NULL DEFAULT 'schedule'/);
  });
});
