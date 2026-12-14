/** v7 · 9-A3 (D274) · the registry route is the owner's: it asks for the owner capability before it reads or parses anything, and the demo writes nothing. */
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ owner: true, demo: false, applied: 0 }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async () => {
      if (!h.owner) throw new actual.HttpError(403, "للمالك بس");
      return { id: "u1", demo: h.demo };
    },
  };
});
vi.mock("@/server/result-admin", () => ({ applyAdmin: async () => { h.applied += 1; return { ok: true, changed: true }; } }));
vi.mock("@/server/result-buttons", () => ({ loadButtons: async () => [] }));
vi.mock("@/server/result-cards", () => ({ loadSourceTally: async () => ({ rows: [], withoutSource: 0, truncated: false }) }));
vi.mock("@/server/db", () => ({ db: { resultType: { findMany: async () => [] }, resultSource: { findMany: async () => [] } } }));
vi.mock("@/server/settings", () => ({ getSetting: async () => [] }));
vi.mock("@/server/topics", () => ({ loadBook: async () => ({}) }));
vi.mock("@/core/telegram-topics", () => ({ topicRows: () => [] }));

import { GET, POST } from "@/app/api/results/registry/route";

const post = (body: unknown) => POST(new Request("http://x/api/results/registry", { method: "POST", body: JSON.stringify(body) }));

afterEach(() => {
  h.owner = true;
  h.demo = false;
});

describe("the registry route", () => {
  it("refuses anybody who is not the owner, for reading and for writing, before it parses a word", async () => {
    h.owner = false;
    expect((await GET(new Request("http://x/api/results/registry"))).status).toBe(403);
    expect((await post({ kind: "type", key: "a", do: { op: "hide", hidden: true } })).status).toBe(403);
    // a body that is not valid gets the same 403: the capability is asked first
    expect((await post({ kind: "nonsense" })).status).toBe(403);
    expect(h.applied).toBe(0);
  });
  it("refuses a request that is not one of the listed operations, and the demo writes nothing", async () => {
    expect((await post({ kind: "type", key: "a", do: { op: "delete" } })).status).toBe(400);
    h.demo = true;
    expect(await (await post({ kind: "type", key: "a", do: { op: "hide", hidden: true } })).json()).toMatchObject({ demo: true });
    expect(h.applied).toBe(0);
    h.demo = false;
    expect((await post({ kind: "type", key: "a", do: { op: "hide", hidden: true } })).status).toBe(200);
    expect(h.applied).toBe(1);
  });
  it("«?tally=skip» leaves the numbers out", async () => {
    const r = await (await GET(new Request("http://x/api/results/registry?tally=skip"))).json();
    expect(r.tally).toBeNull();
  });
});
