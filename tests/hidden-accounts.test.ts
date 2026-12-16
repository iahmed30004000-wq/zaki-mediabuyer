/** D354 · an ad account the owner does not want on the ads page: a list of Meta ids, only hiding (nothing in Meta changes); and Meta's status words — only ACTIVE delivers. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseHidden, visibleAccount, withHidden } from "@/core/hidden-accounts";
import { statusOf } from "@/lib/source";

describe("the list", () => {
  it("keeps only real account ids, each once, and hiding twice or showing what is not hidden changes nothing", () => {
    expect(parseHidden(["act_12345", "act_12345", "bad", 5, "act_1"])).toEqual(["act_12345"]);
    expect(parseHidden(null)).toEqual([]);
    expect(withHidden(["act_12345"], "act_12345", true)).toEqual(["act_12345"]);
    expect(withHidden([], "act_67890", true)).toEqual(["act_67890"]);
    expect(withHidden(["act_67890"], "act_67890", false)).toEqual([]);
    expect(withHidden([], "not an id", true)).toEqual([]);
  });
  it("an account is visible unless hidden, and a row with no account is visible", () => {
    expect(visibleAccount(["act_12345"], "act_12345")).toBe(false);
    expect(visibleAccount(["act_12345"], "act_67890")).toBe(true);
    expect(visibleAccount(["act_12345"], undefined)).toBe(true);
  });
});

describe("Meta's status words", () => {
  it("only ACTIVE is running; a deleted campaign or one waiting for review or billing never is", () => {
    expect(statusOf("ACTIVE")).toBe("active");
    expect(statusOf("ACTIVE", "LEARNING")).toBe("learning");
    for (const m of ["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "ARCHIVED", "DELETED"]) expect(statusOf(m)).toBe("paused");
    for (const m of ["PENDING_REVIEW", "IN_PROCESS", "PREAPPROVED", "PENDING_BILLING_INFO"]) expect(statusOf(m)).toBe("untested");
    for (const m of ["DISAPPROVED", "WITH_ISSUES"]) expect(statusOf(m)).toBe("rejected");
    // a word nobody knows is not «running» either
    expect(statusOf("SOMETHING_NEW")).toBe("paused");
  });
});

const s = vi.hoisted(() => ({ owner: true, hidden: [] as string[], account: true, saved: [] as unknown[] }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "owner1" };
  },
}));
vi.mock("@/server/db", () => ({ db: { adAccount: { findUnique: async () => (s.account ? { metaId: "act_12345" } : null) } } }));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.hidden, setSetting: async (_k: string, v: unknown) => void s.saved.push(v) }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

describe("POST /api/ad-accounts/<id>/hidden", () => {
  beforeEach(() => Object.assign(s, { owner: true, hidden: [], account: true, saved: [] }));
  const post = async (b: unknown) => {
    const { POST } = await import("@/app/api/ad-accounts/[id]/hidden/route");
    return POST(new Request("http://x", { method: "POST", body: JSON.stringify(b) }), { params: Promise.resolve({ id: "act_12345" }) });
  };
  it("the owner hides and shows; a stranger cannot; an unknown account is 404; a body that is not exactly {hidden} is 400", async () => {
    const r = await post({ hidden: true });
    expect(r.status).toBe(200);
    expect(s.saved).toEqual([["act_12345"]]);
    s.hidden = ["act_12345"];
    await post({ hidden: false });
    expect(s.saved[1]).toEqual([]);
    expect((await post({ hidden: "yes" })).status).toBe(400);
    expect((await post({ hidden: true, extra: 1 })).status).toBe(400);
    s.account = false;
    expect((await post({ hidden: true })).status).toBe(404);
    s.owner = false;
    expect((await post({ hidden: true })).status).toBeGreaterThanOrEqual(400);
  });
});
