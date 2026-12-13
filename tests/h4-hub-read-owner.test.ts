import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "@/server/api-token";

const h = vi.hoisted(() => ({ created: null as null | Record<string, unknown>, live: 0, row: null as null | { id: string; scopes: string[]; revokedAt: Date | null }, updated: null as unknown, set: null as unknown, studioWhere: null as unknown }));
vi.mock("@/server/auth", async () => {
  const real = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return { ...real, requireCapability: vi.fn(async () => ({ id: "owner", demo: false })) };
});
vi.mock("@/server/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/server/settings", () => ({ getSetting: vi.fn(async () => ({ on: false })), setSetting: vi.fn(async (_k: string, v: unknown) => void (h.set = v)) }));
vi.mock("@/server/db", () => ({
  db: {
    apiToken: {
      count: vi.fn(async () => h.live),
      create: vi.fn(async (a: { data: Record<string, unknown> }) => ((h.created = a.data), { id: "new1", name: a.data.name, scopes: a.data.scopes })),
      findUnique: vi.fn(async () => h.row),
      update: vi.fn(async (a: unknown) => ((h.updated = a), {})),
      findMany: vi.fn(async (a: { where: unknown }) => ((h.studioWhere = a.where), [])),
    },
  },
}));

const post = (body: unknown) => new Request("https://x.test", { method: "POST", body: JSON.stringify(body) });

describe("owner doors of the hub", () => {
  beforeEach(() => ((h.created = null), (h.live = 0), (h.row = null), (h.updated = null), (h.set = null)));
  it("a new token has its own prefix, only the ticked doors, and its hash is what is stored", async () => {
    const { POST } = await import("@/app/api/hub-read/tokens/route");
    const r = await POST(post({ name: "نظام", doors: ["hub:read:videos", "hub:read:videos"] }));
    const b = (await r.json()) as { token: string };
    expect(b.token.startsWith("mbr_")).toBe(true);
    expect(h.created).toMatchObject({ scopes: ["hub:read:videos"], tokenHash: hashToken(b.token), prefix: b.token.slice(0, 10) });
  });
  it("no other scope can be asked for (mcp, command, unknown) and five live tokens is the cap", async () => {
    const { POST } = await import("@/app/api/hub-read/tokens/route");
    for (const doors of [["mcp"], ["command.read"], ["hub:read:other"], []]) expect((await POST(post({ name: "x", doors }))).status).toBe(400);
    h.live = 5;
    expect((await POST(post({ name: "x", doors: ["hub:read:videos"] }))).status).toBe(409);
  });
  it("revoke stops a hub token and finds no token of another kind", async () => {
    const { DELETE } = await import("@/app/api/hub-read/tokens/[id]/route");
    const ctx = { params: Promise.resolve({ id: "a" }) };
    h.row = { id: "a", scopes: ["mcp"], revokedAt: null };
    expect((await DELETE(new Request("https://x.test"), ctx)).status).toBe(404);
    expect(h.updated).toBeNull();
    h.row = { id: "a", scopes: ["hub:read:videos"], revokedAt: null };
    expect((await DELETE(new Request("https://x.test"), ctx)).status).toBe(200);
    expect(h.updated).toMatchObject({ data: { revokedAt: expect.any(Date) } });
  });
  it("the switch is written as exactly {on}", async () => {
    const { PUT } = await import("@/app/api/hub-read/route");
    expect((await PUT(new Request("https://x.test", { method: "PUT", body: JSON.stringify({ on: true }) }))).status).toBe(200);
    expect(h.set).toEqual({ on: true });
    expect((await PUT(new Request("https://x.test", { method: "PUT", body: JSON.stringify({ on: true, extra: 1 }) }))).status).toBe(400);
  });
  it("the studio's token list leaves the hub tokens out", async () => {
    const { GET } = await import("@/app/api/studio/tokens/route");
    await GET();
    expect(JSON.stringify(h.studioWhere)).toContain("hub:read:videos");
  });
});

describe("expiry and the agent link", () => {
  it("an owner-chosen number of days becomes expiresAt; empty = never", async () => {
    const { POST } = await import("@/app/api/hub-read/tokens/route");
    h.created = null;
    await POST(post({ name: "x", doors: ["hub:read:videos"], days: 30 }));
    const at = (h.created as unknown as { expiresAt: Date }).expiresAt.getTime() - Date.now();
    expect(at).toBeGreaterThan(29.9 * 86_400_000);
    expect(at).toBeLessThan(30.1 * 86_400_000);
    await POST(post({ name: "x", doors: ["hub:read:videos"] }));
    expect((h.created as unknown as { expiresAt: Date | null }).expiresAt).toBeNull();
    expect((await POST(post({ name: "x", doors: ["hub:read:videos"], days: 0 }))).status).toBe(400);
    expect((await POST(post({ name: "x", doors: ["hub:read:videos"], days: 9999 }))).status).toBe(400);
  });
  it("a hub key is not counted as «Claude's old key» when the link of an agent is read", () => {
    const src = readFileSync("src/server/agent-link.ts", "utf8");
    expect(src).toMatch(/actorKey: null, NOT: \{ scopes: \{ hasSome: \[\.\.\.HUB_SCOPES\] \} \}/);
  });
});
