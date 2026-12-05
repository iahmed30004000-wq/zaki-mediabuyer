/** D202 · the one-time rebuild is ONE ordered task: link → pull → work out the days → only then say whether it finished; an account that failed makes it fail (after the truth of what came in). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const order: string[] = [];
const h = vi.hoisted(() => ({ pulled: null as unknown }));
vi.mock("@/jobs/meta-sync", () => ({
  metaToken: async () => "t",
  relinkProducts: async () => (order.push("relink"), { linked: 2, viaFamily: 1, unresolved: [] }),
  syncMeta: async () => (order.push("pull"), h.pulled),
}));
vi.mock("@/jobs/truth", () => ({ rebuildLastDays: async () => (order.push("truth"), { truthRows: 9 }) }));

import { rebuildHistory } from "@/jobs/history-rebuild";

beforeEach(() => {
  order.length = 0;
});

describe("rebuildHistory", () => {
  it("runs link, then the pull, then the truth — in that order — and reports the per-account spend", async () => {
    h.pulled = { rows: 900, failed: [], reconcile: [{ account: "act_1", days: 62, adRows: 100, meta: 100, residual: 0, currency: "USD" }] };
    const r = await rebuildHistory(new Date("2026-12-05T01:00:00Z"));
    expect(order).toEqual(["relink", "pull", "truth"]);
    expect(r).toMatchObject({ rows: 900, accounts: 1, spend: [{ account: "act_1", adRows: 100, meta: 100 }] });
  });
  it("an account that could not be pulled fails the task, but only after the truth of what came in was worked out", async () => {
    h.pulled = { rows: 248, failed: [{ account: "act_7", step: "insights", error: "ما انسحبت أيام 2026-11-01…2026-11-07" }], reconcile: [] };
    await expect(rebuildHistory(new Date("2026-12-05T01:00:00Z"))).rejects.toThrow(/act_7/);
    expect(order).toEqual(["relink", "pull", "truth"]);
  });
});
