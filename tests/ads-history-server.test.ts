/** D356 · what the ads page reads about changes: the budget a «رجّع» goes back to (only after a raise that is still in force), and which stops the site can undo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ items: [] as unknown[], sets: [] as unknown[] }));
vi.mock("@/server/db", () => ({ db: { changeItem: { findMany: async () => s.items }, changeSet: { findMany: async () => s.sets } } }));
import { lastRaiseBefore, resumableIds } from "@/server/ads-history";

const item = (objectId: string, before: number, after: number) => ({ objectId, before: { dailyBudget: before }, after: { dailyBudget: after } });

describe("lastRaiseBefore", () => {
  beforeEach(() => (s.items = []));
  it("offers the budget before the last raise only while the ad set still has what that raise gave it", async () => {
    s.items = [item("s1", 20, 25)];
    expect([...(await lastRaiseBefore(new Map([["s1", 25]])))]).toEqual([["s1", 20]]);
    // changed by hand since: nothing to go back to
    expect((await lastRaiseBefore(new Map([["s1", 30]]))).size).toBe(0);
  });
  it("after a return the old raise is not offered again, and a cut or an unknown budget offers nothing", async () => {
    // newest first: the return (25 → 20) hides the raise (20 → 25) behind it
    s.items = [item("s1", 25, 20), item("s1", 20, 25)];
    expect((await lastRaiseBefore(new Map([["s1", 20]]))).size).toBe(0);
    s.items = [item("s2", 20, 25)];
    expect((await lastRaiseBefore(new Map([["s2", null]]))).size).toBe(0);
    expect((await lastRaiseBefore(new Map())).size).toBe(0);
  });
});

describe("resumableIds", () => {
  it("only a one-item stop the site made (the latest of the object) can be undone from the page; a stop of several things or none cannot", async () => {
    s.sets = [
      { executedAt: new Date("2026-12-10"), items: [{ objectId: "a1", op: "pause" }] },
      { executedAt: new Date("2026-12-09"), items: [{ objectId: "a2", op: "pause" }, { objectId: "a3", op: "pause" }] },
    ];
    const r = await resumableIds(["a1", "a2", "a3", "a4"]);
    expect([...r]).toEqual(["a1"]);
  });
});
