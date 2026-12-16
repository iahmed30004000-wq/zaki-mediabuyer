/** B3 · the bank's intake, pure part: the name rule, pairing, which entries of a package may be read, and the clean script. */
import { describe, expect, it } from "vitest";
import { DEFAULT_INTAKE, cleanScript, nameKey, needsCard, pairFiles, parseIntakeConfig, parseVideoName, planEntries } from "@/core/bank-intake";

const ok = (n: string) => {
  const r = parseVideoName(n);
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("the name", () => {
  it("PRODUCT_NUMBER_DAY_MAKER: the four parts and the extension", () => {
    expect(ok("KamaaEye_V183_20261216_MUSE.zip")).toEqual({ base: "KamaaEye_V183_20261216_MUSE", product: "KAMAAEYE", number: "V183", dayTag: "2026-12-16", maker: "muse", ext: ".zip" });
    expect(ok("ABC_12_2026-12-16_SHABAB.MP4")).toMatchObject({ maker: "shabab", dayTag: "2026-12-16", ext: ".mp4", number: "12" });
    expect(ok("ABC_V1_20261216_TEST.zip").maker).toBe("test");
  });
  it("what does not hold says why and is never guessed", () => {
    for (const bad of ["", "a/b_V1_20261216_MUSE.zip", "ABC_V1_20261216.zip", "ABC_V1_20261216_NOBODY.zip", "ABC_V1_20261332_MUSE.zip", "ABC_V1_20230229_MUSE.zip", "ABC_VX_20261216_MUSE.zip", "1ABC_V1_20261216_MUSE.zip", "A_V1_20261216_MUSE.zip", "x".repeat(300)]) expect(parseVideoName(bad).ok).toBe(false);
    expect(parseVideoName(undefined as never).ok).toBe(false);
    expect(parseVideoName("ABC_V1_20240229_MUSE.zip").ok).toBe(true);
  });
  it("the tags are the owner's: a changed tag reads, the old one stops reading", () => {
    const cfg = parseIntakeConfig({ tags: { muse: "mz", shabab: "SH" } });
    expect(parseVideoName("ABC_V1_20261216_MZ.zip", cfg).ok).toBe(true);
    expect(parseVideoName("ABC_V1_20261216_MUSE.zip", cfg).ok).toBe(false);
    expect(parseVideoName("ABC_V1_20261216_TEST.zip", cfg).ok).toBe(true);
  });
  it("two makers can never share a tag; a bad config is the defaults", () => {
    expect(parseIntakeConfig({ tags: { muse: "SAME", shabab: "SAME" } }).tags).toEqual(DEFAULT_INTAKE.tags);
    expect(parseIntakeConfig(null)).toEqual(DEFAULT_INTAKE);
    expect(parseIntakeConfig({ maxEntries: -1, textExtensions: ["txt"], maxTextBytes: 9e12 })).toEqual(DEFAULT_INTAKE);
    expect(parseIntakeConfig(Object.create({ maxEntries: 5 }))).toEqual(DEFAULT_INTAKE);
    const c = parseIntakeConfig({ maxTextBytes: 4_000_000, maxTotalTextBytes: 1_000_000 });
    expect(c.maxTotalTextBytes).toBeGreaterThanOrEqual(c.maxTextBytes);
  });
});

describe("pairing a package with its video", () => {
  const f = (name: string, id = name) => ({ id, name });
  it("a package and a video with the same name make one; the rest says why it stayed", () => {
    const r = pairFiles([f("AAA_V1_20261216_MUSE.zip"), f("AAA_V1_20261216_MUSE.mp4"), f("BBB_V2_20261216_SHABAB.zip"), f("CCC_V3_20261216_MUSE.mp4"), f("junk.zip"), f("DDD_V4_20261216_MUSE.pdf")], new Set());
    expect(r.ready.map((p) => p.key)).toEqual(["AAA|V1|2026-12-16|muse"]);
    expect(r.left.map((l) => l.reason)).toEqual(expect.arrayContaining(["ما إلو فيديو بنفس الاسم", "ما إلو ملف مضغوط بنفس الاسم", "الاسم لازم يكون: المنتج_الرقم_التاريخ_الصانع", "نوع الملف مش مقبول (ملف مضغوط أو فيديو بس)"]));
  });
  it("a name the bank already has is skipped, and the same name twice in the folder is taken once", () => {
    const known = new Set([nameKey(ok("AAA_V1_20261216_MUSE.zip"))]);
    expect(pairFiles([f("AAA_V1_20261216_MUSE.zip"), f("AAA_V1_20261216_MUSE.mp4")], known).ready).toEqual([]);
    const twice = pairFiles([f("AAA_V1_20261216_MUSE.zip", "1"), f("AAA_V1_20261216_MUSE.zip", "2"), f("AAA_V1_20261216_MUSE.mp4")], new Set());
    expect(twice.ready).toHaveLength(1);
    expect(twice.ready[0]!.pack.id).toBe("1");
    expect(twice.left.some((l) => l.reason === "الاسم مكرر بالمجلد")).toBe(true);
  });
  it("the same video made by another maker or on another day is another video", () => {
    const r = pairFiles(["MUSE", "SHABAB"].flatMap((m) => [f(`AAA_V1_20261216_${m}.zip`), f(`AAA_V1_20261216_${m}.mp4`)]), new Set());
    expect(r.ready).toHaveLength(2);
  });
  it("order is fixed whatever the folder's order", () => {
    const a = pairFiles([f("BBB_V1_20261216_MUSE.zip"), f("BBB_V1_20261216_MUSE.mp4"), f("AAA_V1_20261216_MUSE.zip"), f("AAA_V1_20261216_MUSE.mp4")], new Set());
    expect(a.ready.map((p) => p.parsed.product)).toEqual(["AAA", "BBB"]);
  });
});

describe("which entries of a package may be read", () => {
  it("only text of the allowed kinds, by plain names; pictures are left unread", () => {
    const p = planEntries([{ name: "script.txt", size: 100 }, { name: "scenes/shot1.md", size: 50 }, { name: "hook.png", size: 999 }, { name: "folder/", size: 0 }]);
    expect(p.refused).toBeNull();
    expect(p.read).toEqual(["script.txt", "scenes/shot1.md"]);
    expect(p.skipped.map((s) => s.name)).toEqual(["hook.png"]);
  });
  it("a path that escapes refuses the whole package", () => {
    for (const name of ["../x.txt", "/etc/x.txt", "a\\b.txt", "a/../b.txt"]) expect(planEntries([{ name, size: 1 }]).refused).toMatch(/مسار/);
  });
  it("limits: too many entries, one entry too big, all text too big, a size that is not a count", () => {
    const small = { ...DEFAULT_INTAKE, maxEntries: 2, maxTextBytes: 100, maxTotalTextBytes: 150 };
    expect(planEntries([{ name: "a.txt", size: 1 }, { name: "b.txt", size: 1 }, { name: "c.txt", size: 1 }], small).refused).not.toBeNull();
    expect(planEntries([{ name: "a.txt", size: 101 }], small).read).toEqual([]);
    expect(planEntries([{ name: "a.txt", size: 100 }, { name: "b.txt", size: 100 }], small).refused).not.toBeNull();
    for (const size of [NaN, -1, 1.5, Infinity]) expect(planEntries([{ name: "a.txt", size }]).read).toEqual([]);
  });
});

describe("the script text", () => {
  it("is joined, cleaned and kept whole", () => {
    const r = cleanScript([{ name: "script.txt", text: "هوك\r\n\r\n\r\n\r\nلقطة 1\u0000" }, { name: "scenes.md", text: "لقطة 2" }]);
    expect(r).toEqual({ ok: true, text: "# script.txt\nهوك\n\nلقطة 1\n\n# scenes.md\nلقطة 2" });
  });
  it("a phone, an email or a key refuses the whole text; empty is refused", () => {
    expect(cleanScript([{ name: "a.txt", text: "كلمو على 0791234567" }]).ok).toBe(false);
    expect(cleanScript([{ name: "a.txt", text: "x@example.com" }]).ok).toBe(false);
    expect(cleanScript([{ name: "a.txt", text: "   " }]).ok).toBe(false);
    expect(cleanScript([]).ok).toBe(false);
  });
  it("only a Shabab video needs the card of its task", () => {
    expect([needsCard("muse"), needsCard("shabab"), needsCard("test")]).toEqual([false, true, false]);
  });
});
