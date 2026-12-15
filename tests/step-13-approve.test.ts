/**
 * Step 13 · the owner's answer to «وقّف؟»: approve pauses it at once as his own stop and marks the request carried out.
 */
import { describe, expect, it, vi } from "vitest";
import { requestRef } from "@/core/pause-gate";

const NOW = new Date("2026-12-15T21:30:00Z");

describe("approving the request pauses it at once as his own stop, and marks it carried out", () => {
  const s = vi.hoisted(() => ({ proposed: [] as Record<string, unknown>[], acted: [] as string[], state: "executed", items: [] as { before: { status: string } }[] }));
  vi.mock("@/server/db", () => ({
    db: {
      approval: { updateMany: async ({ where }: { where: { id: string } }) => (s.acted.push(where.id), { count: 1 }) },
      ad: { findUnique: async () => ({ adSet: { campaign: { account: { metaId: "act_1" } } } }) },
      adSet: { findUnique: async () => ({ campaign: { account: { metaId: "act_1" } } }) },
      campaign: { findUnique: async () => ({ account: { metaId: "act_1" } }) },
    },
  }));
  vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
  vi.mock("@/server/changes", () => ({
    propose: async (p: Record<string, unknown>) => {
      s.proposed.push(p);
      return { id: "cs1", state: s.state };
    },
  }));
  vi.mock("@/jobs/night-round", () => ({ itemsFor: async () => s.items }));

  const approval = (over: Record<string, unknown> = {}) => ({ id: "ap1", kind: "pause_request", status: "approved", ref: requestRef("ad", "AD1", "ad_spend_no_sale", "2026-12-15"), title: "وقّف CR1؟ (آخر إعلان شغّال بمجموعته)", ...over }) as never;

  it("approve: a person's safety stop (source «user»), and the request is marked carried out", async () => {
    const { applyPauseRequest } = await import("@/server/pause-request");
    s.proposed.length = 0;
    s.acted.length = 0;
    s.state = "executed";
    s.items = [{ before: { status: "ACTIVE" } }];
    expect(await applyPauseRequest(approval(), "u-owner", NOW)).toBe(true);
    expect(s.proposed[0]).toMatchObject({ source: "user", kind: "safety_pause", accountMetaId: "act_1" });
    expect(s.acted).toEqual(["ap1"]);
  });
  it("a refusal, a postponement or another kind of request changes nothing", async () => {
    const { applyPauseRequest } = await import("@/server/pause-request");
    s.proposed.length = 0;
    s.acted.length = 0;
    for (const o of [{ status: "rejected" }, { status: "postponed" }, { kind: "product_pick" }]) expect(await applyPauseRequest(approval(o), "u-owner", NOW)).toBe(false);
    expect(s.proposed).toEqual([]);
    expect(s.acted).toEqual([]);
  });
  it("a look-alike opened by an agent (source mcp, or with a requester) pauses nothing", async () => {
    const { applyPauseRequest } = await import("@/server/pause-request");
    s.proposed.length = 0;
    s.acted.length = 0;
    s.items = [{ before: { status: "ACTIVE" } }];
    expect(await applyPauseRequest(approval({ source: "mcp" }), "u-owner", NOW)).toBe(false);
    expect(await applyPauseRequest(approval({ requestedBy: "mcp:Claude" }), "u-owner", NOW)).toBe(false);
    expect(s.proposed).toEqual([]);
  });
  it("already paused by then: nothing to do, and it counts as done", async () => {
    const { applyPauseRequest } = await import("@/server/pause-request");
    s.proposed.length = 0;
    s.acted.length = 0;
    s.items = [{ before: { status: "PAUSED" } }];
    expect(await applyPauseRequest(approval(), "u-owner", NOW)).toBe(true);
    expect(s.proposed).toEqual([]);
    expect(s.acted).toEqual(["ap1"]);
  });
  it("a pause that did not execute leaves the request open to be seen as not carried out", async () => {
    const { applyPauseRequest } = await import("@/server/pause-request");
    s.proposed.length = 0;
    s.acted.length = 0;
    s.state = "failed";
    s.items = [{ before: { status: "ACTIVE" } }];
    expect(await applyPauseRequest(approval(), "u-owner", NOW)).toBe(false);
    expect(s.acted).toEqual([]);
  });
});

