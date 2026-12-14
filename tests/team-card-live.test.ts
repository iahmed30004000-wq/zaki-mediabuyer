/** Step 10-C: the card draws what the server gave it (no second read to open), has the four presets only, and its redraw door is for a role that may see the operations. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const g = vi.hoisted(() => ({ allowed: true, asked: [] as unknown[] }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async (c: string) => {
      if (!g.allowed) throw new actual.HttpError(403, "ما إلك صلاحية");
      return { id: "u1", role: "OWNER", demo: false, cap: c };
    },
  };
});
vi.mock("@/server/team-card", () => ({ loadTeamCard: async (q: unknown, role: string) => { g.asked.push([q, role]); return { period: "0" }; } }));

import { TeamCardLive } from "@/components/home/team-card-live";
import { GET } from "@/app/api/team-numbers/route";
import type { TeamCardData } from "@/server/team-card";

const initial: TeamCardData = {
  period: "0",
  from: "2026-12-14",
  to: "2026-12-14",
  covers: "اليوم لهلق",
  filledAt: null,
  reachesToday: true,
  rules: { teamStaleMin: 120, teamFillTask: "" },
  rows: [{ key: "a", name: "P-one", claims: 10, confirmed: 6, confirmRate: 0.6, rejected: 1, noAnswer: 2, noAnswerRate: 0.2, firstClaimSec: null, stuck48h: 0, reactivated: 0, daysOfData: 1, flag: null }],
};
const options = ["0", "1", "7", "30"].map((v) => ({ value: v, label: `L${v}` }));

describe("the card", () => {
  it("draws the server's data at once, with the four choices", () => {
    const html = render(h(TeamCardLive, { initial, options, owner: true, canOpen: true }));
    expect(html).toContain("P-one");
    expect(html).toContain("مؤكد 6 من ممسوك 10");
    for (const o of options) expect(html).toContain(o.label);
    expect(html).toContain("اليوم لهلق");
  });
  it("its door answers a role with the operations, with the days it was asked for, and refuses any other", async () => {
    g.allowed = true;
    expect((await GET(new Request("http://x/api/team-numbers?p=7"))).status).toBe(200);
    expect(g.asked).toEqual([[{ p: "7", from: null, to: null }, "OWNER"]]);
    g.allowed = false;
    expect((await GET(new Request("http://x/api/team-numbers?p=7"))).status).toBe(403);
  });
});
