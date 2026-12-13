/** v7 · step 4-A (D247) — /api/agents/has: owner only, no write in demo, only agents the site knows, and only the rows sent change. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true, demo: false, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] ?? null, setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));

import { GET, PUT } from "@/app/api/agents/has/route";

const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
const json = async (r: Response) => (await r.json()) as Record<string, any>;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.allowed = true;
  h.demo = false;
  h.settings = {};
  await h.db.actor.create({ data: { key: "claude", name: "Claude", kind: "agent", active: true } });
  await h.db.actor.create({ data: { key: "muse", name: "ميوز", kind: "agent", active: true } });
});

describe("/api/agents/has", () => {
  it("is for the owner only (both ways)", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put({ has: { claude: ["laptop_browser"] } })).status).toBe(403);
    expect(h.settings["agents.has"]).toBeUndefined();
  });
  it("says what the site knows (built in) and what the owner wrote", async () => {
    const before = await json(await GET());
    expect(before.agents.find((a: any) => a.key === "muse")).toMatchObject({ has: ["muse_browser"], builtIn: true });
    expect(before.agents.find((a: any) => a.key === "claude")).toMatchObject({ has: [], builtIn: true });
    await put({ has: { claude: ["laptop_browser"] } });
    const after = await json(await GET());
    expect(after.agents.find((a: any) => a.key === "claude")).toMatchObject({ has: ["laptop_browser"], builtIn: false });
    expect(after.agents.find((a: any) => a.key === "muse")).toMatchObject({ builtIn: true });
  });
  it("saves only the agents named; the rest stay as they were", async () => {
    await put({ has: { claude: ["laptop_browser"] } });
    await put({ has: { muse: [] } });
    expect(h.settings["agents.has"]).toEqual({ claude: ["laptop_browser"], muse: [] });
  });
  it("refuses an agent the site does not know, a need it does not know, and «nothing»", async () => {
    expect((await put({ has: { ghost: ["laptop_browser"] } })).status).toBe(400);
    expect((await put({ has: { claude: ["wifi"] } })).status).toBe(400);
    expect((await put({ has: { claude: ["nothing"] } })).status).toBe(400);
    expect((await put({ has: { __proto__x: [] }, extra: 1 })).status).toBe(400);
    expect(h.settings["agents.has"]).toBeUndefined();
  });
  it("writes nothing in demo", async () => {
    h.demo = true;
    expect((await put({ has: { claude: ["laptop_browser"] } })).status).toBe(409);
    expect(h.settings["agents.has"]).toBeUndefined();
  });
});
