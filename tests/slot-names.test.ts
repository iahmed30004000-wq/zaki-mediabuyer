/** D323 · the names, families and links of the task slots are the owner's: only what he changed is saved, a bad value is left out, and a link by key wins over the number. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADS_SLOTS, TASK_SLOTS, overridesOf, slotById, slotOverridesSchema, slotsOf, viewOf, type SlotTask } from "@/core/task-slots";
import { docOfRows, rowsOfSlots } from "@/core/task-slots-form";

const task = (o: Partial<SlotTask> = {}): SlotTask => ({ key: "k", name: "n", number: 36, enabled: true, ...o });

describe("the slots as the owner has them", () => {
  it("no override: the catalogue as it is, in its order; the night round is linked to its task by key", () => {
    const s = slotsOf(null);
    expect(s.tasks).toEqual([...TASK_SLOTS]);
    expect(s.ads.map((x) => x.id)).toEqual(ADS_SLOTS.map((x) => x.id));
    expect(slotById("a-night", s.all)?.key).toBe("night-round");
  });
  it("his name, family, link and number lie over the catalogue; the ids and the order never move", () => {
    const s = slotsOf({ t36: { name: "صيد التصنيع", family: "ops", key: "my-hunt", number: 360 }, t92: { name: "  صيد رقمي  " } });
    const a = s.tasks.find((x) => x.id === "t36")!;
    expect(a).toMatchObject({ name: "صيد التصنيع", family: "ops", key: "my-hunt", number: 360 });
    expect(s.tasks.find((x) => x.id === "t92")!.name).toBe("صيد رقمي");
    expect(s.tasks.map((x) => x.id)).toEqual(TASK_SLOTS.map((x) => x.id));
  });
  it("what does not hold is left out, never guessed: an unknown slot, a name too long or empty, an unknown family, an ads round's family, a bad key or number", () => {
    const o = overridesOf({ nope: { name: "x" }, t36: { name: "x".repeat(61), family: "mystery", key: "Bad Key", number: 0 }, t92: { name: "   " }, "a-night": { family: "hunt", name: "جولة" }, ...JSON.parse('{"__proto__":{"name":"x"},"constructor":{"name":"x"}}') });
    expect(o).toEqual({ "a-night": { name: "جولة" } });
    expect(overridesOf(null)).toEqual({});
    expect(overridesOf([1, 2])).toEqual({});
    expect(overridesOf({ t36: [] })).toEqual({});
  });
  it("a null key or number takes a link away", () => {
    const s = slotsOf({ "a-night": { key: null }, t36: { number: null } });
    expect(slotById("a-night", s.all)?.key).toBeUndefined();
    expect(slotById("t36", s.all)?.number).toBeNull();
  });
});

describe("a link by key wins over the number", () => {
  it("the task with that key sits in the slot, whatever number it carries; a number alone still works", () => {
    const s = slotsOf({ t36: { key: "my-hunt" } });
    const slot = slotById("t36", s.all)!;
    expect(viewOf(slot, [task({ key: "other", number: 36 })]).state).toBe("empty");
    expect(viewOf(slot, [task({ key: "my-hunt", number: 5 })])).toMatchObject({ state: "on", task: { key: "my-hunt" } });
    expect(viewOf(slotById("t92")!, [task({ key: "z", number: 92 })]).state).toBe("on");
  });
  it("the night round's slot shows the real task of the night round, off or on", () => {
    const night = slotById("a-night")!;
    expect(viewOf(night, [])).toMatchObject({ state: "empty" });
    expect(viewOf(night, [task({ key: "night-round", number: null, enabled: false })]).state).toBe("off");
    expect(viewOf(night, [task({ key: "night-round", number: null, enabled: true })]).state).toBe("on");
  });
});

describe("the form", () => {
  it("the catalogue as rows gives back nothing changed (null = back to the catalogue)", () => {
    expect(docOfRows(rowsOfSlots(slotsOf(null).all))).toEqual({ ok: true, doc: null });
  });
  it("only what he changed is saved, so the catalogue's later changes still reach the slots he never touched", () => {
    const rows = rowsOfSlots(slotsOf(null).all).map((r) => (r.id === "t36" ? { ...r, name: "صيد التصنيع", family: "ops" as const, key: "my-hunt", number: "360" } : r.id === "a-night" ? { ...r, key: "" } : r));
    expect(docOfRows(rows)).toEqual({ ok: true, doc: { t36: { name: "صيد التصنيع", family: "ops", key: "my-hunt", number: 360 }, "a-night": { key: null } } });
  });
  it("saved and shown again give the same slots", () => {
    const saved = { t36: { name: "أ", key: "my-hunt" }, t92: { family: "team", number: null } };
    const out = docOfRows(rowsOfSlots(slotsOf(saved).all));
    expect(out.ok && slotsOf(out.doc).all).toEqual(slotsOf(saved).all);
  });
  it("says in words what does not hold", () => {
    const base = rowsOfSlots(slotsOf(null).all);
    const bad: [(r: typeof base) => void, RegExp][] = [
      [(r) => (r[0]!.name = "  "), /لازم اسم/],
      [(r) => (r[0]!.name = "x".repeat(61)), /أطول/],
      [(r) => (r[0]!.number = "abc"), /رقم/],
      [(r) => (r[0]!.number = "0"), /رقم/],
      [(r) => (r[0]!.key = "Bad Key"), /مفتاح/],
    ];
    for (const [edit, why] of bad) {
      const rows = structuredClone(base);
      edit(rows);
      const out = docOfRows(rows);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.reason).toMatch(why);
    }
  });
  it("two slots linked to the same task are refused, by key or by number (the catalogue's own numbers count too)", () => {
    const rows = rowsOfSlots(slotsOf(null).all);
    const dupKey = rows.map((r) => (r.id === "t36" || r.id === "t92" ? { ...r, key: "same-task" } : r));
    expect(docOfRows(dupKey)).toMatchObject({ ok: false, reason: expect.stringContaining("نفس المهمة") });
    const dupNumber = rows.map((r) => (r.id === "t36" ? { ...r, number: "92" } : r));
    expect(docOfRows(dupNumber)).toMatchObject({ ok: false, reason: expect.stringContaining("الرقم 92") });
    // moving a number away and giving it to another is fine
    expect(docOfRows(rows.map((r) => (r.id === "t36" ? { ...r, number: "" } : r.id === "t92" ? { ...r, number: "36" } : r))).ok).toBe(true);
  });
  it("Arabic digits are read, and an ads round has no family to change", () => {
    const rows = rowsOfSlots(slotsOf(null).all).map((r) => (r.id === "t36" ? { ...r, number: "٣٦٠" } : r.id === "a71" ? { ...r, family: "hunt" as const } : r));
    expect(docOfRows(rows)).toEqual({ ok: true, doc: { t36: { number: 360 } } });
  });
});

describe("the door", () => {
  const ok = (v: unknown) => slotOverridesSchema.safeParse(v).success;
  it("takes the four things on known slots, null, and nothing else", () => {
    expect(ok(null)).toBe(true);
    expect(ok({ t36: { name: "x", family: "ops", key: "my-hunt", number: 5 } })).toBe(true);
    expect(ok({ t36: { key: null, number: null } })).toBe(true);
    expect(ok({ nope: { name: "x" } })).toBe(false);
    expect(ok({ t36: { surprise: 1 } })).toBe(false);
    expect(ok({ t36: { name: "" } })).toBe(false);
    expect(ok({ t36: { family: "mystery" } })).toBe(false);
    expect(ok({ "a-night": { family: "hunt" } })).toBe(false);
    expect(ok({ t36: { number: 0 } })).toBe(false);
    expect(ok({ t36: { number: 1.5 } })).toBe(false);
    expect(ok({ t36: { key: "Bad Key" } })).toBe(false);
    expect(ok({ t36: { key: "same-task" }, t92: { key: "same-task" } })).toBe(false);
    expect(ok({ t36: { number: 92 } })).toBe(false);
  });
});

const h = vi.hoisted(() => ({ saved: [] as [string, unknown][], owner: true }));
vi.mock("@/server/settings", () => ({ setSetting: async (k: string, v: unknown) => (h.saved.push([k, v]), 2), getSetting: async () => null }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: false };
  },
}));
import { POST } from "@/app/api/settings/[key]/route";

describe("the settings route", () => {
  beforeEach(() => Object.assign(h, { saved: [], owner: true }));
  const send = async (value: unknown) => {
    const r = await POST(new Request("http://x/api/settings/tasks.slots", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key: "tasks.slots" }) });
    return { status: r.status, body: (await r.json()) as { ok?: boolean } };
  };
  it("the owner saves exactly what he sent; a bad value is refused and nothing is saved; a stranger is refused", async () => {
    expect((await send({ t36: { name: "x" } })).body.ok).toBe(true);
    expect((await send({ nope: { name: "x" } })).status).toBe(400);
    expect(h.saved).toEqual([["tasks.slots", { t36: { name: "x" } }]]);
    h.owner = false;
    expect((await send({ t36: { name: "y" } })).status).toBe(403);
  });
});
