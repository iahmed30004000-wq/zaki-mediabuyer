/** D356 · the three small doors of the ads page: the log (3 levels), the chart and the person's page choices. Reads need «ads.view»; the choices are saved for the caller only. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ ok: true, demo: false, history: [] as unknown[] | null, series: [] as unknown[] | null, saved: [] as unknown[] }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.ok) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "u1", demo: s.demo };
  },
}));
vi.mock("@/server/ads-history", () => ({ loadAdsHistory: async () => s.history }));
vi.mock("@/server/ads-series", () => ({ loadAdSetSeries: async () => s.series }));
vi.mock("@/server/ads-page-prefs", async (orig) => ({ ...(await orig<typeof import("@/server/ads-page-prefs")>()), savePagePrefs: async (_u: string, p: unknown) => (s.saved.push(p), { cards: ["spend"], hidden: [], pinned: [] }) }));

const json = (r: Response) => r.json() as Promise<Record<string, unknown>>;

describe("GET /api/ads/history", () => {
  beforeEach(() => Object.assign(s, { ok: true, history: [{ at: new Date("2026-12-10T10:00:00Z"), kind: "stopped", text: "وقف" }] }));
  it("answers the log of a level; 400 for a bad level or id; 404 unknown; nothing for a stranger", async () => {
    const { GET } = await import("@/app/api/ads/history/route");
    const get = (q: string) => GET(new Request(`http://x/api/ads/history?${q}`));
    const r = await get("level=adset&id=9988776655");
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ ok: true, events: [{ kind: "stopped", at: "2026-12-10T10:00:00.000Z" }] });
    expect((await get("level=video&id=9988776655")).status).toBe(400);
    expect((await get("level=ad&id=abc")).status).toBe(400);
    s.history = null;
    expect((await get("level=campaign&id=9988776655")).status).toBe(404);
    s.ok = false;
    expect((await get("level=ad&id=9988776655")).status).toBeGreaterThanOrEqual(400);
  });
});

describe("GET /api/ads/series", () => {
  beforeEach(() => Object.assign(s, { ok: true, series: [{ day: "2026-12-16", spend: 1, purchases: 1 }] }));
  it("answers the line of an ad set; 400 for a bad id; 404 unknown", async () => {
    const { GET } = await import("@/app/api/ads/series/route");
    const get = (id: string) => GET(new Request(`http://x/api/ads/series?id=${id}`));
    expect((await get("9988776655")).status).toBe(200);
    expect((await get("x")).status).toBe(400);
    s.series = null;
    expect((await get("9988776655")).status).toBe(404);
  });
});

describe("PUT /api/ads/page-prefs", () => {
  beforeEach(() => Object.assign(s, { ok: true, demo: false, saved: [] }));
  it("saves the caller's own choices; the demo only echoes; an unknown field is 400", async () => {
    const { PUT } = await import("@/app/api/ads/page-prefs/route");
    const put = (b: unknown) => PUT(new Request("http://x/api/ads/page-prefs", { method: "PUT", body: JSON.stringify(b) }));
    expect((await put({ cards: ["spend"] })).status).toBe(200);
    expect(s.saved).toEqual([{ cards: ["spend"] }]);
    // the last filter of ONE tab is sent alone (the bar saves the tab it is on), and an unknown tab is refused
    expect((await put({ last: { bank: "product=AAA" } })).status).toBe(200);
    expect((await put({ last: { bank: "" } })).status).toBe(200);
    expect((await put({ last: { zzz: "a=1" } })).status).toBe(400);
    s.saved = [{ cards: ["spend"] }];
    expect((await put({ other: 1 })).status).toBe(400);
    s.demo = true;
    const d = await json(await put({ hidden: ["abc123"] }));
    expect(d).toMatchObject({ ok: true, demo: true });
    expect(s.saved).toHaveLength(1);
  });
});

import { sanitizePrefs } from "@/server/ads-page-prefs";
describe("the page choices are read safely", () => {
  it("known cards only, ids that look like ids, each once; nothing usable = the five of the design", () => {
    expect(sanitizePrefs(null)).toEqual({ cards: ["spend", "orders", "costPerOrder", "profit", "perProduct"], hidden: [], pinned: [], perPage: 10, last: {} });
    expect(sanitizePrefs({ cards: ["clicks", "x"], hidden: ["abc123", "abc123", "<b>", 5], pinned: ["p12345"] })).toEqual({ cards: ["clicks"], hidden: ["abc123"], pinned: ["p12345"], perPage: 10, last: {} });
    // the page size: a whole number from 3 to 50, else 10
    expect(sanitizePrefs({ perPage: 20 }).perPage).toBe(20);
    for (const bad of [0, 2, 51, 7.5, "10", null]) expect(sanitizePrefs({ perPage: bad }).perPage).toBe(10);
  });
});
