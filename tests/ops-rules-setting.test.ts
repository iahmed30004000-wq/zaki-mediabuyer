/** Step 10-C: the owner's limits beside the team are an editable setting (they were missing from the list, so the form answered «not found»): owner only, checked, and a save drops the kept team. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ saved: [] as unknown[], caps: [] as string[], role: "OWNER" as string, forgot: [] as string[] }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async (c: string) => {
      h.caps.push(c);
      if (h.role !== "OWNER") throw new actual.HttpError(403, "ما إلك صلاحية");
      return { id: "u1", demo: false };
    },
  };
});
vi.mock("@/server/settings", () => ({ getSetting: async () => null, setSetting: async (_k: string, v: unknown) => { h.saved.push(v); return 3; } }));
vi.mock("@/server/memo", () => ({ forget: (p: string) => h.forgot.push(p) }));
vi.mock("@/server/topics", () => ({ loadBook: async () => ({}) }));
vi.mock("@/server/market-links", () => ({ relinkCampaigns: async () => undefined }));
vi.mock("@/server/demo", () => ({ rememberDemoSwitch: () => undefined }));

import { POST } from "@/app/api/settings/[key]/route";

const put = (value: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key: "ops.rules" }) });
const ok = { stuckMax: 5, noAnswerMargin: 0.1, newDays: 3, teamStaleMin: 90, teamFillTask: "fill-team" };

beforeEach(() => {
  h.saved = [];
  h.caps = [];
  h.role = "OWNER";
  h.forgot = [];
});

describe("the ops.rules setting", () => {
  it("saves the five fields, keeps a cleared limit as null, and drops the kept team", async () => {
    expect((await put(ok)).status).toBe(200);
    expect((await put({ ...ok, teamStaleMin: null, teamFillTask: "" })).status).toBe(200);
    expect(h.saved[1]).toMatchObject({ teamStaleMin: null, teamFillTask: "" });
    expect(h.forgot).toEqual(["team:", "team:"]);
  });
  it("refuses minutes that are not a whole number of at least one, and a task key that is not a key", async () => {
    expect((await put({ ...ok, teamStaleMin: 0 })).status).toBe(400);
    expect((await put({ ...ok, teamStaleMin: 1.5 })).status).toBe(400);
    expect((await put({ ...ok, teamFillTask: "a/b" })).status).toBe(400);
    expect((await put({ ...ok, teamFillTask: "x".repeat(61) })).status).toBe(400);
    expect(h.saved).toEqual([]);
  });
  it("is the owner's: another role gets 403 and nothing is saved", async () => {
    h.role = "MANAGER";
    expect((await put(ok)).status).toBe(403);
    expect(h.saved).toEqual([]);
  });
});
