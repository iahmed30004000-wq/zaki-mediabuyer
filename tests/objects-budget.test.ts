/** D349 · a daily budget the person typed: a PROPOSAL through the change service (never executed here), with the checks a slipped finger needs. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ adSet: null as unknown, campaign: null as unknown, proposed: [] as unknown[], owner: true, open: false }));
vi.mock("@/server/db", () => ({ db: { adSet: { findUnique: async () => s.adSet }, campaign: { findUnique: async () => s.campaign }, changeItem: { findFirst: async () => (s.open ? { id: "x" } : null) } } }));
vi.mock("@/server/changes", () => ({ propose: async (p: unknown) => (s.proposed.push(p), { id: "cs1", state: "pending_approval" }) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw Object.assign(new Error("no"), { status: 403 });
    return { id: "u1" };
  },
}));

import { POST } from "@/app/api/objects/budget/route";
import { proposeBudget } from "@/server/ads-actions";

const adSet = (o: Record<string, unknown> = {}) => ({ name: "مجموعة 1", dailyBudget: 20, campaign: { account: { metaId: "act_1", currency: "USD" } }, ...o });
const post = (b: unknown) => POST(new Request("http://x/api/objects/budget", { method: "POST", body: JSON.stringify(b) }));

describe("a typed daily budget", () => {
  beforeEach(() => Object.assign(s, { adSet: adSet(), campaign: null, proposed: [], owner: true, open: false }));
  it("becomes ONE set_budget proposal with before and after, worded as a raise or a cut", async () => {
    const up = await proposeBudget({ objectType: "adset", objectId: "123456", dailyBudget: 30 }, { id: "u1" });
    expect(up).toEqual({ id: "cs1", state: "pending_approval", before: 20, after: 30 });
    const p = s.proposed[0] as { sentence: string; kind: string; source: string; items: { op: string; before: unknown; after: unknown }[] };
    expect(p.items).toEqual([{ op: "set_budget", objectType: "adset", objectId: "123456", before: { dailyBudget: 20 }, after: { dailyBudget: 30 } }]);
    expect(p.sentence).toContain("زيادة");
    expect(p.source).toBe("user");
    // a raise spends: it waits for a yes; a cut only lowers spend: it goes the way of «اوقف»
    expect(p.kind).toBe("raise_step");
    await proposeBudget({ objectType: "adset", objectId: "123456", dailyBudget: 10 }, { id: "u1" });
    expect((s.proposed[1] as { sentence: string }).sentence).toContain("تخفيض");
    expect((s.proposed[1] as { kind: string }).kind).toBe("safety_reduce");
  });
  it("refuses what a slipped finger types, an unknown object, the same budget, a budget the object does not own, and another currency", async () => {
    const t = (n: number) => proposeBudget({ objectType: "adset", objectId: "123456", dailyBudget: n }, { id: "u1" });
    await expect(t(0)).rejects.toMatchObject({ status: 400 });
    await expect(t(-5)).rejects.toMatchObject({ status: 400 });
    await expect(t(1_000_000)).rejects.toMatchObject({ status: 400 });
    await expect(t(Number.NaN)).rejects.toMatchObject({ status: 400 });
    await expect(t(0.5)).rejects.toMatchObject({ status: 400 });
    await expect(t(20)).rejects.toMatchObject({ status: 409 });
    // more than double in one step is done in steps
    await expect(t(41)).rejects.toMatchObject({ status: 409 });
    // a change of this object still open: no second one on top of it
    s.open = true;
    await expect(t(30)).rejects.toMatchObject({ status: 409 });
    s.open = false;
    s.adSet = adSet({ campaign: { account: { metaId: "act_1", currency: null } } });
    await expect(t(30)).rejects.toMatchObject({ status: 409 });
    s.adSet = adSet();
    s.adSet = adSet({ dailyBudget: null });
    await expect(t(30)).rejects.toMatchObject({ status: 409 });
    s.adSet = adSet({ campaign: { account: { metaId: "act_1", currency: "SYP" } } });
    await expect(t(30)).rejects.toMatchObject({ status: 409 });
    s.adSet = null;
    await expect(t(30)).rejects.toMatchObject({ status: 404 });
    expect(s.proposed).toEqual([]);
  });
  it("the door: a body that is not exactly the three fields is 400, a stranger proposes nothing, and an ad has no budget of its own", async () => {
    expect((await post({ objectType: "adset", objectId: "123456", dailyBudget: 30 })).status).toBe(200);
    expect((await post({ objectType: "ad", objectId: "123456", dailyBudget: 30 })).status).toBe(400);
    expect((await post({ objectType: "adset", objectId: "123456", dailyBudget: "30" })).status).toBe(400);
    expect((await post({ objectType: "adset", objectId: "123456", dailyBudget: 30, extra: 1 })).status).toBe(400);
    s.owner = false;
    expect((await post({ objectType: "adset", objectId: "123456", dailyBudget: 30 })).status).toBeGreaterThanOrEqual(400);
    expect(s.proposed).toHaveLength(1);
  });
});
