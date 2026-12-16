/** D347 · the door of «اقرا الفيديوهات النهائية»: owner only, nothing without a typed folder or a connected Google. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ cfg: null as unknown, drive: null as unknown, owner: true, demo: false, runs: 0 }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "owner", role: "OWNER", demo: s.demo };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.cfg }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => s.drive }));
vi.mock("@/server/bank-finals", () => ({
  finalsDrive: () => ({}),
  finalsStore: {},
  runFinalsRead: async () => {
    s.runs++;
    return { folders: 1, files: 1, added: 1, alreadyIn: 0, left: [], more: false };
  },
}));

describe("POST /api/bank/finals", () => {
  beforeEach(() => Object.assign(s, { cfg: { finalsFolders: ["TESTFOLDER_aaaaaaaaaaaa"] }, drive: { account: {} }, owner: true, demo: false, runs: 0 }));
  it("runs for the owner; says what is missing; a stranger reads nothing", async () => {
    const { POST } = await import("@/app/api/bank/finals/route");
    expect((await POST()).status).toBe(200);
    s.cfg = null;
    expect((await POST()).status).toBe(400);
    s.cfg = { finalsFolders: ["TESTFOLDER_aaaaaaaaaaaa"] };
    s.drive = null;
    expect((await POST()).status).toBe(400);
    s.drive = {};
    s.owner = false;
    expect((await POST()).status).toBeGreaterThanOrEqual(400);
    expect(s.runs).toBe(1);
  });
});
