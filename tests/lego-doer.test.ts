/**
 * LEGO · L6 — who carries a piece out when the owner chose nobody: the site first, then the agents in the order of their desks, a thinking piece only to an actor that thinks, never to one cut off from the piece's
 * system; and where a piece goes when its doer cannot do it.
 */
import { describe, expect, it } from "vitest";
import { NATURE, bestActor, cutFor, cutReason, fallbackAssignee, isCut, siteCan, type DoerActor, type DoerCtx } from "@/core/doer";
import { PIECES, defaultSlots } from "@/core/pieces";

const agent = (key: string, over: Partial<DoerActor> = {}): DoerActor => ({ key, kind: "agent", active: true, thinks: true, deskOrder: null, ...over });
const person = (key: string): DoerActor => ({ key, kind: "person", active: true, thinks: false, deskOrder: null });
const ctx = (over: Partial<DoerCtx> = {}): DoerCtx => ({ actors: [agent("claude"), agent("gemini"), agent("hook", { thinks: false }), person("sara")], reach: [], ...over });
const read = { key: "read", slots: { what: "الطلبات", sys: "orders" } };

describe("the nature of every piece is known", () => {
  it("each of the 40 pieces has one, and it agrees with the family the catalog gave it (proc = the site, flow = owner or site)", () => {
    for (const p of PIECES) expect(NATURE[p.key], p.key).toBeDefined();
    expect(Object.keys(NATURE)).toHaveLength(PIECES.length);
    for (const p of PIECES.filter((x) => x.family === "proc")) expect(NATURE[p.key], p.key).toBe("site");
    expect(NATURE.approve).toBe("owner");
    for (const p of PIECES.filter((x) => x.family === "ai")) expect(["think", "thinkreach"]).toContain(NATURE[p.key]);
  });
});

describe("bestActor", () => {
  it("the owner's own choice always stands, even when it cannot reach (the screen only warns)", () => {
    const c = ctx({ reach: [{ actorKey: "gemini", system: "orders", state: "cut" }] });
    expect(bestActor(read, c, { key: "gemini", kind: "agent" })).toEqual({ doer: { key: "gemini", kind: "agent" }, why: "named", skipped: [] });
  });

  it("an approval is the owner's; a piece that names somebody is that one's (and nobody named is nobody)", () => {
    expect(bestActor({ key: "approve", slots: { text: "x" } }, ctx())).toMatchObject({ doer: { key: "owner", kind: "person" }, why: "owner" });
    expect(bestActor({ key: "hand", slots: { actor: "sara", dur: "2h" } }, ctx())).toMatchObject({ doer: { key: "sara", kind: "person" }, why: "named" });
    expect(bestActor({ key: "ask", slots: { actor: "gemini", text: "x" } }, ctx())).toMatchObject({ doer: { key: "gemini", kind: "agent" }, why: "named" });
    expect(bestActor({ key: "hand", slots: {} }, ctx())).toMatchObject({ doer: null, why: "none" });
    expect(bestActor({ key: "hand", slots: { actor: "ghost" } }, ctx())).toMatchObject({ doer: null, why: "none" });
  });

  it("THE SITE FIRST: every mechanical piece is the site's, a system piece only when the site has that system's adapter for that capability", () => {
    for (const key of ["dedupe", "filter", "top", "calc", "compare", "count", "match", "split", "name", "wait", "if", "notify", "remind"]) expect(bestActor({ key, slots: defaultSlots(key).slots }, ctx()), key).toMatchObject({ doer: { key: "site", kind: "site" }, why: "site" });
    expect(siteCan("read", { sys: "orders" }, {})).toBe(false);
    const withAdapter = ctx({ siteSystems: { orders: ["read"] } });
    expect(bestActor(read, withAdapter)).toMatchObject({ doer: { key: "site" }, why: "site" });
    // an adapter for another capability does not make it: reading is not posting
    expect(bestActor({ key: "post", slots: { what: "x", sys: "orders" } }, withAdapter)).toMatchObject({ why: "desk" });
    expect(siteCan("read", { sys: "orders" }, withAdapter)).toBe(true);
  });

  it("then the agents in the ORDER OF THEIR DESKS (the owner's order, then by key); a person is never picked by the rule", () => {
    expect(bestActor(read, ctx())).toMatchObject({ doer: { key: "claude" }, why: "desk" });
    const reordered = ctx({ actors: [agent("claude", { deskOrder: 3 }), agent("gemini", { deskOrder: 1 }), agent("grok", { deskOrder: 2 })] });
    expect(bestActor(read, reordered).doer?.key).toBe("gemini");
    expect(bestActor(read, ctx({ actors: [person("sara")] }))).toMatchObject({ doer: null, why: "none" });
  });

  it("a thinking piece goes only to an actor that thinks; an inactive desk is passed over and said so", () => {
    const c = ctx({ actors: [agent("hook", { thinks: false, deskOrder: 1 }), agent("old", { active: false, deskOrder: 2 }), agent("gemini", { deskOrder: 3 })] });
    const r = bestActor({ key: "write", slots: { kind: "منشور" } }, c);
    expect(r.doer?.key).toBe("gemini");
    expect(r.skipped).toEqual([{ key: "hook", reason: "not_thinking" }, { key: "old", reason: "inactive" }]);
    // a piece that does not think can go to one that does not
    expect(bestActor(read, c).doer?.key).toBe("hook");
  });

  it("never to one that reported a cut link to the piece's system — and a «limited» or unknown link is not a cut", () => {
    const c = ctx({ actors: [agent("a", { deskOrder: 1 }), agent("b", { deskOrder: 2 }), agent("c", { deskOrder: 3 })], reach: [{ actorKey: "a", system: "orders", state: "cut" }, { actorKey: "b", system: "orders", state: "limited" }] });
    const r = bestActor(read, c);
    expect(r.doer?.key).toBe("b");
    expect(r.skipped).toEqual([{ key: "a", reason: "cut", system: "orders" }]);
    // the cut is per system: a is fine for another
    expect(bestActor({ key: "read", slots: { what: "x", sys: "sheets" } }, c).doer?.key).toBe("a");
    expect(isCut(c.reach, "a", "orders")).toBe(true);
    expect(isCut(c.reach, "c", "orders")).toBe(false);
  });

  it("everybody cut or off: nobody — with everyone passed over named, so the screen can say why", () => {
    const c = ctx({ actors: [agent("a", { deskOrder: 1 }), agent("b", { deskOrder: 2, active: false })], reach: [{ actorKey: "a", system: "orders", state: "cut" }] });
    const r = bestActor(read, c);
    expect(r).toEqual({ doer: null, why: "none", skipped: [{ key: "a", reason: "cut", system: "orders" }, { key: "b", reason: "inactive" }] });
  });

  it("image, voice and video need a thinking agent that reaches their tool; an unknown piece is nobody's", () => {
    const c = ctx({ actors: [agent("hook", { thinks: false, deskOrder: 1 }), agent("gemini", { deskOrder: 2 })], reach: [{ actorKey: "gemini", system: "imagetool", state: "cut" }] });
    expect(bestActor({ key: "image", slots: { what: "x", sys: "imagetool" } }, c)).toMatchObject({ doer: null, why: "none" });
    expect(bestActor({ key: "image", slots: { what: "x", sys: "other" } }, c).doer?.key).toBe("gemini");
    expect(bestActor({ key: "teleport" }, c)).toEqual({ doer: null, why: "none", skipped: [] });
  });

  it("a piece with no system word is not filtered by reach (only a system can be cut)", () => {
    expect(bestActor({ key: "publish", slots: { what: "صفحة" } }, ctx({ reach: [{ actorKey: "claude", system: "orders", state: "cut" }] })).doer?.key).toBe("claude");
  });
});

describe("the red ring: a doer that cannot reach the piece's system", () => {
  it("is the system an agent reported cut; a person, the site and a piece with no system are never ringed", () => {
    const reach = [{ actorKey: "gemini", system: "orders", state: "cut" }];
    expect(cutFor({ key: "gemini", kind: "agent" }, read, reach)).toBe("orders");
    expect(cutFor({ key: "claude", kind: "agent" }, read, reach)).toBeNull();
    expect(cutFor({ key: "sara", kind: "person" }, read, reach)).toBeNull();
    expect(cutFor({ key: "site", kind: "site" }, read, reach)).toBeNull();
    expect(cutFor({ key: "gemini", kind: "agent" }, { slots: { what: "x" } }, reach)).toBeNull();
    expect(cutFor(null, read, reach)).toBeNull();
  });
});

describe("where a piece goes when its doer cannot do it", () => {
  it("to Claude through the handoff queue, and to the owner when Claude was the doer (any kind of Claude)", () => {
    expect(fallbackAssignee("gemini")).toBe("claude");
    expect(fallbackAssignee("site")).toBe("claude");
    expect(fallbackAssignee("sara")).toBe("claude");
    expect(fallbackAssignee("claude")).toBe("owner");
    expect(fallbackAssignee("claude_desktop")).toBe("owner");
    expect(fallbackAssignee(null)).toBe("owner");
    expect(fallbackAssignee(undefined)).toBe("owner");
  });
  it("the words of a cut link name the doer and the system", () => {
    expect(cutReason("Gemini", "الشيت")).toBe("Gemini مقطوع عن الشيت — كمّلها بإيدك أو أعد الوصل");
  });
});
