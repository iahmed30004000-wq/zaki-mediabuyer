import { beforeEach, describe, expect, it, vi } from "vitest";
import { HUB_SCOPES, isHubToken, parseVideoQuery, videoPage, videoRowOut, ammanDayStart, hubReadOf, PLAIN, MAX_PAGE } from "@/core/hub-read";
import { isMcpToken } from "@/core/token-scopes";
import { hashToken } from "@/server/api-token";

const T0 = new Date("2026-12-10T10:00:00Z");
const row = (i: number, extra: Record<string, unknown> = {}) => ({ id: `id${String(i).padStart(3, "0")}`, job: "J1", vName: `AB_V${String(i).padStart(3, "0")}`, productCode: "AB", status: "ready", createdAt: T0, updatedAt: new Date(T0.getTime() + i * 1000), ...extra });
const q = (s = "") => parseVideoQuery(new URLSearchParams(s)) as Exclude<ReturnType<typeof parseVideoQuery>, string>;

describe("hub-read core", () => {
  it("a hub token carries hub scopes only and is never an MCP token", () => {
    expect(isHubToken(["hub:read:videos"])).toBe(true);
    expect(isHubToken(["hub:read:videos", "mcp"])).toBe(false);
    expect(isHubToken([])).toBe(false);
    for (const s of HUB_SCOPES) expect(isMcpToken([s])).toBe(false);
  });
  it("the switch is off unless exactly true", () => {
    expect(hubReadOf(undefined).on).toBe(false);
    expect(hubReadOf({ on: "yes" }).on).toBe(false);
    expect(hubReadOf({ on: true }).on).toBe(true);
  });
  it("parses the query and refuses a bad one with a sentence", () => {
    expect(q("status=ready,winner&product=AB&since=2026-12-01&limit=5")).toMatchObject({ statuses: ["ready", "winner"], product: "AB", limit: 5 });
    expect(q("").limit).toBe(MAX_PAGE);
    expect(q("limit=9999").limit).toBe(MAX_PAGE);
    for (const bad of ["status=nope", "product=a b", "since=2026-02-31", "since=yesterday", "limit=0", "limit=abc", "cursor=%%%"]) expect(typeof parseVideoQuery(new URLSearchParams(bad))).toBe("string");
  });
  it("a day starts at 00:00 in Amman (UTC+3)", () => {
    expect(ammanDayStart("2026-12-01")?.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(ammanDayStart("2026-13-01")).toBeNull();
  });
  it("a row leaves with the six contract fields only; the plain pattern and privacy skip the rest", () => {
    const out = videoRowOut({ ...row(1), driveFileId: "SECRET", notes: "x", metaVideoId: "9" } as never);
    expect(Object.keys(out!).sort()).toEqual(["createdAt", "job", "number", "productCode", "status", "updatedAt"]);
    expect(videoRowOut(row(1, { vName: "عربي" }))).toBeNull();
    expect(videoRowOut(row(1, { status: "weird" }))).toBeNull();
    expect(videoRowOut(row(1, { vName: "0791234567" }))).toBeNull();
    expect(PLAIN.test("a".repeat(61))).toBe(false);
  });
  it("a page counts what it skipped and gives a cursor only when there is more; the cursor is good for the same filters only", () => {
    const query = q("limit=2");
    const p = videoPage(query, [row(1), row(2, { vName: "bad name" }), row(3)], T0);
    expect(p).toMatchObject({ schema: "hub-read.v1", skipped: 1 });
    expect(p.items).toHaveLength(1);
    expect(p.nextCursor).toBeTruthy();
    expect(videoPage(query, [row(1), row(2)], T0).nextCursor).toBeNull();
    expect(typeof parseVideoQuery(new URLSearchParams(`limit=2&product=ZZ&cursor=${p.nextCursor}`))).toBe("string");
    const again = parseVideoQuery(new URLSearchParams(`limit=2&cursor=${p.nextCursor}`));
    expect(typeof again).toBe("object");
    expect((again as { cursor: { id: string } }).cursor.id).toBe("id002");
  });
});

// ── the doors ────────────────────────────────────────────────────────────────────────────────────────────────────────
const h = vi.hoisted(() => ({ token: null as null | { id: string; scopes: string[]; revokedAt: Date | null; expiresAt: Date | null; lastUsedAt: Date | null }, on: true, copy: null as unknown, videos: [] as unknown[], lastWhere: null as unknown, seq: 0 }));
vi.mock("@/server/db", () => ({
  db: {
    apiToken: { findUnique: vi.fn(async () => h.token), update: vi.fn(async () => ({})) },
    videoBankItem: { findMany: vi.fn(async (a: { where: unknown }) => ((h.lastWhere = a.where), h.videos)) },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: vi.fn(async (k: string) => (k === "bank.videos" ? h.copy : { on: h.on })), setSetting: vi.fn() }));

const call = async (path: "videos" | "test-results", qs = "", auth: string | null = "Bearer mbr_x") => {
  const mod = path === "videos" ? await import("@/app/api/v1/hub/videos/route") : await import("@/app/api/v1/hub/test-results/route");
  return mod.GET(new Request(`https://x.test/api/v1/hub/${path}${qs}`, { headers: auth ? { authorization: auth } : {} }));
};
const tok = (scopes: string[], extra = {}) => ({ id: `t${++h.seq}`, scopes, revokedAt: null, expiresAt: null, lastUsedAt: new Date(), ...extra });

describe("the doors", () => {
  beforeEach(() => {
    h.token = tok(["hub:read:videos"]);
    h.on = true;
    h.videos = [row(1), row(2)];
    h.lastWhere = null;
  });
  it("no token / unknown / revoked → 401; a token of another door or an MCP token → 403", async () => {
    expect((await call("videos", "", null)).status).toBe(401);
    h.token = null;
    expect((await call("videos")).status).toBe(401);
    h.token = tok(["hub:read:videos"], { revokedAt: new Date() });
    expect((await call("videos")).status).toBe(401);
    h.token = tok(["hub:read:results"]);
    expect((await call("videos")).status).toBe(403);
    h.token = tok(["mcp"]);
    expect((await call("videos")).status).toBe(403);
    h.token = tok(["handoff", "command.read", "vp:read"]);
    expect((await call("videos")).status).toBe(403);
  });
  it("a hub token opens no other door (its scope is not accepted by the MCP check)", async () => {
    const { requireToken } = await import("@/server/api-token");
    h.token = tok(["hub:read:videos"]);
    for (const s of ["mcp", "handoff", "videos", "command.read", "vp:read", "hub:read:results"] as const) await expect(requireToken(new Request("https://x.test", { headers: { authorization: "Bearer mbr_x" } }), s)).rejects.toMatchObject({ status: 403 });
  });
  it("switched off → 404 «hub_off», nothing read", async () => {
    h.on = false;
    const r = await call("videos");
    expect(r.status).toBe(404);
    expect(((await r.json()) as { code: string }).code).toBe("hub_off");
    expect(h.lastWhere).toBeNull();
  });
  it("answers the page, no-store, the six fields only; a bad query is 400", async () => {
    const r = await call("videos", "?status=ready&since=2026-12-01");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const b = (await r.json()) as { schema: string; items: Record<string, unknown>[]; nextCursor: string | null };
    expect(b.schema).toBe("hub-read.v1");
    expect(b.items).toHaveLength(2);
    expect(Object.keys(b.items[0]!).sort()).toEqual(["createdAt", "job", "number", "productCode", "status", "updatedAt"]);
    expect(h.lastWhere).toMatchObject({ AND: expect.any(Array) });
    expect((await call("videos", "?status=nope")).status).toBe(400);
  });
  it("30 calls a minute for a token, then 429 with Retry-After", async () => {
    h.token = tok(["hub:read:videos"]);
    const id = h.token.id;
    let last = 200;
    for (let i = 0; i < 31; i++) {
      h.token = { ...tok(["hub:read:videos"]), id };
      last = (await call("videos")).status;
    }
    expect(last).toBe(429);
  });
  it("the results door reads the stored copy: rows per country, builtAt, a cursor round trip, and the off switch", async () => {
    h.token = tok(["hub:read:results"]);
    h.copy = { builtAt: "2026-12-14T06:00:00.000Z", ruleVersion: 2, products: ["AA"], rows: [[0, 0, 1, 0, 20000], [0, 0, 2, 4, 20001], [1, 0, 1, 0, 20002]] };
    const first = await (await call("test-results", "?limit=2")).json();
    expect(first).toMatchObject({ builtAt: "2026-12-14T06:00:00.000Z" });
    expect(first.items.map((i: { country: string; number: string }) => `${i.country}${i.number}`)).toEqual(["JOAA_V001", "SYAA_V001"]);
    const second = await (await call("test-results", `?limit=2&cursor=${first.nextCursor}`)).json();
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    h.on = false;
    expect((await call("test-results")).status).toBe(404);
    h.on = true;
    h.copy = null;
  });
  it("the results door answers from the stored copy (never built = no rows and builtAt null, not a guess); the scope still decides who may ask", async () => {
    h.token = tok(["hub:read:results"]);
    const r = await call("test-results");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ schema: "hub-read.v1", items: [], nextCursor: null, builtAt: null });
    expect((await call("test-results", "?country=XX")).status).toBe(400);
    h.token = tok(["hub:read:videos"]);
    expect((await call("test-results")).status).toBe(403);
    expect(hashToken("a")).toHaveLength(64);
  });
});

describe("the door is reachable with a key and no cookie", () => {
  it("the middleware lets /api/v1/hub/* through without a session (the route checks the key), and still shuts the owner's routes", async () => {
    const { NextRequest } = await import("next/server");
    const { middleware } = await import("@/middleware");
    const { TOKEN_ROUTES } = await import("@/core/auth-guards");
    const res = await middleware(new NextRequest("https://mediabuyer.example.com/api/v1/hub/videos", { headers: { authorization: "Bearer mbr_x" } }));
    expect(res.status).toBe(200);
    expect((await middleware(new NextRequest("https://mediabuyer.example.com/api/v1/hub/test-results"))).status).toBe(200);
    expect((await middleware(new NextRequest("https://mediabuyer.example.com/api/hub-read"))).status).toBe(401);
    expect((await middleware(new NextRequest("https://mediabuyer.example.com/api/hub-read/tokens", { method: "POST" }))).status).toBe(401);
    expect(TOKEN_ROUTES.some((r) => r.test("/api/v1/hub/videos"))).toBe(true);
    expect(TOKEN_ROUTES.some((r) => r.test("/api/hub-read"))).toBe(false);
  });
  it("one limit for both doors: a token with both scopes gets 30 a minute in all", async () => {
    h.token = tok(["hub:read:videos", "hub:read:results"]);
    const id = h.token.id;
    let blocked = 0;
    for (let i = 0; i < 32; i++) {
      h.token = { ...tok(["hub:read:videos", "hub:read:results"]), id };
      const r = await call(i % 2 ? "videos" : "test-results");
      if (r.status === 429) blocked++;
    }
    expect(blocked).toBe(2);
  });
  it("an expired key is refused", async () => {
    h.token = tok(["hub:read:videos"], { expiresAt: new Date(Date.now() - 1000) });
    expect((await call("videos")).status).toBe(401);
  });
});

describe("https only, and paging end to end", () => {
  it("plain http is refused (400, no redirect) before the key is even looked at; https or no header goes on", async () => {
    const mod = await import("@/app/api/v1/hub/videos/route");
    h.token = tok(["hub:read:videos"]);
    const get = (proto: string | null) => mod.GET(new Request("https://x.test/api/v1/hub/videos", { headers: { authorization: "Bearer mbr_x", ...(proto ? { "x-forwarded-proto": proto } : {}) } }));
    const r = await get("http");
    expect(r.status).toBe(400);
    expect(r.headers.get("location")).toBeNull();
    expect(((await r.json()) as { code: string }).code).toBe("https_only");
    expect((await get("https")).status).toBe(200);
    expect((await get(null)).status).toBe(200);
  });
  it("digits split across the fields never read as a phone number", () => {
    expect(videoRowOut(row(1, { job: "J2026", vName: "AB_V001" }))).not.toBeNull();
  });
  it("every row shows up exactly once across pages, even with equal updatedAt", async () => {
    const all = Array.from({ length: 7 }, (_, i) => row(i + 1, { updatedAt: new Date(T0.getTime() + Math.floor(i / 3) * 1000) }));
    const { db } = await import("@/server/db");
    (db.videoBankItem.findMany as unknown as { mockImplementation: (f: unknown) => void }).mockImplementation(async (a: { where: { AND?: { OR?: { updatedAt: Date | { gt: Date }; id?: { gt: string } }[] }[] }; take: number }) => {
      const cur = a.where.AND?.find((c) => c.OR)?.OR;
      const after = cur ? { at: (cur[0]!.updatedAt as { gt: Date }).gt, id: cur[1]!.id!.gt } : null;
      const sorted = [...all].sort((x, y) => x.updatedAt.getTime() - y.updatedAt.getTime() || x.id.localeCompare(y.id));
      return sorted.filter((r) => !after || r.updatedAt > after.at || (r.updatedAt.getTime() === after.at.getTime() && r.id > after.id)).slice(0, a.take);
    });
    h.token = tok(["hub:read:videos"]);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 6; n++) {
      h.token = { ...tok(["hub:read:videos"]), id: `pg${n}` };
      const b = (await (await call("videos", `?limit=3${cursor ? `&cursor=${cursor}` : ""}`)).json()) as { items: { number: string }[]; nextCursor: string | null };
      seen.push(...b.items.map((i) => i.number));
      cursor = b.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(all.map((r) => r.vName));
  });
});
