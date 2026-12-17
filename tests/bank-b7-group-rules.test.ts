/** B7 · the group rules: the owner's example, his numbers as settings, the layers, the door. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const door = vi.hoisted(() => ({ saved: [] as [string, unknown][], owner: true }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!door.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "owner", role: "OWNER", demo: false };
  },
}));
vi.mock("@/server/settings", () => ({ setSetting: async (key: string, value: unknown) => (door.saved.push([key, value]), 2), getSetting: async () => null }));
import { POST } from "@/app/api/settings/[key]/route";
import { DEFAULT_COUNTRY_GROUP, DEFAULT_GROUP, decideGroup, groupAt, groupDocSchema, parseGroupRules, type GroupFacts, type GroupParams } from "@/core/group-rules";

/** the numbers are INJECTED here (the owner's own starting values, switched on): the code has none of its own */
const P: GroupParams = { enabled: true, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 };
const F = (o: Partial<GroupFacts> = {}): GroupFacts => ({ costPerOrder: 2.4, orders: 20, spendUsd: 48, budget: 100, preRaiseBudget: null, daysSinceChange: 3, ...o });

describe("the owner's starting numbers", () => {
  it("are every 3 days, under 3$ +25%, over 4$ stop, raised and over 3$ back, and everything starts OFF", () => {
    expect(DEFAULT_GROUP).toEqual({ enabled: false, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 });
    expect(decideGroup(F(), DEFAULT_GROUP)).toMatchObject({ action: "wait", why: "قواعد المجموعات مطفية" });
  });
});

describe("the brackets", () => {
  it("under the raise limit: +25% of the budget", () => {
    expect(decideGroup(F({ costPerOrder: 2.4 }), P)).toMatchObject({ action: "raise", from: 100, to: 125 });
  });
  it("between the limits, both ends included: hold", () => {
    for (const c of [3, 3.5, 4]) expect(decideGroup(F({ costPerOrder: c }), P).action).toBe("hold");
  });
  it("over the stop limit: stop and a new group in its place, same product, page and budget, born Paused", () => {
    expect(decideGroup(F({ costPerOrder: 4.01, budget: 80 }), P)).toMatchObject({ action: "stop_replace", replacement: { budget: 80, sameProduct: true, samePage: true, startsPaused: true } });
  });
  it("every number is read from the setting: other numbers, other answers", () => {
    const q = { ...P, raiseBelow: 5, raiseBy: 0.1, stopAbove: 9 };
    expect(decideGroup(F({ costPerOrder: 4.5 }), q)).toMatchObject({ action: "raise", to: 110 });
    expect(decideGroup(F({ costPerOrder: 7 }), q).action).toBe("hold");
    expect(decideGroup(F({ costPerOrder: 9.5 }), q).action).toBe("stop_replace");
  });
});

describe("the owner's story: 2.4 → 2.8 → 3.5 → 4", () => {
  it("raised twice, then back to the budget before the last raise, then judged by the bracket", () => {
    const a = decideGroup(F({ costPerOrder: 2.4, budget: 100 }), P);
    expect(a).toMatchObject({ action: "raise", to: 125 });
    const b = decideGroup(F({ costPerOrder: 2.8, budget: 125, preRaiseBudget: 100 }), P);
    expect(b).toMatchObject({ action: "raise", to: 156.25 });
    const c = decideGroup(F({ costPerOrder: 3.5, budget: 156.25, preRaiseBudget: 125 }), P);
    expect(c).toMatchObject({ action: "revert", from: 156.25, to: 125 });
    // back at 125, no longer raised: three days later 4 is inside the bracket
    expect(decideGroup(F({ costPerOrder: 4, budget: 125, preRaiseBudget: null }), P).action).toBe("hold");
  });
  it("a raised group far over the stop limit still goes back first, and the bracket judges it three days later", () => {
    expect(decideGroup(F({ costPerOrder: 6, budget: 125, preRaiseBudget: 100 }), P)).toMatchObject({ action: "revert", to: 100 });
    expect(decideGroup(F({ costPerOrder: 6, budget: 100, preRaiseBudget: null }), P).action).toBe("stop_replace");
  });
  it("a group that was never raised is not 'sent back' at 3.5", () => {
    expect(decideGroup(F({ costPerOrder: 3.5 }), P).action).toBe("hold");
  });
});

describe("never a guess", () => {
  it("not yet time, or the time unknown: wait", () => {
    expect(decideGroup(F({ daysSinceChange: 2 }), P).action).toBe("wait");
    expect(decideGroup(F({ daysSinceChange: null }), P).action).toBe("wait");
    expect(decideGroup(F({ daysSinceChange: 3 }), P).action).not.toBe("wait");
  });
  it("an unknown cost waits; no order counts as infinite only after spending over the stop limit", () => {
    expect(decideGroup(F({ costPerOrder: null, orders: 5 }), P).action).toBe("wait");
    expect(decideGroup(F({ costPerOrder: null, orders: 0, spendUsd: 3 }), P).action).toBe("wait");
    expect(decideGroup(F({ costPerOrder: null, orders: 0, spendUsd: 4 }), P).action).toBe("wait");
    expect(decideGroup(F({ costPerOrder: null, orders: 0, spendUsd: 4.5 }), P).action).toBe("stop_replace");
    expect(decideGroup(F({ costPerOrder: null, orders: 0, spendUsd: null }), P).action).toBe("wait");
    expect(decideGroup(F({ costPerOrder: Number.NaN }), P).action).toBe("wait");
  });
  it("an unknown budget never raises, goes back or replaces", () => {
    expect(decideGroup(F({ budget: null, costPerOrder: 2 }), P).action).toBe("wait");
    expect(decideGroup(F({ budget: null, costPerOrder: 5 }), P).action).toBe("wait");
    expect(decideGroup(F({ budget: null, costPerOrder: 3.5, preRaiseBudget: 100 }), P).action).toBe("wait");
    expect(decideGroup(F({ budget: null, costPerOrder: 3.5 }), P).action).toBe("hold");
  });
  it("a number not typed switches ITS move off", () => {
    expect(decideGroup(F({ costPerOrder: 9 }), { ...P, stopAbove: null }).action).toBe("hold");
    expect(decideGroup(F({ costPerOrder: 1 }), { ...P, raiseBelow: null }).action).toBe("hold");
    expect(decideGroup(F({ costPerOrder: 1 }), { ...P, raiseBy: null }).action).toBe("hold");
    expect(decideGroup(F({ costPerOrder: 3.5, preRaiseBudget: 100 }), { ...P, revertAbove: null }).action).toBe("hold");
  });
});

describe("facts that do not hold are not facts", () => {
  it("a cost of zero, negative, infinite, or one with no orders behind it waits", () => {
    for (const costPerOrder of [0, -2, Infinity]) expect(decideGroup(F({ costPerOrder }), P).action, String(costPerOrder)).toBe("wait");
    expect(decideGroup(F({ costPerOrder: 1, orders: 0 }), P).action).toBe("wait");
  });
  it("a budget of zero, negative or not a number never raises, goes back or replaces", () => {
    for (const budget of [0, -5, Number.NaN]) {
      expect(decideGroup(F({ budget, costPerOrder: 2 }), P).action, String(budget)).toBe("wait");
      expect(decideGroup(F({ budget, costPerOrder: 5 }), P).action, String(budget)).toBe("wait");
    }
  });
  it("a «budget before the raise» that is not a real lower figure means the group is not raised", () => {
    for (const preRaiseBudget of [0, -1, Number.NaN, 125, 200]) expect(decideGroup(F({ costPerOrder: 3.5, budget: 125, preRaiseBudget }), P).action, String(preRaiseBudget)).toBe("hold");
    expect(decideGroup(F({ costPerOrder: 6, budget: 125, preRaiseBudget: 200 }), P).action).toBe("stop_replace");
  });
  it("a raise limit above the stop limit (after the layers are merged) decides nothing", () => {
    expect(decideGroup(F({ costPerOrder: 5 }), { ...P, raiseBelow: 6, stopAbove: 4 }).action).toBe("wait");
    expect(decideGroup(F({ costPerOrder: 4 }), { ...P, raiseBelow: 4, stopAbove: 4 }).action).toBe("hold");
  });
});

describe("the layers", () => {
  it("no saved rules: the owner's starting numbers, off", () => {
    expect(parseGroupRules(null)).toEqual({ base: DEFAULT_GROUP, countries: DEFAULT_COUNTRY_GROUP, seasons: [] });
    expect(groupAt(parseGroupRules(null), "2026-12-16", "SY")).toEqual(DEFAULT_GROUP);
  });
  it("the owner's per-country starting numbers (17/12): Syria is the written ladder; Jordan never raises and stops what is over 3$ on its last 2 days — both still off until he switches a country on", () => {
    const sy = groupAt(parseGroupRules(null), "2026-12-17", "SY");
    expect(sy).toEqual({ enabled: false, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 });
    const jo = groupAt(parseGroupRules(null), "2026-12-17", "JO");
    expect(jo).toEqual({ enabled: false, windowDays: 2, raiseBelow: null, raiseBy: null, stopAbove: 3, revertAbove: null });
    const on = { ...jo, enabled: true };
    const facts = (c: number) => ({ costPerOrder: c, orders: 5, spendUsd: c * 5, budget: 20, preRaiseBudget: null, daysSinceChange: 2 });
    expect(decideGroup(facts(3.5), on).action).toBe("stop_replace");
    expect(decideGroup(facts(2), on).action).toBe("hold");
    expect(decideGroup({ ...facts(3.5), daysSinceChange: 1 }, on).action).toBe("wait");
  });
  it("an explicit null on a defaulted number stays null; a garbage value keeps the starting number; the form gives the defaults back unchanged", () => {
    expect(parseGroupRules({ countries: { SY: { raiseBy: null } } }).countries.SY!.raiseBy).toBeNull();
    expect(parseGroupRules({ countries: { JO: { stopAbove: -1 } } }).countries.JO!.stopAbove).toBe(3);
    const f = formOfGroups(parseGroupRules(null));
    const out = docOfGroupForm(f);
    expect(out.ok && parseGroupRules(out.doc)).toEqual(parseGroupRules(null));
  });
  it("the door judges the order of the limits on the MERGED row: Jordan's raise limit above its default stop of 3$ is refused; the base changing does not move Syria's own row", () => {
    expect(groupDocSchema.safeParse({ countries: { JO: { raiseBelow: 5 } } }).success).toBe(false);
    expect(groupDocSchema.safeParse({ countries: { JO: { raiseBelow: 2 } } }).success).toBe(true);
    expect(groupDocSchema.safeParse({ countries: { SY: { stopAbove: 2.5 } } }).success).toBe(false);
    expect(parseGroupRules({ stopAbove: 5 }).countries.SY!.stopAbove).toBe(4);
  });
  it("a country row the owner saved lays over the starting one value by value", () => {
    const r = parseGroupRules({ countries: { JO: { stopAbove: 5 } } });
    expect(r.countries.JO).toEqual({ ...DEFAULT_COUNTRY_GROUP.JO, stopAbove: 5 });
    expect(r.countries.SY).toEqual(DEFAULT_COUNTRY_GROUP.SY);
  });
  it("a country is switched on by itself, with its own numbers; the others stay off", () => {
    const r = parseGroupRules({ countries: { sy: { enabled: true, raiseBy: 0.3 } } });
    expect(groupAt(r, "2026-12-16", "SY")).toMatchObject({ enabled: true, raiseBy: 0.3, stopAbove: 4 });
    expect(groupAt(r, "2026-12-16", "JO").enabled).toBe(false);
    expect(groupAt(r, "2026-12-16").enabled).toBe(false);
  });
  it("a season lays its numbers over the base on its days only; a country in the season wins; the later start wins", () => {
    const r = parseGroupRules({ enabled: true, seasons: [{ name: "رمضان", from: "03-01", to: "03-30", stopAbove: 6, countries: { SY: { stopAbove: 7 } } }, { name: "x", from: "03-10", to: "03-20", stopAbove: 5 }] });
    expect(groupAt(r, "2026-02-01", "SY").stopAbove).toBe(4);
    expect(groupAt(r, "2026-03-05", "JO").stopAbove).toBe(6);
    expect(groupAt(r, "2026-03-05", "SY").stopAbove).toBe(7);
    expect(groupAt(r, "2026-03-15", "JO").stopAbove).toBe(5);
  });
  it("garbage is left out, an explicit null means «not typed»", () => {
    const r = parseGroupRules({ windowDays: 0, raiseBelow: -1, raiseBy: "x", stopAbove: null, countries: { SYR: { enabled: true }, jo: { windowDays: 9 } }, seasons: [{ name: "", from: "01-01", to: "02-01" }] });
    expect(r.base).toEqual({ ...DEFAULT_GROUP, stopAbove: null });
    expect(Object.keys(r.countries).sort()).toEqual(["JO", "SY"]);
    // «SYR» is no country code: left out, so Syria keeps only the starting row
    expect(r.countries.SY).toEqual(DEFAULT_COUNTRY_GROUP.SY);
    expect(r.countries.JO).toEqual({ ...DEFAULT_COUNTRY_GROUP.JO, windowDays: 9 });
    expect(r.seasons).toEqual([]);
    expect(parseGroupRules(Object.create({ enabled: true })).base).toEqual(DEFAULT_GROUP);
  });
});

describe("the door", () => {
  const ok = (v: unknown) => groupDocSchema.safeParse(v).success;
  it("takes the owner's numbers, null (back to the start), and refuses what the reader would not understand", () => {
    expect(ok(null)).toBe(true);
    expect(ok({ enabled: true, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3, countries: { SY: { enabled: true } } })).toBe(true);
    expect(ok({ windowDays: 0 })).toBe(false);
    expect(ok({ windowDays: 1.5 })).toBe(false);
    expect(ok({ raiseBy: 0 })).toBe(false);
    expect(ok({ raiseBelow: -2 })).toBe(false);
    expect(ok({ stopAbove: 0 })).toBe(false);
    expect(ok({ surprise: 1 })).toBe(false);
    expect(ok({ countries: { SYR: {} } })).toBe(false);
    expect(ok({ countries: { SY: {}, sy: {} } })).toBe(false);
    expect(ok({ seasons: [{ name: "x", from: "02-30", to: "03-01" }] })).toBe(false);
    expect(ok({ countries: { SY: { enabled: "yes" } } })).toBe(false);
    expect(ok({ raiseBelow: 5, stopAbove: 4 })).toBe(false);
    expect(ok({ raiseBelow: 4, stopAbove: 4 })).toBe(true);
    expect(ok({ raiseBelow: null, stopAbove: 4 })).toBe(true);
    expect(ok({ countries: { SY: { raiseBelow: 9, stopAbove: 4 } } })).toBe(false);
    expect(ok({ seasons: [{ name: "x", from: "01-01", to: "02-01", raiseBelow: 9, stopAbove: 4 }] })).toBe(false);
  });
});

import { docOfGroupForm, formOfGroups, NO_GROUP_ROW, type GroupForm } from "@/core/group-rules-form";

describe("the screen's model", () => {
  it("the starting numbers show as fields, switched off", () => {
    const f = formOfGroups(parseGroupRules(null));
    expect(f.base).toEqual({ enabled: "off", days: "3", below: "3", raise: "25", stop: "4", revert: "3" });
    expect(f.countries.map((c) => c.country)).toEqual(["SY", "JO"]);
    expect(f.countries[1]).toMatchObject({ country: "JO", days: "2", stop: "3", enabled: "" });
  });
  it("saved and shown again give the same rules", () => {
    const saved = { enabled: false, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3, countries: { SY: { enabled: true, raiseBy: 0.3, stopAbove: null } }, seasons: [{ name: "رمضان", from: "03-01", to: "03-30", stopAbove: 6, countries: { JO: { enabled: false } } }] };
    const out = docOfGroupForm(formOfGroups(parseGroupRules(saved)));
    expect(out.ok && parseGroupRules(out.doc)).toEqual(parseGroupRules(saved));
  });
  it("on a layer an empty field is «unchanged» and a dash is «not typed here»; on the base an empty field is «not typed»", () => {
    const f: GroupForm = { base: { enabled: "off", days: "3", below: "", raise: "25", stop: "4", revert: "3" }, countries: [{ country: "sy", ...NO_GROUP_ROW, enabled: "on", stop: "—" }], seasons: [] };
    expect(docOfGroupForm(f)).toEqual({ ok: true, doc: { enabled: false, windowDays: 3, raiseBelow: null, raiseBy: 0.25, stopAbove: 4, revertAbove: 3, countries: { SY: { enabled: true, stopAbove: null } } } });
  });
  it("a percent has no float noise and Arabic digits are read", () => {
    const f = formOfGroups(parseGroupRules(null));
    f.base.raise = "٣٣٫٣";
    const out = docOfGroupForm(f);
    expect(out.ok && out.doc.raiseBy).toBe(0.333);
  });
  it("says in words what does not hold", () => {
    const base = formOfGroups(parseGroupRules(null));
    const bad: [(f: GroupForm) => void, RegExp][] = [
      [(f) => (f.base.days = ""), /كل كم يوم/],
      [(f) => (f.base.days = "0"), /الأيام/],
      [(f) => (f.base.days = "2.5"), /الأيام/],
      [(f) => (f.base.below = "3$"), /حد الزيادة/],
      [(f) => (f.base.stop = "-4"), /حد التوقيف/],
      [(f) => (f.base.raise = "0"), /نسبة الزيادة/],
      [(f) => (f.base.raise = "900"), /نسبة الزيادة/],
      [(f) => (f.countries = [{ country: "SYR", ...NO_GROUP_ROW }]), /رمز البلد/],
      [(f) => (f.countries = [{ country: "SY", ...NO_GROUP_ROW }, { country: "sy", ...NO_GROUP_ROW, days: "2" }]), /مكرر/],
      [(f) => (f.seasons = [{ name: "", from: "01-01", to: "02-01", ...NO_GROUP_ROW, countries: [] }]), /اسم/],
      [(f) => (f.seasons = [{ name: "x", from: "02-30", to: "02-01", ...NO_GROUP_ROW, countries: [] }]), /شهر-يوم/],
    ];
    for (const [edit, why] of bad) {
      const f = structuredClone(base);
      edit(f);
      const out = docOfGroupForm(f);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.reason).toMatch(why);
    }
  });
  it("an untouched blank country row is skipped", () => {
    const f = formOfGroups(parseGroupRules(null));
    f.countries = [{ country: "", ...NO_GROUP_ROW }];
    const out = docOfGroupForm(f);
    expect(out.ok && out.doc.countries).toBeUndefined();
  });
});

const send = async (value: unknown) => {
  const r = await POST(new Request("http://x/api/settings/group.rules", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key: "group.rules" }) });
  return { status: r.status, body: (await r.json()) as { ok?: boolean } };
};
describe("the settings door for group.rules", () => {
  beforeEach(() => Object.assign(door, { saved: [], owner: true }));
  it("the owner saves exactly what he sent, and back to the start with null", async () => {
    const doc = { enabled: false, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3, countries: { SY: { enabled: true } } };
    expect((await send(doc)).body.ok).toBe(true);
    expect((await send(null)).body.ok).toBe(true);
    expect(door.saved).toEqual([["group.rules", doc], ["group.rules", null]]);
  });
  it("what the reader would not understand is refused and nothing is saved", async () => {
    for (const v of [{ windowDays: 0 }, { surprise: 1 }, { raiseBelow: 9, stopAbove: 4 }]) expect((await send(v)).status).toBe(400);
    expect(door.saved).toEqual([]);
  });
  it("only the owner", async () => {
    door.owner = false;
    expect((await send({ enabled: true })).status).toBe(403);
    expect(door.saved).toEqual([]);
  });
});
