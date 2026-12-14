/**
 * Step 10-C: the home's team card. The REAL memo is on here (as in the site's process): the preset days are read once per window and kept 30 s, a typed range is read fresh, a push or a save of the limits is seen at once, the card opens on «اليوم لهلق», and a role
 * that may not see names never gets one. Synthetic numbers only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const k = vi.hoisted(() => ({ reads: 0, settings: 0, rows: [] as Record<string, unknown>[] }));
vi.mock("@/server/db", () => ({ db: { personDay: { findMany: vi.fn(async () => { k.reads += 1; return k.rows; }), findFirst: vi.fn(async () => null) } } }));
vi.mock("@/server/settings", () => ({ getSetting: vi.fn(async () => { k.settings += 1; return null; }) }));
vi.mock("@/server/directory", () => ({ directoryNames: vi.fn(async () => ({ p1: "P-one" })) }));

import { ammanKey } from "@/core/dates";
import { forget } from "@/server/memo";
import { loadTeamCard } from "@/server/team-card";

const row = { actorKey: "p1", updatedAt: new Date(), claims: 10, confirmed: 6, rejected: 1, noAnswer: 2, firstClaimSec: null, stuck48h: 0, reactivated: 0, rejectReasons: null };

beforeEach(() => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("VITEST", "");
  forget();
  k.reads = 0;
  k.settings = 0;
  k.rows = [row];
});
afterEach(() => vi.unstubAllEnvs());

describe("the team card's data", () => {
  it("opens on today alone, and says when it was filled", async () => {
    const c = await loadTeamCard({}, "OWNER");
    expect(c.period).toBe("0");
    expect(c.from).toBe(ammanKey(new Date()));
    expect(c.to).toBe(c.from);
    expect(c.reachesToday).toBe(true);
    expect(c.filledAt).not.toBeNull();
  });
  it("a preset's days are read once and kept: the next ask inside the window does not read the rows again", async () => {
    await loadTeamCard({ p: "7" }, "OWNER");
    await loadTeamCard({ p: "7" }, "OWNER");
    expect(k.reads).toBe(1);
    await loadTeamCard({ p: "1" }, "OWNER");
    expect(k.reads).toBe(2);
  });
  it("a typed range is read fresh each time and never kept", async () => {
    const q = { p: "custom", from: "2026-12-01", to: "2026-12-05" };
    await loadTeamCard(q, "OWNER");
    await loadTeamCard(q, "OWNER");
    expect(k.reads).toBe(2);
  });
  it("a push or a save of the limits (they forget the kept team) is seen at once", async () => {
    await loadTeamCard({ p: "0" }, "OWNER");
    forget("team:");
    await loadTeamCard({ p: "0" }, "OWNER");
    expect(k.reads).toBe(2);
  });
  it("names only for a role that may see people; any other role gets the team's one row, with the same numbers", async () => {
    const owner = await loadTeamCard({ p: "7" }, "OWNER");
    const analyst = await loadTeamCard({ p: "7" }, "ANALYST");
    expect(owner.rows.map((r) => r.name)).toEqual(["P-one"]);
    expect(analyst.rows).toHaveLength(1);
    expect(analyst.rows[0]!.name).not.toBe("P-one");
    expect(analyst.rows[0]!.claims).toBe(10);
    expect(analyst.rows[0]!.noAnswerRate).toBe(0.2); // the whole team's row carries the same «ما ردّ» share as the tab
    expect(analyst.rows[0]!.confirmRate).toBe(0.6);
  });
  it("a closed window reaches no today", async () => {
    const c = await loadTeamCard({ p: "custom", from: "2026-12-01", to: "2026-12-05" }, "OWNER", new Date("2026-12-14T09:00:00Z"));
    expect(c.reachesToday).toBe(false);
  });
});
