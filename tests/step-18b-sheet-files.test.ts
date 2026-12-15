/** Step 18-b · the owner's list of sheet files: a name and a https link each; the site only opens them. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SHEET_FILES, MAX_SHEET_FILES, SheetTargetSchema, checkSheetFiles, cleanSheetUrl, fileWord, sheetFilesOf, sheetTargetsRefusal, targetWords } from "@/core/sheet-target";

let n = 0;
const key = () => `fabc${++n}`;
const three = DEFAULT_SHEET_FILES.map((f) => ({ key: f.key, label: f.label, url: null as string | null }));

describe("the list of sheet files", () => {
  it("nothing saved = the three files the site always had", () => {
    expect(sheetFilesOf(null).map((f) => f.key)).toEqual(["SY", "JO", "general"]);
    expect(sheetFilesOf(undefined).map((f) => f.label)).toEqual(["شغل سوريا", "شغل الأردن", "شغل عام"]);
  });
  it("an unreadable saved value never loses the built-in three, and a bad row is left out", () => {
    const f = sheetFilesOf([{ key: "SY", label: "سوريا الجديد", url: "https://docs.google.com/x" }, { key: "bad key", label: "x" }, { label: "no key" }]);
    expect(f.map((x) => x.key)).toEqual(["SY", "JO", "general"]);
    expect(f[0]!.label).toBe("سوريا الجديد");
  });
  it("a link is https only, with no password in it", () => {
    expect(cleanSheetUrl("https://docs.google.com/spreadsheets/d/1")).toBe("https://docs.google.com/spreadsheets/d/1");
    for (const bad of ["http://x.com", "javascript:alert(1)", "https://u:p@x.com", "not a url", "", "ftp://x"]) expect(cleanSheetUrl(bad)).toBeNull();
  });
  it("add, rename, re-link and reorder; the new file gets a key from the server", () => {
    const r = checkSheetFiles([three[2], { key: null, label: "شغل العراق", url: "https://docs.google.com/a" }, { ...three[0], label: "سوريا ١" }, three[1]], key);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.files.map((f) => f.label)).toEqual(["شغل عام", "شغل العراق", "سوريا ١", "شغل الأردن"]);
      expect(r.files[1]!.key).toMatch(/^fabc/);
    }
  });
  it("the built-in three cannot be removed (a file is renamed, not taken away)", () => {
    const r = checkSheetFiles([three[0], three[1]], key);
    expect(r.ok).toBe(false);
  });
  it("refuses a missing name, a repeated name, a repeated key, a bad link, a bad key and too many files", () => {
    expect(checkSheetFiles([...three, { key: null, label: " ", url: null }], key).ok).toBe(false);
    expect(checkSheetFiles([...three, { key: null, label: "شغل عام", url: null }], key).ok).toBe(false);
    expect(checkSheetFiles([...three, three[0]], key).ok).toBe(false);
    expect(checkSheetFiles([...three, { key: null, label: "x", url: "http://insecure.com" }], key).ok).toBe(false);
    expect(checkSheetFiles([...three, { key: "../etc", label: "x", url: null }], key).ok).toBe(false);
    const many = Array.from({ length: MAX_SHEET_FILES + 1 }, (_, i) => ({ key: null, label: `ملف ${i}`, url: null }));
    expect(checkSheetFiles([...three, ...many], key).ok).toBe(false);
    expect(checkSheetFiles("x", key).ok).toBe(false);
  });
});

describe("a task's target and the list", () => {
  it("a task can name a file the owner added; its key has to look like a key", () => {
    expect(SheetTargetSchema.safeParse({ country: "SY", file: "fabc12", tab: "تيمو" }).success).toBe(true);
    expect(SheetTargetSchema.safeParse({ country: "SY", file: "weird file", tab: "x" }).success).toBe(false);
  });
  it("a file removed from the list cannot be chosen again, but an old target still reads in words", () => {
    const files = sheetFilesOf(null);
    const t = { country: "SY", file: "fabc12", tab: "تيمو" };
    expect(sheetTargetsRefusal(["SY"], [t], files)).toMatch(/مش بقايمة/);
    expect(sheetTargetsRefusal(["SY"], [{ ...t, file: "SY" }], files)).toBeNull();
    expect(sheetTargetsRefusal(["SY"], [t])).toBeNull();
    // what the task already holds stays; the refusal says which files there are
    expect(sheetTargetsRefusal(["SY"], [t], files, [t])).toBeNull();
    expect(sheetTargetsRefusal(["SY"], [t], files)).toContain("شغل سوريا (SY)");
    expect(fileWord("fabc12", files)).toBe("ملف انشال من القايمة");
    expect(targetWords({ ...t, file: "SY" }, [{ key: "SY", label: "سوريا الجديد", url: null }])).toBe("سوريا الجديد ← تيمو");
  });
});
