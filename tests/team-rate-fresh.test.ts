/**
 * Step 10-C: the rate of confirmation (confirmed ÷ pulled over the same days, «—» when nothing was pulled, with its base said in numbers), the «آخر تعبئة» line and when it turns «قديمة» (the owner's limit, 120 minutes until he writes his own, only for a
 * window that reaches today), the loader that carries the rate, the home card's kept read and the card's own boundary. Synthetic numbers.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const k = vi.hoisted(() => ({ lastReads: 0, last: null as { updatedAt: Date } | null, reads: 0, rows: [] as Record<string, unknown>[], memo: [] as { key: string; ttl: number }[] }));
vi.mock("@/server/memo", () => ({ memo: (key: string, ttl: number, read: () => Promise<unknown>) => { k.memo.push({ key, ttl }); return read(); } }));
vi.mock("@/server/db", () => ({ db: { personDay: { findMany: vi.fn(async () => { k.reads += 1; return k.rows; }), findFirst: vi.fn(async () => { k.lastReads += 1; return k.last; }) } } }));
vi.mock("@/server/settings", () => ({ getSetting: vi.fn(async () => null) }));
vi.mock("@/server/directory", () => ({ directoryNames: vi.fn(async () => ({ p1: "P-one" })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined }), usePathname: () => "/office", useSearchParams: () => new URLSearchParams() }));

import { DEFAULT_TEAM_STALE_MIN, readOpsRules, teamFreshness, teamRate, teamRateWhy } from "@/core/ops";
import { TeamFresh, TeamTable } from "@/components/ops/team-view";
import { loadTeam, loadTeamKept } from "@/server/ops";

const NOW = new Date("2026-12-14T09:00:00Z"); // 12:00 Amman (UTC+3)
const row = (o: Record<string, unknown>) => ({ actorKey: "p1", updatedAt: new Date("2026-12-14T08:00:00Z"), claims: null, confirmed: null, rejected: null, noAnswer: null, firstClaimSec: null, stuck48h: null, reactivated: null, rejectReasons: null, ...o });

beforeEach(() => {
  k.reads = 0;
  k.lastReads = 0;
  k.last = null;
  k.rows = [];
  k.memo = [];
});

describe("the rate", () => {
  it("is confirmed ÷ pulled; nothing pulled or nothing known is «—», never zero; zero confirmed of some pulled is a real zero", () => {
    expect(teamRate({ confirmed: 6, claims: 10 })).toBe(0.6);
    expect(teamRate({ confirmed: 0, claims: 10 })).toBe(0);
    expect(teamRate({ confirmed: 3, claims: 0 })).toBeNull();
    expect(teamRate({ confirmed: 3, claims: null })).toBeNull();
    expect(teamRate({ confirmed: null, claims: 10 })).toBeNull();
  });
  it("says its base in its own numbers", () => {
    expect(teamRateWhy({ confirmed: 6, claims: 10 })).toBe("مؤكد 6 من ممسوك 10");
    expect(teamRateWhy({ confirmed: 6, claims: 0 })).toBeNull();
  });
  it("the loader carries it per person and for the team, over the chosen days", async () => {
    k.rows = [row({ claims: 10, confirmed: 6 }), row({ claims: 10, confirmed: 4, updatedAt: new Date("2026-12-14T08:30:00Z") }), row({ actorKey: "p2", claims: 0, confirmed: 0 })];
    const t = await loadTeam({ from: "2026-12-14", to: "2026-12-14" }, { people: true });
    expect(t.rows.find((r) => r.key === "p1")!.confirmRate).toBe(0.5);
    expect(t.rows.find((r) => r.key === "p2")!.confirmRate).toBeNull();
    expect(t.total.confirmRate).toBe(10 / 20);
  });
  it("is drawn in the table with its base beside it, «—» when it is null", () => {
    const base = { key: "a", name: "P-one", claims: 10, confirmed: 6, rejected: null, noAnswer: null, noAnswerRate: null, firstClaimSec: null, stuck48h: null, reactivated: null, daysOfData: 1, flag: null };
    const html = render(h(TeamTable, { rows: [{ ...base, confirmRate: 0.6 }, { ...base, key: "b", name: "P-two", claims: 0, confirmed: 0, confirmRate: null }] }));
    expect(html).toContain("60");
    expect(html).toContain("مؤكد 6 من ممسوك 10");
    expect(html).toContain("نسبة التأكيد");
  });
});

describe("«آخر تعبئة»", () => {
  it("is said every time, in Amman's clock: today as the hour, yesterday by name, older by date", () => {
    expect(teamFreshness("2026-12-14T08:05:00Z", NOW, 120, true).line).toBe("آخر تعبئة 11:05");
    expect(teamFreshness("2026-12-13T19:10:00Z", NOW, 120, true).line).toBe("آخر تعبئة أمس 22:10");
    expect(teamFreshness("2026-12-10T07:30:00Z", NOW, 120, false).line).toBe("آخر تعبئة 10/12 10:30");
    // nothing filled yet: a closed window claims no age; one that reaches today is as old as it can be (unless the owner cleared the limit)
    expect(teamFreshness(null, NOW, 120, false)).toEqual({ line: "لسا ما انعبّت أرقام لهالأيام", stale: false });
    expect(teamFreshness(null, NOW, 120, true)).toEqual({ line: "لسا ما انعبّت أرقام لهالأيام", stale: true });
    expect(teamFreshness(null, NOW, null, true).stale).toBe(false);
  });
  it("turns «قديمة» only past the limit, only for a window that reaches today, and never when the owner cleared the limit", () => {
    expect(teamFreshness("2026-12-14T07:00:00Z", NOW, 120, true).stale).toBe(false); // exactly 120 minutes
    expect(teamFreshness("2026-12-14T06:59:00Z", NOW, 120, true).stale).toBe(true);
    expect(teamFreshness("2026-12-14T06:59:00Z", NOW, 120, false).stale).toBe(false);
    expect(teamFreshness("2026-12-14T00:00:00Z", NOW, null, true).stale).toBe(false);
  });
  it("the limit is the owner's: 120 minutes until he writes one, none when he clears it", () => {
    expect(readOpsRules({}).teamStaleMin).toBe(DEFAULT_TEAM_STALE_MIN);
    expect(readOpsRules({ teamStaleMin: 45 }).teamStaleMin).toBe(45);
    expect(readOpsRules({ teamStaleMin: null }).teamStaleMin).toBeNull();
    expect(readOpsRules({ teamStaleMin: 0 }).teamStaleMin).toBe(DEFAULT_TEAM_STALE_MIN); // a limit of no minutes would turn every number stale
    expect(readOpsRules({ teamFillTask: "  night-fill " }).teamFillTask).toBe("night-fill");
  });
  it("the warning says what to do: the task that fills it, or where to say which", () => {
    const rules = readOpsRules({ teamStaleMin: 10, teamFillTask: "fill-team" });
    const stale = "2000-01-01T00:00:00Z";
    const withTask = render(h(TeamFresh, { filledAt: stale, rules, reachesToday: true, owner: true }));
    expect(withTask).toContain("⚠️ الأرقام قديمة");
    expect(withTask).toContain("🔧");
    expect(withTask).toContain('href="/tasks/fill-team"');
    const owner = render(h(TeamFresh, { filledAt: stale, rules: readOpsRules({ teamStaleMin: 10 }), reachesToday: true, owner: true }));
    expect(owner).toContain("اكتب مفتاح المهمة");
    const other = render(h(TeamFresh, { filledAt: stale, rules: readOpsRules({ teamStaleMin: 10 }), reachesToday: true, owner: false }));
    expect(other).toContain("المالك بيحدّد");
    const fresh = render(h(TeamFresh, { filledAt: new Date().toISOString(), rules, reachesToday: true, owner: true }));
    expect(fresh).not.toContain("قديمة");
  });
});

describe("the home card", () => {
  it("is the same loader kept for a while, per window (the key never holds a person), and fails closed like it", async () => {
    k.rows = [row({ claims: 4, confirmed: 2 })];
    const t = await loadTeamKept({ from: "2026-12-14", to: "2026-12-14" });
    expect(t.rows).toEqual([]);
    expect(t.total.claims).toBe(4);
    expect(k.reads).toBe(1);
    // kept per window and per «names or not» only: one small key, never a person
    expect(k.memo).toEqual([{ key: "team:2026-12-14:2026-12-14:0", ttl: 30_000 }]);
  });
  it("a names caller and a no-names caller never share a kept answer: the key says which, and the no-names one never holds a row", async () => {
    k.rows = [row({ claims: 4, confirmed: 2 })];
    const range = { from: "2026-12-14", to: "2026-12-14" };
    const withNames = await loadTeamKept(range, { people: true });
    const without = await loadTeamKept(range, { people: false });
    expect(k.memo.map((m) => m.key)).toEqual(["team:2026-12-14:2026-12-14:1", "team:2026-12-14:2026-12-14:0"]);
    expect(withNames.rows).toHaveLength(1);
    expect(without.rows).toEqual([]);
  });
  it("an empty window that reaches today takes its age from the newest row there is; a closed empty window claims none", async () => {
    k.last = { updatedAt: new Date("2026-12-13T18:00:00Z") };
    // the clock is pinned: «today» in Amman rolls over at 21:00 UTC, which made this test depend on the hour it ran
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    try {
      const today = "2026-12-14";
      expect((await loadTeam({ from: today, to: today })).filledAt).toBe("2026-12-13T18:00:00.000Z");
      expect(k.lastReads).toBe(1);
      expect((await loadTeam({ from: "2020-01-01", to: "2020-01-02" })).filledAt).toBeNull();
      expect(k.lastReads).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
