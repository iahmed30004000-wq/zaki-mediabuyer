/** B3b · the door of «اقرا هلق»: owner only, nothing without a typed folder or a connected Google, one at a time, a failure is a sentence. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ cfg: null as unknown, drive: null as unknown, owner: true, demo: false, runs: 0, fail: false, other: false, hold: false, release: (() => undefined) as () => void }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "owner", role: "OWNER", demo: s.demo };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.cfg }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => s.drive }));
vi.mock("@/server/bank-intake", () => ({
  IntakeUnavailable: class IntakeUnavailable extends Error {},
  driveReader: () => ({}),
  dbStore: {},
  runBankIntake: async () => {
    s.runs++;
    if (s.hold) await new Promise<void>((go) => (s.release = go));
    if (s.other) throw new Error("db down");
    if (s.fail) throw new (await import("@/server/bank-intake")).IntakeUnavailable("Drive answered 403");
    return { tried: 1, added: ["A"], left: [], noCard: [], more: false };
  },
}));

import { POST } from "@/app/api/bank/intake/route";

beforeEach(() => Object.assign(s, { cfg: { folderId: "FOLDER_ID_12345" }, drive: { account: {} }, owner: true, demo: false, runs: 0, fail: false, other: false, hold: false }));
const call = async () => {
  const r = await POST();
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

describe("POST /api/bank/intake", () => {
  it("runs once for the owner and answers the report", async () => {
    const r = await call();
    expect(r).toMatchObject({ status: 200, body: { ok: true, added: ["A"] } });
    expect(s.runs).toBe(1);
  });
  it("says what is missing instead of reading: no folder, no Google, the demo", async () => {
    s.cfg = null;
    expect((await call()).status).toBe(400);
    s.cfg = { folderId: "FOLDER_ID_12345" };
    s.drive = null;
    expect((await call()).status).toBe(400);
    s.drive = {};
    s.demo = true;
    expect((await call()).status).toBe(409);
    expect(s.runs).toBe(0);
  });
  it("a stranger reads nothing", async () => {
    s.owner = false;
    expect((await call()).status).toBeGreaterThanOrEqual(400);
    expect(s.runs).toBe(0);
  });
  it("a Drive failure is a plain sentence, with no inside detail, and the next press can run", async () => {
    s.fail = true;
    const r = await call();
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.body)).not.toContain("403");
    s.fail = false;
    expect((await call()).status).toBe(200);
  });
  it("one press at a time: a second one while the first is on gets 429, and the next one after it runs", async () => {
    s.hold = true;
    const first = call();
    await new Promise((r) => setTimeout(r, 10));
    expect((await call()).status).toBe(429);
    s.hold = false;
    s.release();
    expect((await first).status).toBe(200);
    expect((await call()).status).toBe(200);
  });
  it("a failure that is not the Drive's is not called the Drive's", async () => {
    s.other = true;
    const r = await call();
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain("Drive");
    s.other = false;
    expect((await call()).status).toBe(200);
  });
});

