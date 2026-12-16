/** B3 · the bank's intake, pure part: the name rule, pairing, which entries of a package may be read, and the clean script. */
import { describe, expect, it } from "vitest";
import { DEFAULT_INTAKE, byteBudget, cleanScript, nameKey, needsCard, pairFiles, parseIntakeConfig, parseVideoName, planEntries } from "@/core/bank-intake";

const ok = (n: string) => {
  const r = parseVideoName(n);
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("the name", () => {
  it("PRODUCT_NUMBER_DAY_MAKER: the four parts and the extension", () => {
    expect(ok("KamaaEye_V183_20261216_MUSE.zip")).toEqual({ base: "KamaaEye_V183_20261216_MUSE", product: "KAMAAEYE", number: "V183", dayTag: "2026-12-16", maker: "muse", ext: ".zip" });
    expect(ok("ABC_12_2026-12-16_SHABAB.MP4")).toMatchObject({ maker: "shabab", dayTag: "2026-12-16", ext: ".mp4", number: "V12" });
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
  it("a name the bank already has is skipped, and a name twice in the folder is left whole, whatever the listing order", () => {
    const known = new Set([nameKey(ok("AAA_V1_20261216_MUSE.zip"))]);
    expect(pairFiles([f("AAA_V1_20261216_MUSE.zip"), f("AAA_V1_20261216_MUSE.mp4")], known).ready).toEqual([]);
    for (const order of [["1", "2"], ["2", "1"]]) {
      const twice = pairFiles([f("AAA_V1_20261216_MUSE.zip", order[0]), f("AAA_V1_20261216_MUSE.zip", order[1]), f("AAA_V1_20261216_MUSE.mp4")], new Set());
      expect(twice.ready).toEqual([]);
      expect(twice.left.some((l) => l.reason === "الاسم مكرر بالمجلد")).toBe(true);
    }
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
    expect(p.read).toEqual(["scenes/shot1.md", "script.txt"]);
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

describe("the review's hardening", () => {
  it("V183 · 183 · V0183 are one number: the name is never twice by a spelling", () => {
    const keys = ["KK_V183_20261216_MUSE.zip", "KK_183_20261216_MUSE.zip", "KK_V0183_20261216_MUSE.zip", "KK_0183_20261216_MUSE.zip"].map((n) => nameKey(ok(n)));
    expect(new Set(keys).size).toBe(1);
    expect(ok("KK_0_20261216_MUSE.zip").number).toBe("V0");
  });
  it("names are ASCII only (a look-alike letter never reads as a tag), exactly four parts, both separators of a day or none", () => {
    for (const bad of ["K_V1_20261216_MU\u017FE.zip", "K\u0131_V1_20261216_MUSE.zip", "A_B_V1_20261216_MUSE.zip", "K_V1_2026-1216_MUSE.zip", "K_V1_202612-16_MUSE.zip"]) expect(parseVideoName(bad).ok).toBe(false);
  });
  it("the defaults cannot be changed by a caller", () => {
    const c = parseIntakeConfig(null);
    c.textExtensions.push(".png");
    c.tags.muse = "X";
    expect(parseIntakeConfig(undefined).textExtensions).not.toContain(".png");
    expect(DEFAULT_INTAKE.tags.muse).toBe("MUSE");
    expect(Object.isFrozen(DEFAULT_INTAKE)).toBe(true);
  });
  it("a text list with a picture, a page, an archive or a video kind goes back to the default; a video list never holds the package kind", () => {
    for (const bad of [[".txt", ".png"], [".svg"], [".html"], [".zip"], [".mp4"]]) expect(parseIntakeConfig({ textExtensions: bad }).textExtensions).toEqual(DEFAULT_INTAKE.textExtensions);
    expect(parseIntakeConfig({ videoExtensions: [".zip"] }).videoExtensions).toEqual(DEFAULT_INTAKE.videoExtensions);
    expect(parseIntakeConfig({ textExtensions: [".csv", ".txt"] }).textExtensions).toEqual([".csv", ".txt"]);
  });
  it("a prototype that was polluted never reaches the settings", () => {
    (Object.prototype as Record<string, unknown>).maxEntries = 5;
    try {
      expect(parseIntakeConfig({}).maxEntries).toBe(DEFAULT_INTAKE.maxEntries);
    } finally {
      delete (Object.prototype as Record<string, unknown>).maxEntries;
    }
  });
  it("a package bigger than the limit (as the folder lists it) is left, and an odd link is dropped", () => {
    const big = { id: "1", name: "AAA_V1_20261216_MUSE.zip", size: DEFAULT_INTAKE.maxPackBytes + 1 };
    const r = pairFiles([big, { id: "2", name: "AAA_V1_20261216_MUSE.mp4" }], new Set());
    expect(r.ready).toEqual([]);
    const ok2 = pairFiles([{ id: "1", name: "BBB_V1_20261216_MUSE.zip", url: "javascript:alert(1)" }, { id: "2", name: "BBB_V1_20261216_MUSE.mp4", url: "https://drive.google.com/file/d/x/view" }], new Set());
    expect(ok2.ready[0]!.pack.url).toBeNull();
    expect(ok2.ready[0]!.video.url).toBe("https://drive.google.com/file/d/x/view");
  });
  it("entries: a drive letter, a repeated name (even by case), an empty or dotted segment, a look-alike slash refuse the package; junk and flagged entries are never read", () => {
    for (const name of ["C:/x.txt", "C:x.txt", "a//b.txt", "a/./b.txt", "a/.. /b.txt", "a/.../b.txt", "a\u2215b.txt", "a\u0001b.txt"]) expect(planEntries([{ name, size: 1 }]).refused).toMatch(/مسار/);
    expect(planEntries([{ name: "a.txt", size: 1 }, { name: "A.TXT", size: 1 }]).refused).toMatch(/مكرر/);
    const p = planEntries([{ name: "__MACOSX/._a.txt", size: 1 }, { name: "d/._b.txt", size: 1 }, { name: "ok.txt", size: 1 }, { name: "e.txt", size: 1, encrypted: true }, { name: "l.txt", size: 1, symlink: true }, { name: "u.txt", size: 1, unsupported: true }, { name: "z\u200Bw.txt", size: 1 }]);
    expect(p.read).toEqual(["ok.txt"]);
    expect(p.skipped).toHaveLength(4);
  });
  it("the bytes really read are counted: one entry over its limit, the total over its limit, or a real size that is not the declared one", () => {
    const cfg = { ...DEFAULT_INTAKE, maxTextBytes: 10, maxTotalTextBytes: 15 };
    const b = byteBudget(cfg);
    expect(b.take(10)).toBe(true);
    expect(b.end(10)).toBe(true);
    expect(b.take(6)).toBe(false);
    const c = byteBudget(cfg);
    expect(c.take(11)).toBe(false);
    const d = byteBudget(cfg);
    expect(d.take(5)).toBe(true);
    expect(d.end(7)).toBe(false);
    expect(byteBudget(cfg).take(-1)).toBe(false);
    expect(byteBudget(cfg).take(NaN)).toBe(false);
  });
  it("a phone hidden by invisible characters, full-width digits, Arabic digits or other separators is refused; a plain date is not", () => {
    const hides = ["079\u200B1234567", "0791\u200F234567", "079\u00AD1234567", "\uFF10\uFF17\uFF19\uFF11\uFF12\uFF13\uFF14\uFF15\uFF16\uFF17", "٠٧٩١٢٣٤٥٦٧", "079/123/4567", "079_123_4567", "+962 (79) 1234567", "x\u200B@example.com", "07\u00009123 4567"];
    for (const t of hides) expect(cleanScript([{ name: "a.txt", text: `كلمو ${t}` }]).ok, t).toBe(false);
    expect(cleanScript([{ name: "a.txt", text: "تصوير يوم 2026-12-16 ولقطة 12" }]).ok).toBe(true);
  });
  it("a text of only blanks or invisible characters is empty; a text over the limit is refused before it is matched", () => {
    expect(cleanScript([{ name: "a.txt", text: "\u200B\u0000 \n" }, { name: "b.txt", text: "   " }]).ok).toBe(false);
    expect(cleanScript([{ name: "a.txt", text: "x".repeat(DEFAULT_INTAKE.maxTextBytes + 1) }]).ok).toBe(false);
    const r = cleanScript([{ name: "\u200Bb.txt", text: "\uFEFFهوك" }]);
    expect(r).toEqual({ ok: true, text: "# b.txt\nهوك" });
  });
});

