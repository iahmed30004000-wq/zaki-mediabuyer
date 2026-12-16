/** D306/D307 · the task slots: the owner's 17 tasks in five families, the ads' rounds apart; a slot is a place, never a task. */
import { describe, expect, it } from "vitest";
import { ADS_SLOTS, ALL_SLOTS, FAMILIES, FAMILY_KEYS, TASK_SLOTS, hrefOfSlot, isFamilyKey, slotById, slotsOfFamily, viewOf, viewsOf, type SlotTask } from "@/core/task-slots";

const task = (o: Partial<SlotTask> = {}): SlotTask => ({ key: "k", name: "n", number: 36, enabled: true, ...o });

describe("the catalogue", () => {
  it("is the owner's 17 tasks, each once, in five families", () => {
    expect(TASK_SLOTS.map((s) => s.number)).toEqual([36, 92, 74, 44, 58, 69, 62, 68, 99, 101, 61, 38, 63, 49, 83, 86, 73]);
    expect(new Set(TASK_SLOTS.map((s) => s.number)).size).toBe(17);
    expect(FAMILIES.map((f) => f.key)).toEqual([...FAMILY_KEYS]);
    expect(slotsOfFamily("hunt").map((s) => s.number)).toEqual([36, 92, 74]);
    expect(slotsOfFamily("pages").map((s) => s.number)).toEqual([44, 58, 69]);
    expect(slotsOfFamily("team").map((s) => s.number)).toEqual([62, 68, 99, 101]);
    expect(slotsOfFamily("ops").map((s) => s.number)).toEqual([61, 38, 63]);
    expect(slotsOfFamily("reports").map((s) => s.number)).toEqual([49, 83, 86, 73]);
    expect(slotsOfFamily(null)).toHaveLength(17);
  });
  it("every slot has a family and a name; each family has its own colour (cat-1..cat-5)", () => {
    for (const s of TASK_SLOTS) {
      expect(FAMILY_KEYS).toContain(s.family);
      expect(s.name.length).toBeGreaterThan(2);
    }
    expect(new Set(FAMILIES.map((f) => f.tone)).size).toBe(5);
  });
  it("the ads' rounds are apart (no family), the rest of the ids are unique, and an unknown id is nothing", () => {
    expect(ADS_SLOTS.map((s) => s.family)).toEqual(["ads", "ads", "ads", "ads"]);
    expect(new Set(ALL_SLOTS.map((s) => s.id)).size).toBe(ALL_SLOTS.length);
    expect(slotById("t36")?.number).toBe(36);
    expect(slotById("nope")).toBeNull();
    expect(slotById("__proto__")).toBeNull();
    expect(isFamilyKey("hunt")).toBe(true);
    expect(isFamilyKey("ads")).toBe(false);
    expect(isFamilyKey("x")).toBe(false);
    expect(isFamilyKey(undefined)).toBe(false);
  });
  it("no name of a customer or a person-by-number is a rule: the catalogue holds no number but the tasks' own", () => {
    expect(JSON.stringify(ALL_SLOTS)).not.toMatch(/\d{7,}/);
  });
});

describe("a slot's state", () => {
  const s36 = slotById("t36")!;
  it("empty with no task of its number (the owner's wipe of 14/12 stays a wipe)", () => {
    expect(viewOf(s36, [])).toMatchObject({ state: "empty", task: null });
    expect(viewOf(s36, [task({ number: 92 })])).toMatchObject({ state: "empty" });
    expect(hrefOfSlot(viewOf(s36, []))).toBe("/tasks/slot/t36");
  });
  it("off while its task is off, on while it is on, and it opens the task's page", () => {
    expect(viewOf(s36, [task({ enabled: false })]).state).toBe("off");
    const on = viewOf(s36, [task({ key: "hunt/1" })]);
    expect(on.state).toBe("on");
    expect(hrefOfSlot(on)).toBe("/tasks/hunt%2F1");
  });
  it("two tasks with one number: the one that is on wins, then the first by key, whatever the order", () => {
    const a = task({ key: "b", enabled: false });
    const b = task({ key: "a", enabled: false });
    const c = task({ key: "c", enabled: true });
    expect(viewOf(s36, [a, b, c]).task?.key).toBe("c");
    expect(viewOf(s36, [a, b]).task?.key).toBe("a");
    expect(viewOf(s36, [b, a]).task?.key).toBe("a");
  });
  it("a slot with no number is always empty", () => {
    expect(viewOf(ADS_SLOTS[0]!, [task({ number: null })])).toMatchObject({ state: "empty", task: null });
    expect(viewsOf(ADS_SLOTS, [task({ number: 71 })]).map((v) => v.state)).toEqual(["empty", "empty", "empty", "on"]);
  });
});
