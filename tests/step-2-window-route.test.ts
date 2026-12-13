/**
 * v7 · step 2 (D244): `/api/tasks/window-start` — owner only, bounded numbers, two settings written. The ranges are the same as the task page's door.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ role: "OWNER" as "OWNER" | "OPS", demo: false, writes: [] as { key: string; value: unknown }[] }));
vi.mock("@/server/auth", async () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    requireCapability: async () => {
      if (h.role !== "OWNER") throw new HttpError(403, "ممنوع");
      return { id: "u1", role: "OWNER", demo: h.demo };
    },
    errorResponse: (e: unknown) => Response.json({ error: (e as Error).message }, { status: (e as { status?: number }).status ?? 500 }),
  };
});
vi.mock("@/server/settings", () => ({
  getSetting: async () => null,
  setSetting: async (key: string, value: unknown) => void h.writes.push({ key, value }),
}));

import { DEFAULT_SILENCE_RULE, DEFAULT_WINDOW_STARTS } from "@/core/task-window";
import { GET, PUT } from "@/app/api/tasks/window-start/route";

const body = (over: Record<string, unknown> = {}) => ({ starts: { site: { graceMin: 5, silenceMin: 20 }, agent: { graceMin: 15, silenceMin: 90 } }, rule: { factor: 3, floorMin: 30, ceilMin: 360 }, ...over });
const put = (b: unknown) => PUT(new Request("http://x.test/api/tasks/window-start", { method: "PUT", body: JSON.stringify(b) }));

beforeEach(() => {
  h.role = "OWNER";
  h.demo = false;
  h.writes.length = 0;
  delete process.env.MOCK_MODE;
});

describe("window-start route", () => {
  it("gives today's numbers when nothing is saved", async () => {
    const r = await GET();
    expect(await r.json()).toEqual({ starts: DEFAULT_WINDOW_STARTS, rule: DEFAULT_SILENCE_RULE });
  });
  it("is the owner's only: anybody else is refused, for reading and for writing", async () => {
    h.role = "OPS";
    expect((await GET()).status).toBe(403);
    expect((await put(body())).status).toBe(403);
    expect(h.writes).toEqual([]);
  });
  it("writes both settings", async () => {
    const r = await put(body());
    expect(r.status).toBe(200);
    expect(h.writes.map((w) => w.key)).toEqual(["tasks.window_start", "tasks.silence_rule"]);
  });
  it("refuses a number outside its range, an unknown field, and a ceiling under the floor — nothing is written", async () => {
    for (const bad of [
      body({ starts: { site: { graceMin: 0, silenceMin: 20 }, agent: { graceMin: 15, silenceMin: 90 } } }),
      body({ starts: { site: { graceMin: 400, silenceMin: 20 }, agent: { graceMin: 15, silenceMin: 90 } } }),
      body({ starts: { site: { graceMin: 5, silenceMin: 2 }, agent: { graceMin: 15, silenceMin: 90 } } }),
      body({ rule: { factor: 0.5, floorMin: 30, ceilMin: 360 } }),
      body({ rule: { factor: 3, floorMin: 100, ceilMin: 50 } }),
      body({ extra: 1 }),
    ]) {
      expect((await put(bad)).status).toBe(400);
    }
    expect(h.writes).toEqual([]);
  });
  it("in the demo nothing is written", async () => {
    h.demo = true;
    expect((await put(body())).status).toBe(409);
    expect(h.writes).toEqual([]);
  });
});
