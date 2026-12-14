/** Step 10-C: the kept team stands on the owner's limits (the flags), so ANY way of writing them (a save, a change, a restore) drops it; another key does not. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ forgot: [] as string[] }));
vi.mock("@/server/memo", () => ({ forget: (p: string) => h.forgot.push(p) }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/db", () => {
  const tx = {
    $executeRaw: async () => 1,
    setting: { findUnique: async () => ({ version: 1, value: {} }), upsert: async () => undefined },
    settingVersion: { create: async () => undefined, findUnique: async () => ({ value: {} }) },
  };
  return { db: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx), setting: { findUnique: async () => null } } };
});

import { mutateSetting, setSetting } from "@/server/settings";

beforeEach(() => {
  h.forgot = [];
});

describe("writing the limits beside the team", () => {
  it("drops the kept team; another setting does not", async () => {
    await setSetting("ops.rules", { stuckMax: null }, "u1");
    expect(h.forgot).toContain("team:");
    h.forgot = [];
    await setSetting("agents.monthly_cap", 5, "u1");
    expect(h.forgot).not.toContain("team:");
  });
  it("a change made through `mutateSetting` drops it too", async () => {
    await mutateSetting("ops.rules", async (cur) => ({ value: { ...cur, stuckMax: 5 }, result: null }), "u1");
    expect(h.forgot).toContain("team:");
  });
});
