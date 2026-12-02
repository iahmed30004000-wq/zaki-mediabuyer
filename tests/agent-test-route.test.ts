/** T4 · D139 — GET /api/agents/<key>/test reads, answers in words, never writes, never returns a key. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true, writes: 0 }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: false };
  },
}));

import { GET } from "@/app/api/agents/[key]/test/route";

const call = (key: string) => GET(new Request("http://x.test"), { params: Promise.resolve({ key }) });
const body = async (r: Response) => (await r.json()) as Record<string, unknown>;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.allowed = true;
  await h.db.actor.create({ data: { key: "muse", name: "ميوز", kind: "agent" } });
  for (let i = 0; i < 3; i++) await h.db.workflow.create({ data: { ...jobRow(`m${i}`, ["a"]), assigneeKey: "muse", executor: "muse" } });
});

describe("«جرّب الاتصال» route", () => {
  it("no key → says so with the number of tasks waiting; then a key never used; then heard; then connected — and nothing was written or sent", async () => {
    let a = await body(await call("muse"));
    expect(a).toMatchObject({ state: "no_key", ok: false });
    expect(String(a.say)).toContain("3 مهمة");
    await h.db.apiToken.create({ data: { name: "ميوز", tokenHash: "hh", prefix: "mbm_abc", actorKey: "muse", scopes: ["mcp:run"] } });
    a = await body(await call("muse"));
    expect(a.state).toBe("never_heard");
    await h.db.apiToken.updateMany({ where: { tokenHash: "hh" }, data: { lastUsedAt: new Date(Date.now() - 600_000) } });
    a = await body(await call("muse"));
    expect(a.state).toBe("heard_no_runs");
    const wf = (await h.db.workflow.findUnique({ where: { key: "m0" } }))!;
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "r", status: "ok", source: "mcp", doneBy: "muse", startedAt: new Date() } });
    a = await body(await call("muse"));
    expect(a).toMatchObject({ state: "connected", ok: true });
    // the answer never carries a key, a hash or a prefix
    expect(JSON.stringify(a)).not.toMatch(/mbm_|hh/);
    // reading wrote nothing (the only rows are the ones this test made)
    expect((h.db.notification as unknown as { rows: unknown[] }).rows).toHaveLength(0);
    expect((h.db.apiToken as unknown as { rows: unknown[] }).rows).toHaveLength(1);
  });
  it("an agent the site does not know, and a caller who is not the owner, are refused", async () => {
    expect((await call("nobody")).status).toBe(404);
    h.allowed = false;
    expect((await call("muse")).status).toBe(403);
  });
});
