/**
 * «الفريق» (numbers · step 10-A): the days of the tab («اليوم لهلق» as its own choice; every other choice is the numbers' own reading, ending yesterday), and the loader behind it — ONE read of the stored rows by date with only the
 * columns it sums, capped like the other tabs, names only when the caller SAYS so (fails closed), counts only (no customer data), and a line for when the rows were last filled. The database is a recorder; numbers are synthetic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ reads: [] as { where: { date: { gte: Date; lte: Date } }; select: Record<string, boolean> }[], rows: [] as Record<string, unknown>[], names: 0 }));
vi.mock("@/server/db", () => ({
  db: {
    personDay: {
      findMany: vi.fn(async (a: { where: { date: { gte: Date; lte: Date } }; select: Record<string, boolean> }) => {
        h.reads.push(a);
        return h.rows;
      }),
      findFirst: vi.fn(async () => null), // the newest row of all, read only for an empty window that reaches today (nothing was ever filled here)
    },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: vi.fn(async () => null) }));
vi.mock("@/server/directory", () => ({
  directoryNames: vi.fn(async () => {
    h.names += 1;
    return { p1: "P-one", p2: "P-two" };
  }),
}));

import { MAX_PERIOD_DAYS, teamCoversWords, teamPeriod } from "@/core/compare";
import { loadTeam } from "@/server/ops";

const NOW = new Date("2026-12-14T09:00:00Z"); // 14 Dec, Amman
const day = (d: string, o: Record<string, unknown>) => ({ actorKey: "p1", updatedAt: new Date(`${d}T08:00:00Z`), claims: null, confirmed: null, rejected: null, noAnswer: null, firstClaimSec: null, stuck48h: null, reactivated: null, rejectReasons: null, ...o });

beforeEach(() => {
  h.reads.length = 0;
  h.rows = [];
  h.names = 0;
});

describe("the days of «الفريق»", () => {
  it("opens on the last seven days, which END YESTERDAY, like the other numbers tabs", () => {
    expect(teamPeriod({}, NOW)).toEqual({ period: "7", from: "2026-12-07", to: "2026-12-13", days: 7 });
    expect(teamPeriod({ p: "junk" }, NOW).period).toBe("7");
  });
  it("«اليوم» is its own choice: one day, today", () => {
    expect(teamPeriod({ p: "0" }, NOW)).toEqual({ period: "0", from: "2026-12-14", to: "2026-12-14", days: 1 });
    expect(teamCoversWords(teamPeriod({ p: "0" }, NOW))).toBe("اليوم لهلق · 14/12");
  });
  it("yesterday, thirty days and a picked range are the numbers' own reading: a range ends yesterday at the latest and is capped", () => {
    expect(teamPeriod({ p: "1" }, NOW)).toMatchObject({ period: "1", from: "2026-12-13", to: "2026-12-13", days: 1 });
    expect(teamPeriod({ p: "30" }, NOW)).toMatchObject({ days: 30, to: "2026-12-13" });
    expect(teamPeriod({ p: "custom", from: "2026-12-10", to: "2026-12-30" }, NOW)).toMatchObject({ from: "2026-12-10", to: "2026-12-13" });
    const long = teamPeriod({ p: "custom", from: "2026-01-01", to: "2026-12-13" }, NOW);
    expect(long.days).toBe(MAX_PERIOD_DAYS);
    expect(teamCoversWords(teamPeriod({}, NOW))).toBe("آخر 7 أيام · 07/12 – 13/12");
  });
});

describe("the loader", () => {
  it("reads the rows ONCE, by date, with only the columns it sums (never a free-text or customer column)", async () => {
    h.rows = [day("2026-12-12", { claims: 10, confirmed: 6 }), day("2026-12-13", { claims: 5, confirmed: 3 })];
    await loadTeam({ from: "2026-12-07", to: "2026-12-13" }, { people: true });
    expect(h.reads).toHaveLength(1);
    expect(h.reads[0]!.where.date.gte.toISOString().slice(0, 10)).toBe("2026-12-07");
    expect(h.reads[0]!.where.date.lte.toISOString().slice(0, 10)).toBe("2026-12-13");
    expect(Object.keys(h.reads[0]!.select).sort()).toEqual(["actorKey", "claims", "confirmed", "firstClaimSec", "noAnswer", "rejectReasons", "rejected", "reactivated", "stuck48h", "updatedAt"].sort());
  });
  it("sums per person, and says when the newest row was filled", async () => {
    h.rows = [day("2026-12-12", { claims: 10, confirmed: 6 }), day("2026-12-13", { claims: 5, confirmed: 3, updatedAt: new Date("2026-12-13T20:30:00Z") })];
    const t = await loadTeam({ from: "2026-12-07", to: "2026-12-13" }, { people: true });
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]).toMatchObject({ key: "p1", name: "P-one", claims: 15, confirmed: 9 });
    expect(t.filledAt).toBe("2026-12-13T20:30:00.000Z");
  });
  it("a window with no row is «—», never zero, and says nothing was filled", async () => {
    const t = await loadTeam({ from: "2026-12-14", to: "2026-12-14" }, { people: true });
    expect(t.rows).toEqual([]);
    expect(t.total.claims).toBeNull();
    expect(t.filledAt).toBeNull();
  });
  it("FAILS CLOSED: a caller that does not say the viewer may see people gets the totals only, and the names are not even read", async () => {
    h.rows = [day("2026-12-13", { claims: 10, confirmed: 6 }), day("2026-12-13", { actorKey: "p2", claims: 4, confirmed: 1 })];
    for (const opts of [{}, { people: false }, { people: undefined }]) {
      h.names = 0;
      const t = await loadTeam({ from: "2026-12-13", to: "2026-12-13" }, opts);
      expect(t.rows, JSON.stringify(opts)).toEqual([]);
      expect(t.total.claims).toBe(14);
      expect(h.names).toBe(0);
    }
    const seen = await loadTeam({ from: "2026-12-13", to: "2026-12-13" }, { people: true });
    expect(seen.rows.map((r) => r.name).sort()).toEqual(["P-one", "P-two"]);
  });
  it("is capped like the other tabs: a longer range reads only the last MAX_PERIOD_DAYS days", async () => {
    await loadTeam({ from: "2026-01-01", to: "2026-12-13" }, { people: true });
    const r = h.reads[0]!.where.date;
    const spanDays = Math.round((r.lte.getTime() - r.gte.getTime()) / 86_400_000) + 1;
    expect(spanDays).toBe(MAX_PERIOD_DAYS);
    expect(r.lte.toISOString().slice(0, 10)).toBe("2026-12-13");
  });
  it("a range given backwards is put in order", async () => {
    await loadTeam({ from: "2026-12-13", to: "2026-12-10" }, { people: true });
    expect(h.reads[0]!.where.date.gte.toISOString().slice(0, 10)).toBe("2026-12-10");
  });
});

describe("the old team section is gone from the ops page", () => {
  it("«/numbers/ops» does not render the team any more, and it points at «الفريق»", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/app/(app)/numbers/ops/page.tsx", "utf8")).not.toMatch(/ConfirmPage|TeamPage/);
    expect(readFileSync("src/app/(app)/numbers/ops/page.tsx", "utf8")).toContain("/numbers/team");
  });
});
