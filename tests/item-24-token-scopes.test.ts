/** Item 24 (D272): `mcp:jobs` — Muse may send its own map of jobs (`push_jobs`) and nothing else of `push`; the owner gives it to an existing token from the settings (PATCH), owner only, audited. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true, demo: false, audits: [] as unknown[][] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.audits.push(a) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { MCP_SCOPES, SCOPE_AR, toolAllowed, toolsOf } from "@/core/token-scopes";
import { PATCH } from "@/app/api/mcp/tokens/[id]/route";

type Rows = Record<string, any>[];
const tokens = (): Rows => (h.db.apiToken as unknown as { rows: Rows }).rows;
const patch = (id: string, body: unknown) => PATCH(new Request("http://x/api/mcp/tokens/" + id, { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
const MUSE = ["mcp:read", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff"];

describe("the scope", () => {
  it("mcp:jobs opens push_jobs and nothing else of push", () => {
    expect(MCP_SCOPES).toContain("mcp:jobs");
    expect(SCOPE_AR["mcp:jobs"].length).toBeGreaterThan(3);
    expect(toolAllowed([...MUSE, "mcp:jobs"], "push_jobs")).toBe(true);
    for (const t of ["push_metrics", "push_stock", "push_videos", "push_systems", "push_directory", "push_sentence_rules", "push_goals", "push_counters"]) expect(toolAllowed([...MUSE, "mcp:jobs"], t)).toBe(false);
  });
  it("without it Muse's set cannot send jobs; mcp:push and the full mcp still can", () => {
    expect(toolAllowed(MUSE, "push_jobs")).toBe(false);
    expect(toolAllowed(["mcp:push"], "push_jobs")).toBe(true);
    expect(toolAllowed(["mcp"], "push_jobs")).toBe(true);
    expect(toolsOf([...MUSE, "mcp:jobs"])).toContain("push_jobs");
  });
});

describe("PATCH /api/mcp/tokens/:id", () => {
  beforeEach(() => {
    h.allowed = true;
    h.demo = false;
    h.audits = [];
    tokens().length = 0;
    tokens().push(
      { id: "t1", name: "ميوز", scopes: [...MUSE], actorKey: "muse", revokedAt: null, oauthClientId: null, tokenHash: "h1" },
      { id: "t2", name: "stopped", scopes: [...MUSE], revokedAt: new Date(), oauthClientId: null, tokenHash: "h2" },
      { id: "t3", name: "queue", scopes: ["handoff"], revokedAt: null, oauthClientId: null, tokenHash: "h3" },
      { id: "t4", name: "connector", scopes: ["mcp:read"], revokedAt: null, oauthClientId: "client1", tokenHash: "h4" },
      { id: "t5", name: "full", scopes: ["mcp"], revokedAt: null, oauthClientId: null, tokenHash: "h5" },
    );
  });
  it("adds the scope to an existing token (merged on the server) and audits before and after", async () => {
    const r = await patch("t1", { add: ["mcp:jobs"] });
    expect(r.status).toBe(200);
    expect(tokens().find((t) => t.id === "t1")!.scopes).toEqual([...MUSE, "mcp:jobs"]);
    expect(h.audits[0]![1]).toBe("mcp.token_scopes");
    expect(h.audits[0]![3]).toEqual({ before: { scopes: MUSE }, after: { scopes: [...MUSE, "mcp:jobs"] } });
    // twice is the same list; a change made elsewhere in between is not lost
    tokens().find((t) => t.id === "t1")!.scopes.push("mcp:videos");
    await patch("t1", { add: ["mcp:jobs"] });
    expect(tokens().find((t) => t.id === "t1")!.scopes).toEqual([...MUSE, "mcp:jobs", "mcp:videos"]);
  });
  it("only the owner; a stopped token, a queue token, a connector's token, a missing one and the full `mcp` are refused; unknown or empty additions are refused", async () => {
    h.allowed = false;
    expect((await patch("t1", { add: ["mcp:jobs"] })).status).toBe(403);
    h.allowed = true;
    expect((await patch("t2", { add: ["mcp:jobs"] })).status).toBe(409);
    expect((await patch("t3", { add: ["mcp:jobs"] })).status).toBe(404);
    expect((await patch("t4", { add: ["mcp:jobs"] })).status).toBe(404);
    expect((await patch("nope", { add: ["mcp:jobs"] })).status).toBe(404);
    expect((await patch("t5", { add: ["mcp:jobs"] })).status).toBe(409);
    expect((await patch("t1", { add: ["mcp"] })).status).toBe(400);
    expect((await patch("t1", { add: [] })).status).toBe(400);
    expect((await patch("t1", { add: ["mcp:jobs"], extra: 1 })).status).toBe(400);
    expect(tokens().find((t) => t.id === "t1")!.scopes).toEqual(MUSE);
    expect(tokens().find((t) => t.id === "t4")!.scopes).toEqual(["mcp:read"]);
  });
  it("not in the demo", async () => {
    h.demo = true;
    expect((await patch("t1", { add: ["mcp:jobs"] })).status).toBe(403);
  });
});

describe("the refusal and the matrix say the narrow scope", () => {
  it("push_jobs is answered with mcp:jobs (not the wide mcp:push)", async () => {
    const { TOOL_ALSO, TOOL_SCOPE } = await import("@/core/token-scopes");
    expect(TOOL_ALSO.push_jobs ?? TOOL_SCOPE.push_jobs).toBe("mcp:jobs");
    expect(readFileSync("src/server/mcp/serve.ts", "utf8")).toContain("TOOL_ALSO[one0.params.name] ?? TOOL_SCOPE[one0.params.name]");
  });
});
