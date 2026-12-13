import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb() as never;
  return { db: h.db };
});

describe("a key made for another system is not Claude's", () => {
  it("an untied key with hub scopes does not make «Claude connected»; an untied MCP key still does", async () => {
    const { loadAgentLinks } = await import("@/server/agent-link");
    await h.db.actor.create({ data: { key: "claude", name: "Claude", kind: "agent", lastSeenAt: null } });
    await h.db.apiToken.create({ data: { name: "mashhad", tokenHash: "h-hub", prefix: "mbr_a", actorKey: null, scopes: ["hub:read:videos"], lastUsedAt: new Date("2026-12-10T10:00:00Z") } });
    expect((await loadAgentLinks(["claude"])).get("claude")).toMatchObject({ linked: false, why: "no_token" });
    await h.db.apiToken.create({ data: { name: "old", tokenHash: "h-old", prefix: "mbm_old", actorKey: null, scopes: ["mcp"], lastUsedAt: new Date("2026-12-10T10:00:00Z") } });
    expect((await loadAgentLinks(["claude"])).get("claude")).toMatchObject({ linked: true });
  });
});
