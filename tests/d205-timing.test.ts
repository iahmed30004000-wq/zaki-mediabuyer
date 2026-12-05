/**
 * D205 · the clock of a request (Server-Timing) and the worker-made health facts.
 * The line, the ring and the summary are pure; the store is checked with a real http server whose request listener awaits like a page does.
 */
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isMeasured, pushRing, serverTimingLine, timingPath, timingSummary, type TimingRow } from "@/core/server-timing";

describe("the header's line", () => {
  it("says db, layout, page and total — a part that was not measured is left out, never 0", () => {
    expect(serverTimingLine({ db: 12.34, queries: 5, layout: 40, page: 90.04, total: 150 })).toBe('db;dur=12.3;desc="5 queries", layout;dur=40, page;dur=90, total;dur=150');
    expect(serverTimingLine({ db: 1, queries: 1, layout: null, page: null, total: 2 })).toBe('db;dur=1;desc="1 queries", total;dur=2');
  });
  it("the files that are only files are not measured", () => {
    expect(isMeasured("/_next/static/chunks/a.js")).toBe(false);
    expect(isMeasured("/icons/a.png")).toBe(false);
    expect(isMeasured("/sw.js")).toBe(false);
    expect(isMeasured("/dashboard?tab=ads")).toBe(true);
    expect(isMeasured("/api/health")).toBe(true);
  });
  it("a path keeps no query and no id", () => {
    expect(timingPath("/numbers/products/AB12?name=zaki")).toBe("/numbers/products/AB12");
    expect(timingPath("/tasks/123e4567-e89b-12d3-a456-426614174000/edit")).toBe("/tasks/:id/edit");
  });
});

describe("the ring and its summary", () => {
  const row = (path: string, total: number): TimingRow => ({ at: "x", method: "GET", path, status: 200, db: 1, queries: 1, layout: 1, page: 1, total, done: total + 5 });
  it("keeps the newest rows and drops the oldest", () => {
    const ring: number[] = [];
    for (let i = 0; i < 5; i++) pushRing(ring, i, 3);
    expect(ring).toEqual([4, 3, 2]);
  });
  it("per screen: how many, the middle and the slowest first byte", () => {
    const s = timingSummary([row("/a", 100), row("/a", 300), row("/a", 200), row("/b", 50)]);
    expect(s[0]).toEqual({ route: "GET /a", n: 3, median: 200, max: 300 });
    expect(s[1]).toEqual({ route: "GET /b", n: 1, median: 50, max: 50 });
  });
});

describe("the store, on a real http server", () => {
  let server: http.Server;
  let port = 0;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  beforeAll(async () => {
    const { installTiming } = await import("@/server/timing-http");
    const { addDb, timed } = await import("@/server/timing");
    installTiming();
    server = http.createServer(async (req, res) => {
      if (req.url?.startsWith("/page")) {
        await timed("layout", async () => {
          await sleep(20);
        });
        await timed("page", async () => {
          addDb(7);
          addDb(5);
          await sleep(30);
        });
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("ok");
        return;
      }
      res.writeHead(200);
      res.end("file");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const get = (path: string) => new Promise<http.IncomingMessage>((resolve) => http.get({ host: "127.0.0.1", port, path }, (res) => { res.resume(); res.on("end", () => resolve(res)); }));

  it("a page answer carries db, layout, page and total — total is at least what the parts waited", async () => {
    const res = await get("/page?secret=1");
    const line = String(res.headers["server-timing"]);
    const part = (name: string) => Number(new RegExp(`${name};dur=([0-9.]+)`).exec(line)?.[1]);
    expect(line).toContain('db;dur=12;desc="2 queries"');
    expect(part("layout")).toBeGreaterThanOrEqual(15);
    expect(part("page")).toBeGreaterThanOrEqual(25);
    expect(part("total")).toBeGreaterThanOrEqual(45);
  });
  it("the ring keeps it without the query, and a static file leaves no header and no row", async () => {
    await get("/page?x=2");
    const file = await get("/_next/static/a.js");
    expect(file.headers["server-timing"]).toBeUndefined();
    await sleep(20);
    const { recentTimings } = await import("@/server/timing");
    const rows = recentTimings();
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0]).toMatchObject({ method: "GET", path: "/page", status: 200, queries: 2 });
    expect(rows[0]!.done).toBeGreaterThanOrEqual(rows[0]!.total);
    expect(rows.some((r) => r.path.startsWith("/_next"))).toBe(false);
  });
  it("outside a request nothing happens and nothing throws", async () => {
    const { addDb, timed, timedPage } = await import("@/server/timing");
    addDb(5);
    expect(await timed("page", async () => 7)).toBe(7);
    expect(await timedPage(async (a: number) => a + 1)(1)).toBe(2);
  });
});

describe("the worker's health facts", () => {
  it("writes one row; the spend check is kept for five minutes, the one-time tasks are made every time", async () => {
    const rows = new Map<string, unknown>();
    const oneTime = vi.fn(async () => ({ tasks: [{ job: "x" }], productLinks: null }));
    const spend = vi.fn(async () => ({ from: "2026-11-08", days: [], coverage: {} }));
    vi.resetModules();
    vi.doMock("@/server/db", () => ({
      db: {
        setting: {
          findUnique: async ({ where }: { where: { key: string } }) => (rows.has(where.key) ? { value: rows.get(where.key) } : null),
          upsert: async ({ where, create }: { where: { key: string }; create: { value: unknown } }) => rows.set(where.key, create.value),
        },
      },
    }));
    vi.doMock("@/server/one-time", () => ({ loadOneTime: oneTime }));
    vi.doMock("@/server/spend-check", () => ({ loadSpendCheck: spend }));
    const { refreshHealthFacts, readHealthFacts } = await import("@/server/health-facts");
    const t0 = new Date("2026-11-22T10:00:00Z");
    await refreshHealthFacts(t0);
    await refreshHealthFacts(new Date(t0.getTime() + 60_000));
    expect(oneTime).toHaveBeenCalledTimes(2);
    expect(spend).toHaveBeenCalledTimes(1);
    await refreshHealthFacts(new Date(t0.getTime() + 6 * 60_000));
    expect(spend).toHaveBeenCalledTimes(2);
    const facts = await readHealthFacts();
    expect(facts).toMatchObject({ at: "2026-11-22T10:06:00.000Z", spendAt: "2026-11-22T10:06:00.000Z", oneTime: { tasks: [{ job: "x" }] } });
  });
  it("a reading that fails keeps what was stored, and never throws", async () => {
    const rows = new Map<string, unknown>([["health.facts", { at: "2026-11-22T10:00:00.000Z", spendAt: "2026-11-22T10:00:00.000Z", oneTime: { old: true }, spendCheck: { old: true } }]]);
    vi.resetModules();
    vi.doMock("@/server/db", () => ({
      db: {
        setting: {
          findUnique: async ({ where }: { where: { key: string } }) => (rows.has(where.key) ? { value: rows.get(where.key) } : null),
          upsert: async ({ where, create }: { where: { key: string }; create: { value: unknown } }) => rows.set(where.key, create.value),
        },
      },
    }));
    vi.doMock("@/server/one-time", () => ({ loadOneTime: async () => { throw new Error("down"); } }));
    vi.doMock("@/server/spend-check", () => ({ loadSpendCheck: async () => { throw new Error("down"); } }));
    const { refreshHealthFacts, readHealthFacts } = await import("@/server/health-facts");
    await refreshHealthFacts(new Date("2026-11-22T10:10:00Z"));
    expect(await readHealthFacts()).toMatchObject({ oneTime: { old: true }, spendCheck: { old: true } });
  });
});
