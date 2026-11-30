import { describe, expect, it } from "vitest";
import { charTiles, currentAvatarOf, isPictureFile, ownPicture, pickErrorSentence } from "@/components/tasks/char-picker";

const presets = [
  { key: "muse", url: "/world/chars/muse.webp" },
  { key: "claude", url: "/world/chars/claude.webp" },
  { key: "grok", url: "/world/chars/grok.webp" },
];

describe("char picker · tiles", () => {
  it("one tile per preset, in order, none marked when he has no picture", () => {
    const t = charTiles(presets, null);
    expect(t.map((x) => x.key)).toEqual(["muse", "claude", "grok"]);
    expect(t.every((x) => !x.on)).toBe(true);
  });
  it("marks only the current one", () => {
    const t = charTiles(presets, "/world/chars/claude.webp");
    expect(t.filter((x) => x.on).map((x) => x.key)).toEqual(["claude"]);
  });
  it("an empty list gives no tiles; an upload of his own marks none and shows as its own", () => {
    expect(charTiles([], null)).toEqual([]);
    expect(charTiles(presets, "/api/world/files/a.png").some((x) => x.on)).toBe(false);
    expect(ownPicture(presets, "/api/world/files/a.png")).toBe("/api/world/files/a.png");
    expect(ownPicture(presets, "/world/chars/muse.webp")).toBeNull();
    expect(ownPicture(presets, null)).toBeNull();
  });
});

describe("char picker · the current picture", () => {
  const world = { desks: [{ key: "a", avatarUrl: "/world/chars/grok.webp" }, { key: "b", avatarUrl: null }] } as never;
  it("reads it from the world, null when none or unknown", () => {
    expect(currentAvatarOf(world, "a")).toBe("/world/chars/grok.webp");
    expect(currentAvatarOf(world, "b")).toBeNull();
    expect(currentAvatarOf(world, "zz")).toBeNull();
    expect(currentAvatarOf(undefined, "a")).toBeNull();
  });
});

describe("char picker · error sentences", () => {
  it("uses the site's own sentence when it gave one", () => {
    expect(pickErrorSentence("upload", "الصورة كبيرة")).toBe("الصورة كبيرة");
    expect(pickErrorSentence("save", "انقطع الاتصال — تأكد من النت وجرّب مرة تانية", true)).toBe("انقطع الاتصال — تأكد من النت وجرّب مرة تانية");
  });
  it("falls back to a plain sentence per step when it only said a number", () => {
    expect(pickErrorSentence("upload", "صار خطأ (500)")).toBe("ما انرفعت الصورة. جرّب مرة تانية.");
    expect(pickErrorSentence("save", null)).toBe("ما انحفظت الشخصية. جرّب مرة تانية.");
    expect(pickErrorSentence("resize", "")).toBe("ما قدرنا نقرا الصورة. جرّب صورة تانية.");
  });
});

describe("char picker · files", () => {
  it("only pictures", () => {
    expect(isPictureFile({ type: "image/png" })).toBe(true);
    expect(isPictureFile({ type: "application/pdf" })).toBe(false);
    expect(isPictureFile({ type: "" })).toBe(false);
  });
});
