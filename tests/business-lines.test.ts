/**
 * v7 · 9-C (D280) · business lines: the fence (a name is plain, short, unique after normalising, not a reserved word, never a retired line's), what the owner may do (every change audited, nothing deleted, no loop in a merge, countries only
 * ones the site has), what a task may carry (the lines on offer or «عام» alone, a retired one may stay but is never added, none stored = «بلا خط»), the words a task reads as, and the owner-only door. Every name is invented.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const hh = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][], owner: true, demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  hh.db = addUsers(makeFakeDb());
  return { db: hh.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void hh.audits.push(a) }));
vi.mock("@/server/places", () => ({ loadPlaces: async () => ({ countries: [{ key: "SY", nameAr: "سوريا" }, { key: "JO", nameAr: "الأردن" }], stores: [], pages: [] }) }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async () => {
      if (!hh.owner) throw new actual.HttpError(403, "للمالك بس");
      return { id: "u1", demo: hh.demo };
    },
  };
});

import { LINES_PER_TASK, MAX_LINES, checkTaskLines, fenceCountries, fenceLine, fenceNote, lineMergeRefusal, lineOrderRefusal, lineWords, needsLine, offeredLines, type LineRow } from "@/core/business-lines";
import { LineCall } from "@/core/business-lines-call";
import { normalizeName } from "@/core/result-types";
import { applyLineCall, checkLinesFor, loadLines } from "@/server/business-lines";
import { GET, POST } from "@/app/api/lines/route";

const actor = { type: "user" as const, id: "u1" };
const row = (key: string, nameAr: string, extra: Partial<LineRow> = {}): LineRow => ({ key, nameAr, nameNorm: normalizeName(nameAr), note: "", countries: [], sortOrder: 0, hidden: false, mergedInto: null, ...extra });
const stored = (k: string) => hh.db.businessLine.rows.find((r: any) => r.key === k)!;

beforeEach(() => {
  for (const t of Object.values(hh.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  hh.audits.length = 0;
  hh.owner = true;
  hh.demo = false;
});

describe("the fence of a name", () => {
  const rows = [row("a", "خط الأول"), row("h", "خط مخفي", { hidden: true }), row("m", "خط مدموج", { mergedInto: "a" })];
  it("takes a plain, short name and gives it back as the owner typed it with its comparing form", () => {
    expect(fenceLine("  خط   جديد ", rows)).toMatchObject({ ok: true, name: "خط جديد", norm: normalizeName("خط جديد") });
  });
  it("refuses an empty one, a long one, markup, a link, a phone-like run of digits, and the filter's own words", () => {
    for (const bad of ["", "   ", "ا".repeat(41), "<b>x</b>", "@x", "www.example.com", "https://example.com", "0791234567", "الكل", "بلا خط", "عام", "كل", "المهام", "النتائج"]) expect(fenceLine(bad, rows).ok, bad).toBe(false);
  });
  it("refuses a name that is the same after normalising (spacing, diacritics, look-alikes) and the name of a hidden or merged line", () => {
    expect(fenceLine("خطّ الأوّل", rows)).toEqual({ ok: false, sentence: "في خط بنفس الاسم" });
    expect(fenceLine("خط  الأول", rows).ok).toBe(false);
    expect(fenceLine("خط مخفي", rows)).toMatchObject({ ok: false, sentence: expect.stringContaining("وقّفتو أو دمجتو") });
    expect(fenceLine("خط مدموج", rows).ok).toBe(false);
  });
  it("a rename does not clash with the line's own name, and the cap is for new lines only", () => {
    expect(fenceLine("خط الأول", rows, { except: "a" }).ok).toBe(true);
    const many = Array.from({ length: MAX_LINES }, (_, i) => row(`k${i}`, `خط ${i}`));
    expect(fenceLine("خط زيادة", many, { isNew: true }).ok).toBe(false);
    expect(fenceLine("خط زيادة", many).ok).toBe(true);
  });
  it("the note is the owner's own words: plain, capped, may be empty", () => {
    expect(fenceNote("")).toEqual({ ok: true, note: "" });
    expect(fenceNote("سوريا ومصر · السنة الجاية")).toMatchObject({ ok: true });
    for (const bad of ["ا".repeat(161), "<i>x</i>", "https://example.com/a"]) expect(fenceNote(bad).ok, bad).toBe(false);
  });
  it("the countries are the ones the site has, upper-cased, once each, up to twelve", () => {
    expect(fenceCountries(["sy", "SY", "jo"], ["SY", "JO"])).toEqual({ ok: true, countries: ["SY", "JO"] });
    expect(fenceCountries(["EG"], ["SY", "JO"])).toMatchObject({ ok: false, sentence: expect.stringContaining("EG") });
  });
});

describe("what a request may say", () => {
  it("only the listed operations, strict, no delete", () => {
    expect(LineCall.safeParse({ op: "add", name: "x" }).success).toBe(true);
    expect(LineCall.safeParse({ op: "delete", key: "a" }).success).toBe(false);
    expect(LineCall.safeParse({ op: "hide", key: "a", hidden: true, extra: 1 }).success).toBe(false);
    expect(LineCall.safeParse({ op: "order", order: ["a", "b"] }).success).toBe(true);
    expect(lineOrderRefusal(["a", "b"], ["a", "a"])).not.toBeNull();
    expect(lineOrderRefusal(["a", "b"], ["z"])).not.toBeNull();
    expect(lineOrderRefusal(["a", "b"], ["b"])).toBeNull();
  });
});

describe("the owner's edits", () => {
  it("adds a line at the end of his order with no seed anywhere, each change audited with the row", async () => {
    expect(await loadLines()).toEqual([]);
    const a = await applyLineCall({ op: "add", name: "خط الأول", note: "سوريا", countries: ["sy"] }, actor);
    const b = await applyLineCall({ op: "add", name: "خط التاني" }, actor);
    expect(a).toMatchObject({ ok: true, changed: true });
    expect(stored((a as { key: string }).key)).toMatchObject({ nameAr: "خط الأول", note: "سوريا", countries: ["SY"], sortOrder: 1 });
    expect(stored((b as { key: string }).key).sortOrder).toBe(2);
    expect(hh.audits.map((x) => x[1])).toEqual(["line.add", "line.add"]);
  });
  it("refuses a name that is taken, reserved, private or a link; a country the site has no row for; a long note", async () => {
    await applyLineCall({ op: "add", name: "خط الأول" }, actor);
    for (const call of [{ op: "add", name: "خط الأول" }, { op: "add", name: "الكل" }, { op: "add", name: "0791234567" }, { op: "add", name: "ok@example.com" }, { op: "add", name: "خط", countries: ["EG"] }, { op: "add", name: "خط 3", note: "ا".repeat(170) }] as const) {
      const r = await applyLineCall(call as never, actor);
      expect(r.ok, JSON.stringify(call)).toBe(false);
    }
    expect(hh.db.businessLine.rows).toHaveLength(1);
  });
  it("refuses a note with a phone or an email, on add and on note (only the privacy filter guards the note)", async () => {
    const k = ((await applyLineCall({ op: "add", name: "خط الأول" }, actor)) as { key: string }).key;
    for (const note of ["اتصل 0791234567", "راسل ok@example.com"]) {
      expect((await applyLineCall({ op: "add", name: "خط ثاني", note }, actor)).ok, note).toBe(false);
      expect((await applyLineCall({ op: "note", key: k, note }, actor)).ok, note).toBe(false);
    }
    expect(hh.db.businessLine.rows).toHaveLength(1);
    expect(stored(k).note).toBe("");
  });
  it("a merge target must stand visible: one folded into a hidden line is refused too", () => {
    const rows = [{ key: "a", hidden: false, mergedInto: null }, { key: "b", hidden: false, mergedInto: "h" }, { key: "h", hidden: true, mergedInto: null }];
    expect(lineMergeRefusal(rows, "a", "b")).toBe("ادمج بخط ظاهر");
    expect(lineMergeRefusal(rows, "a", "h")).toBe("ادمج بخط ظاهر");
  });
  it("renames, notes, countries, hide and un-hide change that row only; a no-op logs nothing", async () => {
    const k = ((await applyLineCall({ op: "add", name: "خط الأول" }, actor)) as { key: string }).key;
    expect((await applyLineCall({ op: "rename", key: k, name: "خط أول جديد" }, actor)).ok).toBe(true);
    expect((await applyLineCall({ op: "note", key: k, note: "ملاحظة" }, actor)).ok).toBe(true);
    expect((await applyLineCall({ op: "countries", key: k, countries: ["JO"] }, actor)).ok).toBe(true);
    expect((await applyLineCall({ op: "hide", key: k, hidden: true }, actor)).ok).toBe(true);
    expect(stored(k)).toMatchObject({ nameAr: "خط أول جديد", note: "ملاحظة", countries: ["JO"], hidden: true });
    const n = hh.audits.length;
    expect(await applyLineCall({ op: "hide", key: k, hidden: true }, actor)).toEqual({ ok: true, changed: false });
    expect(hh.audits).toHaveLength(n);
    expect((await applyLineCall({ op: "rename", key: "nope", name: "x" }, actor)).ok).toBe(false);
  });
  it("merges without a loop, not into itself and not into a hidden line, and un-merges; no task is touched", async () => {
    const a = ((await applyLineCall({ op: "add", name: "خط أ" }, actor)) as { key: string }).key;
    const b = ((await applyLineCall({ op: "add", name: "خط ب" }, actor)) as { key: string }).key;
    const c = ((await applyLineCall({ op: "add", name: "خط ج" }, actor)) as { key: string }).key;
    await hh.db.workflow.create({ data: { key: "t", name: "مهمة", lines: [a] } });
    expect((await applyLineCall({ op: "merge", key: a, into: a }, actor)).ok).toBe(false);
    expect((await applyLineCall({ op: "merge", key: a, into: b }, actor)).ok).toBe(true);
    expect((await applyLineCall({ op: "merge", key: b, into: a }, actor)).ok).toBe(false);
    await applyLineCall({ op: "hide", key: c, hidden: true }, actor);
    expect((await applyLineCall({ op: "merge", key: b, into: c }, actor)).ok).toBe(false);
    expect(hh.db.workflow.rows[0]!.lines).toEqual([a]);
    expect((await applyLineCall({ op: "unmerge", key: a }, actor)).ok).toBe(true);
    expect(stored(a).mergedInto).toBeNull();
  });
  it("re-orders: the lines named first, the rest after, none twice", async () => {
    const ks = [] as string[];
    for (const n of ["خط أ", "خط ب", "خط ج"]) ks.push(((await applyLineCall({ op: "add", name: n }, actor)) as { key: string }).key);
    expect((await applyLineCall({ op: "order", order: [ks[2]!, ks[0]!] }, actor)).ok).toBe(true);
    expect((await loadLines()).map((r) => r.key)).toEqual([ks[2], ks[0], ks[1]]);
    expect((await applyLineCall({ op: "order", order: [ks[2]!, ks[2]!] }, actor)).ok).toBe(false);
    expect(lineMergeRefusal([row("a", "أ"), row("b", "ب")], "a", "b")).toBeNull();
  });
});

describe("what a task may carry", () => {
  const rows = [row("a", "خط أ"), row("b", "خط ب"), row("h", "مخفي", { hidden: true }), row("m", "مدموج", { mergedInto: "a" })];
  it("one or several lines on offer, or «عام» alone; an empty list takes the line off", () => {
    expect(checkTaskLines(["a", "b", "a"], rows)).toEqual({ ok: true, lines: ["a", "b"] });
    expect(checkTaskLines(["all"], rows)).toEqual({ ok: true, lines: ["all"] });
    expect(checkTaskLines([], rows)).toEqual({ ok: true, lines: [] });
    expect(checkTaskLines(["all", "a"], rows).ok).toBe(false);
  });
  it("an unknown line is refused with the sentence that says where lines are added; a hidden or merged one stays where it is but is never added", () => {
    expect(checkTaskLines(["zz"], rows)).toMatchObject({ ok: false, sentence: expect.stringContaining("الإعدادات") });
    expect(checkTaskLines(["h"], rows).ok).toBe(false);
    expect(checkTaskLines(["m"], rows).ok).toBe(false);
    expect(checkTaskLines(["h", "a"], rows, ["h"])).toEqual({ ok: true, lines: ["h", "a"] });
    expect(checkTaskLines(Array.from({ length: LINES_PER_TASK + 1 }, (_, i) => `k${i}`), rows).ok).toBe(false);
  });
  it("is checked against the stored lines by the server road a task's form uses", async () => {
    await hh.db.businessLine.create({ data: { key: "a", nameAr: "خط أ", nameNorm: normalizeName("خط أ") } });
    expect(await checkLinesFor(["a"], [])).toEqual({ ok: true, lines: ["a"] });
    expect((await checkLinesFor(["x"], [])).ok).toBe(false);
  });
  it("the lines on offer leave out hidden and merged ones, in the owner's order", () => {
    expect(offeredLines([row("b", "ب", { sortOrder: 2 }), row("a", "أ", { sortOrder: 1 }), ...rows.slice(2)]).map((r) => r.key)).toEqual(["a", "b"]);
  });
});

describe("the words a task reads as", () => {
  const rows = [row("a", "خط أ"), row("b", "خط ب", { mergedInto: "a" }), row("c", "خط ج")];
  it("«بلا خط» for none (never given one), «عام», the names, a merged line as the one it stands for, and «—» (never «بلا خط») for a key with no row", () => {
    expect(lineWords([], rows)).toBe("بلا خط");
    expect(lineWords(null, rows)).toBe("بلا خط");
    expect(lineWords(["all"], rows)).toBe("عام");
    expect(lineWords(["a", "c"], rows)).toBe("خط أ · خط ج");
    expect(lineWords(["b", "a"], rows)).toBe("خط أ");
    expect(lineWords(["ghost"], rows)).toBe("—");
    expect(needsLine([])).toBe(true);
    expect(needsLine(["a"])).toBe(false);
  });
});

describe("the door", () => {
  const post = (body: unknown) => POST(new Request("http://x/api/lines", { method: "POST", body: JSON.stringify(body) }));
  it("is the owner's alone, before a word is parsed", async () => {
    hh.owner = false;
    expect((await GET()).status).toBe(403);
    expect((await post({ op: "add", name: "خط" })).status).toBe(403);
    expect((await post({ nonsense: 1 })).status).toBe(403);
    expect(hh.db.businessLine.rows).toHaveLength(0);
  });
  it("refuses what is not an operation, writes nothing for the demo, and answers with a sentence when the fence refuses", async () => {
    expect((await post({ op: "delete", key: "a" })).status).toBe(400);
    hh.demo = true;
    expect(await (await post({ op: "add", name: "خط" })).json()).toMatchObject({ demo: true });
    expect(hh.db.businessLine.rows).toHaveLength(0);
    hh.demo = false;
    expect((await post({ op: "add", name: "خط" })).status).toBe(200);
    const again = await post({ op: "add", name: "خط" });
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ error: "في خط بنفس الاسم" });
    const read = await (await GET()).json();
    expect(read.lines).toHaveLength(1);
    expect(read.countries.map((c: { key: string }) => c.key)).toEqual(["SY", "JO"]);
  });
});

describe("the read cache", () => {
  it("holds the small table of lines for the steady seconds (a write clears it at once), as the other small tables are", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/server/read-cache.ts", "utf8");
    expect(/const STEADY = new Set\(\[[^\]]*"BusinessLine"/.test(src)).toBe(true);
  });
});
