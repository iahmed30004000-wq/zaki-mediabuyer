/**
 * T7 · D159 — the Meta API versions the site accepts live in ONE file (src/core/meta-versions.ts): v25.0 · v26.0 · v27.0, default v27.0 (the official changelog as the owner's
 * main session verified it: v24.0 expired 6/10/2026). Every other version gets a sentence, never a silent refusal. No call to Meta: the global fetch is a trap.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkValue, fieldOf } from "@/core/connections";
import { checkApiVersion } from "@/core/meta-values";
import { checkVersionIn, DEFAULT_API_VERSION, EXPIRED_VERSIONS, META_VERSIONS, SUPPORTED_VERSIONS, versionsHint, versionWarning, type MetaVersion } from "@/core/meta-versions";
import { MetaClient } from "@/meta/client";
import { uploadVideo } from "@/meta/video-upload";
import { testRow } from "@/server/connection-tests";

vi.mock("@/server/db", () => ({ db: { auditLog: { create: async () => ({}) } } }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };
beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  delete process.env.META_API_VERSION;
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...saved };
});

describe("the list: exactly three versions, the newest is the default", () => {
  it("accepts v25.0, v26.0 and v27.0 — and only them", () => {
    expect([...SUPPORTED_VERSIONS].sort()).toEqual(["v25.0", "v26.0", "v27.0"]);
    for (const v of ["v25.0", "v26.0", "v27.0"]) expect(checkApiVersion(v), v).toEqual({ ok: true, value: v });
    expect(checkApiVersion("  V26.0 ")).toEqual({ ok: true, value: "v26.0" });
  });
  it("the default is v27.0, the newest, and it is the first line of the list", () => {
    expect(DEFAULT_API_VERSION).toBe("v27.0");
    expect(META_VERSIONS[0]!.version).toBe(DEFAULT_API_VERSION);
    expect(fieldOf("META_API_VERSION")!.example).toBe("v27.0");
  });
  it("says per version what Meta says: released, and until when (or that there is no date)", () => {
    const hint = versionsHint();
    expect(hint).toContain("v27.0 (الأحدث، نزل 4/11/2026، ما في تاريخ انتهاء)");
    expect(hint).toContain("v26.0 (ما في تاريخ انتهاء)");
    expect(hint).toContain("v25.0 (شغّال لحد 29/7/2028)");
    expect(hint).toContain("بيستعمل v27.0");
    expect(fieldOf("META_API_VERSION")!.hint).toContain(hint);
  });
});

describe("every other version is refused WITH a sentence", () => {
  const err = (v: string) => {
    const r = checkApiVersion(v);
    expect(r.ok, v).toBe(false);
    return r.ok ? "" : r.error;
  };
  it("v24.0 expired on 6/10/2026 — «انتهى عند ميتا», with the date and what to choose", () => {
    const e = err("v24.0");
    expect(e).toContain("انتهى عند ميتا");
    expect(e).toContain("6/10/2026");
    expect(e).toContain("v27.0 · v26.0 · v25.0");
    expect(checkValue(fieldOf("META_API_VERSION")!, "v24.0")).toMatchObject({ ok: false, error: expect.stringContaining("انتهى عند ميتا") });
  });
  it("anything older than the list is expired too (Meta retires the oldest first)", () => {
    for (const v of ["v23.0", "v20.0", "v10.0"]) expect(err(v), v).toContain("انتهى عند ميتا");
  });
  it("a version that is not in the list (a newer one, or an invented one) says so and names the list", () => {
    for (const v of ["v28.0", "v30.0", "v99.0"]) {
      const e = err(v);
      expect(e, v).toContain("مش بقائمة الإصدارات المدعومة");
      expect(e, v).toContain("v27.0 · v26.0 · v25.0");
      expect(e, v).not.toContain("انتهى");
    }
  });
  it("garbage gets the shape sentence (never repeated back), nothing is silently dropped", () => {
    for (const v of ["", "latest", "27.0", "v27", "v27.1", "v2.0", "v100.0", "v27.0/me", "v27.0?x=1", "../v27.0", "vv27.0", "v27.0 ; drop"]) {
      const e = err(v);
      expect(e, v).toContain("اكتب الإصدار هيك: v27.0");
      expect(e, v).not.toContain("drop");
    }
  });
});

describe("ONE source: adding v28.0 is one line", () => {
  const withV28: readonly MetaVersion[] = [{ version: "v28.0", released: "1/3/2027", graphUntil: null }, ...META_VERSIONS];
  it("a list with one more line accepts it, makes it the default and shows it in the hint — and v24.0 stays expired", () => {
    expect(checkVersionIn("v28.0", withV28)).toEqual({ ok: true, value: "v28.0" });
    expect(checkVersionIn("v28.0").ok).toBe(false);
    expect(versionsHint(withV28)).toContain("بيستعمل v28.0");
    expect(checkVersionIn("v24.0", withV28)).toMatchObject({ ok: false, error: expect.stringContaining("انتهى عند ميتا") });
    expect(EXPIRED_VERSIONS["v24.0"]).toEqual({ on: "6/10/2026" });
  });
  it("no other file of src/ spells a version out — the validator, the hint, the clients and the test button read the list", () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.(ts|tsx)$/.test(n) ? [join(d, n)] : []));
    const hits = walk("src")
      .filter((f) => !f.endsWith("src/core/meta-versions.ts"))
      .filter((f) => {
        const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
        return /["'`][^"'`\n]*\bv\d{2}\.0\b/.test(code);
      });
    expect(hits).toEqual([]);
  });
  it("a version in use that is no longer accepted is said beside a test, not hidden", () => {
    expect(versionWarning("v27.0")).toBeNull();
    expect(versionWarning("v24.0")).toContain("انتهى عند ميتا");
  });
});

describe("what runs with the default", () => {
  const spy = () => {
    const calls: string[] = [];
    const f = (async (u: unknown) => (calls.push(String(u)), new Response(JSON.stringify({ id: "1", name: "حساب", data: [] })))) as unknown as typeof fetch;
    return { f, calls };
  };
  it("«اختبر الربط» of Meta asks /me with v27.0 when the field is empty, and warns when the server holds an expired version (still one read, nothing sent)", async () => {
    process.env.META_SYSTEM_USER_TOKEN = "tok-123456789";
    const a = spy();
    const r = await testRow("meta", "u-owner", a.f);
    expect(a.calls).toEqual(["https://graph.facebook.com/v27.0/me?fields=id,name"]);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("v27.0");
    expect(r.message).not.toContain("تنبيه");
    process.env.META_API_VERSION = "v24.0";
    const b = spy();
    const r2 = await testRow("meta", "u-owner", b.f);
    expect(b.calls).toEqual(["https://graph.facebook.com/v24.0/me?fields=id,name"]);
    expect(r2.message).toContain("تنبيه");
    expect(r2.message).toContain("انتهى عند ميتا");
    expect(outbound).not.toHaveBeenCalled();
  });
  it("the Meta client and the video upload default to the same version (a saved or server value still wins)", async () => {
    const a = spy();
    await new MetaClient({ token: "t", fetch: a.f }).get("act_1/insights");
    expect(a.calls[0]).toContain("https://graph.facebook.com/v27.0/");
    process.env.META_API_VERSION = "v26.0";
    const b = spy();
    await new MetaClient({ token: "t", fetch: b.f }).get("act_1/insights");
    expect(b.calls[0]).toContain("https://graph.facebook.com/v26.0/");
    // the upload in «تجريبي» touches nothing (and so asks nobody)
    expect(await uploadVideo({ token: "t" }, "dry_run", "act_1", "/nonexistent.mp4", "x")).toMatchObject({ status: "dry_run" });
    expect(outbound).not.toHaveBeenCalled();
  });
});
