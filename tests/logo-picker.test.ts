import { describe, expect, it, vi } from "vitest";
import { LOGO_MAX_BYTES, logoErrorSentence, logoFileProblem, logoPlan, logoView, saveLogo, type LogoSaveDeps } from "@/components/tasks/logo-picker";

const file = (type = "image/png", size = 1000) => ({ type, size, name: "a" }) as unknown as File;
const ok = <T,>(data: T) => ({ ok: true, status: 200, data, error: null, offline: false });
const bad = (error: string | null, offline = false) => ({ ok: false, status: 400, data: null, error, offline });

describe("logoFileProblem", () => {
  it("accepts png / jpeg / webp", () => {
    for (const t of ["image/png", "image/jpeg", "image/webp"]) expect(logoFileProblem(file(t))).toBeNull();
  });
  it("rejects other types, empty and too big files with different sentences", () => {
    const a = logoFileProblem(file("application/pdf"));
    const b = logoFileProblem(file("image/png", 0));
    const c = logoFileProblem(file("image/png", LOGO_MAX_BYTES + 1));
    expect(new Set([a, b, c]).size).toBe(3);
    expect(logoFileProblem(file("image/png", LOGO_MAX_BYTES))).toBeNull();
  });
});

describe("logoView / logoPlan / logoErrorSentence", () => {
  it("words depend on whether a logo is on", () => {
    expect(logoView("system", null)).toMatchObject({ title: "حط شعار", pick: "صورة من عندك", hasCurrent: false });
    expect(logoView("desk", "/api/world/files/a.png")).toMatchObject({ title: "غيّر الشعار", hasCurrent: true });
    expect(logoView("desk", null).hint).not.toBe(logoView("system", null).hint);
  });
  it("plan", () => {
    expect(logoPlan({ file: file(), clear: false }, null)).toBe("upload");
    expect(logoPlan({ file: null, clear: true }, "/x")).toBe("clear");
    expect(logoPlan({ file: null, clear: true }, null)).toBe("none");
    expect(logoPlan({ file: null, clear: false }, "/x")).toBe("none");
  });
  it("error sentence", () => {
    expect(logoErrorSentence({ error: "الصورة كبيرة", offline: false })).toBe("الصورة كبيرة");
    expect(logoErrorSentence({ error: null, offline: false })).toContain("جرّب");
    expect(logoErrorSentence({ error: "x", offline: true })).toContain("النت");
  });
});

describe("saveLogo", () => {
  const deps = (over: Partial<LogoSaveDeps> = {}): LogoSaveDeps => ({
    resize: vi.fn(async (b: Blob) => b),
    upload: vi.fn(async () => ok({ ok: true as const, url: "/api/world/files/n1.png" })),
    save: vi.fn(async () => ok({ ok: true as const })),
    ...over,
  });
  it("shrinks to 512, uploads, then saves the address", async () => {
    const d = deps();
    const r = await saveLogo("system", "meta", { file: file(), clear: false }, null, d);
    expect(r).toEqual({ ok: true, url: "/api/world/files/n1.png" });
    expect(d.resize).toHaveBeenCalledWith(expect.anything(), 512);
    expect(d.save).toHaveBeenCalledWith({ kind: "system", key: "meta", logoUrl: "/api/world/files/n1.png" });
  });
  it("clearing saves null and uploads nothing", async () => {
    const d = deps();
    const r = await saveLogo("desk", "bot", { file: null, clear: true }, "/api/world/files/o.png", d);
    expect(r).toEqual({ ok: true, url: null });
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.save).toHaveBeenCalledWith({ kind: "desk", key: "bot", logoUrl: null });
  });
  it("nothing chosen, a bad file, a failed upload or save, a thrown resize: plain sentence, nothing saved after the failure", async () => {
    const d = deps();
    expect(await saveLogo("desk", "bot", { file: null, clear: false }, null, d)).toMatchObject({ ok: false });
    expect(await saveLogo("desk", "bot", { file: file("text/plain"), clear: false }, null, d)).toMatchObject({ ok: false });
    expect(d.resize).not.toHaveBeenCalled();
    const d2 = deps({ upload: vi.fn(async () => bad("الصورة أكبر من المسموح")) });
    expect(await saveLogo("desk", "bot", { file: file(), clear: false }, null, d2)).toEqual({ ok: false, error: "الصورة أكبر من المسموح" });
    expect(d2.save).not.toHaveBeenCalled();
    const d3 = deps({ save: vi.fn(async () => bad(null, true)) });
    expect(await saveLogo("desk", "bot", { file: file(), clear: false }, null, d3)).toMatchObject({ ok: false, error: expect.stringContaining("النت") });
    const d4 = deps({ resize: vi.fn(async () => { throw new Error("x"); }) });
    expect(await saveLogo("desk", "bot", { file: file(), clear: false }, null, d4)).toMatchObject({ ok: false });
  });
});
