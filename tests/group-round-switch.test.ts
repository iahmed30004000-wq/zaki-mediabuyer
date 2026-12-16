/** B7e · the group rules inside the night round: only when the owner's switch is on, never failing the round. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ on: null as unknown, ran: 0, fail: false }));
vi.mock("@/server/db", () => ({ db: { alert: { create: async () => ({}) } } }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "group.round" ? s.on : null) }));
vi.mock("@/server/rules", () => ({ getRules: async () => ({ rules: {} }) }));
vi.mock("@/server/changes", () => ({ propose: async () => ({}) }));
vi.mock("@/agents/monitor", () => ({ explainSafety: async () => undefined }));
vi.mock("@/jobs/runner", () => ({ lastSuccess: async () => null }));
vi.mock("@/jobs/scale-run", () => ({ runScale: async () => ({}) }));
vi.mock("@/jobs/group-run", () => ({
  runGroups: async () => {
    s.ran++;
    if (s.fail) throw new Error("boom");
    return { gate: null, judged: 3, raised: 1 };
  },
}));
import { runGroupsInRound } from "@/jobs/night-round";

beforeEach(() => Object.assign(s, { on: null, ran: 0, fail: false }));
const NOW = new Date("2026-12-16T22:00:00Z");

describe("runGroupsInRound", () => {
  it("does nothing unless the switch is exactly true", async () => {
    for (const v of [null, false, 0, "yes", 1]) {
      s.on = v;
      expect(await runGroupsInRound(NOW)).toBeNull();
    }
    expect(s.ran).toBe(0);
  });
  it("runs the group rules when it is on and returns their answer", async () => {
    s.on = true;
    expect(await runGroupsInRound(NOW)).toMatchObject({ judged: 3, raised: 1 });
    expect(s.ran).toBe(1);
  });
  it("a failure is a word in the answer, never a throw", async () => {
    s.on = true;
    s.fail = true;
    expect(await runGroupsInRound(NOW)).toMatchObject({ failed: true, why: "boom" });
  });
});
