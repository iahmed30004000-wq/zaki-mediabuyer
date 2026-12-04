/**
 * D192 — a Graph API version that is not on the accepted list (D159) falls back to the newest (v27.0) with ONE warning, instead of calling Meta with an expired version. Accepted versions are untouched; an empty value
 * is v27.0 with no warning; nothing is thrown and nothing stored changes. The request URL itself is what is checked, through the real MetaClient and the real upload, with a stand-in fetch.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MetaClient } from "@/meta/client";
import { resetApiVersionWarnings, resolveApiVersion } from "@/meta/api-version";
import { uploadVideo } from "@/meta/video-upload";
import { effectiveVersion, DEFAULT_API_VERSION, META_VERSIONS } from "@/core/meta-versions";

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const noSleep = async () => {};
const saved = process.env.META_API_VERSION;

/** the version in the URL the real client asked for */
async function versionAsked(): Promise<string> {
  const f = vi.fn().mockImplementation(() => json({ id: "1" }));
  await new MetaClient({ token: "t", fetch: f as unknown as typeof fetch, sleep: noSleep }).get("me");
  return /graph\.facebook\.com\/(v?[^/]*)\/me/.exec(String(f.mock.calls[0]![0]))![1]!;
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetApiVersionWarnings();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
  if (saved === undefined) delete process.env.META_API_VERSION;
  else process.env.META_API_VERSION = saved;
});

describe("the version a call uses", () => {
  it("accepted versions (v25.0 · v26.0 · v27.0, from the ONE list) pass through unchanged, with no warning", async () => {
    for (const v of META_VERSIONS.map((x) => x.version)) {
      process.env.META_API_VERSION = v;
      expect(await versionAsked()).toBe(v);
    }
    expect(META_VERSIONS.map((x) => x.version)).toEqual(["v27.0", "v26.0", "v25.0"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("an expired version, and what is not a version, fall back to v27.0 in the URL and say so — one warning each", async () => {
    for (const bad of ["v24.0", "abc", "27", "v99.0"]) {
      warn.mockClear();
      process.env.META_API_VERSION = bad;
      expect(await versionAsked(), bad).toBe("v27.0");
      expect(warn, bad).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]![0]);
      expect(line).toContain(JSON.stringify(bad)); // the configured value
      expect(line).toContain("outside the accepted range");
      expect(line).toContain("using v27.0");
      expect(line).toContain("v27.0, v26.0, v25.0"); // the list it reads, not a copy
    }
  });

  it("an empty or missing value is v27.0 with no warning at all (an empty string used to make a broken address)", async () => {
    for (const empty of ["", "   "]) {
      process.env.META_API_VERSION = empty;
      expect(await versionAsked()).toBe("v27.0");
    }
    delete process.env.META_API_VERSION;
    expect(await versionAsked()).toBe("v27.0");
    expect(warn).not.toHaveBeenCalled();
  });

  it("the warning is once per distinct bad value for the life of the process, not on every call or every new client", async () => {
    process.env.META_API_VERSION = "v24.0";
    for (let i = 0; i < 5; i++) expect(await versionAsked()).toBe("v27.0");
    expect(warn).toHaveBeenCalledTimes(1);
    process.env.META_API_VERSION = "abc"; // another bad value is its own line
    await versionAsked();
    await versionAsked();
    expect(warn).toHaveBeenCalledTimes(2);
    process.env.META_API_VERSION = "v24.0"; // already said
    await versionAsked();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("an explicit version given to the client is checked the same way; a long or odd value is cut and quoted in the log", () => {
    const lines: string[] = [];
    expect(resolveApiVersion("v26.0", (l) => lines.push(l))).toBe("v26.0");
    expect(resolveApiVersion("v24.0", (l) => lines.push(l))).toBe("v27.0");
    expect(lines).toHaveLength(1);
    resolveApiVersion(`${"x".repeat(200)}\nforged line`, (l) => lines.push(l));
    expect(lines[1]!.split("\n")).toHaveLength(1);
    expect(lines[1]!.length).toBeLessThan(300);
  });

  it("the video upload asks for the same version (the second place that read the variable): the first request of a live upload goes to v27.0", async () => {
    process.env.META_API_VERSION = "v24.0";
    const dir = mkdtempSync(join(tmpdir(), "mvf-"));
    const file = join(dir, "clip.mp4");
    writeFileSync(file, "not a real video");
    const urls: string[] = [];
    const f = vi.fn().mockImplementation((u: string) => {
      urls.push(String(u));
      return Promise.resolve(new Response(JSON.stringify({ error: { message: "stop here" } }), { status: 400 }));
    });
    await expect(uploadVideo({ token: "t", fetch: f as unknown as typeof fetch, sleep: noSleep }, "live", "act_1", file, "t")).rejects.toThrow();
    expect(urls[0]).toBe("https://graph.facebook.com/v27.0/act_1/advideos");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("the pure rule: empty is the newest, a listed version stays (lower case, trimmed), the rest is named in `bad` — nothing throws", () => {
    expect(effectiveVersion(undefined)).toEqual({ version: DEFAULT_API_VERSION, bad: null });
    expect(effectiveVersion("  V26.0 ")).toEqual({ version: "v26.0", bad: null });
    expect(effectiveVersion("v24.0")).toEqual({ version: "v27.0", bad: "v24.0" });
    expect(effectiveVersion("27")).toEqual({ version: "v27.0", bad: "27" });
    const withV28 = [{ version: "v28.0", graphUntil: null }, ...META_VERSIONS];
    expect(effectiveVersion("v28.0", withV28)).toEqual({ version: "v28.0", bad: null }); // a new version is one line in the list, and then it is used
  });
});
