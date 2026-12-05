/**
 * D207 · the read cache: one question asked once per page, a few small tables kept for seconds between pages, and every write throws it all away.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyOf, cachedRead, noteWrite, resetReadCache, HEAVY_MS, LIVE_MS, STEADY_MS } from "@/server/read-cache";
import { newStore, snapshot, withTiming } from "@/server/timing";
import { serverTimingLine } from "@/core/server-timing";

const page = <T>(fn: () => Promise<T>, store = newStore(true)) => withTiming(store, fn);

beforeEach(() => resetReadCache());
afterEach(() => vi.useRealTimers());

describe("inside one page", () => {
  it("the same question is asked once; the others get a copy (a part of the page changing its rows cannot change another's)", async () => {
    const run = vi.fn(async () => [{ id: 1, at: new Date(0), tags: ["a"] }]);
    const store = newStore(true);
    await page(async () => {
      const a = await cachedRead("Workflow", "findMany", { where: { x: 1 } }, run);
      const b = await cachedRead("Workflow", "findMany", { where: { x: 1 } }, run);
      a[0]!.tags.push("changed");
      a.push({ id: 2, at: new Date(1), tags: [] });
      const c = await cachedRead("Workflow", "findMany", { where: { x: 1 } }, run);
      expect(b).toEqual([{ id: 1, at: new Date(0), tags: ["a"] }]);
      expect(c).toEqual([{ id: 1, at: new Date(0), tags: ["a"] }]);
      expect(b[0]).not.toBe(c[0]);
    }, store);
    expect(run).toHaveBeenCalledTimes(1);
    expect(store.hits).toBe(2);
  });
  it("two parts asking at the same moment share ONE trip", async () => {
    const run = vi.fn(() => new Promise<number>((r) => setTimeout(() => r(7), 5)));
    const [a, b] = await page(() => Promise.all([cachedRead("User", "findUnique", { where: { id: "u" } }, run), cachedRead("User", "findUnique", { where: { id: "u" } }, run)]));
    expect([a, b]).toEqual([7, 7]);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("a different question (other arguments, other operation, other table) is a different trip", async () => {
    const run = vi.fn(async () => 1);
    await page(async () => {
      await cachedRead("User", "findMany", { take: 1 }, run);
      await cachedRead("User", "findMany", { take: 2 }, run);
      await cachedRead("User", "count", { take: 1 }, run);
      await cachedRead("Report", "findMany", { take: 1 }, run);
    });
    expect(run).toHaveBeenCalledTimes(4);
  });
  it("a failed read is not kept: the next ask tries again", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(3);
    await page(async () => {
      await expect(cachedRead("Report", "findFirst", {}, run)).rejects.toThrow("down");
      expect(await cachedRead("Report", "findFirst", {}, run)).toBe(3);
    });
  });
  it("a write inside the page throws the page's answers away (a read after a save reads again)", async () => {
    const run = vi.fn(async () => 1);
    await page(async () => {
      await cachedRead("Report", "findFirst", {}, run);
      noteWrite("update", { id: 1 });
      await cachedRead("Report", "findFirst", {}, run);
    });
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("a …Many that changed nothing (the expiry sweep every page runs) is not a write; one that changed a row is", async () => {
    const run = vi.fn(async () => 1);
    await page(async () => {
      await cachedRead("Report", "findFirst", {}, run);
      noteWrite("updateMany", { count: 0 });
      await cachedRead("Report", "findFirst", {}, run);
      noteWrite("updateMany", { count: 2 });
      await cachedRead("Report", "findFirst", {}, run);
    });
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("what is never cached", () => {
  it("outside a page request (a save, the worker, a script): every read goes to the database", async () => {
    const run = vi.fn(async () => 1);
    await withTiming(newStore(false), async () => {
      await cachedRead("Setting", "findUnique", { where: { key: "k" } }, run);
      await cachedRead("Setting", "findUnique", { where: { key: "k" } }, run);
    });
    await cachedRead("Setting", "findUnique", { where: { key: "k" } }, run);
    expect(run).toHaveBeenCalledTimes(3);
  });
  it("a write operation is never served from the cache, and READ_CACHE=off switches it all off", async () => {
    const run = vi.fn(async () => 1);
    await page(async () => {
      await cachedRead("Setting", "update", { where: { key: "k" } }, run);
      await cachedRead("Setting", "update", { where: { key: "k" } }, run);
    });
    expect(run).toHaveBeenCalledTimes(2);
    vi.stubEnv("READ_CACHE", "off");
    await page(async () => {
      await cachedRead("Setting", "findUnique", { where: { key: "k" } }, run);
      await cachedRead("Setting", "findUnique", { where: { key: "k" } }, run);
    });
    vi.unstubAllEnvs();
    expect(run).toHaveBeenCalledTimes(4);
  });
  it("arguments that cannot be written as text (a BigInt) are asked, not cached", async () => {
    const run = vi.fn(async () => 1);
    await page(async () => {
      await cachedRead("Report", "findMany", { where: { n: BigInt(1) } }, run);
      await cachedRead("Report", "findMany", { where: { n: BigInt(1) } }, run);
    });
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("between pages", () => {
  it("a heavy table (months of spend) is kept 30 s", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T10:00:00Z"));
    const run = vi.fn(async () => 1);
    const ask = () => page(() => cachedRead("InsightDaily", "groupBy", { by: ["objectId"] }, run));
    await ask();
    vi.setSystemTime(Date.now() + HEAVY_MS - 100);
    await ask();
    expect(run).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 200);
    await ask();
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("a steady table is kept 15 s, a live one 4 s, any other not at all", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T10:00:00Z"));
    const run = vi.fn(async () => 1);
    const ask = (model: string) => page(() => cachedRead(model, "findMany", {}, run));
    for (const m of ["Setting", "Approval", "Report"]) await ask(m);
    expect(run).toHaveBeenCalledTimes(3);
    vi.setSystemTime(Date.now() + LIVE_MS - 100);
    for (const m of ["Setting", "Approval", "Report"]) await ask(m);
    expect(run).toHaveBeenCalledTimes(4); // only «Report» asked again
    vi.setSystemTime(Date.now() + 200);
    for (const m of ["Setting", "Approval"]) await ask(m);
    expect(run).toHaveBeenCalledTimes(5); // the live one expired
    vi.setSystemTime(Date.now() + STEADY_MS);
    await ask("Setting");
    expect(run).toHaveBeenCalledTimes(6);
  });
  it("a write by this process throws away what the next page would have read", async () => {
    const run = vi.fn(async () => "old");
    await page(() => cachedRead("Setting", "findUnique", { where: { key: "mode" } }, run));
    await page(async () => noteWrite("upsert", { key: "mode" }));
    expect(await page(() => cachedRead("Setting", "findUnique", { where: { key: "mode" } }, run))).toBe("old");
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("a read that was in flight when a write finished is not kept for the next page", async () => {
    let release: (v: string) => void = () => undefined;
    const slow = vi.fn(() => new Promise<string>((r) => (release = r)));
    const first = page(() => cachedRead("Setting", "findUnique", { where: { key: "mode" } }, slow));
    noteWrite("upsert", { key: "mode" });
    release("stale");
    await first;
    const fresh = vi.fn(async () => "fresh");
    expect(await page(() => cachedRead("Setting", "findUnique", { where: { key: "mode" } }, fresh))).toBe("fresh");
  });
  it("the first caller changing the answer it got cannot change what the next page is given", async () => {
    const run = vi.fn(async () => ({ list: [1], at: new Date(0) }));
    const a = await page(() => cachedRead("Goal", "findFirst", {}, run));
    a.list.push(99);
    a.at.setTime(5);
    const b = await page(() => cachedRead("Goal", "findFirst", {}, run));
    expect(b).toEqual({ list: [1], at: new Date(0) });
  });
});

describe("copyOf", () => {
  it("copies dates, lists and plain objects, and leaves a class instance (a Decimal) shared", () => {
    class Money {
      constructor(public v: string) {}
    }
    const m = new Money("1.5");
    const src = { d: new Date(1), l: [{ a: 1 }], m, n: null, s: "x" };
    const c = copyOf(src);
    expect(c).toEqual(src);
    expect(c.d).not.toBe(src.d);
    expect(c.l[0]).not.toBe(src.l[0]);
    expect(c.m).toBe(m);
  });
});

describe("the header says how many reads the cache answered", () => {
  it("«N queries, M cached» — only when the cache answered something", () => {
    expect(serverTimingLine({ db: 1, queries: 5, hits: 12, layout: null, page: null, total: 2 })).toBe('db;dur=1;desc="5 queries, 12 cached", total;dur=2');
    expect(serverTimingLine({ db: 1, queries: 5, hits: 0, layout: null, page: null, total: 2 })).toContain('desc="5 queries"');
    const s = newStore(true);
    s.hits = 3;
    expect(snapshot(s).hits).toBe(3);
  });
});
