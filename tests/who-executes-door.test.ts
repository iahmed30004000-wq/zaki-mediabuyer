/**
 * Step 12 · the door and the stored setting: who may write it, what a locked kind gets, what a failed read means, and that no other door writes it.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ owner: true, demo: false, saved: [] as unknown[], read: null as unknown, failRead: false }));

vi.mock("@/server/auth", async () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    requireCapability: async () => {
      if (!s.owner) throw new HttpError(403, "للمالك بس");
      return { id: "u-owner" };
    },
    errorResponse: (e: unknown) => Response.json({ error: (e as Error).message }, { status: (e as { status?: number }).status ?? 500 }),
  };
});
vi.mock("@/core/readiness", () => ({ isDemo: () => s.demo }));
vi.mock("@/server/settings", () => ({
  getSetting: async () => {
    if (s.failRead) throw new Error("db down");
    return s.read ?? {};
  },
  mutateSetting: async (_k: string, fn: (cur: unknown, tx: unknown) => Promise<{ value: unknown; result: unknown }>) => {
    const out = await fn(s.read ?? {}, { auditLog: { create: async (a: unknown) => s.saved.push(a) } });
    s.read = out.value;
    return { version: 1, ...out };
  },
}));

import { POST } from "@/app/api/autonomy/choices/route";
import { loadChoices } from "@/server/who-executes";

const post = (body: unknown) => POST(new Request("http://x/api/autonomy/choices", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  s.owner = true;
  s.demo = false;
  s.saved = [];
  s.read = null;
  s.failRead = false;
});

describe("POST /api/autonomy/choices", () => {
  it("a person who is not the owner is refused before anything is read or written", async () => {
    s.owner = false;
    expect((await post({ kind: "resume", mode: "own" })).status).toBe(403);
    expect((await post("nope")).status).toBe(403); // who you are is asked before what you sent
    expect(s.saved).toEqual([]);
  });
  it("a locked kind is refused (409), an unreadable body is 400, «لحاله إلا…» without a limit is 400", async () => {
    expect((await post({ kind: "customer_audience", mode: "own" })).status).toBe(409);
    expect((await post({ kind: "safety_net", mode: "suggest" })).status).toBe(409);
    expect((await post("nope")).status).toBe(400);
    expect((await post({ kind: "resume", mode: "own_except" })).status).toBe(400);
    expect((await post({ kind: "resume", mode: "own_except", maxItems: 0 })).status).toBe(400);
    expect(s.saved).toEqual([]);
  });
  it("the demo answers without writing", async () => {
    s.demo = true;
    const r = await post({ kind: "resume", mode: "own" });
    expect(await r.json()).toMatchObject({ ok: true, demo: true });
    expect(s.saved).toEqual([]);
  });
  it("the owner's choice is saved with its log row (before, after, widened) and reads back", async () => {
    const r = await post({ kind: "resume", mode: "own" });
    expect(await r.json()).toMatchObject({ ok: true, widens: true, choice: { mode: "own" } });
    expect(s.saved).toHaveLength(1);
    expect((s.saved[0] as { data: Record<string, unknown> }).data).toMatchObject({ action: "autonomy.choice", actorId: "u-owner", after: { mode: "own", widened: true } });
    expect(await loadChoices()).toEqual({ resume: { mode: "own" } });
    // going back to proposing is not a widening
    const back = await post({ kind: "resume", mode: "suggest" });
    expect(await back.json()).toMatchObject({ widens: false });
    // «حسب مستوى الحساب» removes the row
    await post({ kind: "resume", mode: "level" });
    expect(await loadChoices()).toEqual({});
  });
});

describe("the stored setting", () => {
  it("a tampered value is ignored: a locked kind, an unknown kind and an unknown mode never widen", async () => {
    s.read = { customer_audience: { mode: "own" }, safety_net: { mode: "own" }, banana: { mode: "own" }, resume: { mode: "yes" }, raise_step: { mode: "own" } };
    expect(await loadChoices()).toEqual({ raise_step: { mode: "own" } });
  });
  it("an unreadable setting makes the spending kinds propose and never widens a thing", async () => {
    s.failRead = true;
    const c = await loadChoices();
    for (const k of ["resume", "raise_step", "new_ad", "test_campaign"] as const) expect(c[k]).toEqual({ mode: "suggest" });
    expect(Object.values(c).some((v) => v.mode === "own" || v.mode === "own_except")).toBe(false);
  });
  it("no other door writes it: it is not in the generic settings route's list", () => {
    const route = readFileSync("src/app/api/settings/[key]/route.ts", "utf8");
    expect(route).not.toContain("autonomy.choices");
    expect(route).not.toContain("restoreSetting");
  });
});
