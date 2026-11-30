/**
 * D122. Production, 30/11: the owner's demo switch was on, pressing it answered «انطفى» and saved nothing, because the route refused every write while the
 * demo is on — the switch included. Here: a production site can always leave the demo, and nothing else is saved while it is on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ saved: [] as [string, unknown][] }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => ({ id: "owner", role: "OWNER", demo: false }) }));
vi.mock("@/server/settings", () => ({ setSetting: async (key: string, value: unknown) => (s.saved.push([key, value]), 2), getSetting: async () => false }));

import { POST } from "@/app/api/settings/[key]/route";
import { isDemo, setDemoSwitch } from "@/core/readiness";

const send = async (key: string, value: unknown) => (await POST(new Request("http://x/api/settings/x", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key }) })).json();

beforeEach(() => {
  s.saved = [];
});
afterEach(() => {
  vi.unstubAllEnvs();
  setDemoSwitch(false);
});

describe("the demo switch", () => {
  it("a production site on the demo saves the switch off, and leaves the demo at once", async () => {
    vi.stubEnv("NODE_ENV", "production");
    setDemoSwitch(true);
    expect(isDemo(process.env)).toBe(true);
    expect(await send("demo.enabled", false)).toEqual({ ok: true, version: 2 });
    expect(s.saved).toEqual([["demo.enabled", false]]);
    expect(isDemo(process.env)).toBe(false);
  });

  it("nothing else is saved while the demo is on", async () => {
    vi.stubEnv("NODE_ENV", "production");
    setDemoSwitch(true);
    expect(await send("agents.monthly_cap", 10)).toEqual({ ok: true, demo: true });
    expect(s.saved).toEqual([]);
  });

  it("a development demo (MOCK_MODE) saves nothing, the switch included", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("MOCK_MODE", "1");
    expect(await send("demo.enabled", false)).toEqual({ ok: true, demo: true });
    expect(s.saved).toEqual([]);
  });
});
