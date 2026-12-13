/** v7 · 9-A3b (D275) · the two doors of the buttons ask for the capability to edit tasks before they parse a word, and the demo writes nothing. */
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ allowed: true, demo: false, edits: 0, presses: 0 }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async (c: string) => {
      if (!h.allowed) throw new actual.HttpError(403, `no ${c}`);
      return { id: "u1", role: "OWNER", demo: h.demo };
    },
  };
});
vi.mock("@/server/result-buttons", () => ({
  applyButtonCall: async () => { h.edits += 1; return { ok: true, changed: true }; },
  pressCardButton: async () => { h.presses += 1; return { ok: true, did: "x", href: null }; },
}));

import { POST as buttons } from "@/app/api/results/buttons/route";
import { POST as press } from "@/app/api/results/press/route";

const post = (fn: (r: Request) => Promise<Response>, body: unknown) => fn(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
afterEach(() => {
  h.allowed = true;
  h.demo = false;
  h.edits = 0;
  h.presses = 0;
});

describe("the doors of the buttons", () => {
  it("refuse a person who may not edit tasks before they read the body", async () => {
    h.allowed = false;
    expect((await post(buttons, { nonsense: 1 })).status).toBe(403);
    expect((await post(press, { nonsense: 1 })).status).toBe(403);
    expect(h.edits + h.presses).toBe(0);
  });
  it("refuse a request that is not one of the listed operations (an effect nobody listed too)", async () => {
    expect((await post(buttons, { op: "add", typeKey: "a", words: "x", effect: "post_to_meta" })).status).toBe(400);
    expect((await post(press, { cardId: "c" })).status).toBe(400);
    expect(h.edits + h.presses).toBe(0);
  });
  it("do the work for a good request, and the demo writes nothing", async () => {
    expect((await post(buttons, { op: "hide", key: "b-1", hidden: true })).status).toBe(200);
    expect((await post(press, { cardId: "c1", button: "b-1" })).status).toBe(200);
    expect([h.edits, h.presses]).toEqual([1, 1]);
    h.demo = true;
    expect(await (await post(buttons, { op: "hide", key: "b-1", hidden: true })).json()).toMatchObject({ demo: true });
    expect(await (await post(press, { cardId: "c1", button: "b-1" })).json()).toMatchObject({ demo: true });
    expect([h.edits, h.presses]).toEqual([1, 1]);
  });
});
