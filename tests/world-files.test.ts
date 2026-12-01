import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WARM_PARALLEL, resetFiles, takeFile, warmFiles } from "@/components/ui/world/characters/gltf/files";

/** a fetch whose answers are opened by hand */
function fakeFetch() {
  const asked: { url: string; init: RequestInit | undefined; open: (ok?: boolean) => void }[] = [];
  const fn = vi.fn((url: string, init?: RequestInit) => {
    return new Promise<Response>((res) => {
      asked.push({ url, init, open: (ok = true) => res({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Response) });
    });
  });
  return { fn, asked };
}

beforeEach(() => resetFiles());
afterEach(() => vi.unstubAllGlobals());

describe("model files (T2c): warmed in order, a few at a time, at low priority", () => {
  it("asks for the first WARM_PARALLEL files at once, in order, at LOW priority; the next one starts when one has come", async () => {
    const f = fakeFetch();
    vi.stubGlobal("fetch", f.fn);
    const urls = Array.from({ length: WARM_PARALLEL + 2 }, (_, i) => `/f${i}`);
    warmFiles(urls);
    expect(f.asked.map((x) => x.url)).toEqual(urls.slice(0, WARM_PARALLEL));
    expect(f.asked.every((x) => (x.init as { priority?: string }).priority === "low")).toBe(true);
    f.asked[0]!.open();
    await vi.waitFor(() => expect(f.asked).toHaveLength(WARM_PARALLEL + 1));
    expect(f.asked[WARM_PARALLEL]!.url).toBe(urls[WARM_PARALLEL]);
  });

  it("never asks twice for a file that is on its way, and a loader that needs a file now gets the request that is already out", async () => {
    const f = fakeFetch();
    vi.stubGlobal("fetch", f.fn);
    warmFiles(["/a"]);
    warmFiles(["/a"]);
    const got = takeFile("/a");
    expect(f.fn).toHaveBeenCalledTimes(1);
    f.asked[0]!.open();
    expect((await got).byteLength).toBe(8);
  });

  it("a loader that needs a file nobody warmed asks for it itself, and one still waiting in the queue is taken out of it", () => {
    const f = fakeFetch();
    vi.stubGlobal("fetch", f.fn);
    const urls = Array.from({ length: WARM_PARALLEL + 2 }, (_, i) => `/f${i}`);
    warmFiles(urls);
    void takeFile(urls[WARM_PARALLEL + 1] as string);
    expect(f.fn).toHaveBeenCalledTimes(WARM_PARALLEL + 1);
    void takeFile("/zzz");
    expect(f.asked.at(-1)!.url).toBe("/zzz");
  });

  it("a file that failed is not kept: the next ask goes to the network again", async () => {
    const f = fakeFetch();
    vi.stubGlobal("fetch", f.fn);
    const first = takeFile("/missing");
    f.asked[0]!.open(false);
    await expect(first).rejects.toThrow("404");
    const again = takeFile("/missing");
    expect(f.fn).toHaveBeenCalledTimes(2);
    f.asked[1]!.open();
    await again;
  });

  it("hands the bytes over: after they were taken the page does not keep a copy, so the next ask is a new request", async () => {
    const f = fakeFetch();
    vi.stubGlobal("fetch", f.fn);
    const p = takeFile("/a");
    f.asked[0]!.open();
    await p;
    await Promise.resolve();
    void takeFile("/a");
    expect(f.fn).toHaveBeenCalledTimes(2);
  });
});
