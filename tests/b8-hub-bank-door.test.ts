/** B8 · the bars of the video bank for another system: a door of its own, counts only, nothing of a video leaves. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HUB_SCOPES, bankPage, bankRowOut, isHubToken, type BankProgressIn } from "@/core/hub-read";
import { isMcpToken } from "@/core/token-scopes";

const h = vi.hoisted(() => ({ token: null as null | Record<string, unknown>, on: true, rows: [] as Record<string, unknown>[], flow: null as unknown, seq: 0, asked: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    apiToken: { findUnique: async () => h.token, update: async () => ({}) },
    videoBankItem: {
      groupBy: async (a: { where: Record<string, unknown> }) => {
        h.asked.push(a);
        // what the database would answer: the rows counted by product, country and state (rows with no state or no country left out, as the `where` says)
        const live = h.rows.filter((r) => r.flowStatus !== null && r.country !== null);
        const by = new Map<string, Record<string, unknown>>();
        for (const r of live) {
          const k = `${r.productCode}|${r.country}|${r.flowStatus}`;
          const e = by.get(k) ?? { productCode: r.productCode, country: r.country, flowStatus: r.flowStatus, _count: { _all: 0 } };
          (e._count as { _all: number })._all++;
          by.set(k, e);
        }
        return [...by.values()];
      },
    },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "bank.flow" ? h.flow : { on: h.on }) }));

const C = { new: 3, in_ad: 2, success: 1, wronged: 0, failed: 4 };
const bar = (o: Partial<BankProgressIn> = {}): BankProgressIn => ({ product: "kamaaeye", country: "sy", slots: 100, filled: 5, counts: C, ...o });
const tok = (scopes: string[]) => ({ id: `t${++h.seq}`, scopes, revokedAt: null, expiresAt: null, lastUsedAt: new Date() });
const get = async (auth: string | null = "Bearer mbr_x", extra: Record<string, string> = {}) => {
  const mod = await import("@/app/api/v1/hub/bank/route");
  return mod.GET(new Request("https://x.test/api/v1/hub/bank", { headers: { ...(auth ? { authorization: auth } : {}), ...extra } }));
};
const dbRow = (id: string, over: Record<string, unknown> = {}) => ({ id, productCode: "KAMAAEYE", country: "SY", flowStatus: "new", wrongedTimes: 0, createdAt: new Date("2026-12-01"), ...over });

describe("the scope", () => {
  it("is a hub scope of its own: it opens nothing else and is never an MCP scope", () => {
    expect(HUB_SCOPES).toContain("hub:read:bank");
    expect(isHubToken(["hub:read:bank"])).toBe(true);
    expect(isHubToken(["hub:read:bank", "mcp"])).toBe(false);
    expect(isMcpToken(["hub:read:bank"])).toBe(false);
  });
});

describe("the row", () => {
  it("is the explicit list: product, country, slots, filled, the five counts — upper-cased, nothing else", () => {
    expect(bankRowOut({ ...bar(), ...({ name: "KAMA_V1", driveFileId: "x" } as object) })).toEqual({ productCode: "KAMAAEYE", country: "SY", slots: 100, filled: 5, counts: C });
  });
  it("slots not typed stay null (never zero)", () => {
    expect(bankRowOut(bar({ slots: null }))!.slots).toBeNull();
  });
  it("a row that fails a check is skipped, not cut", () => {
    for (const bad of [bar({ product: "has space" }), bar({ country: "SYR" }), bar({ slots: -1 }), bar({ filled: 1.5 }), bar({ counts: { ...C, new: -1 } })]) expect(bankRowOut(bad)).toBeNull();
  });
  it("the page lists the bars in a fixed order whatever the order they came in, and counts what it skipped", () => {
    const a = bankPage([bar({ product: "ZZ", country: "SY" }), bar({ product: "AA", country: "JO" }), bar({ product: "AA", country: "SY" }), bar({ country: "SYR" })], new Date("2026-12-16T10:00:00Z"));
    expect(a.items.map((i) => `${i.country}/${i.productCode}`)).toEqual(["JO/AA", "SY/AA", "SY/ZZ"]);
    expect(a).toMatchObject({ schema: "hub-read.v1", generatedAt: "2026-12-16T10:00:00.000Z", nextCursor: null, skipped: 1 });
    const b = bankPage([bar({ country: "SYR" }), bar({ product: "AA", country: "SY" }), bar({ product: "ZZ", country: "SY" }), bar({ product: "AA", country: "JO" })], new Date("2026-12-16T10:00:00Z"));
    expect(b.items).toEqual(a.items);
  });
});

describe("the door", () => {
  beforeEach(() => {
    Object.assign(h, { token: tok(["hub:read:bank"]), on: true, rows: [dbRow("a"), dbRow("b", { flowStatus: "in_ad" }), dbRow("c", { flowStatus: "success" }), dbRow("d", { country: null })], flow: { slots: { SY: { KAMAAEYE: 100 } } } });
  });
  it("answers the bars from the owner's slots and the states of the videos, counts only", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const b = (await r.json()) as { items: Record<string, unknown>[] };
    expect(b.items).toEqual([{ productCode: "KAMAAEYE", country: "SY", slots: 100, filled: 2, counts: { new: 1, in_ad: 1, success: 1, wronged: 0, failed: 0 } }]);
    expect(JSON.stringify(b)).not.toMatch(/vName|drive|name|job/i);
  });
  it("no key, a revoked key, or a key for another door is refused; the videos' key does not open it", async () => {
    expect((await get(null)).status).toBe(401);
    h.token = { ...tok(["hub:read:bank"]), revokedAt: new Date() };
    expect((await get()).status).toBe(401);
    h.token = tok(["hub:read:videos"]);
    expect((await get()).status).toBe(403);
    h.token = tok(["mcp"]);
    expect((await get()).status).toBe(403);
  });
  it("off until the owner switches the hub on", async () => {
    h.on = false;
    const r = await get();
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ code: "hub_off" });
  });
  it("https only, with no redirect", async () => {
    const r = await get("Bearer mbr_x", { "x-forwarded-proto": "http" });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ code: "https_only" });
  });
  it("the database counts: no video, no name and no Drive id is read, whatever the size of the bank", async () => {
    h.rows = Array.from({ length: 6000 }, (_, i) => dbRow(`i${i}`));
    const r = await get();
    expect(r.status).toBe(200);
    expect((await r.json()) as { items: { counts: { new: number } }[] }).toMatchObject({ items: [{ counts: { new: 6000 } }] });
    expect(JSON.stringify(h.asked[0])).toMatch(/"by":\["productCode","country","flowStatus"\]/);
    expect(JSON.stringify(h.asked[0])).not.toMatch(/vName|driveFileId|scriptText|videoUrl/);
  });
  it("case does not split a bar, and a state nobody knows is not counted", async () => {
    h.rows = [dbRow("a", { productCode: "kamaaeye", country: "sy" }), dbRow("b"), dbRow("c", { flowStatus: "mystery" })];
    expect(await (await get()).json()).toMatchObject({ items: [{ productCode: "KAMAAEYE", country: "SY", filled: 2, counts: { new: 2 } }] });
  });
  it("the same bars the screen shows: the door and the bank view count the same videos the same way", async () => {
    const { progressAll } = await import("@/core/bank-flow");
    const { progressFromCounts } = await import("@/core/bank-flow");
    const items = [dbRow("a"), dbRow("b", { flowStatus: "in_ad" }), dbRow("c", { flowStatus: "wronged" }), dbRow("d", { flowStatus: "failed", productCode: "X1" })].map((r) => ({ id: String(r.id), product: String(r.productCode), country: String(r.country), status: String(r.flowStatus) as never, wrongedTimes: 0, addedAt: "2026-12-01" }));
    const slots = { SY: { KAMAAEYE: 100 } };
    const viaItems = progressAll(items, { slots });
    const viaCounts = progressFromCounts(Object.values(items.reduce<Record<string, { product: string; country: string; status: string; n: number }>>((m, i) => ({ ...m, [`${i.product}|${i.status}`]: { product: i.product, country: i.country, status: i.status, n: (m[`${i.product}|${i.status}`]?.n ?? 0) + 1 } }), {})), { slots });
    expect(viaCounts).toEqual(viaItems);
  });
  it("the door answers 429 once a key has used its calls of the minute, with Retry-After", async () => {
    h.token = tok(["hub:read:bank"]);
    let last: Response | null = null;
    for (let i = 0; i < 31; i++) last = await get();
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toMatch(/^\d+$/);
  });
  it("an empty bank with slots typed is a bar at zero; with nothing typed it is an empty list", async () => {
    h.rows = [];
    expect(await (await get()).json()).toMatchObject({ items: [{ productCode: "KAMAAEYE", country: "SY", slots: 100, filled: 0 }], nextCursor: null });
    h.flow = null;
    expect(await (await get()).json()).toMatchObject({ items: [], nextCursor: null });
  });
});
